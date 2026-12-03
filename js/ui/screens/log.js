// 기록 화면 (PRD F15): 연속 학습일(Streak 부품) · 1년 히트맵 · 일별 통계 · 누적 정복 한자 추이 · 약점 한자로 가는 길.
// 모두 h2k.daily(일별 요약)로 그린다. 계산은 js/core/streak.js.

import { h } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { dailyStats, last7, masteredTrend, streakOf, totals, yearGrid } from '../../core/streak.js';
import { screenHead } from './shell.js';

const CELL = 11;
const GAP = 2;
const STEP = CELL + GAP;
const TOP = 16; // 달 이름 줄

/** 'YYYY-MM-DD' → '12월 3일' */
export function dayLabel(day) {
  const [, m, d] = day.split('-').map(Number);
  return t('log.date', { m, d });
}

/** 오늘·기록·세션 결과가 함께 쓰는 연속 학습 입력: { days, last7: [{ day, state, label }], rests, restUsed, studied } */
export function streakInput(storage) {
  const daily = storage.read('daily');
  const s = streakOf(daily);
  return { ...s, last7: last7(daily, undefined, s.rests).map((d) => ({ ...d, label: dayLabel(d.day) })), studied: totals(daily).days > 0 };
}

/** 하루 쉬기권 안내 */
function restNote(s) {
  return h('p', { class: 'streak-rest muted' },
    s.restUsed ? t('streak.restUsed', { date: dayLabel(s.restUsed) }) : t('streak.restLeft'), ' ', t('streak.restNote'));
}

/** 1년 히트맵(GitHub 잔디 형태, 월요일 시작). 칸에 마우스를 올리면 날짜·문항 수. 스마트폰에서는 가로로 넘기며 처음엔 최근 쪽을 보인다 */
function heatmap(daily, days) {
  const grid = yearGrid(daily);
  const months = [];
  const cells = [];
  grid.forEach((week, w) => {
    const m = Number(week[0].day.slice(5, 7));
    if (w === 0 || m !== Number(grid[w - 1][0].day.slice(5, 7))) {
      if (w < grid.length - 2) months.push(`<text x="${w * STEP}" y="10">${m}</text>`);
    }
    week.forEach((c, d) => {
      if (c.future) return;
      cells.push(`<rect class="heat-cell" data-level="${c.level}" data-day="${c.day}" x="${w * STEP}" y="${TOP + d * STEP}" width="${CELL}" height="${CELL}" rx="2">`
        + `<title>${t('log.cell', { date: dayLabel(c.day), n: c.count })}</title></rect>`);
    });
  });
  const width = grid.length * STEP - GAP;
  const height = TOP + 7 * STEP - GAP;
  const legend = h('p', { class: 'heat-legend muted', 'aria-hidden': 'true' },
    t('log.less'), [0, 1, 2, 3, 4].map((l) => h('i', { class: 'heat-key', 'data-level': String(l) })), t('log.more'));
  return h('section', { class: 'card log-heat' },
    h('h2', { class: 'card-title' }, t('log.heatTitle')),
    h('div', {
      class: 'heat-map',
      tabindex: '0', // 스마트폰에서는 가로로 넘겨 본다(키보드로도)
      html: `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="${t('log.heatLabel', { days })}">${months.join('')}${cells.join('')}</svg>`,
    }),
    legend);
}

/** 최근 14일 일별 통계 표 */
function dailyTable(daily) {
  const dash = t('log.none');
  return h('section', { class: 'card log-daily' },
    h('h2', { class: 'card-title' }, t('log.dailyTitle')),
    h('table', { class: 'log-table' },
      h('thead', {}, h('tr', {}, [t('log.colDate'), t('log.colReviews'), t('log.colNew'), t('log.colPct'), t('log.colMin')].map((c) => h('th', { scope: 'col' }, c)))),
      h('tbody', {}, dailyStats(daily).map((d) => {
        const empty = d.reviews + d.new === 0;
        return h('tr', { 'data-day': d.day, 'data-empty': empty ? '' : null },
          h('th', { scope: 'row' }, dayLabel(d.day)),
          h('td', { class: 'num' }, empty ? dash : String(d.reviews)),
          h('td', { class: 'num' }, empty ? dash : String(d.new)),
          h('td', { class: 'num' }, d.pct === null ? dash : `${d.pct}%`),
          h('td', { class: 'num' }, empty ? dash : t('log.minutes', { n: Math.max(1, Math.round(d.minutes)) })));
      }))));
}

/** 누적 정복 한자 수 추이(꺾은선) */
function masteredChart(daily) {
  const trend = masteredTrend(daily);
  const title = h('h2', { class: 'card-title' }, t('log.masteredTitle'));
  const note = h('p', { class: 'muted' }, t('log.masteredNote'));
  if (trend.length < 2) {
    return h('section', { class: 'card log-mastered' }, title,
      trend.length ? h('p', { class: 'num log-mastered-now' }, t('log.masteredNow', { n: trend[0].mastered })) : null,
      h('p', { class: 'muted' }, t('log.masteredFew')), note);
  }
  const W = 320;
  const H = 120;
  const max = Math.max(1, ...trend.map((p) => p.mastered));
  const x = (i) => (i / (trend.length - 1)) * W;
  const y = (v) => H - (v / max) * (H - 8) - 4;
  const points = trend.map((p, i) => `${x(i).toFixed(1)},${y(p.mastered).toFixed(1)}`).join(' ');
  const [a, b] = [trend[0], trend.at(-1)];
  const label = t('log.masteredLabel', { from: dayLabel(a.day), to: dayLabel(b.day), a: a.mastered, b: b.mastered });
  return h('section', { class: 'card log-mastered' }, title,
    h('p', { class: 'num log-mastered-now' }, t('log.masteredNow', { n: b.mastered })),
    h('div', {
      class: 'mastered-chart',
      html: `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="${label}"><polyline points="${points}" /></svg>`,
    }),
    note);
}

export function logScreen({ parts, storage }) {
  const daily = storage.read('daily');
  const sum = totals(daily);
  const head = screenHead({ title: t('nav.log'), lead: sum.days ? t('log.lead', sum) : null });
  const side = h('ul', { class: 'link-list card' }, h('li', {}, h('a', { href: buildHash('rules', ['weak']) }, t('weak.kanjiTitle'), ' · ', t('weak.open'))));
  if (!sum.days) {
    return h('div', { class: 'screen log' }, head, h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, h('section', { class: 'card' }, h('p', { class: 'muted' }, t('log.empty')))),
      h('div', { class: 'col-side' }, side)));
  }
  const s = streakInput(storage);
  const heat = heatmap(daily, sum.days);
  const screen = h('div', { class: 'screen log' }, head, h('div', { class: 'screen-body' },
    h('div', { class: 'col-main' }, h('section', { class: 'card log-streak' }, parts.Streak(s), restNote(s)), heat, dailyTable(daily), masteredChart(daily)),
    h('div', { class: 'col-side' }, side)));
  requestAnimationFrame(() => { const box = heat.querySelector('.heat-map'); box.scrollLeft = box.scrollWidth; });
  return screen;
}
