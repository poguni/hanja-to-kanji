// 학습 세션 (PRD F1·F3·F7): 복습 → 새 한자 → 마무리 요약.
// 새 한자 흐름: 한자·한국 한자음·규칙 → 읽기 추측 → 정답·음독·훈독·뜻·음부 가족·추천 단어 추가.
// 응답마다 카드·기록·일별 요약·세션 상태를 바로 저장해, 앱을 닫았다 열어도 같은 문제부터 이어 한다.
// 규칙 집중 퀴즈(#/session?focus=규칙ID, PRD F6)는 연습이다: 응답 기록만 남기고 카드(SRS)·일별 요약·오늘 세션은 건드리지 않는다.

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { icon } from '../icons.js';
import { now } from '../../core/clock.js';
import { logEntry, newCard, review, studyDay } from '../../core/srs.js';
import { canResume, currentItem, recordAnswer, startSession } from '../../core/session.js';
import { focusCards, isWordRule } from '../../core/rules.js';
import { combineFocusCards, combineIndex } from '../../core/combine.js';
import { weakWeights } from '../../core/weakness.js';
import { MASTERED_STAGE } from '../../core/mastery.js';
import { streakOf } from '../../core/streak.js';
import { buildQuestion, canReadQuiz, createQuizData, explainReading, kanjiMeaning, parseCardId, seedOf, wordMeaning } from '../../core/questions.js';
import { recommendWords } from '../../core/recommend.js';
import { knownSibling } from '../../core/family.js';
import { mergeFalseFriends } from '../../core/falsefriends.js';
import { primaryButton, secondaryButton } from '../components/button.js';
import { quizChoices } from '../components/quiz-choices.js';
import { ruleBadge } from '../components/rule-badge.js';
import { infoBoard } from '../components/info-board.js';
import { transferPath } from '../components/transfer-path.js';
import { exampleSentences } from '../components/example-sentences.js';
import { ttsButton } from '../components/tts-button.js';
import { speechText } from '../../tts.js';
import { loadCore, loadData } from '../data.js';
import { todayPlan } from './today.js';

const KIND_LABEL = { review: 'quiz.kindReview', new: 'quiz.kindNew', word: 'quiz.kindWord', focus: 'quiz.kindFocus' };
const RECOMMEND = 2; // 새 한자 하나에 넣는 추천 단어 수 (PRD F8: 1~2개)

const badges = (rules) => h('span', { class: 'quiz-badges' }, rules.map((r) => ruleBadge(r)));
const pageTitle = () => h('h1', { class: 'visually-hidden' }, t('today.title'));

export function sessionScreen({ route, storage, tts }) {
  const root = h('div', { class: 'screen session' }, pageTitle(), h('p', { class: 'muted', role: 'status' }, t('app.loading')));
  Promise.all([loadCore(), loadData('words'), loadData('families'), loadData('falsefriends')]).then(
    ([core, { w: words }, { f: families }, { f: curated }]) => run(root, {
      ...core, words, families, falseFriends: mergeFalseFriends(curated, storage.read('userFalseFriends')),
    }, storage, tts, route?.query?.focus),
    () => root.replaceChildren(pageTitle(), h('p', { role: 'alert' }, t('app.loadError'))));
  return root;
}

