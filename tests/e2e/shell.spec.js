import { test, expect } from '@playwright/test';

const MENU = ['오늘', '노선도', '노선 안내', '정복 지도', '주의 어휘', '운행 기록'];
const TABS = ['오늘', '노선도', '노선 안내', '정복 지도', '더보기'];
const ROUTES = ['today', 'explore', 'rules', 'map', 'false', 'log', 'settings', 'dev'];

const isMobile = (page) => page.viewportSize().width < 640;

async function open(page, route) {
  await page.goto(`/#/${route}`);
  await expect(page.locator('main h1')).toBeVisible();
  if (route === 'dev') await expect(page.locator('.board')).toBeVisible(); // 데이터를 다 불러올 때까지
  if (route === 'today') await expect(page.locator('.today-route')).toBeVisible();
}

test('메뉴 위치와 순서 (DESIGN 6.1)', async ({ page }) => {
  await open(page, 'today');
  const topnav = page.getByRole('navigation', { name: '주 메뉴' });
  const tabbar = page.getByRole('navigation', { name: '하단 메뉴' });
  if (isMobile(page)) {
    await expect(topnav).toBeHidden();
    await expect(tabbar).toBeVisible();
    await expect(tabbar.getByRole('link')).toHaveText(TABS);
    const box = await tabbar.boundingBox();
    expect(Math.round(box.y + box.height)).toBe(page.viewportSize().height); // 화면 아래에 붙음
    expect(Math.round(box.height)).toBe(76);
  } else {
    await expect(tabbar).toBeHidden();
    await expect(topnav.getByRole('link')).toHaveText(MENU);
    const box = await page.locator('.topbar').boundingBox();
    expect(box.y).toBe(0);
    expect(Math.round(box.height)).toBe(76);
  }
});

test('640~1023px에서도 메뉴는 위쪽', async ({ page }) => {
  test.skip(isMobile(page), '데스크톱 프로젝트에서 창 너비만 바꿔 확인');
  await page.setViewportSize({ width: 800, height: 900 });
  await open(page, 'today');
  await expect(page.getByRole('navigation', { name: '주 메뉴' }).getByRole('link')).toHaveText(MENU);
  await expect(page.getByRole('navigation', { name: '하단 메뉴' })).toBeHidden();
});

test('스마트폰의 더보기에서 주의 어휘·운행 기록으로 갈 수 있다', async ({ page }) => {
  test.skip(!isMobile(page), '스마트폰 전용');
  await open(page, 'today');
  await page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '더보기' }).click();
  await expect(page).toHaveURL(/#\/settings$/);
  await page.getByRole('main').getByRole('link', { name: '주의 어휘' }).click();
  await expect(page.locator('main h1')).toHaveText('주의 어휘');
  await expect(page.getByRole('navigation', { name: '하단 메뉴' }).getByRole('link', { name: '더보기' })).toHaveAttribute('aria-current', 'page');
});

test('현재 메뉴 칸에 aria-current="page"가 하나만', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: isMobile(page) ? '하단 메뉴' : '주 메뉴' });
  for (const [route, label] of [['explore', '노선도'], ['map', '정복 지도'], ['today', '오늘']]) {
    await open(page, route);
    await expect(nav.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(nav.locator('[aria-current="page"]')).toHaveText(label);
  }
});

test('메뉴를 누르면 그 화면으로 바뀐다', async ({ page }) => {
  await open(page, 'today');
  const nav = page.getByRole('navigation', { name: isMobile(page) ? '하단 메뉴' : '주 메뉴' });
  await nav.getByRole('link', { name: '노선 안내' }).click();
  await expect(page).toHaveURL(/#\/rules$/);
  await expect(page.locator('main h1')).toHaveText('노선 안내');
});

test('모르는 주소는 오늘 화면으로', async ({ page }) => {
  await page.goto('/#/nowhere');
  await expect(page).toHaveURL(/#\/today$/);
  await expect(page.locator('main h1')).toHaveText('오늘의 노선');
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
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);

    const small = await page.evaluate(() => [...document.querySelectorAll('a, button, input, [role="tab"], [role="radio"]')]
      .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.classList.contains('skip-link'))
      .map((el) => {
        // 입력칸은 감싼 label 크기로 잰다
        const r = (el.tagName === 'INPUT' ? el.closest('label') ?? el : el).getBoundingClientRect();
        return { name: el.textContent.trim() || el.getAttribute('aria-label') || el.tagName, w: Math.round(r.width), h: Math.round(r.height) };
      })
      .filter((x) => x.w < 44 || x.h < 44));
    expect(small).toEqual([]);

    const noLang = await page.evaluate(() => {
      const JA = /[぀-ヿ㐀-鿿]/;
      const out = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const node = walker.currentNode;
        if (JA.test(node.textContent) && node.parentElement.closest('[lang]')?.getAttribute('lang') !== 'ja') out.push(node.textContent.trim());
      }
      return out;
    });
    expect(noLang).toEqual([]);
  });
}

test('개발 모드에서 문구 키 누락·스크립트 오류가 없다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  for (const route of ROUTES) await open(page, route);
  expect(errors).toEqual([]);
});
