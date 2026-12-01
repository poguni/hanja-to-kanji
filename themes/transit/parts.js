// 음운 노선도 테마 전용 부품 (DESIGN 8.2). 네 부품 모두 두 테마가 같은 입력을 받는다.
// TodayProgress(M1)·LevelProgress(M2-2)를 구현했고, ExploreView·Streak는 해당 단계(M3·M5)에서 추가한다.

import { h, ja } from '../../js/ui/dom.js';
import { t } from '../../js/ui/i18n.js';
import { ruleBadge } from '../../js/ui/components/rule-badge.js';

/**
 * 오늘의 진행: 정차역 타임라인(출발 → 복습 → 새 역들 → 도착).
 * 입력 { reviews: { total, done }, newKanji: [{ char, ko, rules: [rules.json 항목], done? }], etaMin }
 * 데스크톱은 가로 노선, 스마트폰(640px 미만)은 세로 노선(CSS로 전환).
 */
export function TodayProgress({ reviews, newKanji, etaMin }) {
  const stops = [];
  const reviewDone = reviews.done >= reviews.total;
  stops.push({ kind: 'end', done: true, label: t('progress.depart') });
  if (reviews.total > 0) {
    stops.push({ kind: 'review', done: reviewDone, label: t('progress.reviews', { n: reviews.total }), long: t('progress.reviewsLong', { n: reviews.total }) });
  }
  for (const k of newKanji) stops.push({ kind: 'new', done: Boolean(k.done), kanji: k });
  stops.push({ kind: 'end', done: false, label: t('progress.arrive'), long: t('progress.result'), arrive: true });

  const currentIndex = stops.findIndex((s) => !s.done);
  const passed = Math.max(currentIndex, 0) / (stops.length - 1);

  return h('section', { class: 'today-progress', 'aria-label': t('progress.label'), 'data-eta': etaMin, style: `--tp-passed:${passed}` },
    h('ol', { class: 'tp-line' }, stops.map((s, i) => {
      const state = i < currentIndex ? 'passed' : i === currentIndex ? 'current' : 'ahead';
      const firstRule = s.kanji?.rules.find((r) => r.badge);
      const line = firstRule ? (firstRule.line ?? (firstRule.group === 'ini' ? 'ini' : 'ref')) : null;
      return h('li', { class: `tp-stop tp-${s.kind}`, 'data-state': state, 'aria-current': state === 'current' ? 'step' : null },
        h('i', { class: `tp-dot${s.arrive ? ' tp-dot-arrive' : ''}`, 'data-line': line, 'aria-hidden': 'true' }),
        s.kind === 'new'
          ? h('span', { class: 'tp-name' },
            ja(s.kanji.char, { class: 'tp-kanji' }),
            h('span', { class: 'tp-ko' }, `${s.kanji.ko} → `, ja(t('progress.unknown'))),
            h('span', { class: 'tp-badges' }, s.kanji.rules.map((r) => ruleBadge(r))))
          : h('span', { class: 'tp-name' }, h('span', { class: 'tp-short' }, s.label), h('span', { class: 'tp-long' }, s.long ?? s.label)));
    })));
}

/**
 * 급수 진행: N5 → N1 가로 노선. 정복한 급수는 꽉 찬 역, 진행 중(일부 정복)은 테두리 역 + 백분율, 남은 급수는 회색 역.
 * 입력 { levels: [{ level: 'N5', mastered, total }] }
 */
export function LevelProgress({ levels }) {
  const stateOf = (l) => (l.total && l.mastered >= l.total ? 'done' : l.mastered > 0 ? 'current' : 'ahead');
  const lastStarted = levels.map(stateOf).findLastIndex((s) => s !== 'ahead');
  const passed = Math.max(lastStarted, 0) / Math.max(levels.length - 1, 1);
  return h('section', { class: 'level-progress', 'aria-label': t('level.label'), style: `--lp-passed:${passed}` },
    h('ol', { class: 'lp-line' }, levels.map((l) => {
      const state = stateOf(l);
      const pct = l.total ? Math.floor((l.mastered / l.total) * 100) : 0;
      return h('li', { class: 'lp-stop', 'data-state': state, 'aria-label': t('level.stop', { level: l.level, n: l.mastered, total: l.total, pct }) },
        h('i', { class: 'lp-dot', 'aria-hidden': 'true' }),
        h('span', { class: 'lp-name num', 'aria-hidden': 'true' }, state === 'current' ? `${l.level} ${pct}%` : l.level));
    })));
}
