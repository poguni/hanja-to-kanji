// JLPT 정복 지도 (PRD F10): 급수 노선 진행 · 급수별 격자(상용한자 2,136칸) · 정렬 3종 · 칸 선택 → 학습 목록에 추가.
// 자형 비교(F13): 한국 정자체가 다른 칸에 표시 · '자형이 다른 한자만' 필터.
// 칸이 많아 격자는 HTML 문자열 한 번으로 그리고, 누르기는 격자 하나에서 받는다(이벤트 위임).

import { h, ja } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { GROUPS, levelStats, masteryMap, sortCells } from '../../core/mastery.js';
import { addToStudyList } from '../../core/storage.js';
import { primaryButton, secondaryButton } from '../components/button.js';
import { tradBadge } from '../components/trad-badge.js';
import { loadCore } from '../data.js';
import { screenHead } from './shell.js';

const SORTS = ['freq', 'ko', 'family'];
const pct = (n, total) => (total ? Math.floor((n / total) * 100) : 0);

export function mapScreen(ctx) {
  const root = h('div', { class: 'screen map' },
    screenHead({ title: t('nav.map') }),
    h('div', { class: 'screen-body' }, h('p', { class: 'muted', role: 'status' }, t('app.loading'))));
  loadCore().then(
    (data) => draw(root, data, ctx),
    () => root.lastChild.replaceChildren(h('p', { role: 'alert' }, t('app.loadError'))));
  return root;
}

