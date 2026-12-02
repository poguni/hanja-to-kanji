import { test, expect } from '@playwright/test';
import { auditPage } from './audit.js';

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const OLD_DUE = { stage: 2, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' };
const FAMILIAR = { stage: 5, due: '2099-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' };

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

/** 탐색(安)에서 安全의 예문을 펼친다 */
async function openExamples(page) {
  await page.goto('/#/today'); // 같은 주소로 가면 다시 그리지 않으므로
  await page.goto('/#/explore?k=%E5%AE%89');
  const row = page.locator('.explore-word').filter({ has: page.locator('.explore-word-w', { hasText: /^安全$/ }) });
  await row.getByRole('button', { name: '예문' }).click();
  await expect(row.locator('.ex').first()).toBeVisible();
  return row.locator('.ex').first();
}
const rubyTexts = (ex) => ex.locator('ruby').evaluateAll((els) => els.map((e) => e.firstChild.textContent));

test('같은 예문이라도 학습 상태가 바뀌면 후리가나가 달라진다(安을 익숙함으로)', async ({ page }) => {
  let ex = await openExamples(page);
  await expect(ex.locator('.ex-ja')).toHaveAttribute('lang', 'ja');
  expect(await rubyTexts(ex)).toContain('安');
  await expect(ex.locator('.ex-peek')).toHaveCount(0);

  await page.evaluate((c) => localStorage.setItem('h2k.cards', JSON.stringify({ 'k:安:on': c })), FAMILIAR);
  ex = await openExamples(page);
  expect(await rubyTexts(ex)).not.toContain('安');
  expect(await rubyTexts(ex)).toContain('全');
  await expect(ex.locator('.ex-peek', { hasText: '安' })).toHaveCount(1);
});

test('엿보기: 숨긴 한자를 누르면 읽기를 잠깐 보여 주고, 약점 후보(엿본 한자)로 기록한다', async ({ page }) => {
  await seed(page, {
    cards: { 'k:安:on': FAMILIAR },
    log: [{ t: '2026-12-01T08:00:00+09:00', card: 'k:安:on', ok: true, ms: 3000, hint: false, rules: ['fin_nm_n'], wrongType: null, fast: false, unk: false }],
  });
  const ex = await openExamples(page);
  const peek = ex.locator('.ex-peek', { hasText: '安' });
  await peek.click();
  await expect(peek.locator('rt')).toHaveText('あん');
  await expect(peek.locator('rt')).toHaveCount(0, { timeout: 5000 }); // 3초 뒤 다시 숨김
  const peeks = await store(page, 'h2k.peeks');
  expect(peeks).toHaveLength(1);
  expect(peeks[0]).toMatchObject({ c: '安', w: '安全' });

  await page.goto('/#/rules/weak');
  await expect(page.locator('.weak-peeked .weak-char')).toHaveText(['安×1']);
});

test('설정: 항상 표시는 모든 한자, 항상 숨김은 후리가나 없음', async ({ page }) => {
  await seed(page, { cards: { 'k:安:on': FAMILIAR }, settings: { furigana: 'always' } });
  let ex = await openExamples(page);
  expect(await rubyTexts(ex)).toContain('安');
  await page.evaluate(() => localStorage.setItem('h2k.settings', JSON.stringify({ furigana: 'never' })));
  ex = await openExamples(page);
  await expect(ex.locator('ruby')).toHaveCount(0);
  expect(await ex.locator('.ex-peek').count()).toBeGreaterThan(1);
});

test('단어 문제 해설에 예문이 나오고, 화면 점검을 통과한다', async ({ page }) => {
  await seed(page, { cards: { 'w:安全:read': OLD_DUE }, settings: { newPerDay: 0 } });
  await page.goto('/#/session');
  await expect(page.locator('.quiz-board')).toHaveAttribute('data-card', 'w:安全:read');
  await page.keyboard.press('1');
  await expect(page.locator('.explain-examples .ex')).toHaveCount(2);
  await expect(page.locator('.explain-examples')).toContainText('예문');
  await auditPage(page);
  await openExamples(page);
  await auditPage(page);
});
