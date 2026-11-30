// 검색칸: <label> + <input type="search"> — DESIGN 8.1 (검색 동작은 M3-1)

import { h } from '../dom.js';
import { t } from '../i18n.js';
import { icon } from '../icons.js';

export function searchBox({ onSubmit, value = '' } = {}) {
  const input = h('input', { type: 'search', class: 'search-input', placeholder: t('search.placeholder'), value });
  return h('form', {
    class: 'search', role: 'search',
    onsubmit: (e) => {
      e.preventDefault();
      onSubmit?.(input.value.trim());
    },
  }, h('label', { class: 'search-label' },
    h('span', { html: icon('search', 18) }),
    h('span', { class: 'visually-hidden' }, t('search.label')),
    input));
}
