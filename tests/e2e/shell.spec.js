import { test, expect, isTransit } from './fixtures.js';
import { auditPage } from './audit.js';

const MENU = (T) => ['nav.today', 'nav.explore', 'nav.rules', 'nav.map', 'nav.false', 'nav.log'].map((k) => T(k));
const TABS = (T) => ['nav.today', 'nav.explore', 'nav.rules', 'nav.map', 'nav.more'].map((k) => T(k));
const ROUTES = ['today', 'explore', 'rules', 'map', 'false', 'log', 'settings', 'dev'];

const isMobile = (page) => page.viewportSize().width < 640;

async function open(page, route) {
  await page.goto(`/#/${route}`);
  await expect(page.locator('main h1')).toBeVisible();
  if (route === 'dev') await expect(page.locator('.board')).toBeVisible(); // 데이터를 다 불러올 때까지
  if (route === 'today') await expect(page.locator('.today-route')).toBeVisible();
}

test('메뉴 위치와 순서 (DESIGN 6.1: 노선도는 위쪽 띠, 별자리는 왼쪽 레일, 스마트폰은 하단 탭 바)', async ({ page, T }, info) => {
  await open(page, 'today');
  const topnav = page.getByRole('navigation', { name: '주 메뉴' });
  const tabbar = page.getByRole('navigation', { name: '하단 메뉴' });
  if (isMobile(page)) {
    await expect(topnav).toBeHidden();
    await expect(tabbar).toBeVisible();
    await expect(tabbar.getByRole('link')).toHaveText(TABS(T));
    const box = await tabbar.boundingBox();
    expect(Math.round(box.y + box.height)).toBe(page.viewportSize().height); // 화면 아래에 붙음
    expect(Math.round(box.height)).toBe(76);
  } else {
    await expect(tabbar).toBeHidden();
    await expect(topnav.getByRole('link')).toHaveText(MENU(T));
    const box = await page.locator('.topbar').boundingBox();
    expect(box.y).toBe(0);
    if (isTransit(info)) {
      expect(Math.round(box.height)).toBe(76);
    } else { // 왼쪽 세로 레일 240px, 화면 높이 전체
      expect(box.x).toBe(0);
      expect(Math.round(box.width)).toBe(240);
      expect(Math.round(box.height)).toBe(page.viewportSize().height);
    }
  }
});

test('640~1023px에서도 메뉴는 위쪽', async ({ page, T }) => {
  test.skip(isMobile(page), '데스크톱 프로젝트에서 창 너비만 바꿔 확인');
  await page.setViewportSize({ width: 800, height: 900 });
  await open(page, 'today');
  await expect(page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link')).toHaveText(MENU(T));
  expect(Math.round((await page.locator('.topbar').boundingBox()).width)).toBe(800);
  await expect(page.getByRole('navigation', { name: '하단 메뉴' })).toBeHidden();
});

test('스마트폰의 더보기에서 주의 어휘·운행 기록으로 갈 수 있다', async ({ page, T }) => {
  test.skip(!isMobile(page), '스마트폰 전용');
  await open(page, 'today');
  await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: T('nav.more') }).click();
  await expect(page).toHaveURL(/#\/settings$/);
  await page.getByRole('main').getByRole('link', { name: T('nav.false') }).click();
  await expect(page.locator('main h1')).toHaveText(T('nav.false'));
  await expect(page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: T('nav.more') })).toHaveAttribute('aria-current', 'page');
});

test('640px 이상에서는 메뉴와 떨어진 설정 링크로 설정 화면에 간다', async ({ page, T }, info) => {
  test.skip(isMobile(page), '스마트폰은 더보기 탭');
  for (const width of [1440, 1280, 800]) {
    await page.setViewportSize({ width, height: 900 });
    await open(page, 'today');
    const link = page.locator('.topbar').getByRole('link', { name: T('nav.settings') });
    await expect(link).toBeVisible();
    if (width >= 1280 && isTransit(info)) { // 설정 링크가 있어도 띠는 한 줄(76px)
      expect(Math.round((await page.locator('.topbar').boundingBox()).height)).toBe(76);
    }
    await expect(page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link', { name: T('nav.settings') })).toHaveCount(0);
    if (width === 1440 && !isTransit(info)) { // 별자리 레일에서는 맨 아래
      const [l, r] = [await link.boundingBox(), await page.locator('.topbar').boundingBox()];
      expect(l.y + l.height).toBeGreaterThan(r.height - 80);
    }
    await link.click();
    await expect(page).toHaveURL(/#\/settings$/);
    await expect(page.locator('main h1')).toHaveText(T('nav.settings'));
    await expect(link).toHaveAttribute('aria-current', 'page');
    await expect(page.getByRole('navigation', { name: '주 메뉴' }).locator('[aria-current="page"]')).toHaveCount(0);
  }
});

test('현재 메뉴 칸에 aria-current="page"가 하나만', async ({ page, T }) => {
  const nav = page.getByRole('navigation', { name: isMobile(page) ? '하단 메뉴' : '주 메뉴' });
  for (const [route, label] of [['explore', T('nav.explore')], ['map', T('nav.map')], ['today', T('nav.today')]]) {
    await open(page, route);
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(nav.locator('[aria-current="page"]')).toHaveText(label);
  }
});

test('메뉴를 누르면 그 화면으로 바뀐다', async ({ page, T }) => {
  await open(page, 'today');
  const nav = page.getByRole('navigation', { name: isMobile(page) ? '하단 메뉴' : '주 메뉴' });
  await nav.getByRole('link', { name: T('nav.rules') }).click();
  await expect(page).toHaveURL(/#\/rules$/);
  await expect(page.locator('main h1')).toHaveText(T('nav.rules'));
});

test('모르는 주소는 오늘 화면으로', async ({ page, T }) => {
  await page.goto('/#/nowhere');
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.locator('main h1')).toHaveText(T('today.title'));
});

test('키보드 Tab으로 모든 메뉴에 닿는다', async ({ page }) => {
  await open(page, 'today');
  const nav = page.getByRole('navigation', { name: isMobile(page) ? '하단 메뉴' : '주 메뉴' });
  const expected = await nav.getByRole('link').evaluateAll((els) => els.map((a) => a.getAttribute('href')));
  const reached = new Set();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    const href = await page.evaluate(() => document.activeElement?.closest('nav')?.contains(document.activeElement)
      ? document.activeElement.getAttribute('href') : null);
    if (href) reached.add(href);
  }
  for (const href of expected) expect(reached, href).toContain(href);
});

for (const route of ROUTES) {
  test(`${route}: 가로 스크롤 없음, 누를 수 있는 요소 44px 이상, 일본어에 lang="ja"`, async ({ page }) => {
    await open(page, route);
    await auditPage(page);
  });
}

test('개발 모드에서 문구 키 누락·스크립트 오류가 없다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  for (const route of ROUTES) await open(page, route);
  expect(errors).toEqual([]);
});
