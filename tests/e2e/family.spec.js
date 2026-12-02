import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const getJson = async (page, name) => (await (await page.request.get(`/data/${name}.json`)).json());
const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
// 복습 기한이 먼 카드(오늘 복습에 나오지 않음)
const known = (chars) => Object.fromEntries([...chars].map((c) => [`k:${c}:on`, { stage: 6, due: '2099-01-01T07:00:00+09:00', lapses: 0, added: '2026-11-01' }]));

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

test('새 한자를 배우면 그 한자가 든 추천 단어 1~2개가 단어 카드로 SRS에 들어간다', async ({ page, T }) => {
  await seed(page, { settings: { newPerDay: 1 }, cards: known('工'), studylist: ['江'] });
  await page.goto('/#/session');
  await expect(page.locator('.quiz-board')).toHaveAttribute('data-card', 'k:江:on');
  await page.getByRole('button', { name: '읽기 추측하기' }).click();
  await page.keyboard.press('1');
  await expect(page.locator('.quiz-explain')).toBeVisible();
  const cards = await store(page, 'h2k.cards');
  const added = Object.keys(cards).filter((id) => id.startsWith('w:'));
  expect(added.length).toBeGreaterThanOrEqual(1);
  expect(added.length).toBeLessThanOrEqual(2);
  for (const id of added) {
    expect(id).toMatch(/^w:.*江.*:read$/);
    expect(cards[id]).toMatchObject({ stage: 0, lapses: 0 });
  }
  // 이어서 같은 세션에서 그 단어 문제가 나온다
  const session = await store(page, 'h2k.session');
  expect(session.items.filter((i) => i.kind === 'word').map((i) => i.card).sort()).toEqual(added.sort());
});

test('아는 한자(工)와 같은 소리 가족이면 새 한자 소개와 해설에 힌트가 나온다', async ({ page, T }) => {
  await seed(page, { settings: { newPerDay: 1 }, cards: known('工'), studylist: ['江'] });
  await page.goto('/#/session');
  await expect(page.locator('.family-hint')).toContainText('같은 소리 가족: 아는 한자 工(こう)');
  await page.getByRole('button', { name: '읽기 추측하기' }).click();
  await page.keyboard.press('1');
  await expect(page.locator('.quiz-explain .family-hint')).toContainText('工(こう)');
  await auditPage(page);
});

test('아는 가족 한자가 없으면 힌트를 보이지 않는다', async ({ page, T }) => {
  await seed(page, { settings: { newPerDay: 1 }, studylist: ['江'] });
  await page.goto('/#/session');
  await expect(page.locator('.intro-rules')).toBeVisible();
  await expect(page.locator('.family-hint')).toHaveCount(0);
});

test('역 정보의 같은 소리 가족 카드: 구성원의 한국 한자음·음독 표와 일치율', async ({ page, T }, info) => {
  const { f: families } = await getJson(page, 'families');
  const { k: kanji } = await getJson(page, 'kanji');
  const fam = families[kanji['江'].fam];
  await seed(page, { cards: known('工') });
  await page.goto('/#/explore?k=%E6%B1%9F');
  if (info.project.use.viewport.width < 1024) await page.locator('.explore-side .sheet-open').click();
  const card = page.locator('.explore-family');
  await expect(card).toContainText(`일치율 ${Math.round(fam.match * 100)}%`);
  await expect(card.locator('tbody tr')).toHaveCount(fam.members.length);
  await expect(card.locator('tr[aria-current]')).toContainText('江');
  await expect(card.locator('tr', { hasText: '工' })).toContainText('익숙함');
  await card.getByRole('link', { name: '工' }).click();
  await expect(page).toHaveURL(/k=%E5%B7%A5/);
});

test('오늘의 추천 단어 10개: 새 한자는 1개 이하, 아는 한자가 없으면 안내', async ({ page, T }) => {
  const { k: kanji } = await getJson(page, 'kanji');
  const n5 = Object.keys(kanji).filter((c) => kanji[c].jlpt === 5);
  await seed(page, { cards: known(n5.join('')) });
  await page.goto('/#/explore');
  const items = page.locator('.explore-today li');
  await expect(items).toHaveCount(10);
  for (const li of await items.all()) {
    const chips = await li.locator('.chip').count();
    expect(chips).toBeLessThanOrEqual(1);
  }
  const chip = page.locator('.explore-today .chip').first();
  await chip.click();
  await expect(page).toHaveURL(/view=words/);
  await expect(page.locator('.ev-start')).toBeVisible();
});

test('아는 한자가 없으면 추천 대신 안내가 나온다', async ({ page, T }) => {
  await page.goto('/#/explore');
  await expect(page.locator('.explore-today')).toContainText('아직 아는 한자가 없어요');
});

test('단어 노선의 배우기 좋은 단어에는 노란 고리와 "추천" 꼬리표', async ({ page, T }) => {
  await page.goto('/#/explore?k=%E7%94%9F&view=words');
  await expect(page.locator('.ev-start')).toBeVisible();
  const good = page.locator('.ev-w[data-good]');
  expect(await good.count()).toBeGreaterThan(0);
  await expect(good.first().locator('.ev-good-tag')).toHaveText('추천');
  await expect(page.locator('.ev-w:not([data-good]) .ev-good-tag')).toHaveCount(0);
});

test('추천·가족 카드 화면: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음', async ({ page, T }, info) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seed(page, { cards: known('一二三人大学生先工') });
  await page.goto('/#/explore');
  await expect(page.locator('.explore-today li').first()).toBeVisible();
  await auditPage(page);
  await page.goto('/#/explore?k=%E6%B1%9F');
  if (info.project.use.viewport.width < 1024) await page.locator('.explore-side .sheet-open').click();
  await expect(page.locator('.explore-family')).toBeVisible();
  await auditPage(page);
  expect(errors).toEqual([]);
});
