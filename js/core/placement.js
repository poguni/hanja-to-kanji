// 수준 진단 테스트 (PRD F2): N5부터 급수마다 한자 15개를 뽑아 묻고, 정답률로 다음 행동을 정한다.
//   ≥90%: 그 급수 전체를 '이미 앎' → 다음 급수
//   50~90%: 맞힌 한자만 '이미 앎', 같은 급수에서 15개 더(2회차) → 다음 급수
//   <50%: 맞힌 한자만 '이미 앎' → 끝
// 상태는 순수 객체이고, answer()가 새 상태를 돌려준다. 최대 문항 수는 5급수 × 30 = 150.

import { isoLocal, now as clockNow } from './clock.js';
import { studyDay } from './srs.js';
import { shuffle } from './random.js';

export const LEVELS = [5, 4, 3, 2, 1];
export const BATCH = 15;
export const KNOW_ALL = 0.9;
export const GO_ON = 0.5;
export const MEANING_EVERY = 5; // 5문항마다 1문항은 뜻 문제
export const KNOWN_STAGE = 5;
const D = 24 * 3600e3;
const CHECK_AFTER_DAYS = 7; // '이미 앎' 한자의 첫 확인 문제는 일주일 뒤부터
const CHECKS_PER_DAY = 10; // 확인 문제가 하루에 몰리지 않게 이 수만큼씩 나눠 둔다

/** 급수의 출제 후보: 대표 음독이 있는 한자 */
export const levelPool = (kanji, jlpt) => Object.keys(kanji).filter((c) => kanji[c].jlpt === jlpt && kanji[c].rep);

function batchOf(kanji, li, asked, rand) {
  const used = new Set(asked);
  return shuffle(levelPool(kanji, LEVELS[li]).filter((c) => !used.has(c)), rand).slice(0, BATCH);
}

export function startPlacement(kanji, rand = Math.random) {
  return { li: 0, round: 1, batch: batchOf(kanji, 0, [], rand), pos: 0, answers: [], knownAll: [], done: false };
}

/** 지금 물을 문제 { char, jlpt, kind: 'on'|'meaning', n(급수 안 번호, 1부터), total }. 끝났으면 null */
export function currentQuestion(state) {
  if (state.done) return null;
  const char = state.batch[state.pos];
  const n = (state.round - 1) * BATCH + state.pos + 1;
  return { char, jlpt: LEVELS[state.li], kind: (state.pos + 1) % MEANING_EVERY === 0 ? 'meaning' : 'on', n, round: state.round };
}

const levelAnswers = (state, jlpt) => state.answers.filter((a) => a.jlpt === jlpt);
const accuracy = (list) => (list.length ? list.filter((a) => a.ok).length / list.length : 0);

/** 답 하나(ok: 맞힘, "모르겠음"은 false)를 반영한 새 상태 */
export function answer(state, ok, kanji, rand = Math.random) {
  const q = currentQuestion(state);
  const next = { ...state, answers: [...state.answers, { char: q.char, jlpt: q.jlpt, ok }], pos: state.pos + 1 };
  if (next.pos < next.batch.length) return next;

  const acc = accuracy(levelAnswers(next, q.jlpt));
  const asked = levelAnswers(next, q.jlpt).map((a) => a.char);
  if (next.round === 1 && acc >= GO_ON && acc < KNOW_ALL) {
    const more = batchOf(kanji, next.li, asked, rand);
    if (more.length) return { ...next, round: 2, batch: more, pos: 0 };
  }
  if (next.round === 1 && acc >= KNOW_ALL) next.knownAll = [...next.knownAll, q.jlpt];
  if (acc < GO_ON || next.li === LEVELS.length - 1) return { ...next, done: true };
  const li = next.li + 1;
  return { ...next, li, round: 1, batch: batchOf(kanji, li, [], rand), pos: 0 };
}

/** 결과: 급수별 정답률 { N5: 0.93, … }(푼 급수만)과 '이미 앎' 한자 목록 */
export function placementResult(state, kanji) {
  const levels = {};
  for (const jlpt of LEVELS) {
    const list = levelAnswers(state, jlpt);
    if (list.length) levels[`N${jlpt}`] = Math.round(accuracy(list) * 100) / 100;
  }
  const known = new Set(state.answers.filter((a) => a.ok).map((a) => a.char));
  for (const jlpt of state.knownAll) for (const c of levelPool(kanji, jlpt)) known.add(c);
  return { levels, known: [...known] };
}

/**
 * '이미 앎' 한자를 SRS 단계 5 카드로 넣는다. 이미 단계 5 이상인 카드는 그대로 둔다.
 * 확인 문제가 한꺼번에 몰리지 않게 기한을 7일 뒤부터 하루 10개 꼴로 흩어 둔다.
 */
export function applyPlacement(cards, known, at = clockNow(), rand = Math.random) {
  const out = { ...cards };
  const todo = shuffle(known.filter((c) => !(out[`k:${c}:on`]?.stage >= KNOWN_STAGE)), rand);
  const spanDays = Math.max(21, Math.ceil(todo.length / CHECKS_PER_DAY));
  todo.forEach((c, i) => {
    const id = `k:${c}:on`;
    const due = new Date(at.getTime() + (CHECK_AFTER_DAYS + (i / todo.length) * spanDays) * D);
    out[id] = { stage: KNOWN_STAGE, due: isoLocal(due), lapses: out[id]?.lapses ?? 0, added: out[id]?.added ?? studyDay(at), last: isoLocal(at) };
  });
  return out;
}
