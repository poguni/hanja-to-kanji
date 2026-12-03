// 서비스 워커: 오프라인 학습(구현 계획 M4-6)
// - 설치할 때 앱·데이터 파일을 모두 캐시에 받아 둔다. 한 번도 열지 않은 화면(예문, 별자리 그림 등)도 오프라인에서 열린다.
// - 요청은 네트워크 먼저: 온라인이면 늘 새 파일을 쓰고 캐시도 바꿔 둔다.
//   네트워크가 안 되거나 WAIT_MS 넘게 답이 없으면(지하철 등) 캐시로 답한다.
// - 데이터 버전(data/kanji.json의 v)이 바뀌면 캐시 전체를 다시 받는다. 아직 안 연 단어·예문 파일도 같은 버전으로 맞춘다.
// FILES는 tests/unit/sw.test.mjs가 실제 파일 목록과 같은지 확인한다(파일을 더하거나 빼면 여기도 고친다).

const CACHE = 'h2k-v1';
const WAIT_MS = 3000;
const FILES = [
  './',
  'index.html',
  'css/base.css',
  'css/components.css',
  'css/screens.css',
  'data/falsefriends.json',
  'data/families.json',
  'data/kanji.json',
  'data/rules.json',
  'data/sentences.json',
  'data/words.json',
  'js/main.js',
  'js/tts.js',
  'js/core/clock.js',
  'js/core/combine.js',
  'js/core/distractors.js',
  'js/core/falsefriends.js',
  'js/core/family.js',
  'js/core/furigana.js',
  'js/core/hangul.js',
  'js/core/kana.js',
  'js/core/layout-transit.js',
  'js/core/mastery.js',
  'js/core/placement.js',
  'js/core/questions.js',
  'js/core/random.js',
  'js/core/recommend.js',
  'js/core/rules.js',
  'js/core/search.js',
  'js/core/session.js',
  'js/core/srs.js',
  'js/core/streak.js',
  'js/core/storage.js',
  'js/core/weakness.js',
  'js/ui/data.js',
  'js/ui/dom.js',
  'js/ui/i18n.js',
  'js/ui/icons.js',
  'js/ui/router.js',
  'js/ui/store.js',
  'js/ui/theme.js',
  'js/ui/components/button.js',
  'js/ui/components/example-sentences.js',
  'js/ui/components/info-board.js',
  'js/ui/components/quiz-choices.js',
  'js/ui/components/rule-badge.js',
  'js/ui/components/search-box.js',
  'js/ui/components/sheet.js',
  'js/ui/components/tabbar.js',
  'js/ui/components/trad-badge.js',
  'js/ui/components/transfer-path.js',
  'js/ui/components/tts-button.js',
  'js/ui/components/view-toggle.js',
  'js/ui/components/warn-card.js',
  'js/ui/screens/dev.js',
  'js/ui/screens/explore.js',
  'js/ui/screens/false.js',
  'js/ui/screens/index.js',
  'js/ui/screens/log.js',
  'js/ui/screens/map.js',
  'js/ui/screens/placement.js',
  'js/ui/screens/rules.js',
  'js/ui/screens/session.js',
  'js/ui/screens/settings.js',
  'js/ui/screens/shell.js',
  'js/ui/screens/today.js',
  'themes/constellation/fonts.json',
  'themes/constellation/parts.css',
  'themes/constellation/parts.js',
  'themes/constellation/strings.ko.json',
  'themes/constellation/tokens.css',
  'themes/transit/fonts.json',
  'themes/transit/parts.css',
  'themes/transit/parts.js',
  'themes/transit/strings.ko.json',
  'themes/transit/tokens.css',
  'vendor/vis-network/vis-network.min.js',
];
const INDEX = new URL('./', self.registration.scope).href;
const KANJI = new URL('data/kanji.json', self.registration.scope).href;

/** 모든 파일을 서버에 다시 물어 캐시에 담는다(바뀌지 않은 파일은 304로 짧게 끝난다) */
const fillCache = (cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: 'no-cache' })));

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then(fillCache).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return; // 글꼴(외부) 등은 건드리지 않는다
  e.respondWith(networkFirst(e));
});

const dataVersion = (res) => res.json().then((d) => d.v, () => null);

/** 받은 응답을 캐시에 담는다. 데이터 버전이 바뀌었으면 캐시 전체를 다시 받는다 */
async function save(cache, key, res) {
  if (key === KANJI) {
    const old = await cache.match(key);
    if (old && (await dataVersion(old)) !== (await dataVersion(res.clone()))) {
      await cache.put(key, res);
      return fillCache(cache);
    }
  }
  return cache.put(key, res);
}

async function networkFirst(e) {
  const { request } = e;
  const cache = await caches.open(CACHE);
  const key = request.mode === 'navigate' ? INDEX : request.url.split('?')[0];
  const network = fetch(request).then((res) => {
    if (res.ok) e.waitUntil(save(cache, key, res.clone()));
    return res;
  });
  e.waitUntil(network.catch(() => {}));
  const cached = await cache.match(key);
  if (!cached) return network;
  return Promise.race([network.catch(() => cached), new Promise((ok) => setTimeout(() => ok(cached), WAIT_MS))]);
}