function draw(root, { kanji }, { parts, storage }) {
  const STATE = {
    unknown: t('state.unknown'), learning: t('state.learning'), familiar: t('state.familiar'), graduated: t('state.graduated'),
  };
  const map = masteryMap({ kanji, cards: storage.read('cards'), log: storage.read('log') });
  const stats = levelStats(map);
  const selected = new Set();
  let sort = 'freq';
  let tradOnly = false;

  const groupName = (g) => (g === null ? t('map.extra') : `N${g}`);
  const mastered = (g) => map[g].filter((x) => x.state === 'familiar' || x.state === 'graduated').length;
  const cellHtml = (x) => {
    const trad = kanji[x.char].trad;
    return `<button type="button" class="mc" lang="ja" data-c="${x.char}" data-s="${x.state}"${x.wrong ? ' data-wrong' : ''}${trad ? ' data-trad' : ''}`
      + ` aria-pressed="${selected.has(x.char)}" aria-label="${x.char} ${STATE[x.state]}${x.wrong ? ` · ${t('state.wrong')}` : ''}`
      + `${trad ? ` · ${t('trad.aria', { trad })}` : ''}">${x.char}</button>`;
  };

  // 처음 여는 급수: 아직 다 정복하지 않은 첫 급수
  const openGroup = GROUPS.find((g) => mastered(g) < map[g].length);
  const grids = new Map();
  const levels = GROUPS.map((g) => {
    const n = mastered(g);
    const total = map[g].length;
    const grid = h('div', { class: 'map-grid', 'data-group': String(g) });
    grids.set(g, grid);
    return h('details', { class: 'card map-level', open: g === openGroup },
      h('summary', { class: 'map-summary' },
        h('span', { class: 'map-summary-title' }, t('map.levelTitle', { level: groupName(g), n, total, pct: pct(n, total) })),
        h('span', { class: 'map-bar', style: `--done:${n / Math.max(total, 1)}`, 'aria-hidden': 'true' })),
      grid);
  });
  const paintGrids = () => {
    for (const g of GROUPS) {
      const cells = tradOnly ? map[g].filter((x) => kanji[x.char].trad) : map[g];
      grids.get(g).innerHTML = sortCells(cells, kanji, sort).map(cellHtml).join('');
    }
  };

  // 선택 패널: 하나면 그 한자의 정보, 여럿이면 개수. 학습 목록에 추가 · 선택 해제
  const panel = h('section', { class: 'card map-panel', 'aria-live': 'polite' });
  const message = (text) => panel.querySelector('.map-message')?.replaceChildren(text);
  function paintPanel(note = '') {
    const chars = [...selected];
    if (!chars.length) {
      panel.dataset.empty = '';
      panel.replaceChildren(h('h2', { class: 'card-title' }, t('map.panelTitle')), h('p', { class: 'muted' }, t('map.hint')),
        h('p', { class: 'map-message', role: 'status' }, note));
      return;
    }
    delete panel.dataset.empty;
    const one = chars.length === 1 ? kanji[chars[0]] : null;
    panel.replaceChildren(
      one
        ? h('div', { class: 'map-one' },
          ja(chars[0], { class: 'map-one-char' }),
          h('div', {},
            h('p', { class: 'map-one-ko' }, `${one.hun[0] ?? ''} `, h('b', {}, one.ko[0] ?? ''), tradBadge(one.trad)),
            one.rep ? ja(one.rep, { class: 'map-one-rep' }) : null,
            h('p', { class: 'muted' }, STATE[cellOf(chars[0]).state])),
          h('a', { class: 'map-open', href: buildHash('explore', [], { k: chars[0] }) }, t('sheet.open')))
        : h('p', { class: 'map-count' }, t('map.selected', { n: chars.length }), ' ', ja(chars.slice(0, 12).join(''))),
      h('div', { class: 'settings-actions' },
        primaryButton({ label: t('map.add'), onClick: addToList, arrow: false }),
        secondaryButton({ label: t('map.clear'), onClick: clear })),
      h('p', { class: 'map-message', role: 'status' }, note));
  }
  const cellOf = (c) => map[kanji[c].jlpt ?? null].find((x) => x.char === c);

  function addToList() {
    const fresh = addToStudyList(storage, [...selected].filter((c) => kanji[c].rep));
    message(fresh.length ? t('map.added', { n: fresh.length }) : t('map.addedNone'));
  }
  function clear() {
    for (const c of selected) root.querySelector(`.mc[data-c="${c}"]`)?.setAttribute('aria-pressed', 'false');
    selected.clear();
    paintPanel();
  }
  const onCell = (e) => {
    const cell = e.target.closest('.map-grid .mc');
    if (!cell) return;
    const c = cell.dataset.c;
    if (selected.has(c)) selected.delete(c);
    else selected.add(c);
    cell.setAttribute('aria-pressed', String(selected.has(c)));
    paintPanel();
  };

  const SORT_LABEL = { freq: t('sort.freq'), ko: t('sort.ko'), family: t('sort.family') };
  const sortBox = h('div', { class: 'view-toggle map-sort', role: 'group', 'aria-label': t('sort.label') });
  const paintSort = () => sortBox.replaceChildren(...SORTS.map((s) => h('button', {
    type: 'button', class: 'view-toggle-tab', 'aria-pressed': String(sort === s),
    onclick: () => { sort = s; paintSort(); paintGrids(); },
  }, SORT_LABEL[s])));

  const legend = h('ul', { class: 'map-legend' },
    Object.entries(STATE).map(([s, label]) => h('li', {}, h('span', { class: 'mc mc-sample', 'data-s': s, 'aria-hidden': 'true' }), label)),
    h('li', {}, h('span', { class: 'mc mc-sample', 'data-s': 'learning', 'data-wrong': '', 'aria-hidden': 'true' }), t('state.wrong')),
    h('li', {}, h('span', { class: 'mc mc-sample', 'data-s': 'unknown', 'data-trad': '', 'aria-hidden': 'true' }), t('map.tradLegend')));
  const tradToggle = h('button', {
    type: 'button', class: 'view-toggle-tab map-trad', 'aria-pressed': 'false',
    onclick: () => { tradOnly = !tradOnly; tradToggle.setAttribute('aria-pressed', String(tradOnly)); paintGrids(); },
  }, t('map.tradOnly'));

  const total = stats.reduce((n, l) => n + l.total, 0);
  const done = stats.reduce((n, l) => n + l.mastered, 0);
  const main = h('div', { class: 'col-main', onclick: onCell },
    h('section', { class: 'card map-top' },
      parts.LevelProgress({ levels: stats }),
      h('div', { class: 'map-tools' }, legend, sortBox, h('div', { class: 'view-toggle' }, tradToggle))),
    levels);
  root.replaceChildren(
    screenHead({ title: t('nav.map'), lead: t('map.lead', { n: done, total, pct: pct(done, total) }) }),
    h('div', { class: 'screen-body' }, main, h('div', { class: 'col-side' }, panel)));
  paintSort();
  paintGrids();
  paintPanel();
}
