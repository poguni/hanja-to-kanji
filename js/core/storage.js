// 학습 기록 저장 (PRD 9장). backend는 localStorage와 같은 모양(getItem·setItem·removeItem).

import { isoLocal, now as clockNow } from './clock.js';
import { studyDay } from './srs.js';

export const APP = 'hanja-to-kanji';
export const SCHEMA = 1;
export const KEYS = {
  version: 'h2k.version',
  settings: 'h2k.settings',
  cards: 'h2k.cards',
  log: 'h2k.log',
  daily: 'h2k.daily',
  session: 'h2k.session',
  userFalseFriends: 'h2k.user.falsefriends',
  placement: 'h2k.placement',
  studyList: 'h2k.studylist', // 탐색에서 '학습 목록에 추가'한 한자(새 한자 선택 1순위)
  backup: 'h2k.backup', // { lastExport }: 7일 백업 알림
  peeks: 'h2k.peeks', // [{ t, c, w? }]: 예문에서 후리가나를 엿본 한자(약점 후보, F14)
};
export const DEFAULT_SETTINGS = {
  theme: 'transit', newPerDay: 4, reviewCap: 30, order: 'family', meaningLang: 'ko', furigana: 'auto', tts: { voice: 'ja-JP', rate: 1.0, autoPlay: false },
};
const EMPTY = { cards: {}, log: [], daily: {}, session: null, userFalseFriends: [], placement: null, studyList: [], backup: {}, peeks: [] };
const LOG_KEEP_MS = 365 * 24 * 3600e3;
const BACKUP_EVERY_MS = 7 * 24 * 3600e3;
// 학습 기록(초기화 대상). 설정은 남긴다
const RECORDS = ['cards', 'log', 'daily', 'session', 'userFalseFriends', 'placement', 'studyList', 'backup', 'peeks'];

export function openStore(backend) {
  if (backend.getItem(KEYS.version) === null) backend.setItem(KEYS.version, String(SCHEMA));
  return {
    read(name) {
      const raw = backend.getItem(KEYS[name]);
      const value = raw === null ? structuredClone(EMPTY[name] ?? null) : JSON.parse(raw);
      return name === 'settings' ? { ...DEFAULT_SETTINGS, ...value, tts: { ...DEFAULT_SETTINGS.tts, ...value?.tts } } : value;
    },
    write(name, value) {
      backend.setItem(KEYS[name], JSON.stringify(value));
    },
    remove(name) {
      backend.removeItem(KEYS[name]);
    },
  };
}

/** 내보내기 JSON (PRD 9.2) */
export function exportData(store, { now = clockNow(), dataVersion }) {
  return {
    app: APP,
    schema: SCHEMA,
    exportedAt: isoLocal(now),
    dataVersion,
    settings: store.read('settings'),
    placement: store.read('placement'),
    cards: store.read('cards'),
    log: store.read('log'),
    daily: store.read('daily'),
    userFalseFriends: store.read('userFalseFriends'),
    studyList: store.read('studyList'),
    peeks: store.read('peeks'),
  };
}

/** 가져오기 전에 보여 줄 요약. 이 앱의 파일이 아니거나 스키마가 다르면 ok: false */
export function previewImport(obj) {
  if (!obj || obj.app !== APP || typeof obj.cards !== 'object') return { ok: false, error: 'notBackup' };
  if (obj.schema !== SCHEMA) return { ok: false, error: 'schema' };
  const days = [...Object.keys(obj.daily ?? {}), ...(obj.log ?? []).map((e) => studyDay(new Date(e.t)))];
  return {
    ok: true,
    cards: Object.keys(obj.cards).length,
    lastStudied: days.sort().at(-1) ?? null,
    exportedAt: obj.exportedAt,
    dataVersion: obj.dataVersion,
  };
}

const lastTime = (card) => (card?.last ? Date.parse(card.last) : -Infinity);