function run(root, data, storage, tts, focusId) {
  const { kanji, rules, words, families } = data;
  const falseSet = new Set(data.falseFriends.map((f) => f.w)); // ⚠ 주의 어휘 단어

  /** 같은 소리 가족 힌트(PRD F5): 그 한자 가족 중 이미 아는 한자가 있으면 "아는 한자 工(こう)" */
  function familyHints(chars) {
    const known = new Set(Object.keys(storage.read('cards')).filter((id) => id.startsWith('k:')).map((id) => parseCardId(id).key));
    return [...new Set(chars)].filter((c) => kanji[c]).map((c) => [c, knownSibling(c, { kanji, families, known })]).filter(([, s]) => s)
      .map(([c, s]) => h('p', { class: 'family-hint', 'data-c': c },
        ja(c, { class: 'family-hint-char' }), h('span', {}, mixed(t('family.hint', { char: s, rep: kanji[s].rep })))));
  }
  const { meaningLang } = storage.read('settings');
  const qd = createQuizData({ ...data, meaningLang, weak: weakWeights(storage.read('log')) });
  const rulesOf = (ids) => ids.map((id) => ({ id, ...rules[id] }));
  const say = (text) => tts?.speak(speechText(text, { kanji, words }));

  const focus = focusId && rules[focusId] ? focusId : null;
  const keep = (s) => { if (!focus) storage.write('session', s); }; // 집중 퀴즈는 저장하지 않는다
  const exitHash = focus ? buildHash('rules', [focus]) : buildHash('today');

  // 집중 운행 문항: 한자 규칙은 그 규칙의 한자, 결합 규칙(F12)은 조건에 맞는 2자 한자어 읽기
  const focusItems = () => (isWordRule(rules[focus])
    ? combineFocusCards({ id: focus, index: combineIndex(words, kanji), cards: storage.read('cards'), canQuiz: (w) => canReadQuiz(words[w]) })
    : focusCards({ id: focus, kanji, cards: storage.read('cards') }));
  let state = focus
    ? { day: studyDay(now()), pos: 0, focus, items: focusItems().map((card) => ({ card, kind: 'focus', retry: false })) }
    : storage.read('session');
  if (!focus && !canResume(state)) {
    state = startSession(todayPlan(data, storage).plan);
    keep(state);
  }

  // 키보드: 보기 1~4, 답한 뒤 Space는 발음 듣기. Enter는 포커스를 받은 주 버튼이 처리한다.
  let onDigit = null;
  let onSpace = null;
  const onKey = (e) => {
    if (!root.isConnected) {
      document.removeEventListener('keydown', onKey);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, textarea')) return;
    if (onDigit && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      onDigit(Number(e.key) - 1);
    } else if (onSpace && e.key === ' ') {
      e.preventDefault(); // 포커스된 '다음' 버튼이 눌리지 않게
      onSpace();
    }
  };
  document.addEventListener('keydown', onKey);

  const paint = (...children) => {
    onDigit = null;
    onSpace = null;
    root.replaceChildren(pageTitle(), ...children.filter(Boolean));
  };
  const focusMain = () => root.querySelector('.btn-primary')?.focus({ preventScroll: true });

  /** answered: 방금 답한 문제를 보는 중(세션 위치는 이미 다음 문제) */
  function topBar(answered = false) {
    const n = Math.min(answered ? state.pos : state.pos + 1, state.items.length);
    const total = state.items.length;
    return h('div', { class: 'session-top' },
      h('a', { class: 'icon-btn session-close', href: exitHash, 'aria-label': t('quiz.close'), html: icon('close', 22) }),
      h('div', {
        class: 'session-bar', role: 'progressbar', 'aria-label': t('quiz.progress', { n, total }),
        'aria-valuemin': '0', 'aria-valuemax': String(total), 'aria-valuenow': String(n), style: `--done:${state.pos / Math.max(total, 1)}`,
      }),
      h('span', { class: 'session-count num' }, t('quiz.count', { n, total })));
  }

  /** 문제 그림: 한자마다 큰 글자 + (힌트 1) 한국 한자음 + (힌트 2) 규칙 배지 */
  function board(q, item, hint) {
    const segs = q.segs.length ? q.segs : [[q.text, '', null]];
    const kindKey = item.retry ? 'quiz.kindRetry' : KIND_LABEL[item.kind];
    return h('section', { class: 'quiz-board', 'data-card': item.card },
      h('div', { class: 'quiz-board-head' },
        h('span', {}, t(q.mode === 'reading' ? 'quiz.askReading' : 'quiz.askMeaning')),
        h('span', { class: 'quiz-kind' }, t(kindKey)),
        parseCardId(item.card).type === 'w' && falseSet.has(parseCardId(item.card).key)
          ? h('span', { class: 'quiz-false' }, t('false.badge')) : null),
      h('div', { class: 'quiz-board-body' }, segs.map(([char]) => {
        const k = kanji[char];
        return h('div', { class: 'quiz-seg' },
          ja(char, { class: 'quiz-char' }),
          k && hint >= 1 ? h('span', { class: 'quiz-ko' }, hint >= 2 ? badges(rulesOf(k.rules)) : null, k.ko[0]) : null);
      })));
  }

  /** 규칙 풀이: 학(ㄱ) → がく → 촉음화 がっ + 교 → こう ⇒ がっこう */
  function explain(q) {
    const answerText = q.mode === 'reading' ? q.choices[q.answer].kana : null;
    const parts = explainReading(q.segs, { kanji, rules });
    const reading = q.mode === 'reading' ? answerText : (words[parseCardId(q.card).key]?.r ?? kanji[q.text]?.rep);
    const change = (c, v) => (c === 'sokuon' ? t('quiz.sokuon', v) : c === 'handaku' ? t('quiz.handaku', v) : t('quiz.rendaku', v));
    const transfer = parseCardId(q.card).type === 'w' ? transferPath({ word: q.text, kanji, words, rules }) : null;
    const examples = parseCardId(q.card).type === 'w' ? h('div', { class: 'explain-examples' }) : null;
    if (examples) {
      loadData('sentences').then(({ s }) => { // 예문(F14): 단어 문제에서만 받는다(한 번 받으면 다시 받지 않음)
        if (!s[q.text]?.length) return;
        examples.replaceChildren(h('h3', { class: 'explain-transfer-title' }, t('example.title')),
          exampleSentences({ items: s[q.text], word: q.text, storage, tts }));
      }, () => {});
    }
    return h('section', { class: 'quiz-explain', 'aria-live': 'polite' },
      h('h2', { class: 'quiz-explain-title' }, t('quiz.explain')),
      h('ul', { class: 'explain-list' }, parts.map((p) => h('li', {},
        badges(p.rules.filter((r) => r.badge)),
        ja(p.char, { class: 'explain-char' }),
        p.ko ? h('span', {}, `${p.ko} → `) : null,
        h('b', {}, ja(p.base ?? p.kana)),
        p.change ? h('span', { class: 'explain-tag' }, mixed(change(p.change, { from: p.base, to: p.kana }))) : null,
        p.kun ? h('span', { class: 'explain-tag' }, t('quiz.kun')) : null,
        p.rules.filter((r) => !r.ok).map((r) => h('p', { class: 'explain-warn' },
          mixed(t('quiz.exception', { rule: r.name })), r.alt ? [' ', mixed(t('quiz.exceptionAlt', { alt: r.alt }))] : null))))),
      transfer ? h('div', { class: 'explain-transfer' }, h('h3', { class: 'explain-transfer-title' }, t('sokuon.title')), transfer) : null,
      examples,
      h('p', { class: 'explain-result' },
        ja(q.text, { class: 'explain-word' }), ' ', ja(reading ?? ''),
        q.mode === 'meaning' ? [' · ', h('b', {}, q.choices[q.answer].text)] : null,
        ttsButton({ text: q.text, onClick: () => say(q.text) })),
      // 이 문제에 쓰인 규칙의 카드로 (PRD F6 연결)
      familyHints(q.segs.map(([c]) => c)),
      q.rules.length ? h('ul', { class: 'rule-links', 'aria-label': t('rules.linksLabel') }, rulesOf(q.rules).map((r) => h('li', {},
        h('a', { class: 'rule-link', href: buildHash('rules', [r.id]) }, ruleBadge(r), h('span', {}, mixed(r.name)))))) : null);
  }

  /** 새 한자의 정보판: 음독·훈독·뜻·음부 가족·추가한 단어 */
  function newKanjiBoard(char, added) {
    const k = kanji[char];
    const fam = families[k.fam]?.members.find((c) => c !== char && kanji[c]?.rep);
    return infoBoard({
      kanji: { char, ko: k.ko[0], hun: k.hun[0], rep: k.rep, kun: k.kun[0]?.replace(/[.-]/g, ''), jlpt: k.jlpt, trad: k.trad },
      rules: rulesOf(k.rules).map((rule) => ({ rule, example: [`${k.ko[0]} → `, ja(k.rep)] })),
      words: added.map((w) => ({ w, r: words[w].r, ko: wordMeaning(words[w], meaningLang) })),
      family: fam ? { char: fam, ko: kanji[fam].ko[0], rep: kanji[fam].rep } : null,
      onSpeak: () => say(char),
    });
  }

  /** 새 한자 소개: 한자·한국 한자음 → 규칙 카드 요약 */
  function intro(item) {
    const char = parseCardId(item.card).key;
    const k = kanji[char];
    paint(topBar(),
      h('section', { class: 'quiz-board', 'data-card': item.card },
        h('div', { class: 'quiz-board-head' }, h('span', { class: 'quiz-kind' }, t('quiz.kindNew'))),
        h('div', { class: 'quiz-board-body' }, h('div', { class: 'quiz-seg' },
          ja(char, { class: 'quiz-char' }), h('span', { class: 'quiz-ko' }, badges(rulesOf(k.rules)), k.ko[0])))),
      h('p', { class: 'session-lead' }, t('quiz.introLead')),
      ...familyHints([char]),
      h('section', { class: 'card intro-rules' },
        h('h2', { class: 'card-title' }, t('quiz.introRules')),
        h('ul', { class: 'explain-list' }, rulesOf(k.rules).map((r) => h('li', {},
          ruleBadge(r), h('span', {}, mixed(r.name)),
          r.examples?.length ? h('span', { class: 'muted' }, `${t('quiz.introExamples')} `, ja(r.examples.slice(0, 4).join(' '))) : null)))),
      h('div', { class: 'session-actions' }, primaryButton({ label: t('quiz.introStart'), onClick: () => quiz(item) })));
    focusMain();
  }

  /** 새 한자를 배우면 추천 단어를 단어 카드로 넣는다 */
  function addWords(char, cards, at) {
    const known = new Set(Object.keys(cards).filter((id) => id.startsWith('k:')).map((id) => parseCardId(id).key));
    const exclude = new Set(Object.keys(cards).filter((id) => id.startsWith('w:')).map((id) => parseCardId(id).key));
    const added = recommendWords({ char, words, kanji, known, exclude, limit: RECOMMEND });
    for (const w of added) cards[`w:${w}:read`] = newCard(at);
    return added;
  }

  /** 답 하나를 저장한다: 카드(첫 답만) · 응답 기록 · 일별 요약 · 세션 */
  function save(item, q, { picked, hint, ms }) {
    const at = now();
    const unknown = picked === null;
    const ok = !unknown && picked === q.answer;
    const wrongType = ok || unknown ? null : q.choices[picked].wrongType;
    const { state: next, first } = recordAnswer(state, ok);
    let added = [];
    if (first && focus) next.firsts = [...(next.firsts ?? []), { card: item.card, kind: item.kind, ok, ms, added }];
    else if (first) {
      const cards = storage.read('cards');
      cards[item.card] = review(cards[item.card] ?? newCard(at), { ok, hint }, at);
      if (item.kind === 'new') {
        added = addWords(parseCardId(item.card).key, cards, at);
        next.items = [...next.items, ...added.map((w) => ({ card: `w:${w}:read`, kind: 'word', retry: false }))];
      }
      next.firsts = [...(next.firsts ?? []), { card: item.card, kind: item.kind, ok, ms, added }];
      storage.write('cards', cards);

      const daily = storage.read('daily');
      const d = daily[state.day] ?? { reviews: 0, new: 0, correct: 0, minutes: 0 };
      daily[state.day] = {
        reviews: d.reviews + (item.kind === 'review' ? 1 : 0), new: d.new + (item.kind === 'review' ? 0 : 1),
        correct: d.correct + (ok ? 1 : 0), minutes: Math.round((d.minutes + ms / 60000) * 10) / 10,
        mastered: Object.entries(cards).filter(([id, c]) => id.startsWith('k:') && c.stage >= MASTERED_STAGE).length, // 누적 정복 추이(F15)
      };
      storage.write('daily', daily);
    }
    const entry = logEntry({ card: item.card, ok, ms, hint, rules: q.rules, wrongType, unknown }, at);
    if (item.retry) entry.retry = true;
    if (focus) entry.focus = focus;
    storage.write('log', [...storage.read('log'), entry]);
    state = next;
    keep(state);
    return added;
  }

  function quiz(item) {
    const q = buildQuestion(item.card, qd, seedOf(`${state.day}|${item.card}`));
    if (!q) { // 낼 수 없는 카드(데이터 변경 등)는 건너뛴다
      state = { ...state, pos: state.pos + 1 };
      keep(state);
      show();
      return;
    }
    const firstHint = item.kind === 'review' ? 0 : 1; // 처음 보는 문제는 한국 한자음을 먼저 보여 준다
    let hint = firstHint;
    const shownAt = performance.now();

    const draw = () => {
      paint(topBar(), board(q, item, hint),
        quizChoices({ choices: q.choices, answer: q.answer, onPick: answer }),
        h('div', { class: 'session-tools' },
          secondaryButton({ label: t('quiz.unknown'), onClick: () => answer(null) }),
          hint < 2 ? secondaryButton({ label: t(hint === 0 ? 'quiz.hintKo' : 'quiz.hintRule'), onClick: () => { hint += 1; draw(); } }) : null));
      onDigit = (i) => { if (i < q.choices.length) answer(i); };
    };

    function answer(picked) {
      const ms = Math.round(performance.now() - shownAt);
      const added = save(item, q, { picked, hint: hint > firstHint, ms });
      paint(topBar(true), board(q, item, 2),
        quizChoices({ choices: q.choices, answer: q.answer, picked: picked ?? -1 }),
        explain(q),
        item.kind === 'new' ? newKanjiBoard(parseCardId(item.card).key, added) : null,
        added.length ? h('p', { class: 'session-lead' }, t('quiz.wordsAdded', { n: added.length })) : null,
        h('div', { class: 'session-actions' }, primaryButton({ label: t('quiz.next'), onClick: show })));
      focusMain();
      onSpace = () => say(q.text);
      if (storage.read('settings').tts?.autoPlay) say(q.text); // 정답 공개 후 자동 재생(설정)
    }

    draw();
  }

  function summary() {
    const firsts = state.firsts ?? [];
    const ok = firsts.filter((f) => f.ok).length;
    const minutes = Math.max(1, Math.round(firsts.reduce((s, f) => s + f.ms, 0) / 60000));
    const learned = firsts.filter((f) => f.kind === 'new').map((f) => parseCardId(f.card).key);
    const addedWords = firsts.flatMap((f) => f.added ?? []);
    const stat = (label, value) => h('div', { class: 'result-stat' }, h('dt', {}, label), h('dd', {}, value));
    root.replaceChildren(
      h('div', { class: 'screen-head' }, h('div', { class: 'screen-head-text' }, h('h1', {}, t('result.title')))),
      h('div', { class: 'screen-body' }, h('div', { class: 'col-main' },
        firsts.length ? h('section', { class: 'card session-result' }, h('dl', {},
          stat(t('result.score'), h('span', { class: 'num' }, `${ok}/${firsts.length}`)),
          stat(t('result.minutes'), t('result.minutesValue', { n: minutes })),
          learned.length ? stat(t('result.newKanji'), ja(learned.join(' '))) : null,
          addedWords.length ? stat(t('result.words'), ja(addedWords.join(' '))) : null,
          focus ? null : stat(t('result.streak'), t('streak', { n: streakOf(storage.read('daily')).days }))))
          : h('section', { class: 'card' }, h('p', {}, t('today.done'))),
        h('div', { class: 'session-actions' }, primaryButton({ label: t(focus ? 'result.backRule' : 'result.home'), onClick: () => { location.hash = exitHash; } })))));
    onDigit = null;
    focusMain();
  }

  function show() {
    const item = currentItem(state);
    if (!item) summary();
    else if (item.kind === 'new' && !item.retry) intro(item);
    else quiz(item);
  }

  show();
}
