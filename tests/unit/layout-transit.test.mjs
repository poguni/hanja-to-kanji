import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { crosses, layoutRules, layoutWords, lineRules, overlaps, wordBranches } from '../../js/core/layout-transit.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { r: rules }] = await Promise.all([load('kanji'), load('rules')]);
const layout = (center) => layoutRules({ center, kanji, rules });

test('港: 노선 2개(4호선 받침 ㅇ 가로 · H선 초성 ㅎ 세로), 역끼리 겹침 없음', () => {
  const l = layout('港');
  assert.deepEqual(l.lines.map((x) => [x.rule, x.dir]), [['fin_ng_u', 'h'], ['ini_h_k', 'v']]);
  assert.deepEqual(l.lines.map((x) => rules[x.rule].badge), ['4', 'H']);
  assert.deepEqual(overlaps(l.boxes), []);
});

test('역은 그 규칙대로 읽히는 한자를 빈도순으로, 가운데 양쪽에 번갈아 놓는다', () => {
  const [line] = layout('港').lines;
  assert.ok(line.stations.length >= 4 && line.stations.length <= 6);
  for (const s of line.stations) assert.ok(kanji[s.char].ruleOk.fin_ng_u, s.char);
  const freq = line.stations.map((s) => kanji[s.char].freq);
  assert.deepEqual(freq, [...freq].sort((a, b) => a - b));
  assert.deepEqual(line.stations.map((s) => s.side), [1, -1, 1, -1, 1, -1]);
  // 간격 일정: 같은 쪽 역끼리 거리가 같다
  const right = line.stations.filter((s) => s.side === 1).map((s) => s.x);
  assert.equal(right[1] - right[0], right[2] - right[1]);
});

test('규칙 순서는 받침 → 초성 → 모음(최대 3개), 받침 없음(참고)은 노선을 만들지 않는다', () => {
  assert.deepEqual(lineRules('国', kanji, rules), ['fin_k', 'ini_gk_k', 'vow_u_u']);
  assert.deepEqual(layout('国').lines.map((x) => x.dir), ['h', 'v', 'd']);
  const 後 = lineRules('後', kanji, rules);
  assert.ok(!後.includes('fin_none'));
});

test('다른 노선의 규칙도 따르는 역에는 그 노선 배지를 붙인다', () => {
  const l = layout('港');
  const ids = l.lines.map((x) => x.rule);
  for (const line of l.lines) {
    for (const s of line.stations) {
      const expect = ids.filter((id) => id !== line.rule && kanji[s.char].rules.includes(id) && kanji[s.char].ruleOk[id]);
      assert.deepEqual(s.badges, expect, s.char);
    }
  }
  assert.ok(l.lines.some((x) => x.stations.some((s) => s.badges.length)), '港 그림에 환승 배지가 하나는 있다');
});

test('상용한자 전체: 역·이름표 겹침 0건, 노선이 이름표 위를 지나는 경우 0건, 한 그림에 같은 역 두 번 없음', () => {
  let bad = 0;
  for (const c of Object.keys(kanji)) {
    const l = layout(c);
    const chars = [c, ...l.lines.flatMap((x) => x.stations.map((s) => s.char))];
    if (overlaps(l.boxes).length || new Set(chars).size !== chars.length) bad += 1;
    for (const line of l.lines) {
      for (const b of l.boxes) if ((b.kind === 'label' || b.kind === 'center-label') && crosses(line, b)) bad += 1;
    }
  }
  assert.equal(bad, 0);
});

test('규칙이 없는 한자는 가운데 역만', () => {
  const none = Object.keys(kanji).find((c) => !kanji[c].rules.length);
  assert.deepEqual(layout(none).lines, []);
});

// ---- 단어 노선 ----
const { w: words } = await load('words');
const branches = (center, opts = {}) => wordBranches({ center, kanji, words, ...opts });
const wordLayout = (center, opts = {}) => layoutWords({ center, kanji, words, branchWords: branches(center), ...opts });

