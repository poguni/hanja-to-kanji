// 퀴즈 보기 4개: role="radiogroup", 번호 원(1~4) + 읽기, 답한 뒤 오답 유형 꼬리표 — DESIGN 8.1, PRD F7

import { h, ja } from '../dom.js';
import { t } from '../i18n.js';

/**
 * choices: distractors.js의 [{ kana, wrongType }] (뜻 문제는 { text, wrongType })
 * answer: 정답 위치, picked: 고른 위치(아직 안 골랐으면 null)
 */
export function quizChoices({ choices, answer, picked = null, onPick }) {
  const answered = picked !== null;
  return h('div', { role: 'radiogroup', class: 'quiz-choices', 'aria-label': t('quiz.label') },
    choices.map((c, i) => {
      let state = null;
      if (answered && i === answer) state = 'correct';
      else if (answered && i === picked) state = 'wrong';
      const label = c.kana !== undefined ? ja(c.kana, { class: 'choice-text' }) : h('span', { class: 'choice-text' }, c.text);
      let tag = null;
      if (answered && i === answer) tag = h('span', { class: 'choice-tag' }, t('quiz.correct'));
      else if (answered && c.wrongType) tag = h('span', { class: 'choice-tag' }, t(`wrong.${c.wrongType}`));
      return h('button', {
        type: 'button',
        role: 'radio',
        class: 'choice',
        'aria-checked': String(i === picked),
        'data-state': state,
        disabled: answered,
        onclick: () => onPick?.(i),
      }, h('span', { class: 'choice-num num', 'aria-hidden': 'true' }, String(i + 1)), label, tag);
    }));
}
