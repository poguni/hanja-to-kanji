// 대응 규칙 카드 (PRD F6): 학습 경로 순서 · 적중률 · 내 정답률 · 집중 퀴즈 문항 고르기. DOM 없음.

import { shuffle } from './random.js';

/** 학습 경로 (PRD 5.6): 입문 → 장음 → 초성 → 모음(참고) → 결합. 각 단계의 규칙 ID 순서 */
export const PATH = [
  { stage: 'intro', rules: ['fin_nm_n', 'fin_k', 'fin_l'] },
  { stage: 'long', rules: ['fin_ng_u', 'fin_b_u', 'fin_none'] },
  { stage: 'initial', rules: ['ini_h_k', 'ini_zero_g', 'ini_zero_zn', 'ini_dt_t', 'ini_jch_s', 'ini_gk_k', 'ini_s_s', 'ini_bp_h', 'ini_m_mb', 'ini_n_nd', 'ini_r_r'] },
  { stage: 'vowel', rules: ['vow_ae_ai', 'vow_eo_yo', 'vow_o_o', 'vow_u_u', 'vow_ui_i', 'vow_oe_ai'] },
  { stage: 'combine', rules: ['cmb_sokuon_k', 'cmb_sokuon_l', 'cmb_sokuon_b', 'cmb_handaku', 'cmb_rendaku'] },
];
export const FOCUS_SIZE = 10;

/** 경로에 없는 규칙(데이터에 새로 생긴 것)은 마지막 단계 뒤에 붙인다 */
export function rulePath(rules) {
  const listed = new Set(PATH.flatMap((s) => s.rules));
  const extra = Object.keys(rules).filter((id) => !listed.has(id));
  return [...PATH.map((s) => ({ ...s, rules: s.rules.filter((id) => id in rules) })), ...(extra.length ? [{ stage: 'other', rules: extra }] : [])];
}

/** 적중률(%) — 버림. 데이터에서 계산된 hit/total을 그대로 쓴다 */
export const hitRate = (rule) => (rule.total ? Math.floor((rule.hit / rule.total) * 100) : 0);

/** 결합 규칙은 한자가 아니라 2자 한자어 단위로 셌다 */
export const isWordRule = (rule) => rule.group === 'cmb';

/** 내 정답률: 응답 기록 중 이 규칙이 붙은 첫 답(재출제 제외) { ok, total } */
export function myAccuracy(log, id) {
  const mine = log.filter((e) => !e.retry && e.rules?.includes(id));
  return { ok: mine.filter((e) => e.ok).length, total: mine.length };
}

/**
 * 집중 퀴즈 문항: 이 규칙대로 읽히는 한자의 음독 카드 10개(`k:한자:on`).
 * 이미 카드가 있는 한자 → 나머지, 각각 빈도순으로 고른 뒤 순서를 섞는다. 결합 규칙은 한자 문항이 없어 빈 목록.
 */
export function focusCards({ id, kanji, cards, rand = Math.random, size = FOCUS_SIZE }) {
  const fits = Object.keys(kanji).filter((c) => kanji[c].rep && kanji[c].rules.includes(id) && kanji[c].ruleOk?.[id]);
  const freq = (a, b) => (kanji[a].freq ?? Infinity) - (kanji[b].freq ?? Infinity) || (a < b ? -1 : 1);
  const has = (c) => `k:${c}:on` in cards;
  const picked = [...fits.filter(has).sort(freq), ...fits.filter((c) => !has(c)).sort(freq)].slice(0, size);
  return shuffle(picked, rand).map((c) => `k:${c}:on`);
}
