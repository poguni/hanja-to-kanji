// 한자 별자리 테마 전용 부품 (DESIGN 8.2, 시안 C). 노선도 테마와 같은 입력을 받고 모양만 다르다.
// 화면 쪽 코드·테스트가 쓰는 의미 표시(.tp-stop·.lp-stop·.ev-st·.ev-w 등과 data-*)는 두 테마가 같게 둔다.
// Streak(달의 위상)는 연속 학습일(F15)과 함께 M5-1에서 추가한다.

import { h, ja, mixed } from '../../js/ui/dom.js';
import { t } from '../../js/ui/i18n.js';
import { ruleBadge } from '../../js/ui/components/rule-badge.js';

const STATE = () => ({ unknown: t('state.unknown'), learning: t('state.learning'), familiar: t('state.familiar'), graduated: t('state.graduated') });
const small = () => typeof matchMedia === 'function' && matchMedia('(max-width: 639px)').matches;
const pct = (n, total) => (total ? Math.floor((n / total) * 100) : 0);

/**
 * 오늘의 진행: 진행 고리(지름 230px, 금색 진행분) + 가운데 남은 개수 + 둘레의 새 별.
 * 입력 { reviews: { total, done }, newKanji: [{ char, ko, rules, done? }], etaMin }
 */
export function TodayProgress({ reviews, newKanji, etaMin }) {
  const stops = [{ kind: 'end', done: true, label: t('progress.depart') }];
  if (reviews.total > 0) stops.push({ kind: 'review', done: reviews.done >= reviews.total, label: t('progress.reviewsLong', { n: reviews.total }) });
  for (const k of newKanji) stops.push({ kind: 'new', done: Boolean(k.done), kanji: k });
  stops.push({ kind: 'end', done: false, label: t('progress.result') });
  const current = stops.findIndex((s) => !s.done);

  const total = reviews.total + newKanji.length;
  const done = Math.min(reviews.done, reviews.total) + newKanji.filter((k) => k.done).length;
  const left = total - done;
  // 새 별은 고리 둘레(위쪽 반원)에 같은 간격으로
  const stars = stops.filter((s) => s.kind === 'new');
  const angle = (i) => Math.PI + ((i + 1) / (stars.length + 1)) * Math.PI;

  return h('section', { class: 'today-progress cs-today', 'aria-label': t('progress.label'), 'data-eta': etaMin },
    h('div', { class: 'cs-ring', style: `--done:${total ? done / total : 0}`, 'aria-hidden': 'true' },
      h('div', { class: 'cs-ring-in' }, h('span', { class: 'cs-ring-num num' }, String(left)), h('span', { class: 'cs-ring-label' }, t('progress.eta', { n: etaMin })))),
    h('ol', { class: 'tp-line cs-stops' }, stops.map((s, i) => {
      const state = i < current ? 'passed' : i === current ? 'current' : 'ahead';
      const at = s.kind === 'new' ? stars.indexOf(s) : -1;
      const style = at >= 0 ? `--x:${Math.cos(angle(at)) * 132}px;--y:${Math.sin(angle(at)) * 132}px` : null;
      return h('li', { class: `tp-stop tp-${s.kind}`, 'data-state': state, 'aria-current': state === 'current' ? 'step' : null, style },
        s.kind === 'new'
          ? [ja(s.kanji.char, { class: 'tp-kanji cs-star', 'data-s': s.done ? 'learning' : 'unknown' }),
            h('span', { class: 'tp-ko' }, s.kanji.ko)]
          : h('span', { class: 'tp-name' }, s.label));
    })));
}

/**
 * 급수 진행: 급수별 고리 5개(64px). N5~N3은 금색, N2·N1은 하늘색 진행분.
 * 입력 { levels: [{ level: 'N5', mastered, total }] }
 */
export function LevelProgress({ levels }) {
  const stateOf = (l) => (l.total && l.mastered >= l.total ? 'done' : l.mastered > 0 ? 'current' : 'ahead');
  return h('section', { class: 'level-progress cs-levels', 'aria-label': t('level.label') },
    h('ol', { class: 'lp-line' }, levels.map((l) => {
      const p = pct(l.mastered, l.total);
      return h('li', { class: 'lp-stop', 'data-state': stateOf(l), 'aria-label': t('level.stop', { level: l.level, n: l.mastered, total: l.total, pct: p }) },
        h('span', { class: 'cs-lring', 'data-far': ['N2', 'N1'].includes(l.level) ? '' : null, style: `--done:${l.total ? l.mastered / l.total : 0}`, 'aria-hidden': 'true' },
          h('span', { class: 'num' }, `${p}%`)),
        h('span', { class: 'lp-name num', 'aria-hidden': 'true' }, l.level));
    })));
}

