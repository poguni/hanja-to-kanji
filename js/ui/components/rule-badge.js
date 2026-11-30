// 규칙 배지: 노선 번호(1~5) 또는 문자(H·O …), 참고 규칙은 '참고' — DESIGN 3.2·8.1
// 색은 data-line → CSS 토큰(--line-1 … --line-ref). 색 없이도 배지 글자로 규칙을 구별한다.

import { h } from '../dom.js';

/** rule: rules.json의 항목({ group, line, badge, name, ref }). 배지가 없는 결합 규칙은 null */
export function ruleBadge(rule, { size = '' } = {}) {
  if (!rule?.badge) return null;
  const line = rule.line ?? (rule.group === 'ini' ? 'ini' : 'ref');
  return h('span', { class: `badge ${size}`.trim(), 'data-line': line, title: rule.name }, rule.badge);
}
