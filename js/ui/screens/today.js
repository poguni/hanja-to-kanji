// 오늘의 학습(홈, PRD F1): 오늘 할 일 요약 · 정차역 타임라인 · 승차하기 · 따라잡기 모드 안내 · 백업 알림 자리

import { h, ja } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { now } from '../../core/clock.js';
import { newKanjiCandidates, planToday } from '../../core/session.js';
import { primaryButton } from '../components/button.js';
import { ruleBadge } from '../components/rule-badge.js';
import { warnCard } from '../components/warn-card.js';
import { loadCore } from '../data.js';
import { screenHead } from './shell.js';

/** 저장된 카드·설정으로 오늘 할 일을 만든다 */
function buildPlan({ kanji, rules }, storage) {
  const settings = storage.read('settings');
  const cards = storage.read('cards');
  const plan = planToday({
    cards, now: now(), newPerDay: settings.newPerDay, reviewCap: settings.reviewCap,
    newCandidates: newKanjiCandidates({ kanji, cards, studyList: storage.read('studyList') }),
  });
  const newKanji = plan.news.map((id) => {
    const c = id.split(':')[1];
    return { char: c, ko: kanji[c].ko[0], rules: kanji[c].rules.map((r) => ({ id: r, ...rules[r] })) };
  });
  return { plan, newKanji, reviewCap: settings.reviewCap };
}

// 스마트폰 머리의 숫자 3개 (DESIGN 9: 검은 머리 + 숫자 3개)
const stat = (n, label, accent = false) => h('div', { class: 'today-stat' },
  h('dt', {}, label), h('dd', { class: accent ? 'num accent' : 'num' }, String(n)));

function draw(root, data, { parts, storage }) {
  const { plan, newKanji, reviewCap } = buildPlan(data, storage);
  const total = plan.reviews.length + plan.news.length;

  const head = screenHead({
    title: t('today.title'),
    lead: t('today.summary', { reviews: plan.reviews.length, news: plan.news.length, min: plan.estimateMin }),
    actions: h('dl', { class: 'today-stats' },
      stat(plan.reviews.length, t('review')), stat(plan.news.length, t('kanji.new'), true), stat(plan.estimateMin, t('today.minutes'))),
  });

  const route = h('section', { class: 'card today-route' },
    parts.TodayProgress({ reviews: { total: plan.reviews.length, done: 0 }, newKanji, etaMin: plan.estimateMin }),
    total > 0
      ? primaryButton({ label: t('today.start'), onClick: () => { location.hash = buildHash('session'); } })
      : h('p', { class: 'today-done' }, t('today.done')));

  const side = [
    plan.catchUp ? warnCard({ title: t('today.catchUp'), body: t('today.catchUpBody', { n: plan.overdue, cap: reviewCap }) }) : null,
    newKanji.length ? h('section', { class: 'card today-new' },
      h('h2', { class: 'card-title' }, t('kanji.new')),
      h('ul', { class: 'today-new-list' }, newKanji.map((k) => h('li', {},
        ja(k.char, { class: 'today-new-char' }),
        h('span', { class: 'today-new-ko' }, k.ko),
        h('span', { class: 'today-new-badges' }, k.rules.map((r) => ruleBadge(r))))))) : null,
    h('div', { class: 'today-notices' }), // 7일 백업 알림 자리 (M1-6)
  ];

  root.replaceChildren(head, h('div', { class: 'screen-body' }, h('div', { class: 'col-main' }, route), h('div', { class: 'col-side' }, side)));
}

export function todayScreen(ctx) {
  const root = h('div', { class: 'screen today' },
    screenHead({ title: t('today.title') }),
    h('div', { class: 'screen-body' }, h('p', { class: 'muted', role: 'status' }, t('app.loading'))));
  loadCore().then(
    (data) => draw(root, data, ctx),
    () => root.lastChild.replaceChildren(h('p', { role: 'alert' }, t('app.loadError'))));
  return root;
}
