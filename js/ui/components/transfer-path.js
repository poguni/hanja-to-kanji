// 환승 경로 (PRD F12, 노선도 테마의 촉음화 해설): 두 한자의 기본 음독이 만나 소리가 바뀌는 과정.
// 学 학 がく + 校 교 こう → がっこう · ㄱ 받침 촉음화: がく → がっ. 조건에 맞지만 바뀌지 않으면 예외로 알린다.

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { combinationCases } from '../../core/combine.js';

// 결합 규칙이 바꾸는 조각: 촉음화는 앞 글자, 반탁음화·연탁은 뒤 글자
const PIECE = { cmb_sokuon_k: 0, cmb_sokuon_l: 0, cmb_sokuon_b: 0, cmb_handaku: 1, cmb_rendaku: 1 };

/** 결합 규칙 조건에 해당하지 않는 단어면 null */
export function transferPath({ word, kanji, words, rules }) {
  const w = words[word];
  const cases = Object.entries(combinationCases(word, w, kanji)).filter(([id]) => rules[id]);
  if (!cases.length) return null;
  const stop = ([char, , base]) => h('span', { class: 'transfer-stop' },
    ja(char, { class: 'transfer-char' }), h('span', { class: 'transfer-ko' }, kanji[char]?.ko[0] ?? ''), ja(base));
  const note = ([id, ok]) => {
    const [, kana, base] = w.seg[PIECE[id] ?? 0];
    return h('li', { 'data-rule': id, 'data-ok': String(ok) }, h('b', {}, mixed(rules[id].name)), ': ',
      ok ? mixed(t('sokuon.applied', { from: base, to: kana })) : h('span', { class: 'transfer-exception' }, t('sokuon.notApplied')));
  };
  return h('div', { class: 'transfer', 'data-word': word },
    h('p', { class: 'transfer-route' }, stop(w.seg[0]), h('span', { class: 'transfer-plus', 'aria-hidden': 'true' }, '+'), stop(w.seg[1]),
      h('span', { class: 'transfer-arrow' }, '→'), ja(w.r, { class: 'transfer-result' })),
    h('ul', { class: 'transfer-notes' }, cases.map(note)));
}
