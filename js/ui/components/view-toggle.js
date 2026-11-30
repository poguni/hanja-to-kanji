// 보기 전환(규칙으로 보기 / 단어로 보기): role="tablist", 버튼 2개 — DESIGN 8.1

import { h } from '../dom.js';
import { t } from '../i18n.js';

export function viewToggle({ value, onChange }) {
  const tab = (view, key) => h('button', {
    type: 'button',
    role: 'tab',
    class: 'view-toggle-tab',
    'aria-selected': String(value === view),
    onclick: () => onChange?.(view),
  }, t(key));
  return h('div', { role: 'tablist', class: 'view-toggle', 'aria-label': t('view.label') },
    tab('rules', 'view.toggleRules'), tab('words', 'view.toggleWords'));
}
