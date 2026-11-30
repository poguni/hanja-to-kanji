import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { buildHash, parseHash } from '../../js/ui/router.js';
import { setStrings, t } from '../../js/ui/i18n.js';
import { createStore } from '../../js/ui/store.js';

test('라우터: 해시를 화면 이름·경로·조건으로 나눈다', () => {
  assert.deepEqual(parseHash('#/explore?k=港&view=rules&path=生,生活'),
    { name: 'explore', params: [], query: { k: '港', view: 'rules', path: '生,生活' } });
  assert.deepEqual(parseHash('#/rules/fin_k'), { name: 'rules', params: ['fin_k'], query: {} });
  assert.equal(parseHash('').name, 'today');
  assert.equal(parseHash('#/').name, 'today');
});

test('라우터: 만든 해시를 다시 읽으면 같은 값 (한자 포함)', () => {
  const hash = buildHash('explore', [], { k: '港', view: 'words', path: '生,生活', empty: '' });
  assert.deepEqual(parseHash(hash), { name: 'explore', params: [], query: { k: '港', view: 'words', path: '生,生活' } });
  assert.equal(buildHash('today'), '#/today');
  assert.equal(buildHash('rules', ['fin_k']), '#/rules/fin_k');
});

test('문구: 자리 채우기, 없는 키는 개발 모드에서 오류', () => {
  setStrings({ 'progress.reviews': '복습 {n}', 'weak.title': '{line}호선 지연 안내' });
  assert.equal(t('progress.reviews', { n: 18 }), '복습 18');
  assert.equal(t('weak.title', { line: 3 }), '3호선 지연 안내');
  assert.equal(t('no.such'), 'no.such');
  setStrings({}, { strict: true });
  assert.throws(() => t('no.such'), /문구 키 없음/);
});

test('화면 상태: 바꾸면 구독자에게 알리고 나머지 값은 유지', () => {
  const store = createStore({ k: '港', view: 'rules' });
  const seen = [];
  store.subscribe((s) => seen.push(s.view));
  store.set({ view: 'words' });
  assert.deepEqual(store.get(), { k: '港', view: 'words' });
  assert.deepEqual(seen, ['words']);
});

test('노선도 문구 표에 DESIGN 7.1·PRD 11.2 키가 모두 있다', async () => {
  const table = JSON.parse(await readFile(new URL('../../themes/transit/strings.ko.json', import.meta.url), 'utf8'));
  const required = {
    'today.title': '오늘의 노선', 'today.start': '승차하기', 'kanji.new': '새 역', review: '복습',
    'nav.explore': '노선도', 'nav.rules': '노선 안내', 'nav.map': '정복 지도', 'nav.false': '주의 어휘', 'nav.log': '운행 기록',
    'view.rules': '규칙 노선도', 'view.words': '단어 노선', 'node.interchange': '환승역', family: '같은 소리 가족',
    'weak.title': '{line}호선 지연 안내', 'sokuon.title': '환승 경로', streak: '연속 {n}일째 운행', 'quiz.next': '다음 역으로',
  };
  for (const [key, value] of Object.entries(required)) assert.equal(table[key], value, key);
});
