// 노선 안내 (PRD F6): 규칙 목록(학습 경로 순) · 규칙 카드(적중률 · 대표 예시 + 발음 · 예외 모음 · 내 정답률 · 집중 퀴즈).
// 규칙 약점 (PRD F11): #/rules/weak → 규칙별 정답률·추세, 집중 운행 추천(지연 안내), 오답 원인, 약점 한자.
// #/rules → 목록, #/rules/fin_k → 카드. 숫자는 모두 rules.json(데이터 빌드 때 계산한 값)을 그대로 보여 준다.

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { hitRate, isWordRule, myAccuracy, rulePath } from '../../core/rules.js';
import { MIN_TRIES, ruleStats, TREND_WINDOW, WEAK_PCT, weakKanji, weakRules, wrongTypes } from '../../core/weakness.js';
import { primaryButton } from '../components/button.js';
import { ruleBadge } from '../components/rule-badge.js';
import { ttsButton } from '../components/tts-button.js';
import { warnCard } from '../components/warn-card.js';
import { peekedKanji } from '../../core/furigana.js';
import { transferPath } from '../components/transfer-path.js';
import { speechText } from '../../tts.js';
import { loadCore, loadData } from '../data.js';
import { screenHead } from './shell.js';

const EXCEPTIONS_SHOWN = 60; // 연탁처럼 예외가 수백 개인 규칙은 앞부분만
const pctOf = (ok, total) => (total ? Math.floor((ok / total) * 100) : 0);

export function rulesScreen(ctx) {
  const root = h('div', { class: 'screen rules' },
    screenHead({ title: t('nav.rules') }),
    h('div', { class: 'screen-body' }, h('p', { class: 'muted', role: 'status' }, t('app.loading'))));
  Promise.all([loadCore(), loadData('words')]).then(
    ([core, { w: words }]) => {
      const id = ctx.route.params[0];
      if (id === 'weak') drawWeak(root, core, ctx);
      else if (id && core.rules[id]) drawCard(root, { ...core, words }, id, ctx);
      else drawList(root, core, ctx);
    },
    () => root.lastChild.replaceChildren(h('p', { role: 'alert' }, t('app.loadError'))));
  return root;
}

function stageTitle(stage, i) {
  const name = { intro: t('rules.stageIntro'), long: t('rules.stageLong'), initial: t('rules.stageInitial'), vowel: t('rules.stageVowel'), combine: t('rules.stageCombine'), other: t('rules.stageOther') }[stage];
  return `${i + 1}. ${name}`;
}

const kindTag = (rule) => (rule.ref ? h('span', { class: 'rule-tag' }, t('rule.ref')) : isWordRule(rule) ? h('span', { class: 'rule-tag' }, t('rules.combineTag')) : null);

function drawList(root, { rules }, { storage }) {
  const log = storage.read('log');
  const row = (id) => {
    const rule = rules[id];
    const mine = myAccuracy(log, id);
    return h('li', {},
      h('a', { class: 'rule-row', href: buildHash('rules', [id]) },
        h('span', { class: 'rule-row-badge' }, ruleBadge(rule)),
        h('span', { class: 'rule-row-name' }, h('span', {}, mixed(rule.name)), kindTag(rule)),
        h('span', { class: 'rule-row-hit' },
          h('span', { class: 'rule-bar', style: `--done:${rule.hit / Math.max(rule.total, 1)}`, 'aria-hidden': 'true' }),
          h('span', { class: 'num' }, t('rules.hitShort', { pct: hitRate(rule) }))),
        h('span', { class: 'rule-row-mine muted' }, mine.total ? t('rules.mineShort', { pct: pctOf(mine.ok, mine.total) }) : '')));
  };
  root.replaceChildren(
    screenHead({ title: t('nav.rules'), lead: t('rules.lead') }),
    h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, rulePath(rules).map((s, i) => h('section', { class: 'card rules-stage' },
        h('h2', { class: 'card-title' }, stageTitle(s.stage, i)),
        h('ul', { class: 'rule-list' }, s.rules.map(row))))),
      h('div', { class: 'col-side' }, weakest(log, rules),
        h('ul', { class: 'link-list card' }, h('li', {}, h('a', { href: buildHash('rules', ['weak']) }, t('weak.open')))),
        h('section', { class: 'card' },
          h('h2', { class: 'card-title' }, t('rules.aboutTitle')),
          h('p', {}, t('rules.aboutHit')),
          h('p', { class: 'muted' }, t('rules.aboutRef'))))));
}

