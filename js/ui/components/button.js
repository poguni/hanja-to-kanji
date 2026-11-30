// 주 버튼(56px)·보조 버튼(48px)·아이콘 버튼(44×44, aria-label 필수) — DESIGN 8.1

import { h } from '../dom.js';
import { icon } from '../icons.js';

export function primaryButton({ label, onClick, arrow = true, disabled = false }) {
  return h('button', { type: 'button', class: 'btn btn-primary', onclick: onClick, disabled },
    h('span', {}, label), arrow ? h('span', { class: 'btn-icon', html: icon('arrow', 20) }) : null);
}

export function secondaryButton({ label, onClick, disabled = false }) {
  return h('button', { type: 'button', class: 'btn btn-secondary', onclick: onClick, disabled }, label);
}

export function iconButton({ name, label, onClick, className = '' }) {
  return h('button', { type: 'button', class: `icon-btn ${className}`.trim(), 'aria-label': label, onclick: onClick, html: icon(name, 20) });
}
