// 화면 목록(라우트 이름 → 화면 함수).

import { devScreen } from './dev.js';
import { todayScreen } from './today.js';
import { sessionScreen } from './session.js';
import { settingsScreen } from './settings.js';
import { placementScreen } from './placement.js';
import { mapScreen } from './map.js';
import { rulesScreen } from './rules.js';
import { exploreScreen } from './explore.js';
import { falseScreen } from './false.js';
import { logScreen } from './log.js';

export const SCREENS = {
  today: todayScreen,
  session: sessionScreen,
  placement: placementScreen,
  explore: exploreScreen,
  rules: rulesScreen,
  map: mapScreen,
  false: falseScreen,
  log: logScreen,
  settings: settingsScreen,
  dev: devScreen,
};
