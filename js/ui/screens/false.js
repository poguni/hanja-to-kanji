// 주의 어휘 (PRD F9): 한국어 한자어와 같은 한자를 쓰지만 뜻·쓰임이 다른 일본어.
// 분류 탭 · 항목(일본어·읽기·실제 뜻·착각하기 쉬운 뜻·예문·발음·위험도) · 사용자 추가·수정 · 한꺼번에 학습에 넣기.
// 착각 문장 퀴즈(F16)는 #/false/quiz.

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { now } from '../../core/clock.js';
import {
  addFalseFriendCards, checkFalseFriend, cleanFalseFriend, FF_TYPES, mergeFalseFriends, QUIZ_SIZE, removeUserFalseFriend, saveUserFalseFriend, sentenceQuiz,
} from '../../core/falsefriends.js';
import { primaryButton, secondaryButton } from '../components/button.js';
import { quizChoices } from '../components/quiz-choices.js';
import { ttsButton } from '../components/tts-button.js';
import { loadData } from '../data.js';
import { screenHead } from './shell.js';

const TABS = ['all', ...FF_TYPES];

export function falseScreen(ctx) {
  const quiz = ctx.route?.params[0] === 'quiz';
  const root = h('div', { class: quiz ? 'screen false-quiz' : 'screen false-words' },
    screenHead({ title: quiz ? t('false.quizTitle') : t('nav.false') }),
    h('div', { class: 'screen-body' }, h('p', { class: 'muted', role: 'status' }, t('app.loading'))));
  Promise.all([loadData('falsefriends'), loadData('words')]).then(
    ([{ f: curated }, { w: words }]) => (quiz ? drawQuiz(root, curated, ctx) : draw(root, { curated, words }, ctx)),
    () => root.lastChild.replaceChildren(h('p', { role: 'alert' }, t('app.loadError'))));
  return root;
}

