// 부팅: 저장소 → 테마 → 라우터. 데이터는 화면이 loadCore()로 기다리고, 나머지 파일은 첫 화면 뒤에 미리 받는다.

import { openStore } from './core/storage.js';
import { applyTheme, THEME_EVENT } from './ui/theme.js';
import { t } from './ui/i18n.js';
import { startRouter } from './ui/router.js';
import { createStore } from './ui/store.js';
import { renderShell } from './ui/screens/shell.js';
import { SCREENS } from './ui/screens/index.js';
import { loadCore, preloadRest } from './ui/data.js';
import { createTts } from './tts.js';

const dev = ['localhost', '127.0.0.1'].includes(location.hostname);

async function boot() {
  const storage = openStore(window.localStorage);
  let theme = await applyTheme(storage.read('settings').theme, { strict: dev });
  document.title = t('app.name');
  const ui = createStore({ route: null });
  // 일본어 음성이 있을 때만 발음 듣기 버튼을 보인다(<html data-tts="on">)
  const tts = createTts({
    getSettings: () => storage.read('settings').tts,
    onChange: (on) => { document.documentElement.dataset.tts = on ? 'on' : 'off'; },
  });
  const app = document.getElementById('app');

  const render = (route) => renderShell(app, route, SCREENS[route.name]({ route, parts: theme.parts, storage, ui, tts }));
  startRouter((route) => {
    ui.set({ route });
    render(route);
    window.scrollTo(0, 0);
  });
  // 테마 전환(PRD F19): 다시 받지 않고 지금 화면을 새 테마로 다시 그린다. 고른 한자·탐색 경로는 주소에, 퀴즈 진행은 저장소에 있어 그대로 이어진다
  window.addEventListener(THEME_EVENT, async (e) => {
    theme = await applyTheme(e.detail, { strict: dev });
    document.title = t('app.name');
    const y = window.scrollY;
    render(ui.get().route);
    window.scrollTo(0, y);
  });
  loadCore().then(() => setTimeout(preloadRest, 0), () => {});
  // 오프라인 학습(구현 계획 M4-6): 앱·데이터 파일을 캐시해 두는 서비스 워커
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}

boot();
