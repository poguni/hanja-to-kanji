// 화면 목록. 아직 만들지 않은 화면은 제목과 "다음 단계에서 열려요" 안내만 보여 준다(구현 계획 M2-2 이후).

import { h } from '../dom.js';
import { t } from '../i18n.js';
import { screenHead } from './shell.js';
import { devScreen } from './dev.js';
import { todayScreen } from './today.js';
import { sessionScreen } from './session.js';
import { settingsScreen } from './settings.js';
import { placementScreen } from './placement.js';
import { mapScreen } from './map.js';
import { rulesScreen } from './rules.js';
import { exploreScreen } from './explore.js';
import { falseScreen } from './false.js';

function upcoming(titleKey) {
  return () => h('div', { class: 'screen' },
    screenHead({ title: t(titleKey) }),
    h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, h('section', { class: 'card' }, h('p', { class: 'muted' }, t('screen.soon'))))));
}

export const SCREENS = {
  today: todayScreen,
  session: sessionScreen,
  placement: placementScreen,
  explore: exploreScreen,
  rules: rulesScreen,
  map: mapScreen,
  false: falseScreen,
  log: upcoming('nav.log'),
  settings: settingsScreen,
  dev: devScreen,
};