function draw(root, { curated, words }, { storage, tts }) {
  const TYPE = { all: t('false.all'), diff: t('false.typeDiff'), broad: t('false.typeBroad'), nuance: t('false.typeNuance'), nokr: t('false.typeNokr') };
  const ABOUT = { diff: t('false.aboutDiff'), broad: t('false.aboutBroad'), nuance: t('false.aboutNuance'), nokr: t('false.aboutNokr') };
  const FIELD = { w: t('false.fieldW'), r: t('false.fieldR'), ja: t('false.fieldJa'), koFalse: t('false.fieldKoFalse') };
  let tab = 'all';
  let editing = null; // null | 'new' | 단어
  let note = '';

  const list = () => mergeFalseFriends(curated, storage.read('userFalseFriends'));
  const shown = () => list().filter((f) => tab === 'all' || f.type === tab)
    .map((f, i) => [f, i]).sort(([a, i], [b, j]) => b.risk - a.risk || i - j).map(([f]) => f);
  const say = (text) => tts?.speak(text);

  function paint() {
    const all = list();
    const items = shown();
    const cards = storage.read('cards');
    const head = screenHead({ title: t('nav.false'), lead: t('false.lead', { n: all.length }) });

    const tabs = h('div', { class: 'view-toggle false-tabs', role: 'tablist', 'aria-label': t('false.tabsLabel') },
      TABS.map((x) => h('button', {
        type: 'button', role: 'tab', class: 'view-toggle-tab', 'aria-selected': String(tab === x),
        onclick: () => { tab = x; note = ''; paint(); },
      }, `${TYPE[x]} ${x === 'all' ? all.length : all.filter((f) => f.type === x).length}`)));
    const tools = h('section', { class: 'card false-tools' },
      tabs,
      h('div', { class: 'settings-actions' },
        primaryButton({ label: t('false.addAll', { n: items.length }), arrow: false, onClick: addAll }),
        secondaryButton({ label: t('false.new'), onClick: () => { editing = 'new'; note = ''; paint(); } })),
      h('p', { class: 'false-message', role: 'status' }, note));

    const item = (f) => {
      const studying = `w:${f.w}:meaning` in cards || `w:${f.w}:read` in cards;
      return h('li', { class: 'card false-item', 'data-w': f.w, 'data-src': f.src },
        h('div', { class: 'false-head' },
          ja(f.w, { class: 'false-word' }), ja(f.r, { class: 'false-read' }),
          ttsButton({ text: f.w, onClick: () => say(f.r) }),
          h('span', { class: 'false-risk', 'aria-label': t('false.risk', { n: f.risk }), title: t('false.risk', { n: f.risk }) },
            '★'.repeat(f.risk), h('span', { class: 'false-risk-off', 'aria-hidden': 'true' }, '★'.repeat(3 - f.risk)))),
        h('div', { class: 'false-tags' },
          h('span', { class: 'rule-tag' }, TYPE[f.type]),
          f.src === 'user' ? h('span', { class: 'rule-tag' }, t('false.srcUser')) : null,
          f.src === 'edited' ? h('span', { class: 'rule-tag' }, t('false.srcEdited')) : null,
          f.src === 'data' && f.st !== 'ok' ? h('span', { class: 'rule-tag false-draft' }, t('false.draft')) : null,
          studying ? h('span', { class: 'rule-tag' }, t('state.learning')) : null),
        h('dl', { class: 'false-meanings' },
          h('dt', {}, t('false.fieldJa')), h('dd', {}, mixed(f.ja)),
          h('dt', {}, t('false.fieldKoFalse')), h('dd', { class: 'false-ko' }, mixed(f.koFalse))),
        f.ex ? h('p', { class: 'false-ex' }, ja(f.ex, { class: 'false-ex-ja' }), ttsButton({ text: f.ex, onClick: () => say(f.ex) }),
          f.exKo ? h('span', { class: 'false-ex-ko muted' }, f.exKo) : null) : null,
        h('div', { class: 'false-actions' },
          h('button', { type: 'button', class: 'btn-link', onclick: () => { editing = f.w; note = ''; paint(); } }, t('false.edit')),
          f.src !== 'data' ? h('button', {
            type: 'button', class: 'btn-link',
            onclick: () => { removeUserFalseFriend(storage, f.w); note = t(f.src === 'user' ? 'false.removed' : 'false.restored'); paint(); },
          }, t(f.src === 'user' ? 'false.remove' : 'false.restore')) : null),
        editing === f.w ? form(f) : null);
    };

    const sentences = all.reduce((n, f) => n + (f.q?.length ?? 0), 0);
    const quizCard = h('section', { class: 'card false-quiz-card' },
      h('h2', { class: 'card-title' }, t('false.quizTitle')),
      h('p', {}, t('false.quizIntro', { n: sentences, size: Math.min(QUIZ_SIZE, sentences) })),
      h('a', { class: 'btn btn-primary', href: buildHash('false', ['quiz']) }, t('false.quizStart')));
    const about = h('section', { class: 'card' },
      h('h2', { class: 'card-title' }, t('false.aboutTitle')),
      h('dl', { class: 'false-types' }, FF_TYPES.map((x) => [h('dt', {}, TYPE[x]), h('dd', { class: 'muted' }, mixed(ABOUT[x]))])),
      h('p', { class: 'muted' }, t('false.aboutRisk')),
      h('p', { class: 'muted' }, t('false.aboutDraft')));

    root.replaceChildren(head, h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, tools, editing === 'new' ? h('section', { class: 'card' }, form(null)) : null,
        items.length ? h('ul', { class: 'false-list' }, items.map(item)) : h('p', { class: 'muted' }, t('false.empty'))),
      h('div', { class: 'col-side' }, sentences ? quizCard : null, about)));
  }

  /** 추가·수정 칸. f가 있으면 그 항목을 고친다(단어는 바꾸지 않음) */
  function form(f) {
    const v = f ?? { w: '', r: '', type: tab === 'all' ? 'diff' : tab, ja: '', koFalse: '', risk: 2, ex: '', exKo: '' };
    const msg = h('p', { class: 'false-form-error', role: 'alert' });
    const input = (name, label, attrs = {}) => h('label', { class: 'field' },
      h('span', { class: 'field-label' }, label),
      h('input', { class: 'field-input', name, value: v[name] ?? '', autocomplete: 'off', ...attrs }));
    const el = h('form', {
      class: 'false-form',
      onsubmit: (e) => {
        e.preventDefault();
        const data = Object.fromEntries(new FormData(el));
        if (f) data.w = f.w;
        const clean = cleanFalseFriend(data);
        const missing = checkFalseFriend(clean);
        if (missing.length) {
          msg.textContent = t('false.missing', { fields: missing.map((k) => FIELD[k]).join(', ') });
          return;
        }
        saveUserFalseFriend(storage, clean);
        editing = null;
        note = t('false.saved');
        paint();
      },
    },
    h('h3', { class: 'false-form-title' }, f ? t('false.editTitle') : t('false.newTitle')),
    input('w', t('false.fieldW'), { lang: 'ja', required: true, readonly: f ? true : null }),
    input('r', t('false.fieldR'), { lang: 'ja', required: true }),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('false.fieldType')),
      h('select', { class: 'field-input', name: 'type' }, FF_TYPES.map((x) => h('option', { value: x, selected: v.type === x }, TYPE[x])))),
    input('ja', t('false.fieldJa'), { required: true }),
    input('koFalse', t('false.fieldKoFalse'), { required: true }),
    h('label', { class: 'field' }, h('span', { class: 'field-label' }, t('false.fieldRisk')),
      h('select', { class: 'field-input', name: 'risk' }, [1, 2, 3].map((n) => h('option', { value: String(n), selected: Number(v.risk) === n }, t('false.risk', { n }))))),
    input('ex', t('false.fieldEx'), { lang: 'ja' }),
    input('exKo', t('false.fieldExKo')),
    msg,
    h('div', { class: 'settings-actions' },
      h('button', { type: 'submit', class: 'btn btn-primary' }, t('false.save')),
      secondaryButton({ label: t('false.cancel'), onClick: () => { editing = null; paint(); } })));
    return el;
  }

  function addAll() {
    const r = addFalseFriendCards(storage, shown(), words, now());
    note = [
      r.added.length ? t('false.added', { n: r.added.length }) : t('false.addedNone'),
      r.missing.length ? t('false.missingWords', { n: r.missing.length }) : '',
    ].filter(Boolean).join(' ');
    paint();
  }

  paint();
}

