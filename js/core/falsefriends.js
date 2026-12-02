// 주의 어휘(뜻이 다른 한자어, PRD F9): 큐레이션 목록 + 사용자 추가·수정. DOM 없음.
// 사용자 항목은 저장소 'userFalseFriends'(h2k.user.falsefriends)에 두고 내보내기·가져오기에 포함된다.
// 같은 단어(w)의 사용자 항목은 큐레이션 항목을 덮어쓴다(수정). 큐레이션 파일은 바꾸지 않는다.

import { newCard } from './srs.js';
import { toHiragana } from './kana.js';

export const FF_TYPES = ['diff', 'broad', 'nuance', 'nokr']; // 뜻이 완전히 다름 · 넓거나 좁음 · 뉘앙스 · 한국어에 없는 조합

/**
 * 큐레이션 + 사용자 항목. 각 항목에 src: 'data'(큐레이션) | 'edited'(큐레이션을 수정) | 'user'(사용자가 추가).
 * 순서: 큐레이션 순서 그대로, 사용자가 추가한 항목은 뒤에.
 */
export function mergeFalseFriends(curated, user = []) {
  const mine = new Map(user.map((f) => [f.w, f]));
  const out = curated.map((f) => (mine.has(f.w) ? { ...f, ...mine.get(f.w), src: 'edited' } : { ...f, src: 'data' }));
  const known = new Set(curated.map((f) => f.w));
  for (const f of user) if (!known.has(f.w)) out.push({ ...f, src: 'user' });
  return out;
}

/** 입력 정리: 앞뒤 공백 제거, 읽기는 히라가나로, 위험도는 1~3 */
export function cleanFalseFriend(input) {
  const s = (v) => String(v ?? '').trim();
  return {
    w: s(input.w),
    r: toHiragana(s(input.r)),
    type: FF_TYPES.includes(input.type) ? input.type : 'diff',
    ja: s(input.ja),
    koFalse: s(input.koFalse),
    risk: Math.min(3, Math.max(1, Number(input.risk) || 1)),
    ex: s(input.ex),
    exKo: s(input.exKo),
  };
}

/** 빠진 필수 칸 이름 목록(w·r·ja·koFalse). 읽기는 가나만 */
export function checkFalseFriend(f) {
  const missing = ['w', 'r', 'ja', 'koFalse'].filter((k) => !f[k]);
  if (f.r && !/^[ぁ-ゖー]+$/.test(f.r)) missing.push('r');
  return [...new Set(missing)];
}

/** 사용자 항목 저장(같은 단어면 바꿔 쓴다). 저장한 항목을 돌려준다 */
export function saveUserFalseFriend(store, input) {
  const f = { ...cleanFalseFriend(input), st: 'user' };
  const list = store.read('userFalseFriends').filter((x) => x.w !== f.w);
  store.write('userFalseFriends', [...list, f]);
  return f;
}

/** 사용자 항목 지우기(수정한 큐레이션 항목은 원래대로 돌아간다) */
export function removeUserFalseFriend(store, w) {
  store.write('userFalseFriends', store.read('userFalseFriends').filter((x) => x.w !== w));
}

/**
 * 목록의 단어를 한꺼번에 뜻 카드(`w:단어:meaning`)로 SRS에 넣는다.
 * { added: 새로 넣은 단어, already: 이미 카드가 있는 단어, missing: 단어 데이터에 없어 문제를 만들 수 없는 단어 }
 */
export function addFalseFriendCards(store, list, words, at) {
  const cards = store.read('cards');
  const out = { added: [], already: [], missing: [] };
  for (const { w } of list) {
    if (!words[w]) out.missing.push(w);
    else if (`w:${w}:meaning` in cards) out.already.push(w);
    else {
      cards[`w:${w}:meaning`] = newCard(at);
      out.added.push(w);
    }
  }
  store.write('cards', cards);
  return out;
}
