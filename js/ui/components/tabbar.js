// 메뉴: 위쪽 안내판 띠의 메뉴 6개와 스마트폰 하단 탭 바 5칸 — DESIGN 6.1·8.1, PRD 11.1
// 순서는 두 테마가 같다: 오늘 · 탐색 · 규칙 · 지도 · 주의 어휘 · 기록 (탭: … · 지도 · 더보기)

import { h } from '../dom.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';
import { buildHash } from '../router.js';

export const MENU = [
  { route: 'today', key: 'nav.today', icon: 'today' },
  { route: 'explore', key: 'nav.explore', icon: 'explore' },
  { route: 'rules', key: 'nav.rules', icon: 'rules' },
  { route: 'map', key: 'nav.map', icon: 'map' },
  { route: 'false', key: 'nav.false', icon: 'false' },
  { route: 'log', key: 'nav.log', icon: 'log' },
];
export const TABS = [...MENU.slice(0, 4), { route: 'settings', key: 'nav.more', icon: 'more', also: ['false', 'log'] }];

/** 지금 화면이 어느 메뉴에 속하는지 (세션은 '오늘') */
const owner = (route) => (route === 'session' ? 'today' : route);

const current = (item, route) => item.route === owner(route) || (item.also ?? []).includes(route);

export function topNav(route) {
  return h('nav', { class: 'topnav', 'aria-label': t('nav.label') },
    MENU.map((item) => h('a', {
      href: buildHash(item.route),
      'aria-current': item.route === owner(route) ? 'page' : null,
    }, t(item.key))));
}

/** 640px 이상의 설정 링크: 학습 메뉴 6개와 떨어뜨려 띠 오른쪽 끝(별자리 레일은 맨 아래)에 둔다. 스마트폰은 탭 바의 '더보기' */
export function settingsLink(route) {
  return h('a', {
    class: 'topbar-settings',
    href: buildHash('settings'),
    title: t('nav.settings'),
    'aria-current': route === 'settings' ? 'page' : null,
  }, h('span', { html: icon('settings') }), h('span', { class: 'topbar-settings-text' }, t('nav.settings')));
}

export function tabBar(route) {
  return h('nav', { class: 'tabbar', 'aria-label': t('nav.tabLabel') },
    TABS.map((item) => h('a', {
      href: buildHash(item.route),
      'aria-current': current(item, route) ? 'page' : null,
    }, h('span', { html: icon(item.icon) }), h('span', {}, t(item.key)))));
}
