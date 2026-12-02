import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addToStudyList, backupDue, compactLog, DEFAULT_SETTINGS, exportData, importData, KEYS, openStore, previewImport, resetRecords, SCHEMA } from '../../js/core/storage.js';

const T0 = new Date(2026, 10, 30, 8, 0, 0);

/** localStorage와 같은 모양의 메모리 저장소 */
function memoryBackend() {
  const m = new Map();
  return {
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => m.set(k, String(v)),
    removeItem: (k) => m.delete(k),
    keys: () => [...m.keys()],
  };
}

function sampleStore() {
  const store = openStore(memoryBackend());
  store.write('settings', { ...DEFAULT_SETTINGS, newPerDay: 6 });
  store.write('cards', {
    'k:港:on': { stage: 3, due: '2026-12-03T07:00:00+09:00', lapses: 1, added: '2026-11-28', last: '2026-11-30T07:00:00+09:00' },
    'w:空港:read': { stage: 2, due: '2026-12-01T07:00:00+09:00', lapses: 0, added: '2026-11-30', last: '2026-11-30T07:30:00+09:00' },
  });
  store.write('log', [{ t: '2026-11-30T07:41:12+09:00', card: 'w:空港:read', ok: true, ms: 4210, hint: false, rules: ['fin_ng_u'], wrongType: null, fast: false, unk: false }]);
  store.write('daily', { '2026-11-30': { reviews: 18, new: 4, correct: 15, minutes: 7 } });
  store.write('placement', { takenAt: '2026-11-30', levels: { N5: 0.97 } });
  store.write('studyList', ['港']);
  return store;
}

test('저장소 키는 h2k.* 이고 처음 열 때 스키마 버전을 적는다', () => {
  const backend = memoryBackend();
  const store = openStore(backend);
  assert.equal(backend.getItem('h2k.version'), String(SCHEMA));
  store.write('cards', {});
  assert.deepEqual(backend.keys().sort(), ['h2k.cards', 'h2k.version']);
  assert.equal(KEYS.userFalseFriends, 'h2k.user.falsefriends');
});

test('없는 값은 기본값, 설정은 기본 설정과 합쳐 읽는다', () => {
  const store = openStore(memoryBackend());
  assert.deepEqual(store.read('cards'), {});
  assert.deepEqual(store.read('log'), []);
  assert.equal(store.read('session'), null);
  store.write('settings', { newPerDay: 2 });
  assert.equal(store.read('settings').newPerDay, 2);
  assert.equal(store.read('settings').reviewCap, 30);
  store.write('settings', { tts: { rate: 0.9 } }); // 발음 설정도 빠진 값은 기본값
  assert.deepEqual(store.read('settings').tts, { voice: 'ja-JP', rate: 0.9, autoPlay: false });
});

test('내보내기 JSON은 PRD 9.2 구조', () => {
  const out = exportData(sampleStore(), { now: T0, dataVersion: '2026.11' });
  assert.equal(out.app, 'hanja-to-kanji');
  assert.equal(out.schema, SCHEMA);
  assert.equal(out.dataVersion, '2026.11');
  assert.equal(Date.parse(out.exportedAt), T0.getTime());
  assert.deepEqual(Object.keys(out), ['app', 'schema', 'exportedAt', 'dataVersion', 'settings', 'placement', 'cards', 'log', 'daily', 'userFalseFriends', 'studyList', 'peeks']);
});

test('내보내기 → 새 저장소에 가져오기(덮어쓰기) 왕복 후 같음', () => {
  const first = exportData(sampleStore(), { now: T0, dataVersion: '2026.11' });
  const fresh = openStore(memoryBackend());
  importData(fresh, JSON.parse(JSON.stringify(first)), 'replace');
  assert.deepEqual(exportData(fresh, { now: T0, dataVersion: '2026.11' }), first);
});

test('가져오기 미리 보기: 카드 수와 마지막 학습일', () => {
  const out = exportData(sampleStore(), { now: T0, dataVersion: '2026.11' });
  assert.deepEqual(previewImport(out), { ok: true, cards: 2, lastStudied: '2026-11-30', exportedAt: out.exportedAt, dataVersion: '2026.11' });
  assert.equal(previewImport({ app: 'other' }).ok, false);
  assert.equal(previewImport({ ...out, schema: SCHEMA + 1 }).ok, false);
  assert.equal(previewImport(null).ok, false);
});