// ---- 탐색 그림 · 규칙으로 보기(규칙 궤도) ----
// 가운데 별을 두고 규칙마다 동심원 궤도 하나. 궤도 위 별은 같은 간격, 궤도 밝기는 내 정답률(흐린 궤도 = 65% 미만).
const ORBITS = { big: { size: 600, r: [130, 200, 270], star: 46 }, small: { size: 346, r: [72, 116, 160], star: 44 } };
const orbitLevel = (mine) => (mine === null ? 'mid' : mine >= 80 ? 'strong' : mine >= 65 ? 'mid' : 'dim');

function orbitView({ layout, rules, nodes, lineInfo, href }) {
  const { center, lines } = layout;
  const g = small() ? ORBITS.small : ORBITS.big;
  const mid = g.size / 2;
  const S = STATE();
  const tag = (n) => h('span', { class: 'ev-tag' }, n.today ? t('explore.todayStation') : t('node.interchange'));

  const orbits = lines.map((l, i) => {
    const r = g.r[i];
    const level = orbitLevel(lineInfo[l.rule].mine);
    const n = l.stations.length;
    const start = -Math.PI / 2 + Math.PI / Math.max(n, 1) + i * 0.35; // 궤도 이름표(맨 위)를 비켜 놓는다
    const stars = l.stations.map((s, j) => {
      const a = start + (j / n) * Math.PI * 2;
      const x = mid + Math.cos(a) * r;
      const y = mid + Math.sin(a) * r;
      const node = nodes[s.char];
      return h('a', {
        class: 'ev-st cs-star', href: href(s.char), 'data-c': s.char, 'data-s': node.state, 'data-today': node.today ? '' : null,
        'data-dual': s.badges.length ? '' : null, style: `left:${x - g.star / 2}px;top:${y - g.star / 2}px;width:${g.star}px;height:${g.star}px`,
        'aria-label': `${s.char} ${node.ko} ${node.rep ?? ''} · ${S[node.state]}`,
      }, ja(s.char, { class: 'ev-char', 'aria-hidden': 'true' }),
      h('span', { class: 'cs-star-lb', 'aria-hidden': 'true' }, `${node.ko} `, ja(node.rep ?? ''),
        s.badges.length ? h('span', { class: 'ev-badges' }, s.badges.map((id) => ruleBadge(rules[id]))) : null));
    });
    return {
      ring: h('i', { class: 'cs-orbit', 'data-level': level, 'data-rule': l.rule, style: `width:${r * 2}px;height:${r * 2}px;left:${mid - r}px;top:${mid - r}px`, 'aria-hidden': 'true' }),
      label: h('span', { class: 'cs-orbit-tag', style: `left:${mid}px;top:${mid - r}px`, 'aria-hidden': 'true' }, ruleBadge(rules[l.rule])),
      stars,
    };
  });

  const c = nodes[center];
  const centerEl = h('div', { class: 'ev-center cs-center', 'data-c': center, 'data-s': c.state, 'data-today': c.today ? '' : null },
    ja(center, { class: 'ev-char' }), h('span', { class: 'cs-center-lb' }, `${c.ko} `, ja(c.rep ?? ''), ' ', tag(c)));

  const canvas = h('div', { class: 'ev-canvas cs-sky', style: `width:${g.size}px;height:${g.size}px` },
    orbits.map((o) => o.ring), orbits.map((o) => o.label), centerEl, orbits.flatMap((o) => o.stars));

  // 궤도 이름표: 배지 · 규칙 이름(→ 규칙 카드) · 적중률 · 내 정답률 · 궤도 밝기
  const legend = h('ul', { class: 'ev-legend' }, lines.map((l) => {
    const info = lineInfo[l.rule];
    return h('li', { 'data-rule': l.rule, 'data-level': orbitLevel(info.mine) },
      ruleBadge(rules[l.rule]),
      h('a', { class: 'ev-rule-link', href: `#/rules/${l.rule}` }, mixed(rules[l.rule].name)),
      h('span', { class: 'ev-rule-stat muted' }, t('rules.hitShort', { pct: info.hit }), ' · ',
        info.mine === null ? t('explore.mineNone') : t('rules.mineShort', { pct: info.mine })));
  }));

  const scroll = h('div', { class: 'ev-scroll' }, canvas);
  requestAnimationFrame(() => { scroll.scrollLeft = (g.size - scroll.clientWidth) / 2; });
  return h('div', { class: 'explore-view', 'data-view': 'rules' },
    lines.length ? [scroll, legend] : h('p', { class: 'muted' }, mixed(t('explore.noLines', { char: center }))));
}

