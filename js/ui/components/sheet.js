// 하단 시트: 손잡이 · 요약 · "정보 열기" 링크. 스마트폰에서 탭 바 바로 위에 붙는다 — DESIGN 6.2·8.1

import { h } from '../dom.js';
import { t } from '../i18n.js';

export function sheet({ summary, href, label }) {
  return h('section', { class: 'sheet', 'aria-label': label },
    h('span', { class: 'sheet-handle', 'aria-hidden': 'true' }),
    h('div', { class: 'sheet-summary' }, summary),
    h('a', { class: 'sheet-open', href }, t('sheet.open')));
}
