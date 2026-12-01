// 수준 진단 (PRD F2): 안내 → N5부터 급수별 문제 → 결과(급수별 정답률·이미 아는 한자 수) → 오늘 화면.
// 진단 중에는 정답을 알려 주지 않고 바로 다음 문제로 넘어간다(시험이므로 빨리). 끝나야 저장한다.

import { h, ja } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { icon } from '../icons.js';
import { now } from '../../core/clock.js';
import { studyDay } from '../../core/srs.js';
import { buildQuestion, createQuizData, seedOf } from '../../core/questions.js';
import { answer, applyPlacement, BATCH, currentQuestion, LEVELS, levelPool, placementResult, startPlacement } from '../../core/placement.js';
import { primaryButton, secondaryButton } from '../components/button.js';
import { quizChoices } from '../components/quiz-choices.js';
import { loadCore } from '../data.js';

const pageTitle = () => h('h1', { class: 'visually-hidden' }, t('placement.title'));
const goToday = () => { location.hash = buildHash('today'); };

/** 진단을 건너뛰었다고 적어 두면 오늘 화면에서 다시 권하지 않는다 */
export function skipPlacement(storage, at = now()) {
  storage.write('placement', { takenAt: studyDay(at), skipped: true, levels: {} });
}

export function placementScreen({ storage }) {
  const root = h('div', { class: 'screen session placement' }, pageTitle(), h('p', { class: 'muted', role: 'status' }, t('app.loading')));
  loadCore().then(
    (data) => run(root, data, storage),
    () => root.replaceChildren(pageTitle(), h('p', { role: 'alert' }, t('app.loadError'))));
  return root;
}

function run(root, { kanji, rules }, storage) {
  const qd = createQuizData({ kanji, rules, words: {}, meaningLang: storage.read('settings').meaningLang });
  const runId = Date.now(); // 문제마다 보기 순서를 고정하는 씨앗
  let state = null;
  let onDigit = null;

  const onKey = (e) => {
    if (!root.isConnected) {
      document.removeEventListener('keydown', onKey);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (onDigit && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      onDigit(Number(e.key) - 1);
    }
  };
  document.addEventListener('keydown', onKey);

  const paint = (...children) => {
    onDigit = null;
    root.replaceChildren(pageTitle(), ...children.filter(Boolean));
  };
  const focusMain = () => root.querySelector('.btn-primary')?.focus({ preventScroll: true });

  function intro() {
    paint(
      h('section', { class: 'card placement-intro' },
        h('h2', { class: 'card-title' }, t('placement.title')),
        h('p', {}, t('placement.lead')),
        h('p', { class: 'muted' }, t('placement.how'))),
      h('div', { class: 'session-actions placement-actions' },
        primaryButton({ label: t('placement.start'), onClick: () => { state = startPlacement(kanji); quiz(); } }),
        secondaryButton({ label: t('placement.skip'), onClick: () => { skipPlacement(storage); goToday(); } })));
    focusMain();
  }

  function quiz() {
    const cur = currentQuestion(state);
    const q = buildQuestion(`k:${cur.char}:${cur.kind}`, qd, seedOf(`${runId}|${cur.char}`));
    const total = BATCH * cur.round;
    const pick = (i) => {
      state = answer(state, i !== null && i === q.answer, kanji);
      if (state.done) result();
      else quiz();
    };
    paint(
      h('div', { class: 'session-top' },
        h('a', { class: 'icon-btn session-close', href: buildHash('today'), 'aria-label': t('placement.close'), html: icon('close', 22) }),
        h('div', {
          class: 'session-bar', role: 'progressbar', 'aria-label': t('placement.progress', { level: `N${cur.jlpt}`, n: cur.n, total }),
          'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(cur.n), style: `--done:${(cur.n - 1) / total}`,
        }),
        h('span', { class: 'session-count num' }, `N${cur.jlpt} · ${t('quiz.count', { n: cur.n, total })}`)),
      h('section', { class: 'quiz-board', 'data-card': q.card },
        h('div', { class: 'quiz-board-head' },
          h('span', {}, t(q.mode === 'reading' ? 'quiz.askReading' : 'quiz.askMeaning')),
          h('span', { class: 'quiz-kind' }, t('placement.kind', { level: `N${cur.jlpt}` }))),
        h('div', { class: 'quiz-board-body' }, h('div', { class: 'quiz-seg' }, ja(cur.char, { class: 'quiz-char' })))),
      quizChoices({ choices: q.choices, answer: q.answer, onPick: pick }),
      h('div', { class: 'session-tools' }, secondaryButton({ label: t('quiz.unknown'), onClick: () => pick(null) })));
    onDigit = (i) => { if (i < q.choices.length) pick(i); };
  }

  function result() {
    const at = now();
    const { levels, known } = placementResult(state, kanji);
    const before = storage.read('cards');
    storage.write('cards', applyPlacement(before, known, at));
    storage.write('placement', { takenAt: studyDay(at), levels });
    const session = storage.read('session');
    if (session && session.pos === 0) storage.remove('session'); // 시작 전 세션은 진단 결과로 다시 짠다

    const knownSet = new Set(known);
    const rows = LEVELS.map((jlpt) => {
      const pool = levelPool(kanji, jlpt);
      const acc = levels[`N${jlpt}`];
      const have = pool.filter((c) => knownSet.has(c)).length;
      return h('li', { class: 'placement-row' },
        h('span', { class: 'placement-level num' }, `N${jlpt}`),
        h('span', { class: 'placement-bar', style: `--done:${have / pool.length}`, 'aria-hidden': 'true' }),
        h('span', { class: 'placement-known' }, t('placement.known', { n: have, total: pool.length })),
        h('span', { class: 'placement-acc muted' }, acc === undefined ? t('placement.notTested') : t('placement.acc', { pct: Math.round(acc * 100) })));
    });
    paint(
      h('section', { class: 'card placement-result' },
        h('h2', { class: 'card-title' }, t('placement.resultTitle')),
        h('p', {}, t('placement.resultLead', { n: known.length, q: state.answers.length })),
        h('ul', { class: 'placement-rows' }, rows),
        h('p', { class: 'muted' }, t('placement.resultNote'))),
      h('div', { class: 'session-actions' }, primaryButton({ label: t('placement.home'), onClick: goToday })));
    focusMain();
  }

  intro();
}