// ---- 탐색 그림 · 단어로 보기(별자리) — vis-network(지연 로드) ----
// 배치는 노선도와 같은 layoutWords 결과를 시작 위치로 쓰고, 물리 계산으로 별자리처럼 풀어 놓은 뒤 멈춘다.
// 캔버스에는 키보드로 닿을 수 없으므로, 같은 별을 아래 '별 목록'에 단추·링크로 함께 둔다(누르면 같은 동작).
// 연속 학습 문구 '연속 {n}일째 운행'을 숫자 앞뒤로 나눈다(숫자만 강조)
const around = (n) => t('streak', { n: '\u0000' }).split('\u0000');
const DAY_STATE = () => ({ done: t('streak.done'), rest: t('streak.rest'), miss: t('streak.miss'), today: t('streak.today') });

/**
 * 연속 학습: '연속 관측' + 큰 숫자 + 최근 7일 달의 위상(DESIGN 8.2). 날마다 위상이 차오르고, 오늘 아직 안 했으면 점선 달.
 * 학습함은 금색 달, 쉬기권은 흐린 달, 빠뜨린 날은 테두리만. 입력은 노선도와 같다.
 */
export function Streak({ days, last7 }) {
  const [before, after] = around(days);
  const STATE = DAY_STATE();
  return h('section', { class: 'streak cs-streak', 'aria-label': t('streak.label') },
    h('p', { class: 'streak-text' },
      h('span', { class: 'cs-streak-label' }, before.trim()), ' ',
      h('b', { class: 'num streak-n' }, String(days)), h('span', { class: 'cs-streak-unit' }, after)),
    h('ol', { class: 'streak-days cs-moons', 'aria-label': t('streak.last7') }, last7.map((d, i) => h('li', { class: 'streak-day', 'data-state': d.state, 'data-phase': String(i) },
      h('i', { class: 'streak-dot cs-moon', 'aria-hidden': 'true' }),
      h('span', { class: 'visually-hidden' }, `${d.label} ${STATE[d.state]}`)))));
}

export const GLOW_LIMIT = 40; // 스마트폰에서 별이 이보다 많으면 빛(그림자)을 끈다 (DESIGN 3.3)
export const glowOn = (phone, stars) => !(phone && stars > GLOW_LIMIT);
const VIS_SRC = new URL('../../vendor/vis-network/vis-network.min.js', import.meta.url).href;
let visLoading = null;
let network = null;

