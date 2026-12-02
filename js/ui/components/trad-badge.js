// 자형 비교 배지 (PRD F13): 일본 신자체와 한국 정자체가 다른 한자에 '정 學'.
// 정자체는 한국 자형으로 보여야 하므로 lang="ko" (DESIGN 4.1).

import { h } from '../dom.js';
import { t } from '../i18n.js';

export function tradBadge(trad) {
  if (!trad) return null;
  return h('span', { class: 'trad-badge', role: 'img', 'aria-label': t('trad.aria', { trad }), title: t('trad.aria', { trad }) },
    h('span', { class: 'trad-badge-label', 'aria-hidden': 'true' }, t('trad.label')),
    h('span', { class: 'trad-badge-char', lang: 'ko', 'aria-hidden': 'true' }, trad));
}
