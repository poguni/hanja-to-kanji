import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const isMobile = (info) => info.project.use.viewport.width < 1024;

/** 데스크톱은 위쪽 띠의 검색칸, 스마트폰은 화면 머리의 검색칸 */
async function searchFor(page, info, q) {
  const box = isMobile(info) ? page.locator('.explore-search input') : page.locator('.topbar .search-input');
  await box.fill(q);
  await box.press('Enter');
}

/** 역 정보 열기(스마트폰은 시트를 펼친다) */
async function openDetail(page, info) {
  if (isMobile(info)) await page.locator('.explore-side .sheet-open').click();
  await expect(page.locator('.explore-detail .board')).toBeVisible();
}

test("한국 한자음 '학'으로 찾고 学을 누르면 역 정보가 나온다", async ({ page, T }, info) => {
  await page.goto('/#/explore');
  await searchFor(page, info, '학');
  await expect(page.locator('.explore-results .card-title')).toHaveText("'학' 검색 결과");
  await page.locator('.explore-kanji', { hasText: '学' }).click();
  await expect(page).toHaveURL(/k=%E5%AD%A6/);
  await openDetail(page, info);
  await expect(page.locator('.explore-detail .board-char')).toHaveText('学');
  await expect(page.locator('.explore-facts')).toContainText('ガク (がく)');
  await expect(page.locator('.explore-facts')).toContainText('한국 정자체');
});

test('정자체 學으로 찾으면 学의 역 정보가 바로 열린다', async ({ page, T }, info) => {
  await page.goto('/#/explore?q=%E5%AD%B8');
  await openDetail(page, info);
  await expect(page.locator('.explore-detail .board-char')).toHaveText('学');
  await expect(page.locator('.explore-trad')).toHaveText('學');
});

test("영어 뜻 'airport'로 찾으면 空港이 맨 앞, 단어의 한자로 역 정보를 연다", async ({ page, T }, info) => {
  await page.goto('/#/explore');
  await searchFor(page, info, 'airport');
  const first = page.locator('.explore-results .explore-word').first();
  await expect(first.locator('.explore-word-w')).toHaveText('空港');
  await first.getByRole('link', { name: '港' }).click();
  await openDetail(page, info);
  await expect(page.locator('.explore-detail .board-char')).toHaveText('港');
});

test('역 정보: 규칙 배지(✓ 규칙형/⚠ 예외)는 규칙 카드로 가고, 학습 목록에 넣을 수 있다', async ({ page, T }, info) => {
  await page.goto('/#/explore?k=%E5%9B%BD'); // 国: 받침 ㄱ ✓, 모음 ㅜ ⚠
  await openDetail(page, info);
  const rules = page.locator('.explore-detail .board-rules li');
  await expect(rules.filter({ hasText: '받침 ㄱ' })).toContainText('✓ 규칙형');
  await expect(rules.filter({ hasText: '⚠ 예외' })).toHaveCount(1);
  await expect(page.locator('.explore-facts')).toContainText('N');
  await expect(page.locator('.explore-study')).toContainText('지금 상태: 모름');
  await page.getByRole('button', { name: '학습 목록에 추가' }).click();
  await expect(page.locator('.explore-message')).toContainText('학습 목록에 넣었어요');
  expect(await store(page, 'h2k.studylist')).toEqual(['国']);
  await page.reload();
  await openDetail(page, info);
  await expect(page.locator('.explore-study')).toContainText('학습 목록에 있어요');

  await rules.filter({ hasText: '받침 ㄱ' }).getByRole('link').click();
  await expect(page).toHaveURL(/#\/rules\/fin_k$/);
});

test('정복 지도의 "정보 열기"로 그 한자의 역 정보가 열린다', async ({ page, T }, info) => {
  await page.goto('/#/map');
  await page.locator('.map-grid .mc[data-c="学"]').click(); // 처음에 펼쳐진 N5 묶음
  await page.locator('.map-open').click();
  await openDetail(page, info);
  await expect(page.locator('.explore-detail .board-char')).toHaveText('学');
});

test('스마트폰: 시트가 탭 바 바로 위에 붙고, "정보 열기"로 펼치고 "접기"로 접는다', async ({ page, T }, info) => {
  test.skip(!isMobile(info), '스마트폰 너비에서만');
  await page.goto('/#/explore?k=%E6%B8%AF');
  const side = page.locator('.explore-side');
  const tabbar = page.locator('.tabbar');
  const gap = async () => (await tabbar.boundingBox()).y - ((await side.boundingBox()).y + (await side.boundingBox()).height);
  expect(Math.abs(await gap())).toBeLessThanOrEqual(1);
  await expect(page.locator('.explore-detail')).toBeHidden();
  const button = side.getByRole('button', { name: '정보 열기' });
  await expect(button).toHaveAttribute('aria-expanded', 'false');
  await button.click();
  await expect(page.locator('.explore-detail')).toBeVisible();
  expect(Math.abs(await gap())).toBeLessThanOrEqual(1); // 펼쳐도 탭 바 위에 붙어 있다
  await side.getByRole('button', { name: '접기' }).click();
  await expect(page.locator('.explore-detail')).toBeHidden();
});

test('데스크톱: 역 정보는 오른쪽 1/3 패널(시트 없음)', async ({ page, T }, info) => {
  test.skip(isMobile(info), '데스크톱 너비에서만');
  await page.goto('/#/explore?k=%E6%B8%AF');
  await expect(page.locator('.explore-detail .board')).toBeVisible();
  await expect(page.locator('.explore-side .sheet')).toBeHidden();
  const main = await page.locator('.col-main').boundingBox();
  const side = await page.locator('.explore-side').boundingBox();
  expect(side.x).toBeGreaterThan(main.x + main.width);
  expect(side.width / (main.width + side.width)).toBeGreaterThan(0.25);
  expect(side.width / (main.width + side.width)).toBeLessThan(0.4);
});

test('없는 말을 찾으면 안내가 나온다', async ({ page, T }) => {
  await page.goto('/#/explore?q=zzzz');
  await expect(page.getByText('찾는 한자나 단어가 없어요')).toBeVisible();
});

test('탐색 화면: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음', async ({ page, T }, info) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/explore');
  await expect(page.locator('.explore-examples')).toBeVisible();
  await auditPage(page);
  await page.goto('/#/explore?q=%E3%81%93%E3%81%86&k=%E6%B8%AF'); // こう: 결과가 많은 검색 + 역 정보
  await expect(page.locator('.explore-results')).toBeVisible();
  await auditPage(page);
  await openDetail(page, info);
  await auditPage(page);
  expect(errors).toEqual([]);
});
