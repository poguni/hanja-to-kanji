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

// ---------------------------------------------------------------------------
// 단어 노선 배치 (PRD F4·11.5): 고른 한자를 출발역으로, 단어마다 가지 노선을 8방향(→ ← ↓ ↑ ↘ ↖ ↗ ↙)으로 뻗는다.
// 1단계: 그 한자가 든 단어(가지 하나에 하나). 단어를 펼치면 2단계: 단어의 다른 한자 → 마지막 한자의 대표 단어(흐리게).
// 한 화면 노드는 maxNodes(60)를 넘지 않게, 넘으면 가장 오래 전에 펼친 가지부터 접는다.

export const WORD_LIMIT = 20; // 1단계 이웃 최대 20개(PRD F4)
export const BRANCHES = 8; // 한 번에 보이는 가지 수(넘치면 "더 보기"로 다음 묶음)
export const MAX_NODES = 60;
export const MAX_WORD_LEN = 4; // 가지에 올리는 단어 길이(더 긴 단어는 단어 목록에서만)
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]];
const FIRST = 150; // 출발역 가운데에서 첫 역까지
const STEP = 110; // 가지 위 역 간격
export const START = 96; // 출발역 칸
const BOX = { word: { w: 120, top: 20, bottom: 44 }, kanji: { w: 80, top: 20, bottom: 42 } };
BOX.word2 = BOX.word;

/**
 * 가지에 올릴 단어: 그 한자가 든 단어(한자 자신 제외, 4자 이하) 중 필터를 통과한 것.
 * 배우기 좋은 단어(good) 먼저, 나머지는 자주 쓰는 순, 최대 20개.
 * filter: { level: 3이면 N3까지(N5·N4·N3), known: 다른 한자를 모두 아는 단어만, good: 배우기 좋은 단어만 }
 */
export function wordBranches({ center, kanji, words, known = new Set(), good = [], filter = {} }) {
  const others = (w) => [...new Set(w)].filter((c) => c in kanji && c !== center);
  return Object.keys(words)
    .filter((w) => w !== center && w.includes(center) && [...w].length <= MAX_WORD_LEN)
    .filter((w) => !filter.level || (words[w].jlpt ?? 0) >= filter.level)
    .filter((w) => !filter.known || others(w).every((c) => known.has(c)))
    .filter((w) => !filter.good || good.includes(w))
    .sort((a, b) => (good.includes(a) ? good.indexOf(a) : Infinity) - (good.includes(b) ? good.indexOf(b) : Infinity)
      || (words[a].freq ?? Infinity) - (words[b].freq ?? Infinity) || (a < b ? -1 : 1))
    .slice(0, WORD_LIMIT);
}

/** 한자 → 그 한자가 든 단어(4자 이하, 자주 쓰는 순). words 객체마다 한 번만 만든다 */
const byKanjiCache = new WeakMap();
function wordsByKanji(words) {
  if (!byKanjiCache.has(words)) {
    const index = new Map();
    const list = Object.keys(words).filter((w) => [...w].length <= MAX_WORD_LEN)
      .sort((a, b) => (words[a].freq ?? Infinity) - (words[b].freq ?? Infinity) || (a < b ? -1 : 1));
    for (const w of list) for (const c of new Set(w)) { if (!index.has(c)) index.set(c, []); index.get(c).push(w); }
    byKanjiCache.set(words, index);
  }
  return byKanjiCache.get(words);
}

/** 한자의 대표 단어: 그 한자가 든 가장 자주 쓰는 단어(한자 자신·출발 한자가 든 단어·이미 그림에 있는 단어 제외) */
function repWord(char, center, words, skip) {
  return (wordsByKanji(words).get(char) ?? []).find((w) => w !== char && !w.includes(center) && !skip.has(w)) ?? null;
}

/**
 * { center, page, pages, expanded(실제로 펼친 단어, 오래된 순), branches: [{ word, dir, nodes }], family, count, boxes, bounds }
 * nodes: [{ id, kind: 'word'|'kanji'|'word2', x, y, level: 1|2 }] — 가지 위 순서대로(앞 노드와 선으로 잇는다)
 * family: 같은 음부 가족인 한자 쌍 [[a, b]] (출발역 포함, 그림에 있는 한자끼리)
 */
export function layoutWords({ center, kanji, words, branchWords, page = 0, expanded = [], maxNodes = MAX_NODES }) {
  const pages = Math.max(1, Math.ceil(branchWords.length / BRANCHES));
  const p = Math.min(Math.max(page, 0), pages - 1);
  const shown = branchWords.slice(p * BRANCHES, (p + 1) * BRANCHES);
  const others = (w) => [...new Set(w)].filter((c) => c in kanji && c !== center).slice(0, MAX_WORD_LEN - 1);
  const extra = (w) => others(w).length + (others(w).length ? 1 : 0); // 펼치면 늘어나는 노드 수

  // 노드 상한: 넘치면 가장 오래 전에 펼친 가지부터 접는다
  let open = expanded.filter((w) => shown.includes(w));
  const count = () => 1 + shown.length + open.reduce((n, w) => n + extra(w), 0);
  while (count() > maxNodes && open.length) open = open.slice(1);

  const onScreen = new Set(shown);
  const branches = shown.map((word, i) => {
    const [dx, dy] = DIRS[i];
    const at = (j) => ({ x: dx * (FIRST + STEP * j), y: dy * (FIRST + STEP * j) });
    const nodes = [{ id: word, kind: 'word', level: 1, ...at(0) }];
    if (open.includes(word)) {
      const ks = others(word);
      ks.forEach((c, j) => nodes.push({ id: c, kind: 'kanji', level: 2, ...at(j + 1) }));
      const rep = ks.length ? repWord(ks.at(-1), center, words, onScreen) : null;
      if (rep) {
        onScreen.add(rep);
        nodes.push({ id: rep, kind: 'word2', level: 2, ...at(ks.length + 1) });
      }
    }
    return { word, dir: [dx, dy], nodes };
  });

  const half = START / 2;
  const boxes = [{ x: -half, y: -half, w: START, h: START, id: center, kind: 'start' },
    ...branches.flatMap((b) => b.nodes.map((n) => {
      const s = BOX[n.kind];
      return { x: n.x - s.w / 2, y: n.y - s.top, w: s.w, h: s.top + s.bottom, id: n.id, kind: n.kind };
    }))];
  const xs = boxes.flatMap((b) => [b.x, b.x + b.w]);
  const ys = boxes.flatMap((b) => [b.y, b.y + b.h]);

  const chars = [center, ...branches.flatMap((b) => b.nodes.filter((n) => n.kind === 'kanji').map((n) => n.id))];
  const family = [];
  chars.forEach((a, i) => chars.slice(i + 1).forEach((b) => {
    if (a !== b && kanji[a].fam && kanji[a].fam === kanji[b].fam) family.push([a, b]);
  }));

  return {
    center, page: p, pages, expanded: open, branches, family,
    count: 1 + branches.reduce((n, b) => n + b.nodes.length, 0),
    boxes,
    bounds: { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) },
  };
}
