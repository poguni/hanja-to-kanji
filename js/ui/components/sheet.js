// 하단 시트: 손잡이 · 요약 · "정보 열기". 스마트폰에서 탭 바 바로 위에 붙는다 — DESIGN 6.2·8.1
// href를 주면 링크, onToggle을 주면 그 자리에서 펼치고 접는 버튼(aria-expanded)이 된다.

import { h } from '../dom.js';
import { t } from '../i18n.js';

export function sheet({ summary, href, label, onToggle, open = false, controls }) {
  const action = onToggle
    ? h('button', { type: 'button', class: 'sheet-open', 'aria-expanded': String(open), 'aria-controls': controls, onclick: onToggle },
      t(open ? 'sheet.close' : 'sheet.open'))
    : h('a', { class: 'sheet-open', href }, t('sheet.open'));
  return h('section', { class: 'sheet', 'aria-label': label },
    h('span', { class: 'sheet-handle', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet-summary' }, summary),
    action);
}
