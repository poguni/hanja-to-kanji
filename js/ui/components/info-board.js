// 정보판(역 정보): 큰 한자 · 한국 한자음 · 음독 · 훈독 · 규칙 배지 · 출발 단어 · 음부 가족 · TTS — DESIGN 8.1

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { ruleBadge } from './rule-badge.js';
import { ttsButton } from './tts-button.js';
import { tradBadge } from './trad-badge.js';
import { buildHash } from '../router.js';

/**
 * kanji: { char, ko, hun, rep, kun, jlpt, trad(한국 정자체, F13) }
 * rules: [{ rule(rules.json 항목, id가 있으면 규칙 카드로 링크), example: '항 → こう' }]
 * words: [{ w, r, ko }], family: { char, ko, rep } | null
 */
export function infoBoard({ kanji, rules = [], words = [], family = null, onSpeak }) {
  return h('section', { class: 'board', 'aria-label': t('board.kanji') },
    h('div', { class: 'board-top' },
      h('span', { class: 'board-label' }, t('board.kanji')),
      ttsButton({ text: kanji.char, onClick: onSpeak })),
    h('div', { class: 'board-main' },
      ja(kanji.char, { class: 'board-char' }),
      h('div', { class: 'board-read' },
        h('span', { class: 'board-ko' }, `${kanji.hun ?? ''} `, h('b', {}, kanji.ko), tradBadge(kanji.trad)),
        ja(kanji.rep, { class: 'board-rep' }),
        h('span', { class: 'board-sub' },
          kanji.kun ? [`${t('board.kun')} `, ja(kanji.kun)] : null,
          kanji.jlpt ? h('span', { class: 'num' }, ` · N${kanji.jlpt}`) : null))),
    rules.length ? h('ul', { class: 'board-rules' }, rules.map(({ rule, example }) => h('li', {},
      ruleBadge(rule),
      rule.id ? h('a', { class: 'board-rule-link', href: buildHash('rules', [rule.id]) }, mixed(rule.name)) : h('span', {}, mixed(rule.name)),
      h('span', { class: 'board-example' }, example)))) : null,
    words.length ? h('div', { class: 'board-words' },
      h('span', { class: 'board-label' }, t('board.words')),
      h('dl', {}, words.map((w) => [
        h('dt', { lang: 'ja' }, w.w),
        h('dd', { lang: 'ja', class: 'board-word-r' }, w.r),
        h('dd', { class: 'board-word-ko' }, w.ko ?? ''),
      ]))) : null,
    family ? h('p', { class: 'board-family' }, `${t('board.family')} `, ja(family.char, { class: 'board-family-char' }), ` ${family.ko} `, ja(family.rep)) : null);
}
