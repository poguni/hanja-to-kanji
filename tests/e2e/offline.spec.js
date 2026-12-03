import { test, expect, isTransit } from './fixtures.js';
import { auditPage } from './audit.js';

// 오프라인 학습(구현 계획 M4-6). 다른 테스트는 서비스 워커를 막아 두고, 여기서만 켠다.
test.use({ serviceWorkers: 'allow' });

const due = (c) => [`k:${c}:on`, { stage: 2, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' }];

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

/** 온라인에서 한 번 열어 서비스 워커가 파일을 다 받고 이 페이지를 맡을 때까지 기다린다 */
async function installOnline(page, hash = 'today') {
  await page.goto(`/#/${hash}`);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

const cachedText = (page, path) => page.evaluate(async (p) => {
  const res = await (await caches.open('h2k-v1')).match(new URL(p, location.href).href);
  return res ? res.text() : null;
}, path);

test('오프라인에서 새로 고쳐도 열리고, 세션 하나(새 한자 포함)를 끝까지 푼다', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seed(page, { cards: Object.fromEntries([...'一二'].map(due)), settings: { newPerDay: 1 } });
  await installOnline(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('main h1')).toBeVisible();
  await page.goto('/#/session');
  await expect(page.locator('.quiz-board')).toBeVisible();
  for (let i = 0; i < 40 && !(await page.locator('.session-result').isVisible()); i++) {
    await page.keyboard.press((await page.locator('.choice:not([disabled])').count()) ? '1' : 'Enter');
  }
  await expect(page.locator('.session-result')).toBeVisible();
  const session = await page.evaluate(() => JSON.parse(localStorage.getItem('h2k.session')));
  expect(session.items.some((i) => i.kind === 'new')).toBe(true);
  expect(session.pos).toBe(session.items.length);
  expect(errors).toEqual([]);
});

test('온라인에서 한 번도 열지 않은 화면(단어 보기·예문·지도·규칙 약점)도 오프라인에서 열린다', async ({ page, context }, info) => {
  await seed(page, { placement: { done: true } });
  await installOnline(page);
  await context.setOffline(true);

  await page.goto('/#/explore?k=%E7%94%9F&view=words');
  if (isTransit(info)) await expect(page.locator('.ev-start')).toBeVisible();
  else await expect(page.locator('.cs-net')).toHaveAttribute('data-ready', ''); // 앱 안의 vis-network
  await page.goto('/#/explore?k=%E5%AE%89');
  const row = page.locator('.explore-word').filter({ has: page.locator('.explore-word-w', { hasText: /^安全$/ }) });
  await row.getByRole('button', { name: '예문' }).click();
  await expect(row.locator('.ex').first()).toBeVisible(); // data/sentences.json
  await auditPage(page);
  for (const hash of ['map', 'rules/weak', 'false', 'settings']) {
    await page.goto(`/#/${hash}`);
    await expect(page.locator('main h1')).toBeVisible();
  }
});

test('데이터 버전이 바뀌면 아직 안 연 파일까지 캐시 전체를 새로 받는다', async ({ page, context }) => {
  await installOnline(page);
  const before = await cachedText(page, 'data/sentences.json');
  expect(before).not.toBeNull(); // 설치할 때 미리 받아 둠

  // 서버의 데이터가 새 버전으로 바뀐 상황
  await context.route('**/data/kanji.json', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: { ...body, v: '2099.01' } });
  });
  await context.route('**/data/sentences.json', (route) => route.fulfill({ json: { v: '2099.01', s: {} } }));
  await page.reload();
  await expect.poll(() => cachedText(page, 'data/sentences.json')).toBe(JSON.stringify({ v: '2099.01', s: {} }));
  expect(JSON.parse(await cachedText(page, 'data/kanji.json')).v).toBe('2099.01');
});
