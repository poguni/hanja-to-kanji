import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { crosses, layoutRules, lineRules, overlaps } from '../../js/core/layout-transit.js';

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