function drawCard(root, { kanji, rules, words }, id, { storage, tts }) {
  const rule = rules[id];
  const word = isWordRule(rule);
  const unit = word ? t('rules.unitWord') : t('rules.unitKanji');
  const say = (text) => tts?.speak(speechText(text, { kanji, words }));
  const mine = myAccuracy(storage.read('log'), id);

  const hit = h('section', { class: 'card rule-hit' },
    h('h2', { class: 'card-title' }, t('rules.hitTitle')),
    h('p', { class: 'rule-hit-pct num' }, `${hitRate(rule)}%`),
    h('span', { class: 'rule-bar', style: `--done:${rule.hit / Math.max(rule.total, 1)}`, 'aria-hidden': 'true' }),
    h('p', { class: 'rule-hit-text' }, t('rules.hit', { total: rule.total, hit: rule.hit, unit, pct: hitRate(rule) })),
    h('p', { class: 'muted' }, word ? t('rules.hitWordNote') : t('rules.hitKanjiNote')),
    rule.ref ? h('p', { class: 'muted' }, t('rules.refNote')) : null);

  const example = (x) => {
    const read = word ? words[x]?.r : kanji[x]?.rep;
    return h('li', {},
      ja(x, { class: 'rule-ex-char' }),
      word ? null : h('span', { class: 'rule-ex-ko' }, `${kanji[x]?.ko[0] ?? ''} →`),
      read ? ja(read, { class: 'rule-ex-read' }) : null,
      ttsButton({ text: x, onClick: () => say(x) }));
  };
  // 결합 규칙(F12): 예시를 환승 경로(学 がく + 校 こう → がっこう)로
  const transferExample = (x) => h('li', {}, transferPath({ word: x, kanji, words, rules }), ttsButton({ text: x, onClick: () => say(x) }));
  const examples = h('section', { class: 'card rule-examples' },
    h('h2', { class: 'card-title' }, word ? t('sokuon.title') : t('rules.examples')),
    word ? h('ul', { class: 'rule-ex-list rule-transfer-list' }, rule.examples.map(transferExample))
      : h('ul', { class: 'rule-ex-list' }, rule.examples.map(example)));
  const CONDITION = {
    cmb_sokuon_k: t('cmb.condSokuonK'), cmb_sokuon_l: t('cmb.condSokuonL'), cmb_sokuon_b: t('cmb.condSokuonB'),
    cmb_handaku: t('cmb.condHandaku'), cmb_rendaku: t('cmb.condRendaku'),
  };
  const condition = word && CONDITION[id] ? h('section', { class: 'card rule-condition' },
    h('h2', { class: 'card-title' }, t('cmb.conditionTitle')),
    h('p', {}, mixed(CONDITION[id])),
    h('p', { class: 'muted' }, t('cmb.predict'))) : null;

  const exceptionItem = (e) => (word
    ? h('li', {}, ja(e.w, { class: 'rule-exc-char' }), ' ', ja(e.r))
    : h('li', {}, ja(e.k, { class: 'rule-exc-char' }), ` ${e.ko} → `, ja(e.rep),
      e.alt ? h('span', { class: 'muted' }, ' · ', mixed(t('quiz.exceptionAlt', { alt: e.alt }))) : null));
  const rest = rule.exceptions.length - EXCEPTIONS_SHOWN;
  const exceptions = h('section', { class: 'card rule-exceptions' },
    h('h2', { class: 'card-title' }, t('rules.exceptions', { n: rule.exceptions.length })),
    rule.exceptions.length
      ? h('ul', { class: 'rule-exc-list' }, rule.exceptions.slice(0, EXCEPTIONS_SHOWN).map(exceptionItem))
      : h('p', { class: 'muted' }, t('rules.noExceptions')),
    rest > 0 ? h('p', { class: 'muted' }, t('rules.moreExceptions', { n: rest })) : null);

  const practice = h('section', { class: 'card rule-mine' },
    h('h2', { class: 'card-title' }, t('rules.mineTitle')),
    h('p', {}, mine.total ? t('rules.mine', { total: mine.total, ok: mine.ok, pct: pctOf(mine.ok, mine.total) }) : t('rules.mineNone')),
    word ? h('p', { class: 'muted' }, t('cmb.focusNote')) : null,
    h('div', { class: 'settings-actions' },
      primaryButton({ label: t('rules.focus'), onClick: () => { location.hash = buildHash('session', [], { focus: id }); } })));

  root.replaceChildren(
    screenHead({ title: [ruleBadge(rule, { size: 'badge-lg' }), ' ', ...mixed(rule.name)], lead: t('rules.cardLead') }),
    h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, hit, condition, examples, exceptions),
      h('div', { class: 'col-side' }, practice,
        h('ul', { class: 'link-list card' }, h('li', {}, h('a', { href: buildHash('rules') }, t('rules.back')))))));
}

