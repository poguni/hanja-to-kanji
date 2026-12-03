// 오늘의 학습(홈, PRD F1): 오늘 할 일 요약 · 정차역 타임라인 · 승차하기 · 따라잡기 모드 안내 · 백업 알림 자리

import { h, ja } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { now } from '../../core/clock.js';
import { backupDue } from '../../core/storage.js';
import { canResume, NEW_SEC, newKanjiCandidates, planToday, REVIEW_SEC } from '../../core/session.js';
import { studyDay } from '../../core/srs.js';
import { primaryButton, secondaryButton } from '../components/button.js';
import { ruleBadge } from '../components/rule-badge.js';
import { warnCard } from '../components/warn-card.js';
import { loadCore } from '../data.js';
import { screenHead } from './shell.js';
import { skipPlacement } from './placement.js';
import { weakest } from './rules.js';
import { setTheme } from './settings.js';
import { streakInput } from './log.js';

/**
 * 저장된 카드·설정으로 오늘 할 일을 만든다(학습 세션도 이 계획으로 시작).
 * 오늘 세션에서 이미 배운 새 한자 수만큼 새 한자를 줄여, 세션을 마친 뒤 새 한자가 또 나오지 않게 한다.
 */
export function todayPlan({ kanji }, storage, at = now()) {
  const settings = storage.read('settings');
  const cards = storage.read('cards');
  const saved = storage.read('session');
  const learned = saved?.day === studyDay(at) ? saved.items.filter((i) => i.kind === 'new' && !i.retry).length : 0;
  const plan = planToday({
    cards, now: at, newPerDay: Math.max(0, settings.newPerDay - learned), reviewCap: settings.reviewCap,
    newCandidates: newKanjiCandidates({ kanji, cards, studyList: storage.read('studyList'), order: settings.order }),
  });
  return { plan, reviewCap: settings.reviewCap };
}

/** 화면에 보일 오늘의 진행. 이어 할 세션이 있으면 그 세션의 남은 문제로 센다 */
function viewModel({ kanji, rules }, storage) {
  const info = (c) => ({ char: c, ko: kanji[c].ko[0], rules: kanji[c].rules.map((r) => ({ id: r, ...rules[r] })) });
  const saved = storage.read('session');
  if (canResume(saved)) {
    const firsts = saved.items.map((item, i) => ({ ...item, done: i < saved.pos })).filter((i) => !i.retry);
    const reviews = firsts.filter((i) => i.kind === 'review');
    const left = saved.items.slice(saved.pos);
    const leftNew = left.filter((i) => i.kind === 'new' && !i.retry).length;
    const leftReviews = left.length - leftNew;
    return {
      resume: true, catchUp: false, overdue: 0,
      counts: { reviews: leftReviews, news: leftNew, min: Math.ceil((leftReviews * REVIEW_SEC + leftNew * NEW_SEC) / 60) },
      progress: { total: reviews.length, done: reviews.filter((i) => i.done).length },
      newKanji: firsts.filter((i) => i.kind === 'new').map((i) => ({ ...info(i.card.split(':')[1]), done: i.done })),
    };
  }
  const { plan } = todayPlan({ kanji }, storage);
  return {
    resume: false, catchUp: plan.catchUp, overdue: plan.overdue,
    counts: { reviews: plan.reviews.length, news: plan.news.length, min: plan.estimateMin },
    progress: { total: plan.reviews.length, done: 0 },
    newKanji: plan.news.map((id) => info(id.split(':')[1])),
  };
}

// 스마트폰 머리의 숫자 3개 (DESIGN 9: 검은 머리 + 숫자 3개)
const stat = (n, label, accent = false) => h('div', { class: 'today-stat' },
  h('dt', {}, label), h('dd', { class: accent ? 'num accent' : 'num' }, String(n)));

function draw(root, data, { parts, storage }) {
  const vm = viewModel(data, storage);
  const { reviewCap } = storage.read('settings');
  const { counts, newKanji } = vm;
  const total = counts.reviews + counts.news;

  const head = screenHead({
    title: t('today.title'),
    lead: t('today.summary', counts),
    actions: h('dl', { class: 'today-stats' },
      stat(counts.reviews, t('review')), stat(counts.news, t('kanji.new'), true), stat(counts.min, t('today.minutes'))),
  });

  // 첫 실행(진단 기록도 카드도 없음): 수준 진단을 권한다 (PRD F2)
  const firstRun = storage.read('placement') === null && Object.keys(storage.read('cards')).length === 0;
  const welcome = firstRun ? h('section', { class: 'card today-welcome' },
    h('h2', { class: 'card-title' }, t('placement.welcomeTitle')),
    h('p', {}, t('placement.welcomeBody')),
    h('div', { class: 'settings-actions' },
      primaryButton({ label: t('placement.start'), onClick: () => { location.hash = buildHash('placement'); } }),
      secondaryButton({ label: t('placement.skip'), onClick: () => { skipPlacement(storage); draw(root, data, { parts, storage }); } }))) : null;

  const route = h('section', { class: 'card today-route' },
    parts.TodayProgress({ reviews: vm.progress, newKanji, etaMin: counts.min }),
    total > 0
      ? primaryButton({ label: t(vm.resume ? 'today.resume' : 'today.start'), onClick: () => { location.hash = buildHash('session'); } })
      : h('p', { class: 'today-done' }, t('today.done')));

  // 시스템이 어두운 화면이면 별자리 테마를 한 번만 권한다 (PRD F19)
  const settings = storage.read('settings');
  const dark = typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
  const dismiss = () => { storage.write('settings', { ...storage.read('settings'), themeOffered: true }); draw(root, data, { parts, storage }); };
  const offer = dark && settings.theme === 'transit' && !settings.themeOffered ? h('section', { class: 'card theme-offer' },
    h('h2', { class: 'card-title' }, t('theme.offerTitle')),
    h('p', {}, t('theme.offerBody')),
    h('div', { class: 'settings-actions' },
      primaryButton({ label: t('theme.offerYes'), arrow: false, onClick: () => setTheme(storage, 'constellation') }),
      secondaryButton({ label: t('theme.offerNo'), onClick: dismiss }))) : null;

  const streak = streakInput(storage); // 연속 학습일 (PRD F15)
  const side = [
    offer,
    streak.studied ? h('section', { class: 'card today-streak' },
      parts.Streak(streak),
      h('a', { class: 'today-streak-link', href: buildHash('log') }, t('streak.open'))) : null,
    vm.catchUp ? warnCard({ title: t('today.catchUp'), body: t('today.catchUpBody', { n: vm.overdue, cap: reviewCap }) }) : null,
    newKanji.length ? h('section', { class: 'card today-new' },
      h('h2', { class: 'card-title' }, t('kanji.new')),
      h('ul', { class: 'today-new-list' }, newKanji.map((k) => h('li', {},
        ja(k.char, { class: 'today-new-char' }),
        h('span', { class: 'today-new-ko' }, k.ko),
        h('span', { class: 'today-new-badges' }, k.rules.map((r) => ruleBadge(r))))))) : null,
    weakest(storage.read('log'), data.rules), // 정답률이 가장 낮은 규칙 (PRD F11)
    h('div', { class: 'today-notices' }, backupDue(storage) // 마지막 내보내기 후 7일 (PRD F18)
      ? warnCard({ title: t('backup.dueTitle'), body: t('backup.dueBody'), action: { label: t('backup.dueAction'), href: buildHash('settings') } })
      : null),
  ];

  root.replaceChildren(head, h('div', { class: 'screen-body' }, h('div', { class: 'col-main' }, welcome, route), h('div', { class: 'col-side' }, side)));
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