/**
 * 착각 문장 퀴즈 (PRD F16, #/false/quiz): 주의 어휘가 들어간 일본어 문장을 바르게 옮긴 것을 고른다.
 * 보기에는 한국어 한자어 뜻으로 직역한 번역이 반드시 하나 있고, 답한 뒤 직역 뜻과 실제 뜻을 나란히 보여 준다.
 * 키보드: 보기 1~4, Enter는 포커스를 받은 '다음' 버튼. 학습 기록(SRS·연속 학습일)에는 넣지 않는 연습이다.
 */
function drawQuiz(root, curated, { storage, tts }) {
  let items = [];
  let pos = 0;
  let score = 0;
  let onDigit = null;
  const onKey = (e) => {
    if (!root.isConnected) {
      document.removeEventListener('keydown', onKey);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea')) return;
    if (onDigit && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      onDigit(Number(e.key) - 1);
    }
  };
  document.addEventListener('keydown', onKey);

  const head = screenHead({ title: t('false.quizTitle'), lead: t('false.quizLead') });
  const back = h('a', { class: 'ffq-back', href: buildHash('false') }, t('false.quizBack'));
  const paint = (...children) => {
    onDigit = null;
    root.replaceChildren(head, h('div', { class: 'screen-body' }, h('div', { class: 'col-main ffq' }, children.filter(Boolean), back)));
  };
  const focusNext = () => root.querySelector('.ffq .btn-primary')?.focus({ preventScroll: true });

  /** 문장 속 그 단어를 굵게 */
  const sentence = (q) => ja(q.sentence.split(q.w).flatMap((part, i) => (i ? [h('b', { class: 'ffq-word' }, q.w), part] : [part])), { class: 'ffq-sentence' });

  function board(q) {
    return h('section', { class: 'quiz-board ffq-board', 'data-w': q.w },
      h('div', { class: 'quiz-board-head' },
        h('span', { class: 'quiz-kind' }, t('false.quizPrompt')),
        h('span', { class: 'session-count num' }, t('false.quizCount', { i: pos + 1, n: items.length }))),
      h('div', { class: 'ffq-body' }, sentence(q), ttsButton({ text: q.sentence, onClick: () => tts?.speak(q.sentence) })));
  }

  function question() {
    const q = items[pos];
    paint(board(q), quizChoices({ choices: q.choices, answer: q.answer, onPick: answer }));
    onDigit = (i) => { if (i < q.choices.length) answer(i); };
  }

  function answer(picked) {
    const q = items[pos];
    const ok = picked === q.answer;
    if (ok) score += 1;
    const last = pos === items.length - 1;
    paint(board(q),
      quizChoices({ choices: q.choices, answer: q.answer, picked }),
      h('section', { class: 'quiz-explain ffq-explain', 'aria-live': 'polite', 'data-ok': ok ? '' : null },
        h('h2', { class: 'quiz-explain-title' }, ok ? t('false.quizRight') : t('false.quizWrong')),
        h('p', { class: 'ffq-head' }, ja(q.w, { class: 'explain-word' }), ' ', ja(q.r, { class: 'muted' })),
        h('dl', { class: 'false-meanings' },
          h('dt', {}, t('false.fieldJa')), h('dd', {}, mixed(q.ja)),
          h('dt', {}, t('false.fieldKoFalse')), h('dd', { class: 'false-ko' }, mixed(q.koFalse))),
        q.choices[picked]?.wrongType === 'falsefriend' ? h('p', { class: 'explain-warn' }, t('false.quizFell')) : null),
      h('div', { class: 'session-actions' }, primaryButton({
        label: last ? t('false.quizFinish') : t('quiz.next'),
        onClick: () => { pos += 1; if (last) result(); else question(); },
      })));
    focusNext();
  }

  function result() {
    paint(h('section', { class: 'card ffq-result' },
      h('p', { class: 'ffq-score' }, t('false.quizResult', { n: items.length, ok: score }))),
    h('div', { class: 'session-actions' }, primaryButton({ label: t('false.quizAgain'), arrow: false, onClick: start })));
    focusNext();
  }

  function start() {
    items = sentenceQuiz(mergeFalseFriends(curated, storage.read('userFalseFriends')));
    pos = 0;
    score = 0;
    if (items.length) question();
    else paint(h('section', { class: 'card' }, h('p', { class: 'muted' }, t('false.quizNone'))));
  }

  start();
}