/** 덮어쓰기(replace) 또는 병합(merge: 같은 카드는 더 최근에 학습한 쪽, 설정은 지금 것 유지) */
export function importData(store, obj, mode) {
  store.remove('session'); // 진행 중인 세션은 가져온 카드와 맞지 않을 수 있다
  if (mode === 'replace') {
    for (const name of ['settings', 'placement', 'cards', 'log', 'daily', 'userFalseFriends', 'studyList', 'peeks']) store.write(name, obj[name] ?? EMPTY[name]);
    return;
  }
  const cards = { ...store.read('cards') };
  for (const [id, card] of Object.entries(obj.cards)) {
    if (!(id in cards) || lastTime(card) > lastTime(cards[id])) cards[id] = card;
  }
  store.write('cards', cards);

  const log = new Map(store.read('log').map((e) => [`${e.t}|${e.card}`, e]));
  for (const e of obj.log ?? []) if (!log.has(`${e.t}|${e.card}`)) log.set(`${e.t}|${e.card}`, e);
  store.write('log', [...log.values()].sort((a, b) => Date.parse(a.t) - Date.parse(b.t)));

  // 같은 날 요약이 양쪽에 있으면 학습량이 많은 쪽
  const daily = { ...store.read('daily') };
  const size = (d) => (d ? d.reviews + d.new : -1);
  for (const [day, d] of Object.entries(obj.daily ?? {})) if (size(d) > size(daily[day])) daily[day] = d;
  store.write('daily', daily);

  const mine = store.read('placement');
  if (obj.placement && (!mine || obj.placement.takenAt > mine.takenAt)) store.write('placement', obj.placement);

  const ff = new Map(store.read('userFalseFriends').map((f) => [f.w, f]));
  for (const f of obj.userFalseFriends ?? []) if (!ff.has(f.w)) ff.set(f.w, f);
  store.write('userFalseFriends', [...ff.values()]);
  store.write('studyList', [...new Set([...store.read('studyList'), ...(obj.studyList ?? [])])]);

  const peeks = new Map(store.read('peeks').map((p) => [`${p.t}|${p.c}`, p]));
  for (const p of obj.peeks ?? []) if (!peeks.has(`${p.t}|${p.c}`)) peeks.set(`${p.t}|${p.c}`, p);
  store.write('peeks', [...peeks.values()].sort((a, b) => Date.parse(a.t) - Date.parse(b.t)));
}

/** 학습 목록에 추가: 아직 카드가 없고 목록에도 없는 한자만 넣고, 넣은 한자를 돌려준다 */
export function addToStudyList(store, chars) {
  const cards = Object.keys(store.read('cards'));
  const list = store.read('studyList');
  const fresh = [...new Set(chars)].filter((c) => !list.includes(c) && !cards.some((id) => id.startsWith(`k:${c}:`)));
  store.write('studyList', [...list, ...fresh]);
  return fresh;
}

/** 학습 기록 초기화: 카드·기록·통계·세션 등을 지우고 설정만 남긴다 */
export function resetRecords(store) {
  for (const name of RECORDS) store.remove(name);
}

/**
 * 백업 알림(PRD F18): 마지막 내보내기(없으면 첫 학습일)부터 7일이 지났으면 true.
 * 아직 학습한 적이 없으면 알리지 않는다.
 */
export function backupDue(store, now = clockNow()) {
  const since = store.read('backup').lastExport ?? Object.keys(store.read('daily')).sort()[0]?.concat('T00:00:00');
  return Boolean(since) && now.getTime() - Date.parse(since) >= BACKUP_EVERY_MS;
}

/** 1년 지난 응답 기록을 지우고, 그날 요약이 없으면 기록으로 만든다 */
export function compactLog(log, daily, now = clockNow()) {
  const cutoff = now.getTime() - LOG_KEEP_MS;
  const keep = [];
  const made = {};
  for (const e of log) {
    if (Date.parse(e.t) >= cutoff) {
      keep.push(e);
      continue;
    }
    const day = studyDay(new Date(e.t));
    if (day in daily) continue;
    made[day] ??= { reviews: 0, new: 0, correct: 0, minutes: 0 };
    made[day].reviews += 1;
    if (e.ok) made[day].correct += 1;
  }
  return { log: keep, daily: { ...daily, ...made } };
}
