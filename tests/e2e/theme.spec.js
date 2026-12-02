import AxeBuilder from '@axe-core/playwright';
import { test, expect, isTransit } from './fixtures.js';
import { auditPage } from './audit.js';

const OLD_DUE = { stage: 2, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' };
const other = (info) => (isTransit(info) ? 'constellation' : 'transit');

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

/** 설정에서 테마를 바꾼다(다시 받지 않고 바로 바뀜) */
async function switchTheme(page, theme) {
  await page.goto('/#/settings');
  await page.getByLabel('화면 테마 고르기').selectOption(theme);
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
}

test('테마를 바꿔도 다시 받지 않고, 고른 한자·탐색 경로·보기와 퀴즈 진행이 그대로다', async ({ page }, info) => {
  await seed(page, { cards: { 'k:一:on': OLD_DUE, 'k:二:on': OLD_DUE, 'k:三:on': OLD_DUE }, settings: { newPerDay: 0, theme: info.project.use.theme } });
  // 퀴즈 하나를 풀어 둔다
  await page.goto('/#/session');
  await expect(page.locator('.choice:not([disabled])')).toHaveCount(4);
  await page.keyboard.press('1');
  await page.keyboard.press('Enter');
  const card = await page.locator('.quiz-board').getAttribute('data-card');
  // 탐색 경로
  await page.goto('/#/explore?k=%E5%9B%BD&path=%E6%B8%AF,%E5%AD%A6&view=words');
  await expect(page.locator('.explore-crumbs .crumb')).toHaveText(['港', '学', '国']);
  await page.evaluate(() => { window.__sameDocument = true; });

  await switchTheme(page, other(info));
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true); // 새로 고침하지 않음
  await page.goBack();
  await expect(page.locator('.explore-map')).toHaveAttribute('data-view', 'words');
  await expect(page.locator('.explore-crumbs .crumb')).toHaveText(['港', '学', '国']);
  await expect(page.locator('.ev-start')).toHaveAttribute('data-id', '国');
  await page.goto('/#/session');
  await expect(page.locator('.quiz-board')).toHaveAttribute('data-card', card);
  await expect(page.locator('.session-count')).toHaveText(/^2\//);
  expect(await page.evaluate(() => window.__sameDocument)).toBe(true);
});

test('지금 화면을 새 테마로 다시 그린다(문구·메뉴가 바뀜)', async ({ page, T }, info) => {
  await switchTheme(page, other(info));
  await page.goto('/#/today');
  const next = isTransit(info) ? '오늘 밤의 하늘' : '오늘의 노선';
  await expect(page.locator('main h1')).toHaveText(next);
  expect(next).not.toBe(T('today.title'));
});

test('시스템이 어두운 화면이면 별자리 테마를 한 번만 권하고, 고르면 바로 바뀐다', async ({ page }, info) => {
  test.skip(!isTransit(info), '노선도 테마에서 권한다');
  await page.emulateMedia({ colorScheme: 'dark' });
  await seed(page, { placement: { done: true } });
  await page.goto('/#/today');
  const offer = page.locator('.theme-offer');
  await expect(offer).toBeVisible();
  await offer.getByRole('button', { name: '괜찮아요' }).click();
  await expect(offer).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(offer).toHaveCount(0);

  await page.evaluate(() => localStorage.setItem('h2k.settings', '{}'));
  await page.reload();
  await page.locator('.theme-offer').getByRole('button', { name: '별자리로 바꾸기' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'constellation');
  await expect(page.locator('main h1')).toHaveText('오늘 밤의 하늘');
});

test('밝은 화면이면 권하지 않는다', async ({ page }, info) => {
  test.skip(!isTransit(info), '노선도 테마에서 권한다');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.goto('/#/today');
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(page.locator('.theme-offer')).toHaveCount(0);
});

test('별자리 · 규칙 궤도: 정답률 65% 미만인 규칙은 흐린 궤도(점선)', async ({ page }, info) => {
  test.skip(isTransit(info), '별자리 테마 전용');
  const log = Array.from({ length: 10 }, (_, i) => ({
    t: '2026-12-01T08:00:00+09:00', card: 'k:港:on', ok: i < 3, ms: 3000, hint: false, rules: ['fin_ng_u'], wrongType: i < 3 ? null : 'long', fast: false, unk: false,
  }));
  await seed(page, { log });
  await page.goto('/#/explore?k=%E6%B8%AF');
  await expect(page.locator('.cs-orbit[data-rule="fin_ng_u"]')).toHaveAttribute('data-level', 'dim');
  await expect(page.locator('.cs-orbit[data-rule="ini_h_k"]')).toHaveAttribute('data-level', 'mid'); // 기록 없음
  expect(await page.locator('.cs-orbit[data-rule="fin_ng_u"]').evaluate((e) => getComputedStyle(e).borderStyle)).toBe('dashed');
  await expect(page.locator('.ev-legend li[data-rule="fin_ng_u"]')).toContainText('내 정답 30%');
});

test('별자리 · 단어로 보기: vis-network를 그때 받아 그리고, 같은 별을 목록으로도 누를 수 있다', async ({ page }, info) => {
  test.skip(isTransit(info), '별자리 테마 전용');
  const requests = [];
  page.on('request', (r) => { if (r.url().includes('vis-network')) requests.push(r.url()); });
  await page.goto('/#/explore?k=%E7%94%9F');
  await expect(page.locator('.ev-canvas')).toBeVisible();
  expect(requests).toEqual([]); // 규칙으로 보기에서는 받지 않는다
  await page.locator('.explore-map').getByRole('tab', { name: '단어로 보기' }).click();
  await expect(page.locator('.cs-net')).toHaveAttribute('data-ready', '');
  await expect(page.locator('.cs-net canvas')).toHaveCount(1);
  expect(requests).toHaveLength(1);
  expect(requests[0]).toContain('/vendor/vis-network/'); // 외부 CDN이 아니라 앱 안의 파일
  await expect(page.locator('.cs-star-list .ev-w:not(.ev-w2)')).toHaveCount(8);
  await auditPage(page);
});

test('별자리 · 별 빛: 보통 화면에서는 켜져 있다(40개 넘는 스마트폰 규칙은 node 테스트)', async ({ page }, info) => {
  test.skip(isTransit(info), '별자리 테마 전용');
  await page.goto('/#/explore?k=%E7%94%9F&view=words');
  await expect(page.locator('.cs-net')).toHaveAttribute('data-ready', '');
  await expect(page.locator('.cs-net')).toHaveAttribute('data-glow', 'on');
});

// 대비 4.5:1 (WCAG AA, axe color-contrast) — 두 테마의 주요 화면
const SCREENS = ['today', 'explore?k=%E6%B8%AF', 'explore?k=%E7%94%9F&view=words', 'rules', 'rules/weak', 'map', 'false', 'settings', 'session'];
for (const hash of SCREENS) {
  test(`대비 4.5:1 이상(axe): ${decodeURIComponent(hash)}`, async ({ page }) => {
    await seed(page, {
      placement: { done: true },
      cards: { 'k:生:on': { ...OLD_DUE, stage: 6, due: '2099-01-01T07:00:00+09:00' }, 'k:中:on': { ...OLD_DUE, stage: 8, due: null }, 'k:学:on': OLD_DUE },
      log: [{ t: '2026-12-01T08:00:00+09:00', card: 'k:学:on', ok: false, ms: 3000, hint: false, rules: ['fin_k'], wrongType: 'long', fast: false, unk: false }],
    });
    await page.goto(`/#/${hash}`);
    await expect(page.locator('main h1')).toBeVisible();
    await page.waitForTimeout(600); // 데이터·그림이 그려진 뒤
    const result = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    const bad = result.violations.flatMap((v) => v.nodes.map((n) => `${n.target.join(' ')} — ${n.any[0]?.message ?? ''}`));
    expect(bad).toEqual([]);
  });
}