function loadVis() {
  if (window.vis?.Network) return Promise.resolve(window.vis);
  visLoading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = VIS_SRC;
    s.onload = () => resolve(window.vis);
    s.onerror = () => { visLoading = null; reject(new Error('vis-network')); };
    document.head.append(s);
  });
  return visLoading;
}

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function skyView({ layout, nodes, family, href, onToggle }) {
  const { center, branches } = layout;
  const S = STATE();
  const all = branches.flatMap((b) => b.nodes.map((n) => ({ ...n, branch: b })));
  const glow = glowOn(small(), all.length + 1);

  // 별 목록(접근성·작은 화면): 단어는 펼치기 단추, 한자는 그 별에서 다시 시작하는 링크, 2단계 단어는 글자만
  const item = (n) => {
    const info = nodes[n.id];
    if (n.kind === 'kanji') {
      return h('li', {}, h('a', {
        class: 'ev-k', href: href(n.id, n.branch.word), 'data-id': n.id, 'data-s': info.state, 'data-level': n.level,
        'aria-label': `${n.id} ${info.ko} ${info.rep ?? ''} · ${S[info.state]}`,
      }, ja(n.id, { class: 'cs-chip-char', 'aria-hidden': 'true' }), h('span', { class: 'cs-chip-sub', 'aria-hidden': 'true' }, `${info.ko} `, ja(info.rep ?? ''))));
    }
    const body = [ja(n.id, { class: 'cs-chip-char' }), ja(info.r, { class: 'cs-chip-sub' }),
      info.good && n.kind === 'word' ? h('span', { class: 'ev-good-tag', 'aria-hidden': 'true' }, t('explore.goodTag')) : null];
    const attrs = { 'data-id': n.id, 'data-s': info.state, 'data-level': n.level, 'data-good': info.good ? '' : null, 'data-ff': info.ff ? '' : null };
    if (n.kind === 'word2') return h('li', {}, h('div', { class: 'ev-w ev-w2', ...attrs }, body));
    const open = n.branch.nodes.length > 1;
    return h('li', {}, h('button', {
      type: 'button', class: 'ev-w', ...attrs, 'aria-expanded': String(open),
      'aria-label': `${n.id} ${info.r} ${info.ko} · ${S[info.state]}${info.good ? ` · ${t('explore.goodWordKey')}` : ''}${info.ff ? ` · ${t('explore.falseKey')}` : ''} · ${open ? t('explore.collapse') : t('explore.expand')}`,
      onclick: () => onToggle(n.id),
    }, body));
  };
  const list = h('ol', { class: 'cs-star-list' }, all.map(item));
  const start = h('div', { class: 'ev-start cs-start', 'data-id': center }, ja(center, { class: 'ev-start-char' }), h('span', { class: 'ev-start-tag' }, t('explore.start')));
  const sky = h('div', { class: 'cs-sky cs-net', 'data-glow': glow ? 'on' : 'off', 'aria-hidden': 'true' });

  loadVis().then((vis) => {
    if (!sky.isConnected) return; // 그사이 다시 그렸으면 이 그림은 버린다
    network?.destroy();
    const color = {
      on: css('--accent'), ink: css('--accent-ink'), sky: css('--learning'), off: css('--unknown-line'),
      bg: css('--bg'), text: css('--text'), muted: css('--text-muted'), coral: css('--star-family'), known: css('--link-known'), line: css('--line-soft'),
    };
    const known = (s) => s === 'familiar' || s === 'graduated';
    const starOf = (state, size, label, shape, fontSize) => ({
      shape, label, size, font: { face: css('--font-ja'), size: fontSize, color: known(state) ? color.ink : state === 'learning' ? color.sky : color.muted },
      color: { background: known(state) ? color.on : color.bg, border: known(state) ? color.on : state === 'learning' ? color.sky : color.off },
      borderWidth: state === 'learning' ? 2 : 1.5, shapeProperties: { borderDashes: state === 'unknown' ? [4, 3] : false },
      shadow: glow && state !== 'unknown' ? { enabled: true, color: known(state) ? color.on : color.sky, size: 18, x: 0, y: 0 } : { enabled: false },
    });
    const scale = 1.1;
    const visNodes = [{ id: center, x: 0, y: 0, fixed: true, ...starOf(nodes[center].state === 'unknown' ? 'learning' : nodes[center].state, 38, center, 'circle', 36), widthConstraint: { minimum: 76 } }];
    for (const n of all) {
      const info = nodes[n.id];
      const size = n.kind === 'kanji' ? 30 : n.kind === 'word' ? 25 : 18; // 한자 별 76px · 단어 별 50px · 2단계 36px (DESIGN 8.2)
      const font = n.kind === 'kanji' ? 26 : n.kind === 'word' ? 18 : 14;
      visNodes.push({ id: n.id, x: n.x * scale, y: n.y * scale, ...starOf(info.state, size, n.id, n.kind === 'kanji' ? 'circle' : 'box', font), widthConstraint: { minimum: size * 2 }, margin: 10 });
    }
    const edges = branches.flatMap((b) => b.nodes.map((n, i) => {
      const from = i ? b.nodes[i - 1].id : center;
      const both = known(nodes[from]?.state) && known(nodes[n.id].state);
      const good = nodes[n.id].good || nodes[from]?.good;
      return { from, to: n.id, color: { color: both ? color.known : good ? color.sky : color.line }, dashes: good && !both ? [6, 6] : false, width: both ? 2 : 1.2 };
    }));
    if (family) for (const [a, b] of layout.family) edges.push({ from: a, to: b, color: { color: color.coral }, dashes: [3, 5], width: 1.2 });
    network = new vis.Network(sky, { nodes: visNodes, edges }, {
      autoResize: true,
      physics: { enabled: true, solver: 'barnesHut', barnesHut: { springLength: 120, avoidOverlap: 0.6 }, stabilization: { iterations: 120, fit: true } },
      interaction: { hover: true, dragView: true, zoomView: false, keyboard: false },
      edges: { smooth: false },
    });
    network.once('stabilizationIterationsDone', () => network.setOptions({ physics: false }));
    network.on('click', (e) => {
      const id = e.nodes[0];
      const n = all.find((x) => x.id === id);
      if (!n) return;
      if (n.kind === 'kanji') location.hash = href(n.id, n.branch.word);
      else if (n.kind === 'word') onToggle(n.id);
    });
    sky.dataset.ready = '';
  }, () => { sky.dataset.failed = ''; sky.replaceChildren(h('p', { class: 'muted' }, t('app.loadError'))); });

  return h('div', { class: 'explore-view', 'data-view': 'words' }, h('div', { class: 'cs-sky-wrap' }, sky, start), list);
}

/** 탐색 그림: view 'rules'(규칙 궤도) | 'words'(별자리) */
export function ExploreView(input) {
  return input.view === 'words' ? skyView(input) : orbitView(input);
}
