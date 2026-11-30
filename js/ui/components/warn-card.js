// 경고 카드: 제목 · 내용 · 행동 링크 (노선도: 노란 바탕 경고판 + 노선 배지) — DESIGN 8.1

import { h, mixed } from '../dom.js';
import { ruleBadge } from './rule-badge.js';

/** body는 글자 또는 요소, action: { label, href } */
export function warnCard({ rule = null, title, body, action = null }) {
  return h('section', { class: 'warn-card' },
    rule ? ruleBadge(rule, { size: 'badge-lg' }) : null,
    h('div', { class: 'warn-body' }, h('p', { class: 'warn-title' }, title), h('p', { class: 'warn-text' }, typeof body === 'string' ? mixed(body) : body)),
    action ? h('a', { class: 'warn-action', href: action.href }, action.label) : null);
}
