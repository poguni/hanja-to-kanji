// 음운 노선도 테마 전용 부품 (DESIGN 8.2). 네 부품 모두 두 테마가 같은 입력을 받는다.
// TodayProgress(M1)·LevelProgress(M2-2)·ExploreView(규칙 노선도 M3-2·단어 노선 M3-3)·Streak(M5-1).

import { h, ja, mixed } from '../../js/ui/dom.js';
import { t } from '../../js/ui/i18n.js';
import { ruleBadge } from '../../js/ui/components/rule-badge.js';

// 연속 학습 문구 '연속 {n}일째 운행'을 숫자 앞뒤로 나눈다(숫자만 강조)
const around = (n) => t('streak', { n: '\u0000' }).split('\u0000');
const DAY_STATE = () => ({ done: t('streak.done'), rest: t('streak.rest'), miss: t('streak.miss'), today: t('streak.today') });

/**
 * 연속 학습: '연속 23일째 운행' + 최근 7일 운행 점(학습함 꽉 찬 점 · 쉬기권 반 점 · 빠뜨림 회색 · 오늘 아직 노란 테두리).
 * 입력 { days, last7: [{ day, state: 'done'|'rest'|'miss'|'today', label }] }
 */
export function Streak({ days, last7 }) {
  const [before, after] = around(days);
  const STATE = DAY_STATE();
  return h('section', { class: 'streak', 'aria-label': t('streak.label') },
    h('p', { class: 'streak-text' }, before, h('b', { class: 'num streak-n' }, String(days)), after),
    h('ol', { class: 'streak-days', 'aria-label': t('streak.last7') }, last7.map((d) => h('li', { class: 'streak-day', 'data-state': d.state },
      h('i', { class: 'streak-dot', 'aria-hidden': 'true' }),
      h('span', { class: 'visually-hidden' }, `${d.label} ${STATE[d.state]}`)))));
}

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

const lineOf = (rule) => rule.line ?? (rule.group === 'ini' ? 'ini' : 'ref');
const PAD = 24;
const START_PX = 96; // 단어 노선의 출발역 칸
const MOVE_MS = 280; // 역을 가운데로 옮기는 시간(DESIGN: 240~320ms)
let lastDrawn = null; // 직전 그림의 역 위치 { center, pos: Map(한자 → {x, y}) } — 다시 배치할 때 미끄러지듯 옮기려고

/**
 * 탐색 그림 · 규칙으로 보기(규칙 노선도). 좌표는 js/core/layout-transit.js가 계산한다.
 * 입력 {
 *   layout: layoutRules() 결과, rules: rules.json,
 *   nodes: { 한자: { ko, rep, state: unknown|learning|familiar|graduated, today } },
 *   lineInfo: { 규칙ID: { hit, mine } } (백분율, mine은 기록이 없으면 null), href: (한자) => 해시
 * }
 * 데스크톱은 노선 최대 3개를 한 그림에, 스마트폰(640px 미만)은 노선 탭 + 세로 노선 하나(CSS로 전환).
 */
