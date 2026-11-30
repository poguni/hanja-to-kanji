// SRS 단계와 간격 (PRD 7.1). 시각은 인자로 받고, 생략하면 clock.now().

import { isoLocal, localDate, now as clockNow } from './clock.js';

const H = 3600e3;
const D = 24 * H;

/** 단계별 다음 복습까지 간격(ms). 0: 같은 세션 안, 8(졸업): null */
export const INTERVALS = [0, 4 * H, D, 3 * D, 7 * D, 14 * D, 30 * D, 90 * D, null];
export const MAX_STAGE = 8;
export const HINT_FACTOR = 1.5;
export const JITTER = 0.1;
export const GUESS_MS = 800;
export const DAY_START_HOUR = 4;

/** 학습일: 새벽 4시 전은 전날로 센다 */
export function studyDay(d) {
  return localDate(new Date(d.getTime() - DAY_START_HOUR * H));
}

export function newCard(now = clockNow()) {
  return { stage: 0, due: isoLocal(now), lapses: 0, added: studyDay(now), last: null };
}

/**
 * 답 하나를 반영한 새 카드 상태.
 * 정답 +1단계 / 힌트 정답은 단계 유지·간격 ×1.5(단계 0은 1로) / 오답은 ≤4 → 1, ≥5 → −2.
 */
export function review(card, { ok, hint = false }, now = clockNow(), rand = Math.random) {
  let stage = card.stage;
  let lapses = card.lapses;
  let factor = 1;
  if (!ok) {
    stage = stage <= 4 ? 1 : stage - 2;
    lapses += 1;
  } else if (hint) {
    stage = Math.max(stage, 1);
    factor = HINT_FACTOR;
  } else {
    stage = Math.min(stage + 1, MAX_STAGE);
  }
  const base = INTERVALS[stage];
  const due = base === null ? null : isoLocal(new Date(now.getTime() + base * factor * (1 + rand() * JITTER)));
  return { ...card, stage, lapses, due, last: isoLocal(now) };
}

export function isDue(card, now = clockNow()) {
  return card.due !== null && Date.parse(card.due) <= now.getTime();
}

/** 응답 기록 한 줄 (PRD 9.2 log). 0.8초 미만은 fast, "모르겠음"은 unk이며 오답 */
export function logEntry({ card, ok, ms, hint = false, rules = [], wrongType = null, unknown = false }, now = clockNow()) {
  return { t: isoLocal(now), card, ok: ok && !unknown, ms, hint, rules, wrongType, fast: ms < GUESS_MS, unk: unknown };
}
