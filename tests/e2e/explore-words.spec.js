import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const getJson = async (page, name) => (await (await page.request.get(`/data/${name}.json`)).json());
const toggle = (page, name) => page.locator('.explore-map').getByRole('tab', { name });
const crumbs = (page) => page.locator('.explore-crumbs .crumb');

test('보기를 바꿔도 고른 한자와 탐색 경로가 유지되고, 새로 고쳐도 보기가 남는다', async ({ page, T }) => {
  await page.goto('/#/explore?k=%E5%9B%BD&path=%E6%B8%AF,%E5%AD%A6'); // 港 › 学 › 国
  await expect(crumbs(page)).toHaveText(['港', '学', '国']);
  await toggle(page, '단어로 보기').click();
  await expect(page.locator('.explore-map')).toHaveAttribute('data-view', 'words');
  await expect(page.locator('.ev-start')).toHaveAttribute('data-id', '国');
  await expect(crumbs(page)).toHaveText(['港', '学', '国']);
  await expect(page).toHaveURL(/k=%E5%9B%BD/);
  await expect(page).toHaveURL(/path=%E6%B8%AF%2C%E5%AD%A6/);
  await expect(page).toHaveURL(/view=words/);

  await page.reload();
  await expect(page.locator('.explore-map')).toHaveAttribute('data-view', 'words');
  await expect(crumbs(page)).toHaveText(['港', '学', '国']);

  await toggle(page, '규칙으로 보기').click();
  await expect(page.locator('.explore-map')).toHaveAttribute('data-view', 'rules');
  await expect(page.locator('.ev-center, .ev-v li[data-center]').first()).toHaveAttribute('data-c', '国');
  await expect(crumbs(page)).toHaveText(['港', '学', '国']);
  await expect(page).not.toHaveURL(/view=/);
});

test('단어를 누르면 다른 한자와 대표 단어(2단계)가 펼쳐지고, 한자를 누르면 그 역에서 다시 출발한다', async ({ page, T }) => {
  await page.goto('/#/explore?k=%E7%94%9F&view=words');
  const word = page.locator('.ev-w:not(.ev-w2)[data-id="生活"]');
  await expect(word).toHaveAttribute('aria-expanded', 'false');
  await word.click();
  await expect(word).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('.ev-k[data-id="活"]')).toBeVisible();
  await expect(page.locator('.ev-w2')).toHaveCount(1);
  await word.click(); // 다시 누르면 접힌다
  await expect(page.locator('.ev-k[data-id="活"]')).toHaveCount(0);

  await word.click();
  await page.locator('.ev-k[data-id="活"]').click();
  await expect(page).toHaveURL(/k=%E6%B4%BB/);
  await expect(page.locator('.ev-start')).toHaveAttribute('data-id', '活'); // 보기는 단어 노선 그대로
  await expect(crumbs(page)).toHaveText(['生', '生活', '活']); // 生 → 生活 → 活
  await page.goBack();
  await expect(page.locator('.ev-start')).toHaveAttribute('data-id', '生');
});

test('필터: 급수(N3까지)를 고르면 가지 단어가 모두 N3 이상이고, 주소에 남는다', async ({ page, T }) => {
  const { w: words } = await getJson(page, 'words');
  await page.goto('/#/explore?k=%E7%94%9F&view=words');
  await expect(page.locator('.ev-start')).toBeVisible();
  await page.locator('.ev-filters select').selectOption('3');
  await expect(page).toHaveURL(/lv=3/);
  const ids = await page.locator('.ev-w:not(.ev-w2)').evaluateAll((els) => els.map((e) => e.dataset.id));
  expect(ids.length).toBeGreaterThan(0);
  for (const w of ids) expect(words[w].jlpt, w).toBeGreaterThanOrEqual(3);

  await page.getByLabel('배우기 좋은 단어만').check();
  await expect(page).toHaveURL(/good=1/);
  const good = await page.locator('.ev-w:not(.ev-w2)').evaluateAll((els) => els.map((e) => e.hasAttribute('data-good')));
  expect(good.every(Boolean)).toBe(true);

  await page.getByLabel(T('explore.familyLines')).uncheck();
  await expect(page).toHaveURL(/fam=0/);
  await expect(page.locator('.ev-fam')).toHaveCount(0);
});

test('가지가 8개를 넘으면 "더 보기"로 다음 단어 묶음을 보여 준다', async ({ page, T }) => {
  await page.goto('/#/explore?k=%E7%94%9F&view=words');
  await expect(page.locator('.ev-w:not(.ev-w2)')).toHaveCount(8);
  const first = await page.locator('.ev-w:not(.ev-w2)').evaluateAll((els) => els.map((e) => e.dataset.id));
  expect(first).toHaveLength(8);
  await page.getByRole('button', { name: /다른 단어 더 보기 \(1\/\d\)/ }).click();
  await expect(page.getByRole('button', { name: /다른 단어 더 보기 \(2\/\d\)/ })).toBeVisible();
  const second = await page.locator('.ev-w:not(.ev-w2)').evaluateAll((els) => els.map((e) => e.dataset.id));
  expect(second.some((w) => first.includes(w))).toBe(false);
});

test('단어 노선: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음(펼친 상태 포함)', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/explore?k=%E7%94%9F&view=words&path=%E6%B8%AF,%E7%A9%BA%E6%B8%AF');
  await expect(page.locator('.ev-start')).toBeVisible();
  for (const w of ['生活', '学生', '先生']) await page.locator(`.ev-w[data-id="${w}"]`).click();
  await page.waitForTimeout(300);
  await auditPage(page);
  expect(errors).toEqual([]);
});
