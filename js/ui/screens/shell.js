// 공통 화면 뼈대 (DESIGN 6.1): 위쪽 안내판 띠(로고·메뉴 6개·검색) + 본문 + 스마트폰 하단 탭 바

import { h } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { searchBox } from '../components/search-box.js';
import { settingsLink, tabBar, topNav } from '../components/tabbar.js';

function brand() {
  return h('a', { class: 'brand', href: buildHash('today') },
    h('span', { class: 'brand-mark', lang: 'ja', 'aria-hidden': 'true' }, '音'),
    h('span', { class: 'brand-text' }, h('b', {}, t('app.name')), h('small', { class: 'num' }, t('app.sub'))));
}

/** 화면 머리: 제목 · 요약 · 주 버튼 */
export function screenHead({ title, lead = null, actions = [] }) {
  return h('section', { class: 'screen-head' },
    h('div', { class: 'screen-head-text' }, h('h1', {}, title), lead ? h('p', { class: 'screen-lead' }, lead) : null),
    actions);
}

export function renderShell(root, route, screen) {
  const main = h('main', { id: 'main', tabindex: '-1' }, screen);
  root.replaceChildren(
    h('a', { class: 'skip-link', href: '#main', onclick: (e) => { e.preventDefault(); main.focus(); } }, t('app.skip')),
    h('header', { class: 'topbar' },
      brand(),
      topNav(route.name),
      settingsLink(route.name),
      searchBox({ onSubmit: (q) => { if (q) location.hash = buildHash('explore', [], { q }); } })),
    main,
    tabBar(route.name));
}