// 오답 유형 꼬리표(distractors.js의 wrongType) → 이름
const wrongName = () => ({
  long: t('weak.typeLong'), sokuon: t('weak.typeSokuon'), voicing: t('weak.typeVoicing'), ending: t('weak.typeEnding'),
  yoon: t('weak.typeYoon'), samekor: t('weak.typeSamekor'), filler: t('weak.typeFiller'), meaning: t('weak.typeMeaning'), falsefriend: t('weak.typeFalse'),
});

/** 지연 안내 카드 하나: ○호선 지연 안내 · 규칙 정답률 · 자주 틀리는 유형 · 집중 운행 */
export function delayCard({ id, pct, topWrong }, rules) {
  const rule = rules[id];
  const often = topWrong ? ` · ${t('weak.often', { type: wrongName()[topWrong] ?? topWrong })}` : '';
  return warnCard({
    rule,
    title: rule.line ?? rule.badge ? t('weak.title', { line: rule.line ?? rule.badge }) : t('weak.titleCmb'),
    body: `${t('weak.body', { rule: rule.name, pct })}${often}`,
    action: { label: t('weak.action'), href: buildHash('session', [], { focus: id }) },
  });
}

/** 정답률이 가장 낮은 규칙의 지연 안내(없으면 null) — 오늘 화면·규칙 목록 */
export function weakest(log, rules) {
  const [first] = weakRules(ruleStats(log), rules, 1);
  return first ? delayCard(first, rules) : null;
}

