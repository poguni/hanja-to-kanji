import { test, expect, isTransit } from './fixtures.js';
import { auditPage } from './audit.js';

const isMobile = (info) => info.project.use.viewport.width < 1024;
// 스마트폰의 노선 탭 + 세로 노선은 노선도 테마에만 있다(별자리는 작은 궤도 그림을 그대로 쓴다)
const vertical = (info) => isMobile(info) && isTransit(info);
const center = (page) => page.locator('.explore-detail .board-char');

/** 눌러서 옮겨 갈 역: 데스크톱은 그림의 역, 스마트폰은 세로 노선의 역 */
const stationLink = (page, info, c) => (vertical(info)
  ? page.locator(`.ev-v li[data-c="${c}"] a`)
  : page.locator(`.ev-canvas .ev-st[data-c="${c}"]`));

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

test('港: 노선 2개(4호선·H선)와 이름표(적중률·내 정답률)', async ({ page, T }, info) => {
  await page.goto('/#/explore?k=%E6%B8%AF');
  await expect(page.locator('.explore-map-lead')).toContainText(T('explore.mapLead', { char: '港', n: 2 }));
  await expect(page.locator('.ev-legend li')).toHaveCount(2);
  await expect(page.locator('.ev-legend li .badge')).toHaveText(['4', 'H']);
  await expect(page.locator('.ev-legend li').first()).toContainText(/적중 \d+% · 내 기록 없음/);
  if (!isTransit(info)) { // 별자리: 규칙마다 궤도 하나, 스마트폰에서도 같은 그림(축소판)
    await expect(page.locator('.ev-canvas .cs-orbit')).toHaveCount(2);
    await expect(page.locator('.ev-canvas')).toBeVisible();
  } else if (isMobile(info)) {
    await expect(page.locator('.ev-tab')).toHaveCount(2);
    await expect(page.locator('.ev-canvas')).toBeHidden();
  } else {
    await expect(page.locator('.ev-lines line')).toHaveCount(2);
    await expect(page.locator('.ev-tabs')).toBeHidden();
  }
});

test('역을 누르면 해시의 k가 바뀌어 그 역이 가운데로 오고, 뒤로 가기로 돌아온다', async ({ page, T }, info) => {
  await page.goto('/#/explore?k=%E6%B8%AF');
  const next = await (vertical(info) ? page.locator('.ev-v li:not([data-center])') : page.locator('.ev-canvas .ev-st')).first().getAttribute('data-c');
  await stationLink(page, info, next).click();
  await expect(page).toHaveURL(new RegExp(`k=${encodeURIComponent(next)}`));
  await expect(page).toHaveURL(/path=%E6%B8%AF/); // 지나온 역 港
  await expect(page.locator('.ev-center, .ev-v li[data-center]').first()).toHaveAttribute('data-c', next);
  await expect(page.locator('.explore-crumbs .crumb')).toHaveText(['港', next]);

  await page.goBack();
  await expect(page).toHaveURL(/k=%E6%B8%AF/);
  await expect(page.locator('.ev-center, .ev-v li[data-center]').first()).toHaveAttribute('data-c', '港');
  if (isMobile(info)) await page.locator('.explore-side .sheet-open').click();
  await expect(center(page)).toHaveText('港');
});

test('브레드크럼의 앞 역을 누르면 그 역으로 돌아가고 뒤 경로는 지운다', async ({ page, T }) => {
  await page.goto('/#/explore?k=%E5%9B%BD&path=%E6%B8%AF,%E5%AD%A6'); // 港 › 学 › 国
  await expect(page.locator('.explore-crumbs .crumb')).toHaveText(['港', '学', '国']);
  await page.locator('.explore-crumbs a', { hasText: '港' }).click();
  await expect(page).toHaveURL(/k=%E6%B8%AF$/);
  await expect(page.locator('.explore-crumbs')).toHaveCount(0);
});

test('역 모양은 학습 상태를 따르고, 다른 노선 규칙도 따르는 역에는 그 배지가 붙는다', async ({ page, T }, info) => {
  await seed(page, { cards: { 'k:生:on': { stage: 6, due: '2099-01-01T07:00:00+09:00', lapses: 0, added: '2026-11-01' }, 'k:中:on': { stage: 1, due: '2099-01-01T07:00:00+09:00', lapses: 0, added: '2026-11-01' } } });
  await page.goto('/#/explore?k=%E6%B8%AF');
  const scope = vertical(info) ? page.locator('.ev-v') : page.locator('.ev-canvas');
  await expect(scope.locator('[data-c="生"]').first()).toHaveAttribute('data-s', 'familiar');
  await expect(scope.locator('[data-c="中"]').first()).toHaveAttribute('data-s', 'learning');
  await expect(scope.locator('[data-c="政"]').first()).toHaveAttribute('data-s', 'unknown');
  // 4호선 역 중 초성 ㅎ 규칙도 따르는 역(예: 行 행 → こう)에는 H 배지
  const withH = scope.locator('[data-c] .ev-badges .badge', { hasText: 'H' });
  expect(await withH.count()).toBeGreaterThan(0);
});

test('스마트폰: 노선 탭을 바꾸면 그 노선의 역이 세로로 나온다(가운데 역 포함)', async ({ page, T }, info) => {
  test.skip(!vertical(info), '노선도 테마의 스마트폰 너비에서만');
  await page.goto('/#/explore?k=%E6%B8%AF');
  const tabs = page.locator('.ev-tab');
  await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
  const before = await page.locator('.ev-v li').allTextContents();
  await tabs.nth(1).click();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.ev-v')).toHaveAttribute('data-line', 'ini');
  expect(await page.locator('.ev-v li').allTextContents()).not.toEqual(before);
  await expect(page.locator('.ev-v li[data-center]')).toHaveAttribute('data-c', '港');
});

test('규칙 노선도: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  for (const hash of ['/#/explore?k=%E6%B8%AF', '/#/explore?k=%E5%9B%BD&path=%E6%B8%AF,%E5%AD%A6']) {
    await page.goto(hash);
    await expect(page.locator('.explore-view')).toBeVisible();
    await page.waitForTimeout(400); // 옮겨 오는 움직임이 끝난 뒤
    await auditPage(page);
  }
  expect(errors).toEqual([]);
});
