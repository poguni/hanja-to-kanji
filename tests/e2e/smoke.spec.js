import { test, expect } from './fixtures.js';

test('앱 페이지가 열리고 가로 스크롤이 없다', async ({ page }, info) => {
  await page.goto('/');
  await expect(page).toHaveTitle('한자음으로 읽는 일본어');
  await expect(page.locator('html')).toHaveAttribute('lang', 'ko');
  await expect(page.locator('html')).toHaveAttribute('data-theme', info.project.use.theme);

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
});
