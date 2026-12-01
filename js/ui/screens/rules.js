// 노선 안내 (PRD F6): 규칙 목록(학습 경로 순) · 규칙 카드(적중률 · 대표 예시 + 발음 · 예외 모음 · 내 정답률 · 집중 퀴즈).
// #/rules → 목록, #/rules/fin_k → 카드. 숫자는 모두 rules.json(데이터 빌드 때 계산한 값)을 그대로 보여 준다.

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { hitRate, isWordRule, myAccuracy, rulePath } from '../../core/rules.js';
import { primaryButton } from '../components/button.js';
import { ruleBadge } from '../components/rule-badge.js';
import { ttsButton } from '../components/tts-button.js';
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
      if (id && core.rules[id]) drawCard(root, { ...core, words }, id, ctx);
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
      h('div', { class: 'col-side' }, h('section', { class: 'card' },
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
  const examples = h('section', { class: 'card rule-examples' },
    h('h2', { class: 'card-title' }, t('rules.examples')),
    h('ul', { class: 'rule-ex-list' }, rule.examples.map(example)));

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
    word
      ? h('p', { class: 'muted' }, t('rules.focusLater'))
      : h('div', { class: 'settings-actions' },
        primaryButton({ label: t('rules.focus'), onClick: () => { location.hash = buildHash('session', [], { focus: id }); } })));

  root.replaceChildren(
    screenHead({ title: [ruleBadge(rule, { size: 'badge-lg' }), ' ', ...mixed(rule.name)], lead: t('rules.cardLead') }),
    h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, hit, examples, exceptions),
      h('div', { class: 'col-side' }, practice,
        h('ul', { class: 'link-list card' }, h('li', {}, h('a', { href: buildHash('rules') }, t('rules.back')))))));
}