function ruleView({ layout, rules, nodes, lineInfo, href }) {
  const { center, lines, bounds } = layout;
  const ox = -bounds.x + PAD;
  const oy = -bounds.y + PAD;
  const W = bounds.w + PAD * 2;
  const H = bounds.h + PAD * 2;
  const STATE = { unknown: t('state.unknown'), learning: t('state.learning'), familiar: t('state.familiar'), graduated: t('state.graduated') };
  const ruleLine = (id) => lineOf(rules[id]);
  const badgesOf = (ids) => (ids.length ? h('span', { class: 'ev-badges' }, ids.map((id) => ruleBadge(rules[id]))) : null);
  const tag = (n) => h('span', { class: 'ev-tag' }, n.today ? t('explore.todayStation') : t('node.interchange'));

  // 직전 그림에서 옮겨 오는 거리. 처음 그리거나 '동작 줄이기'면 바로 그린다
  const reduce = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const prev = !reduce && lastDrawn && lastDrawn.center !== center && lastDrawn.pos.has(center) ? lastDrawn : null;
  const moving = [];
  const animate = (el, c, x, y) => {
    if (!prev) return el;
    const p = prev.pos.get(c); // 직전 그림에서 그 역이 있던 자리(직전 가운데 역 기준) → 새 자리로
    if (p) el.style.transform = `translate(${p.x - x}px, ${p.y - y}px)`;
    else el.style.opacity = '0'; // 새로 나타나는 역은 흐리게 시작
    moving.push(el);
    return el;
  };

  // ---- 데스크톱: 한 그림 ----
  // SVG는 이름공간이 필요해 문자열로 만든다
  const svg = h('div', {
    class: 'ev-lines',
    html: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${lines.map((l) => `<line class="ev-line" data-line="${ruleLine(l.rule)}"`
      + ` x1="${l.from.x + ox}" y1="${l.from.y + oy}" x2="${l.to.x + ox}" y2="${l.to.y + oy}"/>`).join('')}</svg>`,
  });
  if (prev) {
    svg.style.opacity = '0';
    moving.push(svg);
  }

  const station = (line, s) => {
    const n = nodes[s.char];
    const x0 = Math.min(s.x - 12, s.label.x);
    const y0 = Math.min(s.y - 12, s.label.y);
    const x1 = Math.max(s.x + 12, s.label.x + s.label.w);
    const y1 = Math.max(s.y + 12, s.label.y + s.label.h);
    const el = h('a', {
      class: 'ev-st', href: href(s.char), 'data-c': s.char, 'data-line': ruleLine(line.rule), 'data-s': n.state,
      'data-today': n.today ? '' : null, 'data-side': s.side,
      style: `left:${x0 + ox}px;top:${y0 + oy}px;width:${x1 - x0}px;height:${y1 - y0}px`,
      'aria-label': `${s.char} ${n.ko} ${n.rep ?? ''} · ${STATE[n.state]}`,
    },
    h('i', { class: 'ev-dot', style: `left:${s.x - 12 - x0}px;top:${s.y - 12 - y0}px`, 'aria-hidden': 'true' }),
    h('span', { class: 'ev-lb', style: `left:${s.label.x - x0}px;top:${s.label.y - y0}px;width:${s.label.w}px`, 'aria-hidden': 'true' },
      ja(s.char, { class: 'ev-char' }), h('span', { class: 'ev-read' }, `${n.ko} `, ja(n.rep ?? '')), badgesOf(s.badges)));
    return animate(el, s.char, s.x, s.y);
  };

  const c = nodes[center];
  const size = c.today ? 46 : 34;
  const centerEl = h('div', { class: 'ev-center', 'data-c': center, 'data-today': c.today ? '' : null },
    h('i', { class: 'ev-x', style: `left:${ox - size / 2}px;top:${oy - size / 2}px;width:${size}px;height:${size}px`, 'aria-hidden': 'true' }),
    h('span', { class: 'ev-lb ev-lb-center', style: `left:${ox + 28}px;top:${oy - 74}px` },
      ja(center, { class: 'ev-char' }), h('span', { class: 'ev-read' }, `${c.ko} `, ja(c.rep ?? '')), tag(c)));
  animate(centerEl, center, 0, 0);

  const canvas = h('div', { class: 'ev-canvas', style: `width:${W}px;height:${H}px` },
    svg, lines.flatMap((l) => l.stations.map((s) => station(l, s))), centerEl);

  // 노선 이름표: 배지 · 규칙 이름(→ 규칙 카드) · 적중률 · 내 정답률
  const legend = h('ul', { class: 'ev-legend' }, lines.map((l) => {
    const info = lineInfo[l.rule];
    return h('li', { 'data-rule': l.rule },
      ruleBadge(rules[l.rule]),
      h('a', { class: 'ev-rule-link', href: `#/rules/${l.rule}` }, mixed(rules[l.rule].name)),
      h('span', { class: 'ev-rule-stat muted' }, t('rules.hitShort', { pct: info.hit }), ' · ',
        info.mine === null ? t('explore.mineNone') : t('rules.mineShort', { pct: info.mine })));
  }));

  // ---- 스마트폰: 노선 탭 + 세로 노선 하나 ----
  const panel = h('ol', { class: 'ev-v', id: 'ev-v-panel', role: 'tabpanel' });
  const tabs = h('div', { class: 'ev-tabs', role: 'tablist', 'aria-label': t('explore.lineTabs') });
  const row = (line, char, isCenter = false) => {
    const n = nodes[char];
    const others = isCenter ? lines.map((l) => l.rule).filter((id) => id !== line.rule) : line.stations.find((s) => s.char === char).badges;
    const body = [
      h('i', { class: isCenter ? 'ev-x' : 'ev-dot', 'aria-hidden': 'true' }),
      ja(char, { class: 'ev-char' }),
      h('span', { class: 'ev-read' }, `${n.ko} → `, ja(n.rep ?? ''), isCenter ? [' ', tag(n)] : null),
      badgesOf(others),
      h('span', { class: 'ev-v-state muted' }, STATE[n.state]),
    ];
    return h('li', { 'data-c': char, 'data-s': n.state, 'data-today': n.today ? '' : null, 'data-center': isCenter ? '' : null },
      isCenter ? h('div', { class: 'ev-v-row' }, body) : h('a', { class: 'ev-v-row', href: href(char) }, body));
  };
  const showLine = (i) => {
    const line = lines[i];
    // 위(− 쪽 먼 역) → 가운데 → 아래(+ 쪽 먼 역)
    const minus = line.stations.filter((s) => s.side < 0).reverse();
    const plus = line.stations.filter((s) => s.side > 0);
    panel.dataset.line = ruleLine(line.rule);
    panel.setAttribute('aria-label', rules[line.rule].name);
    panel.replaceChildren(...minus.map((s) => row(line, s.char)), row(line, center, true), ...plus.map((s) => row(line, s.char)));
    for (const [j, b] of [...tabs.children].entries()) b.setAttribute('aria-selected', String(j === i));
  };
  tabs.append(...lines.map((l, i) => h('button', {
    type: 'button', role: 'tab', class: 'ev-tab', 'data-line': ruleLine(l.rule), 'aria-controls': 'ev-v-panel', onclick: () => showLine(i),
  }, ruleBadge(rules[l.rule]), h('span', {}, mixed(rules[l.rule].name)))));
  if (lines.length) showLine(0);

  // 다음 그림을 위해 위치를 기억하고, 옮겨 오는 역은 다음 프레임에 제자리로
  lastDrawn = { center, pos: new Map([[center, { x: 0, y: 0 }], ...lines.flatMap((l) => l.stations.map((s) => [s.char, { x: s.x, y: s.y }]))]) };
  if (moving.length) {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      for (const el of moving) {
        el.style.transition = `transform ${MOVE_MS}ms ease-out, opacity ${MOVE_MS}ms ease-out`;
        el.style.transform = '';
        el.style.opacity = '';
      }
    }));
  }

  // 그림이 상자보다 넓으면(640~1023px) 가운데 역이 보이게 스크롤한다
  const scroll = h('div', { class: 'ev-scroll' }, canvas);
  requestAnimationFrame(() => { scroll.scrollLeft = ox - scroll.clientWidth / 2; });

  return h('div', { class: 'explore-view', 'data-view': 'rules' },
    lines.length
      ? [scroll, tabs, panel, legend]
      : h('p', { class: 'muted' }, mixed(t('explore.noLines', { char: center }))));
}

