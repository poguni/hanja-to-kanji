// 부팅: 저장소 → 테마 → 라우터. 데이터는 화면이 loadCore()로 기다리고, 나머지 파일은 첫 화면 뒤에 미리 받는다.

import { openStore } from './core/storage.js';
import { applyTheme } from './ui/theme.js';
import { t } from './ui/i18n.js';
import { startRouter } from './ui/router.js';
import { createStore } from './ui/store.js';
import { renderShell } from './ui/screens/shell.js';
import { SCREENS } from './ui/screens/index.js';
import { loadCore, preloadRest } from './ui/data.js';

const dev = ['localhost', '127.0.0.1'].includes(location.hostname);

async function boot() {
  const storage = openStore(window.localStorage);
  const theme = await applyTheme(storage.read('settings').theme, { strict: dev });
  document.title = t('app.name');
  const ui = createStore({ route: null });
  const app = document.getElementById('app');

  startRouter((route) => {
    ui.set({ route });
    renderShell(app, route, SCREENS[route.name]({ route, parts: theme.parts, storage, ui }));
    window.scrollTo(0, 0);
  });
  loadCore().then(() => setTimeout(preloadRest, 0), () => {});
}

boot();
