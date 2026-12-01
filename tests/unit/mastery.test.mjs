import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GROUPS, levelStats, masteryMap, recentlyWrong, sortCells, stateOf } from '../../js/core/mastery.js';

const { k: kanji } = JSON.parse(await readFile(new URL('../../data/kanji.json', import.meta.url), 'utf8'));
const T0 = new Date('2026-12-02T08:00:00+09:00');
const card = (stage) => ({ stage, due: null, lapses: 0, added: '2026-11-01', last: null });

test('카드 단계 → 상태: 없음·0~4·5~7·8', () => {
  assert.deepEqual([undefined, 0, 4, 5, 7, 8].map(stateOf), ['unknown', 'learning', 'learning', 'familiar', 'familiar', 'graduated']);
});

test('지도는 상용한자 2,136자를 N5~N1과 급수 외로 모두 담는다', () => {
  const map = masteryMap({ kanji, cards: {}, at: T0 });
  assert.equal(GROUPS.reduce((n, g) => n + map[g].length, 0), 2136);
  assert.ok(map[null].length > 0);
  assert.ok(map[5].every((x) => x.state === 'unknown'));
});

test('한자의 상태는 그 한자 카드(음독·뜻) 중 가장 높은 단계, 단어 카드는 세지 않는다', () => {
  const cards = { 'k:港:on': card(3), 'k:港:meaning': card(6), 'w:一日:read': card(8), 'k:一:on': card(8) };
  const map = masteryMap({ kanji, cards, at: T0 });
  const find = (c) => Object.values(map).flat().find((x) => x.char === c);
  assert.equal(find('港').state, 'familiar');
  assert.equal(find('一').state, 'graduated');
  assert.equal(find('日').state, 'unknown');
});

test('최근 틀림: 7일 안의 마지막 답이 오답(재출제 기록은 빼고)', () => {
  const e = (t, c, ok, extra = {}) => ({ t, card: `k:${c}:on`, ok, ...extra });
  const log = [
    e('2026-11-20T08:00:00+09:00', '一', false), // 7일보다 전
    e('2026-12-01T08:00:00+09:00', '二', false),
    e('2026-12-01T08:00:00+09:00', '三', false),
    e('2026-12-01T09:00:00+09:00', '三', true), // 다시 맞힘
    e('2026-12-01T08:00:00+09:00', '四', true),
    e('2026-12-01T08:05:00+09:00', '四', false, { retry: true }),
  ];
  assert.deepEqual([...recentlyWrong(log, T0)], ['二']);
});

test('급수 진행: 익숙함 이상을 정복으로 센다', () => {
  const cards = { 'k:一:on': card(5), 'k:二:on': card(8), 'k:三:on': card(2) };
  const [n5] = levelStats(masteryMap({ kanji, cards, at: T0 }));
  assert.deepEqual(n5, { level: 'N5', mastered: 2, total: 80 });
});

test('정렬: 빈도순 · 가나다순 · 음부 가족 묶음', () => {
  const cells = ['港', '一', '共', '供', '人'].map((char) => ({ char }));
  assert.deepEqual(sortCells(cells, kanji, 'freq').map((x) => x.char), ['一', '人', '共', '供', '港']);
  assert.deepEqual(sortCells(cells, kanji, 'ko').map((x) => x.char), ['共', '供', '人', '一', '港']); // 공·공(빈도순)·인·일·항
  // 共 가족(共·供·港)이 가족의 가장 잦은 한자 자리에 함께 붙고, 가족 없는 한자는 뒤로
  assert.deepEqual(sortCells(cells, kanji, 'family').map((x) => x.char), ['共', '供', '港', '一', '人']);
});
