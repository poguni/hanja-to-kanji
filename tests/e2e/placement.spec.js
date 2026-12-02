import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const board = (page) => page.locator('.quiz-board');

/** 정답 보기 번호: 읽기는 대표 음독, 뜻은 '훈 음' (설정 기본: 한국어 뜻) */
async function correctIndex(page, kanji) {
  const char = (await board(page).getAttribute('data-card')).split(':')[1];
  const k = kanji[char];
  const meaning = (await board(page).getAttribute('data-card')).endsWith(':meaning');
  const want = meaning ? `${k.hun[0] ?? ''} ${k.ko[0]}`.trim() : k.rep;
  const texts = await page.locator('.choice-text').allTextContents();
  return texts.indexOf(want);
}

test('첫 실행: 오늘 화면의 안내 → 진단(모두 모르겠음) → 결과 → 오늘 화면', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/today');
  await expect(page.getByText('처음 오셨나요? 수준 진단부터 해 보세요')).toBeVisible();
  await page.locator('.today-welcome').getByRole('button', { name: '진단 시작' }).click();
  await expect(page.locator('.placement-intro')).toBeVisible();
  await auditPage(page);
  await page.getByRole('button', { name: '진단 시작' }).click();

  await expect(page.locator('.session-count')).toHaveText('N5 · 1/15');
  await auditPage(page);
  for (let i = 0; i < 15; i++) await page.getByRole('button', { name: '모르겠음' }).click();

  await expect(page.getByText(T('placement.resultLead', { q: 15, n: 0 }))).toBeVisible();
  await expect(page.locator('.placement-row').first()).toContainText('정답률 0%');
  await auditPage(page);
  expect(await store(page, 'h2k.placement')).toMatchObject({ levels: { N5: 0 } });

  await page.getByRole('button', { name: T('placement.home') }).click();
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(page.locator('.today-welcome')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('N5를 모두 맞히면(키보드) N5 전체가 익숙함 단계로 개통되고 N4로 넘어간다', async ({ page, T }) => {
  const { k: kanji } = await (await page.request.get('/data/kanji.json')).json();
  const n5 = Object.keys(kanji).filter((c) => kanji[c].jlpt === 5 && kanji[c].rep);
  await page.goto('/#/placement');
  await page.getByRole('button', { name: '진단 시작' }).click();
  for (let i = 0; i < 15; i++) {
    const idx = await correctIndex(page, kanji);
    expect(idx).toBeGreaterThanOrEqual(0);
    await page.keyboard.press(String(idx + 1));
  }
  await expect(page.locator('.session-count')).toHaveText('N4 · 1/15');
  for (let i = 0; i < 15; i++) await page.getByRole('button', { name: '모르겠음' }).click();

  await expect(page.getByText(T('placement.resultLead', { q: 30, n: n5.length }))).toBeVisible();
  await expect(page.locator('.placement-row').first()).toContainText(`${n5.length}/${n5.length}자`);
  const cards = await store(page, 'h2k.cards');
  expect(Object.keys(cards).length).toBe(n5.length);
  expect(Object.values(cards).every((c) => c.stage === 5)).toBe(true);
  expect(await store(page, 'h2k.placement')).toMatchObject({ levels: { N5: 1, N4: 0 } });

  // 오늘의 새 역은 N5가 아니라 N4부터
  await page.getByRole('button', { name: T('placement.home') }).click();
  const first = await page.locator('.tp-new .tp-kanji').first().textContent();
  expect(kanji[first].jlpt).toBe(4);
});

test('건너뛰기: 오늘 화면의 안내가 사라지고 다시 나오지 않는다, 설정에서 다시 할 수 있다', async ({ page, T }) => {
  await page.goto('/#/today');
  await page.locator('.today-welcome').getByRole('button', { name: '건너뛰기' }).click();
  await expect(page.locator('.today-welcome')).toHaveCount(0);
  expect(await store(page, 'h2k.placement')).toMatchObject({ skipped: true });
  await page.reload();
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(page.locator('.today-welcome')).toHaveCount(0);

  await page.goto('/#/settings');
  await page.getByRole('link', { name: '수준 진단 다시 하기' }).click();
  await expect(page.locator('.placement-intro')).toBeVisible();
  await page.getByRole('button', { name: '건너뛰기' }).click();
  await expect(page.locator('.today-route')).toBeVisible();
});