test('병합: 같은 카드는 더 최근 기록, 기록·일별 요약은 합치고 설정은 지금 것을 유지', () => {
  const store = sampleStore();
  const incoming = exportData(sampleStore(), { now: T0, dataVersion: '2026.11' });
  incoming.settings = { ...DEFAULT_SETTINGS, newPerDay: 9 };
  incoming.cards['k:港:on'] = { stage: 5, due: '2026-12-20T07:00:00+09:00', lapses: 1, added: '2026-11-28', last: '2026-12-01T07:00:00+09:00' }; // 더 최근
  incoming.cards['w:空港:read'] = { stage: 0, due: '2026-11-29T07:00:00+09:00', lapses: 0, added: '2026-11-30', last: '2026-11-29T07:00:00+09:00' }; // 더 오래됨
  incoming.cards['k:川:on'] = { stage: 1, due: '2026-12-01T07:00:00+09:00', lapses: 0, added: '2026-12-01', last: '2026-12-01T06:00:00+09:00' };
  incoming.log.push({ t: '2026-12-01T07:00:00+09:00', card: 'k:港:on', ok: true, ms: 2000, hint: false, rules: [], wrongType: null, fast: false, unk: false });
  incoming.daily['2026-12-01'] = { reviews: 3, new: 1, correct: 3, minutes: 2 };

  importData(store, incoming, 'merge');
  const cards = store.read('cards');
  assert.equal(cards['k:港:on'].stage, 5);
  assert.equal(cards['w:空港:read'].stage, 2);
  assert.ok(cards['k:川:on']);
  assert.equal(store.read('log').length, 2); // 같은 기록은 한 번만
  assert.deepEqual(Object.keys(store.read('daily')).sort(), ['2026-11-30', '2026-12-01']);
  assert.equal(store.read('settings').newPerDay, 6);
});

test('가져오면 진행 중인 세션은 지우고, 병합하면 학습 목록도 합친다', () => {
  const store = sampleStore();
  store.write('session', { day: '2026-11-30', items: [], pos: 0 });
  const incoming = exportData(sampleStore(), { now: T0, dataVersion: '2026.11' });
  incoming.studyList = ['港', '川'];
  importData(store, incoming, 'merge');
  assert.equal(store.read('session'), null);
  assert.deepEqual(store.read('studyList'), ['港', '川']);
});

test('학습 목록에 추가: 카드가 있거나 이미 목록에 있는 한자는 넣지 않는다', () => {
  const store = openStore(memoryBackend());
  store.write('cards', { 'k:学:on': { stage: 1 } });
  store.write('studyList', ['港']);
  assert.deepEqual(addToStudyList(store, ['学', '港', '国', '国']), ['国']);
  assert.deepEqual(store.read('studyList'), ['港', '国']);
  assert.deepEqual(addToStudyList(store, ['国']), []);
});

test('초기화는 학습 기록만 지우고 설정은 남긴다', () => {
  const store = sampleStore();
  store.write('backup', { lastExport: '2026-11-30T08:00:00+09:00' });
  resetRecords(store);
  assert.deepEqual(store.read('cards'), {});
  assert.deepEqual(store.read('daily'), {});
  assert.deepEqual(store.read('backup'), {});
  assert.equal(store.read('placement'), null);
  assert.equal(store.read('settings').newPerDay, 6);
});

test('백업 알림: 마지막 내보내기(없으면 첫 학습일)부터 7일이 지나면', () => {
  const store = openStore(memoryBackend());
  assert.equal(backupDue(store, T0), false); // 학습 기록이 없으면 알리지 않음
  store.write('daily', { '2026-11-25': { reviews: 1, new: 0, correct: 1, minutes: 1 } });
  assert.equal(backupDue(store, T0), false); // 첫 학습 5일 뒤
  assert.equal(backupDue(store, new Date(2026, 11, 2, 0, 0)), true); // 첫 학습 7일 뒤
  store.write('backup', { lastExport: '2026-11-30T08:00:00+09:00' });
  assert.equal(backupDue(store, new Date(2026, 11, 7, 7, 59)), false);
  assert.equal(backupDue(store, new Date(2026, 11, 8, 9, 0)), true); // 내보내기 8일 뒤
});

test('1년 지난 응답 기록은 일별 요약으로 압축', () => {
  const old = (d, ok) => ({ t: `2025-${d}T09:00:00+09:00`, card: 'k:港:on', ok, ms: 1000, hint: false, rules: [], wrongType: null });
  const recent = { ...old('11-29', true), t: '2026-11-29T09:00:00+09:00' };
  const log = [old('10-01', true), old('10-01', false), old('11-01', true), recent];
  const daily = { '2025-11-01': { reviews: 9, new: 2, correct: 8, minutes: 5 } };
  const out = compactLog(log, daily, T0);
  assert.deepEqual(out.log, [recent]);
  assert.deepEqual(out.daily['2025-10-01'], { reviews: 2, new: 0, correct: 1, minutes: 0 });
  assert.deepEqual(out.daily['2025-11-01'], daily['2025-11-01']); // 이미 있는 요약은 그대로
});
