import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const cells = (page) => page.locator('.map-grid .mc');
const cell = (page, c) => page.locator(`.map-grid .mc[data-c="${c}"]`);

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

test('스마트폰(390px)·CPU 4배 느리게: 2,136칸을 1초 안에 그린다', async ({ page, T }, info) => {
  test.skip(info.project.use.viewport.width !== 390, '390px에서 한 번만 잰다');
  await page.goto('/#/today');
  await expect(page.locator('.today-route')).toBeVisible(); // 데이터는 미리 받아 둔다(그리기만 잰다)
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  const ms = await page.evaluate(() => new Promise((resolve) => {
    const t0 = performance.now();
    location.hash = '#/map';
    const check = () => (document.querySelectorAll('.map-grid .mc').length === 2136
      ? requestAnimationFrame(() => resolve(performance.now() - t0)) // 그린 뒤 첫 프레임까지
      : requestAnimationFrame(check));
    check();
  }));
  console.log(`지도 그리기: ${Math.round(ms)}ms (CPU 4배 느리게)`);
  expect(ms).toBeLessThan(1000);
});

test('진단 결과가 지도 칸 상태에 그대로 반영된다', async ({ page, T }) => {
  const { k: kanji } = await (await page.request.get('/data/kanji.json')).json();
  const n5 = Object.keys(kanji).filter((c) => kanji[c].jlpt === 5);
  await page.goto('/#/placement');
  await page.getByRole('button', { name: '진단 시작' }).click();
  for (let i = 0; i < 15; i++) { // N5는 모두 맞힌다
    const id = await page.locator('.quiz-board').getAttribute('data-card');
    const k = kanji[id.split(':')[1]];
    const want = id.endsWith(':meaning') ? `${k.hun[0] ?? ''} ${k.ko[0]}`.trim() : k.rep;
    await page.keyboard.press(String((await page.locator('.choice-text').allTextContents()).indexOf(want) + 1));
  }
  for (let i = 0; i < 15; i++) await page.getByRole('button', { name: '모르겠음' }).click(); // N4는 모두 모름
  await expect(page.locator('.placement-result')).toBeVisible();

  await page.goto('/#/map');
  await expect(cells(page)).toHaveCount(2136);
  const known = n5.filter((c) => kanji[c].rep).length;
  await expect(page.locator('.map-grid[data-group="5"] .mc[data-s="familiar"]')).toHaveCount(known);
  await expect(page.locator('.map-grid[data-group="4"] .mc[data-s="unknown"]')).toHaveCount(Object.values(kanji).filter((k) => k.jlpt === 4).length);
  await expect(page.locator('.map-summary-title').first()).toHaveText(`N5 정복 ${known}/${n5.length} (${Math.floor((known / n5.length) * 100)}%)`);
  await expect(page.locator('.lp-stop').first()).toHaveAttribute('data-state', known === n5.length ? 'done' : 'current');
  await expect(page.locator('.map-level[open] .map-summary-title')).toHaveText(/^N4/); // 다 못 정복한 첫 급수가 열려 있다
});

test('상태 5종(모름·학습 중·익숙함·졸업·최근 틀림)이 칸에 표시된다', async ({ page, T }) => {
  const card = (stage) => ({ stage, due: '2030-01-01T07:00:00+09:00', lapses: 0, added: '2026-11-01', last: null });
  const t = new Date(Date.now() - 3600e3).toISOString();
  await seed(page, {
    cards: { 'k:一:on': card(2), 'k:二:on': card(6), 'k:三:on': card(8), 'k:四:on': card(2) },
    log: [{ t, card: 'k:四:on', ok: false, ms: 3000, hint: false, rules: [], wrongType: 'long' }],
  });
  await page.goto('/#/map');
  await expect(cell(page, '一')).toHaveAttribute('data-s', 'learning');
  await expect(cell(page, '二')).toHaveAttribute('data-s', 'familiar');
  await expect(cell(page, '三')).toHaveAttribute('data-s', 'graduated');
  await expect(cell(page, '五')).toHaveAttribute('data-s', 'unknown');
  await expect(cell(page, '四')).toHaveAttribute('data-wrong', '');
  await expect(cell(page, '四')).toHaveAttribute('aria-label', '四 학습 중 · 최근 틀림');
  // 모양으로도 구분: 모름은 점선, 학습 중은 실선 테두리
  expect(await cell(page, '五').evaluate((e) => getComputedStyle(e).borderStyle)).toBe('dashed');
  expect(await cell(page, '一').evaluate((e) => getComputedStyle(e).borderStyle)).toBe('solid');
});

test('여러 칸을 골라 학습 목록에 넣으면 오늘의 새 역으로 먼저 나온다', async ({ page, T }) => {
  await page.goto('/#/map');
  await page.locator('.map-summary', { hasText: 'N2 정복' }).click(); // 湾(N2)·浸(N1)이 있는 급수를 연다
  await page.locator('.map-summary', { hasText: 'N1 정복' }).click();
  await cell(page, '湾').click();
  await expect(page.getByRole('link', { name: '정보 열기' })).toHaveAttribute('href', '#/explore?k=%E6%B9%BE');
  await cell(page, '浸').click();
  await expect(page.getByText('2개 선택')).toBeVisible();
  await page.getByRole('button', { name: '학습 목록에 추가' }).click();
  await expect(page.getByText('2개를 학습 목록에 넣었어요.')).toBeVisible();
  expect(await store(page, 'h2k.studylist')).toEqual(['湾', '浸']);
  await page.getByRole('button', { name: '학습 목록에 추가' }).click();
  await expect(page.getByText('이미 배우고 있거나 학습 목록에 있어요')).toBeVisible();

  await page.goto('/#/today');
  await expect(page.locator('.tp-new .tp-kanji').first()).toHaveText('湾');
});

test('정렬을 바꾸면 칸 순서가 바뀐다(가나다순: 가 → 하)', async ({ page, T }) => {
  await page.goto('/#/map');
  const first = () => page.locator('.map-grid[data-group="5"] .mc').first().getAttribute('data-c');
  expect(await first()).toBe('日'); // 빈도순 1위
  await page.getByRole('button', { name: '가나다순' }).click();
  await expect(page.getByRole('button', { name: '가나다순' })).toHaveAttribute('aria-pressed', 'true');
  const { k: kanji } = await (await page.request.get('/data/kanji.json')).json();
  expect(kanji[await first()].ko[0]).toMatch(/^[가-깋]/);
});

test('지도 화면: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음 (칸을 고른 상태 포함)', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/map');
  await expect(cells(page)).toHaveCount(2136);
  await auditPage(page);
  await cell(page, '日').click();
  await auditPage(page);
  expect(errors).toEqual([]);
});
