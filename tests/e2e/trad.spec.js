import { test, expect } from '@playwright/test';
import { auditPage } from './audit.js';

const getJson = async (page, name) => (await (await page.request.get(`/data/${name}.json`)).json());

test('정복 지도: 정자체가 다른 상용한자 모든 칸에 표시, "자형이 다른 한자만 보기" 필터', async ({ page }) => {
  const { k: kanji } = await getJson(page, 'kanji');
  const pairs = Object.keys(kanji).filter((c) => kanji[c].trad);
  await page.goto('/#/map');
  await expect(page.locator('.map-grid .mc')).toHaveCount(Object.keys(kanji).length);
  const marked = await page.locator('.map-grid .mc[data-trad]').evaluateAll((els) => els.map((e) => e.dataset.c));
  expect(marked.sort()).toEqual([...pairs].sort());
  await expect(page.locator('.mc[data-c="学"]')).toHaveAttribute('aria-label', /한국 정자체 學/);

  const toggle = page.getByRole('button', { name: '자형이 다른 한자만 보기' });
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.map-grid .mc')).toHaveCount(pairs.length);
  await expect(page.locator('.map-grid .mc:not([data-trad])')).toHaveCount(0);
  await auditPage(page);

  await page.locator('.map-level[open] .mc').first().click();
  await expect(page.locator('.map-panel .trad-badge')).toHaveCount(1);
  await toggle.click();
  await expect(page.locator('.map-grid .mc')).toHaveCount(Object.keys(kanji).length);
});

test('한자 상세: "한국 정자체: 學"(lang="ko")와 정보판 배지, 學으로 찾아도 学이 열린다', async ({ page }) => {
  await page.goto('/#/explore?q=%E5%AD%B8'); // 學
  await expect(page.locator('.board-char')).toHaveText('学');
  const badge = page.locator('.board .trad-badge');
  await expect(badge).toHaveAttribute('aria-label', '한국 정자체 學');
  await expect(badge.locator('.trad-badge-char')).toHaveAttribute('lang', 'ko');
  const row = page.locator('.explore-facts dt', { hasText: '한국 정자체' });
  await expect(row).toHaveCount(1);
  await expect(page.locator('.explore-trad')).toHaveText('學');
  await expect(page.locator('.explore-trad')).toHaveAttribute('lang', 'ko');
  await auditPage(page);
});

test('검색 결과의 한자에도 정자체 배지, 정자체가 같은 한자에는 없음', async ({ page }) => {
  await page.goto('/#/explore?q=%ED%95%99'); // 학
  await expect(page.locator('.explore-kanji', { hasText: '学' }).locator('.trad-badge')).toHaveAttribute('aria-label', '한국 정자체 學');
  await page.goto('/#/explore?k=%E6%B8%AF'); // 港: 자형이 같음
  await expect(page.locator('.board-char')).toHaveText('港');
  await expect(page.locator('.trad-badge')).toHaveCount(0);
  await expect(page.locator('.explore-trad')).toHaveCount(0);
});
