// 부팅: 저장소 → 테마 → 라우터. (데이터 로드는 M1-3에서 오늘 화면과 함께 붙인다)

import { openStore } from './core/storage.js';
import { applyTheme } from './ui/theme.js';
import { t } from './ui/i18n.js';
import { startRouter } from './ui/router.js';
import { createStore } from './ui/store.js';
import { renderShell } from './ui/screens/shell.js';
import { SCREENS } from './ui/screens/index.js';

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
}

boot();