function drawWeak(root, { rules }, { storage }) {
  const log = storage.read('log');
  const stats = ruleStats(log);
  const weak = weakRules(stats, rules);
  const TREND = { up: t('weak.trendUp'), down: t('weak.trendDown'), flat: t('weak.trendFlat') };
  const head = screenHead({ title: t('weak.pageTitle'), lead: t('weak.lead') });
  const back = h('ul', { class: 'link-list card' }, h('li', {}, h('a', { href: buildHash('rules') }, t('rules.back'))));

  if (!Object.keys(stats).length) {
    root.replaceChildren(head, h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, h('section', { class: 'card' }, h('p', { class: 'muted' }, t('weak.none')))),
      h('div', { class: 'col-side' }, back)));
    return;
  }

  const recommend = h('section', { class: 'card weak-recommend' },
    h('h2', { class: 'card-title' }, t('weak.recommendTitle')),
    weak.length
      ? h('div', { class: 'weak-delays' }, weak.map((w) => delayCard(w, rules)))
      : h('p', { class: 'muted' }, t('weak.allGood', { min: MIN_TRIES, pct: WEAK_PCT })));

  const tried = rulePath(rules).flatMap((s) => s.rules).filter((id) => stats[id]);
  const row = (id) => {
    const s = stats[id];
    return h('li', { class: 'weak-row', 'data-rule': id },
      h('a', { class: 'rule-row', href: buildHash('rules', [id]) },
        h('span', { class: 'rule-row-badge' }, ruleBadge(rules[id])),
        h('span', { class: 'rule-row-name' }, h('span', {}, mixed(rules[id].name))),
        h('span', { class: 'rule-row-hit' },
          h('span', { class: 'rule-bar', style: `--done:${s.ok / s.total}`, 'aria-hidden': 'true' }),
          h('span', { class: 'num weak-pct' }, `${s.pct}%`)),
        h('span', { class: 'rule-row-mine muted' },
          t('weak.tries', { n: s.total }), s.trend ? h('span', { class: 'weak-trend', 'data-trend': s.trend }, ` · ${TREND[s.trend]}`) : null)));
  };
  const table = h('section', { class: 'card' },
    h('h2', { class: 'card-title' }, t('weak.tableTitle')),
    h('ul', { class: 'rule-list' }, tried.map(row)),
    h('p', { class: 'muted' }, t('weak.trendNote', { n: TREND_WINDOW })));

  const types = wrongTypes(log);
  const most = types[0]?.n ?? 1;
  const causes = h('section', { class: 'card weak-causes' },
    h('h2', { class: 'card-title' }, t('weak.causeTitle')),
    types.length
      ? h('ul', { class: 'weak-cause-list' }, types.map(({ type, n }) => h('li', { 'data-type': type },
        h('span', { class: 'weak-cause-name' }, wrongName()[type] ?? type),
        h('span', { class: 'rule-bar', style: `--done:${n / most}`, 'aria-hidden': 'true' }),
        h('span', { class: 'num' }, t('weak.times', { n })))))
      : h('p', { class: 'muted' }, t('weak.causeNone')),
    h('p', { class: 'muted' }, t('weak.causeNote')));

  const { recent, repeated } = weakKanji(log);
  const peeked = peekedKanji(storage.read('peeks')); // 예문에서 후리가나를 엿본 한자(F14)
  const charLink = (c, extra = null) => h('li', {}, h('a', { class: 'weak-char', href: buildHash('explore', [], { k: c }) }, ja(c), extra));
  const chars = h('section', { class: 'card weak-kanji' },
    h('h2', { class: 'card-title' }, t('weak.kanjiTitle')),
    h('h3', { class: 'weak-sub' }, t('weak.recent')),
    recent.length ? h('ul', { class: 'weak-char-list weak-recent' }, recent.map((c) => charLink(c))) : h('p', { class: 'muted' }, t('weak.kanjiNone')),
    h('h3', { class: 'weak-sub' }, t('weak.repeated')),
    repeated.length
      ? h('ul', { class: 'weak-char-list weak-repeated' }, repeated.map(({ char, n }) => charLink(char, h('span', { class: 'weak-char-n num' }, `×${n}`))))
      : h('p', { class: 'muted' }, t('weak.kanjiNone')),
    h('h3', { class: 'weak-sub' }, t('weak.peeked')),
    peeked.length
      ? h('ul', { class: 'weak-char-list weak-peeked' }, peeked.map(({ char, n }) => charLink(char, h('span', { class: 'weak-char-n num' }, `×${n}`))))
      : h('p', { class: 'muted' }, t('weak.peekedNone')));

  root.replaceChildren(head, h('div', { class: 'screen-body' },
    h('div', { class: 'col-main' }, recommend, table),
    h('div', { class: 'col-side' }, causes, chars, back)));
}