/**
 * 탐색 그림 · 단어로 보기(단어 노선). 좌표는 js/core/layout-transit.js의 layoutWords가 계산한다.
 * 출발역(96px 검정 칸 + 노란 테두리)에서 가지마다: 단어(알약) → 다른 한자(원) → 대표 단어(2단계, 회색 점선).
 * 노선 색은 --text(규칙 색을 쓰지 않음). 단어를 누르면 펼치거나 접고(onToggle), 한자를 누르면 그 역에서 다시 출발(href).
 * 입력 { layout, nodes: { id: 한자 { ko, rep, state } | 단어 { r, ko, state, good, ff } }, family(음부 점선 켜기), href(한자, 단어), onToggle(단어) }
 */
function wordView({ layout, nodes, family, href, onToggle }) {
  const { center, branches, bounds } = layout;
  const ox = -bounds.x + PAD;
  const oy = -bounds.y + PAD;
  const W = bounds.w + PAD * 2;
  const H = bounds.h + PAD * 2;
  const STATE = { unknown: t('state.unknown'), learning: t('state.learning'), familiar: t('state.familiar'), graduated: t('state.graduated') };
  const pos = new Map([[center, { x: 0, y: 0 }], ...branches.flatMap((b) => b.nodes.map((n) => [n.id, n]))]);

  // 선: 출발역 → 단어 → 한자 … (대표 단어로 가는 마지막 구간은 회색) · 음부 가족은 점선
  const seg = (a, b, cls) => `<line class="${cls}" x1="${a.x + ox}" y1="${a.y + oy}" x2="${b.x + ox}" y2="${b.y + oy}"/>`;
  const lines = branches.flatMap((b) => b.nodes.map((n, i) => seg(i ? b.nodes[i - 1] : { x: 0, y: 0 }, n, n.kind === 'word2' ? 'ev-wline ev-wline-2' : 'ev-wline')));
  const fam = family ? layout.family.map(([a, b]) => seg(pos.get(a), pos.get(b), 'ev-fam')) : [];
  const svg = h('div', {
    class: 'ev-lines',
    html: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${fam.join('')}${lines.join('')}</svg>`,
  });

  const place = (n, w, top, bottom) => `left:${n.x - w / 2 + ox}px;top:${n.y - top + oy}px;width:${w}px;height:${top + bottom}px`;
  const node = (b, n) => {
    const info = nodes[n.id];
    if (n.kind === 'kanji') {
      return h('a', {
        class: 'ev-k', href: href(n.id, b.word), 'data-id': n.id, 'data-s': info.state, 'data-level': n.level,
        style: place(n, 80, 20, 42), 'aria-label': `${n.id} ${info.ko} ${info.rep ?? ''} · ${STATE[info.state]}`,
      }, ja(n.id, { class: 'ev-circle', 'aria-hidden': 'true' }),
      h('span', { class: 'ev-wlb', 'aria-hidden': 'true' }, `${info.ko} `, ja(info.rep ?? '')));
    }
    const body = [ja(n.id, { class: 'ev-pill' }), ja(info.r, { class: 'ev-wlb' }),
      info.good && n.kind === 'word' ? h('span', { class: 'ev-good-tag', 'aria-hidden': 'true' }, t('explore.goodTag')) : null];
    const attrs = {
      'data-id': n.id, 'data-s': info.state, 'data-level': n.level, 'data-good': info.good ? '' : null, 'data-ff': info.ff ? '' : null,
      style: place(n, 120, 20, 44),
    };
    if (n.kind === 'word2') return h('div', { class: 'ev-w ev-w2', ...attrs }, body);
    const open = b.nodes.length > 1;
    return h('button', {
      type: 'button', class: 'ev-w', ...attrs, 'aria-expanded': String(open),
      'aria-label': `${n.id} ${info.r} ${info.ko} · ${STATE[info.state]}${info.good ? ` · ${t('explore.goodWordKey')}` : ''}${info.ff ? ` · ${t('explore.falseKey')}` : ''} · ${open ? t('explore.collapse') : t('explore.expand')}`,
      onclick: () => onToggle(n.id),
    }, body);
  };

  const start = h('div', {
    class: 'ev-start', 'data-id': center,
    style: `left:${ox - START_PX / 2}px;top:${oy - START_PX / 2}px;width:${START_PX}px;height:${START_PX}px`,
  }, ja(center, { class: 'ev-start-char' }), h('span', { class: 'ev-start-tag' }, t('explore.start')));

  const canvas = h('div', { class: 'ev-canvas', style: `width:${W}px;height:${H}px` },
    svg, start, branches.flatMap((b) => b.nodes.map((n) => node(b, n))));
  const scroll = h('div', { class: 'ev-scroll ev-scroll-words' }, canvas);
  requestAnimationFrame(() => { scroll.scrollLeft = ox - scroll.clientWidth / 2; });
  return h('div', { class: 'explore-view', 'data-view': 'words' }, scroll);
}

/** 탐색 그림: view 'rules'(규칙 노선도) | 'words'(단어 노선) */
export function ExploreView(input) {
  return input.view === 'words' ? wordView(input) : ruleView(input);
}