test('단어 노선: 生의 가지는 生이 든 4자 이하 단어, 배우기 좋은 단어 먼저·나머지는 빈도순, 최대 20개·한 번에 8개', () => {
  const good = ['生命'];
  const list = branches('生', { good });
  assert.equal(list[0], '生命');
  assert.ok(list.length <= 20);
  for (const w of list) assert.ok(w.includes('生') && w !== '生' && [...w].length <= 4, w);
  const freq = list.slice(1).map((w) => words[w].freq ?? Infinity);
  assert.deepEqual(freq, [...freq].sort((a, b) => a - b));
  const l = wordLayout('生');
  assert.equal(l.branches.length, 8);
  assert.equal(l.pages, Math.ceil(branches('生').length / 8));
  assert.deepEqual(wordLayout('生', { page: 1 }).branches.map((b) => b.word), branches('生').slice(8, 16));
  // 처음에는 단어만(1단계)
  assert.ok(l.branches.every((b) => b.nodes.length === 1 && b.nodes[0].kind === 'word'));
});

test('단어를 펼치면 다른 한자 → 그 한자의 대표 단어(2단계, 출발 한자가 들지 않은 단어)', () => {
  const l = wordLayout('生', { expanded: ['生活'] });
  const b = l.branches.find((x) => x.word === '生活');
  assert.deepEqual(b.nodes.map((n) => n.kind), ['word', 'kanji', 'word2']);
  assert.equal(b.nodes[1].id, '活');
  const rep = b.nodes[2].id;
  assert.ok(rep.includes('活') && !rep.includes('生') && rep !== '活', rep);
  // 같은 방향으로 일정한 간격
  const [a, c, d] = b.nodes;
  assert.deepEqual([c.x - a.x, c.y - a.y], [d.x - c.x, d.y - c.y]);
});

test('필터: 급수(N3까지) · 아는 한자만 · 배우기 좋은 단어만', () => {
  for (const w of branches('生', { filter: { level: 3 } })) assert.ok(words[w].jlpt >= 3, w);
  const known = new Set(['学', '活']);
  const onlyKnown = branches('生', { known, filter: { known: true } });
  assert.ok(onlyKnown.length > 0);
  for (const w of onlyKnown) assert.ok([...w].filter((c) => c in kanji && c !== '生').every((c) => known.has(c)), w);
  assert.deepEqual(branches('生', { good: ['生活', '学生'], filter: { good: true } }), ['生活', '学生']);
});

test('노드가 상한을 넘으면 가장 오래 전에 펼친 가지부터 접는다', () => {
  const all = branches('生').slice(0, 8);
  const full = wordLayout('生', { expanded: all });
  assert.ok(full.count <= 60);
  const tight = wordLayout('生', { expanded: all, maxNodes: full.count - 1 });
  assert.ok(tight.count <= full.count - 1);
  assert.deepEqual(tight.expanded, all.slice(all.length - tight.expanded.length)); // 앞(오래된 것)부터 접힘
  assert.ok(!tight.expanded.includes(all[0]));
});

test('상용한자 전체: 모든 가지를 펼쳐도 노드 60개 이하, 노드 상자 겹침 0건', () => {
  let bad = 0;
  for (const c of Object.keys(kanji)) {
    const list = branches(c);
    for (let page = 0; page * 8 < Math.max(list.length, 1); page++) {
      const l = layoutWords({ center: c, kanji, words, branchWords: list, page, expanded: list });
      if (l.count > 60 || overlaps(l.boxes).length) bad += 1;
    }
  }
  assert.equal(bad, 0);
});

test('같은 음부 가족인 한자끼리는 점선 쌍으로 돌려준다', () => {
  let found = 0;
  for (const c of Object.keys(kanji)) {
    const l = wordLayout(c, { expanded: branches(c).slice(0, 8) });
    for (const [a, b] of l.family) {
      assert.equal(kanji[a].fam, kanji[b].fam);
      found += 1;
    }
  }
  assert.ok(found > 0, '가족 쌍이 나오는 그림이 있다');
});
