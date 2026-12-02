// 규칙 노선도 배치 (PRD 11.5): 좌표만 계산하는 순수 함수. DOM 없음.
// 가운데 환승역(고른 한자) · 규칙 최대 3개(받침 → 초성 → 모음) · 첫 노선 가로, 둘째 세로, 셋째 대각선 ·
// 노선마다 같은 규칙대로 읽히는 한자를 빈도순으로 가운데 양쪽에 번갈아 놓는다.
// 좌표는 가운데 역이 (0, 0)인 값이고, 그리는 쪽에서 bounds만큼 옮겨 쓴다.

const GROUP_ORDER = { fin: 0, ini: 1, vow: 2 };
export const MAX_LINES = 3;

/**
 * 노선마다의 칸: step(역 간격), perSide(한쪽 역 수), label(역 이름표 상자, 역 중심 기준).
 * 이름표 자리는 다른 노선과 겹치지 않게 정했다.
 * - 가로: 이름표는 역 아래
 * - 세로: 위쪽 역은 오른쪽, 아래쪽 역은 왼쪽(대각선 노선이 지나지 않는 쪽)
 * - 대각선(↘): 이름표는 선의 오른쪽 위
 */
export const LABEL = { w: 84, h: 60 };
export const DOT = 24; // 역(20px) + 여유
export const CENTER = 46;
const SLOTS = [
  { dir: 'h', step: 120, perSide: 3, at: (s, i) => ({ x: s * i * 120, y: 0 }), label: () => ({ x: -42, y: 14 }) },
  { dir: 'v', step: 110, perSide: 2, at: (s, i) => ({ x: 0, y: s * i * 110 }), label: (s) => (s < 0 ? { x: 16, y: -30 } : { x: -100, y: -30 }) },
  { dir: 'd', step: 140, perSide: 2, at: (s, i) => ({ x: s * i * 140, y: s * i * 140 }), label: () => ({ x: 16, y: -60 }) },
];
export const CENTER_LABEL = { x: 28, y: -74, w: 84, h: 60 };

/** 노선으로 그릴 규칙: 받침 → 초성 → 모음, 최대 3개. 받침 없음(참고)·결합 규칙은 노선을 만들지 않는다 */
export function lineRules(char, kanji, rules) {
  return (kanji[char]?.rules ?? [])
    .filter((id) => rules[id] && id !== 'fin_none' && rules[id].group in GROUP_ORDER)
    .sort((a, b) => GROUP_ORDER[rules[a].group] - GROUP_ORDER[rules[b].group])
    .slice(0, MAX_LINES);
}

/** 이 규칙대로 읽히는 한자(대표 음독이 있는 것), 자주 쓰는 순 */
function members(id, kanji) {
  return Object.keys(kanji)
    .filter((c) => kanji[c].rep && kanji[c].rules.includes(id) && kanji[c].ruleOk?.[id])
    .sort((a, b) => (kanji[a].freq ?? Infinity) - (kanji[b].freq ?? Infinity) || (a < b ? -1 : 1));
}

/**
 * { center, lines: [{ rule, dir, stations: [{ char, x, y, side, label, badges }], from, to }], boxes, bounds }
 * boxes: 겹침 검사용 상자(역·이름표·가운데 역) [{ x, y, w, h, char, kind }]
 */
export function layoutRules({ center, kanji, rules }) {
  const ids = lineRules(center, kanji, rules);
  const used = new Set([center]);
  const lines = ids.map((rule, n) => {
    const slot = SLOTS[n];
    const picked = members(rule, kanji).filter((c) => !used.has(c)).slice(0, slot.perSide * 2);
    picked.forEach((c) => used.add(c));
    // 번갈아: 1번째 +쪽, 2번째 -쪽, 3번째 +쪽 …
    const stations = picked.map((char, i) => {
      const side = i % 2 === 0 ? 1 : -1;
      const { x, y } = slot.at(side, Math.floor(i / 2) + 1);
      const off = slot.label(side);
      return { char, x, y, side, label: { x: x + off.x, y: y + off.y, w: LABEL.w, h: LABEL.h } };
    });
    const ends = stations.length ? stations : [{ x: 0, y: 0 }];
    const far = (s) => Math.max(0, ...ends.filter((p) => Math.sign(p.side ?? 0) === s).map((p) => Math.abs(p.x) || Math.abs(p.y)));
    const reach = (s) => far(s) + slot.step / 3; // 끝 역보다 조금 더 뻗는다
    const unit = slot.dir === 'h' ? { x: 1, y: 0 } : slot.dir === 'v' ? { x: 0, y: 1 } : { x: 1, y: 1 };
    return {
      rule,
      dir: slot.dir,
      stations,
      from: { x: -unit.x * reach(-1), y: -unit.y * reach(-1) },
      to: { x: unit.x * reach(1), y: unit.y * reach(1) },
    };
  });

  // 다른 노선의 규칙도 따르는 역에는 작은 노선 배지(선을 더 긋지 않음)
  for (const line of lines) {
    for (const s of line.stations) {
      s.badges = ids.filter((id) => id !== line.rule && kanji[s.char].rules.includes(id) && kanji[s.char].ruleOk?.[id]);
    }
  }

  const half = CENTER / 2;
  const boxes = [
    { x: -half, y: -half, w: CENTER, h: CENTER, char: center, kind: 'center' },
    { ...CENTER_LABEL, char: center, kind: 'center-label' },
    ...lines.flatMap((l) => l.stations.flatMap((s) => [
      { x: s.x - DOT / 2, y: s.y - DOT / 2, w: DOT, h: DOT, char: s.char, kind: 'dot' },
      { ...s.label, char: s.char, kind: 'label' },
    ])),
  ];
  const xs = [...boxes.flatMap((b) => [b.x, b.x + b.w]), ...lines.flatMap((l) => [l.from.x, l.to.x])];
  const ys = [...boxes.flatMap((b) => [b.y, b.y + b.h]), ...lines.flatMap((l) => [l.from.y, l.to.y])];
  const bounds = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  return { center, lines, boxes, bounds };
}

/** 겹치는 상자 쌍(가장자리가 닿는 것은 겹침 아님) */
export function overlaps(boxes) {
  const out = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) out.push([a, b]);
    }
  }
  return out;
}

/** 선분이 상자 안을 지나는지(이름표 위로 노선이 지나가지 않게) */
export function crosses(line, box) {
  const steps = 64;
  for (let i = 0; i <= steps; i++) {
    const x = line.from.x + ((line.to.x - line.from.x) * i) / steps;
    const y = line.from.y + ((line.to.y - line.from.y) * i) / steps;
    if (x > box.x && x < box.x + box.w && y > box.y && y < box.y + box.h) return true;
  }
  return false;
}
