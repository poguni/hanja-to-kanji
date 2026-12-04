import { test, expect, isTransit } from './fixtures.js';
import { auditPage } from './audit.js';

// 연속 학습일·히트맵·일별 통계 (PRD F15, 구현 계획 M5-1). 날짜 계산 자체(새벽 4시 경계·쉬기권 규칙)는 node 테스트.
const NOW = new Date('2026-12-03T08:00:00+09:00'); // 목요일
const did = (n, extra = {}) => ({ reviews: n, new: 0, correct: n - 1, minutes: 3, ...extra });

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

// 11-27(금) · 11-30(월) · 12-02(수) 학습, 12-01(화)은 쉬기권, 오늘(12-03) 아직
const DAILY = {
  '2026-11-27': did(4),
  '2026-11-30': did(12, { mastered: 3 }),
  '2026-12-02': did(45, { new: 2, mastered: 5 }),
};

test('기록: 연속 학습일(쉬기권으로 이어짐)·최근 7일·1년 히트맵·일별 통계·정복 추이', async ({ page, T }) => {
  await page.clock.setFixedTime(NOW);
  await seed(page, { placement: { done: true }, daily: DAILY });
  await page.goto('/#/log');
  await expect(page.locator('main h1')).toHaveText(T('nav.log'));
  await expect(page.locator('.screen-lead')).toHaveText(T('log.lead', { days: 3, count: 63 }));

  const streak = page.locator('.log-streak .streak');
  await expect(streak.locator('.streak-n')).toHaveText('2'); // 11-30, 12-02 (쉰 날은 세지 않음)
  await expect(streak.locator('.streak-day')).toHaveCount(7);
  expect(await streak.locator('.streak-day').evaluateAll((els) => els.map((e) => e.dataset.state)))
    .toEqual(['done', 'miss', 'miss', 'done', 'rest', 'done', 'today']);
  await expect(streak.locator('.streak-day').nth(4)).toContainText(`12월 1일 ${T('streak.rest')}`); // 화면 읽기용 글자
  await expect(page.locator('.streak-rest')).toContainText(T('streak.restUsed', { date: '12월 1일' }));

  const heat = page.locator('.heat-map svg');
  await expect(heat).toHaveAttribute('aria-label', T('log.heatLabel', { days: 3 }));
  await expect(heat.locator('.heat-cell')).toHaveCount(52 * 7 + 4); // 월요일 시작 53주, 오늘(목) 뒤는 그리지 않음
  await expect(heat.locator('[data-day="2026-12-02"]')).toHaveAttribute('data-level', '4'); // 47문항
  await expect(heat.locator('[data-day="2026-11-30"]')).toHaveAttribute('data-level', '2');
  await expect(heat.locator('[data-day="2026-12-01"]')).toHaveAttribute('data-level', '0');
  await expect(heat.locator('[data-day="2026-12-02"] title')).toHaveText(T('log.cell', { date: '12월 2일', n: 47 }));

  const rows = page.locator('.log-table tbody tr');
  await expect(rows).toHaveCount(14);
  await expect(rows.nth(1).locator('th, td')).toHaveText(['12월 2일', '45', '2', '94%', T('log.minutes', { n: 3 })]);
  await expect(rows.nth(0)).toHaveAttribute('data-empty', '');

  await expect(page.locator('.log-mastered-now')).toHaveText(T('log.masteredNow', { n: 5 }));
  await expect(page.locator('.mastered-chart svg')).toHaveAttribute('aria-label', T('log.masteredLabel', { from: '11월 30일', to: '12월 2일', a: 3, b: 5 }));
  await auditPage(page);
});

test('기록이 없으면 안내만, 오늘 화면에도 연속 학습 카드가 없다', async ({ page, T }) => {
  await seed(page, { placement: { done: true } });
  await page.goto('/#/log');
  await expect(page.getByText(T('log.empty'))).toBeVisible();
  await expect(page.locator('.heat-map')).toHaveCount(0);
  await auditPage(page);
  await page.goto('/#/today');
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(page.locator('.today-streak')).toHaveCount(0);
});

test('오늘 화면: 연속 학습 카드와 기록으로 가는 길', async ({ page, T }) => {
  await page.clock.setFixedTime(NOW);
  await seed(page, { placement: { done: true }, daily: DAILY });
  await page.goto('/#/today');
  const card = page.locator('.today-streak');
  await expect(card.locator('.streak-text')).toHaveText(T('streak', { n: 2 }));
  await expect(card.locator('.streak-n')).toHaveText('2');
  await auditPage(page);
  await card.getByRole('link', { name: T('streak.open') }).click();
  await expect(page).toHaveURL(/#\/log$/);
});

test('별자리: 달의 위상 7개, 오늘 아직이면 점선 달 / 노선도: 운행 점', async ({ page }, info) => {
  await page.clock.setFixedTime(NOW);
  await seed(page, { placement: { done: true }, daily: DAILY });
  await page.goto('/#/log');
  const today = page.locator('.log-streak .streak-day[data-state="today"] .streak-dot');
  if (isTransit(info)) {
    await expect(page.locator('.log-streak .cs-moon')).toHaveCount(0);
    expect(await today.evaluate((e) => getComputedStyle(e).borderStyle)).toBe('solid');
  } else {
    await expect(page.locator('.log-streak .cs-moon')).toHaveCount(7);
    expect(await today.evaluate((e) => getComputedStyle(e).borderStyle)).toBe('dashed');
    // 위상: 첫날은 오른쪽이 가려진 초승달, 가운데(4번째)는 보름달
    expect(await page.locator('.cs-moon').nth(0).evaluate((e) => getComputedStyle(e).boxShadow)).toContain('inset');
    expect(await page.locator('.cs-moon').nth(3).evaluate((e) => getComputedStyle(e).boxShadow)).toBe('none');
  }
});

test('세션을 마치면 결과에 연속 학습일, 일별 요약에 그때의 정복 한자 수가 남는다', async ({ page, T }) => {
  const due = { stage: 4, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' };
  await seed(page, { cards: { 'k:一:on': due, 'k:二:on': { ...due, stage: 6 } }, settings: { newPerDay: 0 } });
  await page.goto('/#/session');
  for (let i = 0; i < 20 && !(await page.locator('.session-result').isVisible()); i++) {
    if (!(await page.locator('.choice:not([disabled])').count())) { await page.keyboard.press('Enter'); continue; }
    await page.keyboard.press('1');
  }
  await expect(page.locator('.session-result')).toContainText(T('result.streak'));
  await expect(page.locator('.session-result')).toContainText(T('streak', { n: 1 }));
  const [daily, cards] = await page.evaluate(() => ['h2k.daily', 'h2k.cards'].map((k) => JSON.parse(localStorage.getItem(k))));
  const mastered = Object.values(cards).filter((c) => c.stage >= 5).length; // 익숙함(5단계) 이상
  expect(Object.values(daily)[0].mastered).toBe(mastered);
});

test('카드 모양 링크(약점 한자 · 규칙 약점 보기)의 글자가 카드 왼쪽 끝에 붙지 않는다', async ({ page }) => {
  await seed(page, { placement: { done: true } });
  for (const route of ['log', 'rules']) {
    await page.goto(`/#/${route}`);
    const card = page.locator('.link-list.card').first();
    await expect(card).toBeVisible();
    const [c, a] = [await card.boundingBox(), await card.locator('a').first().boundingBox()];
    expect(a.x - c.x, route).toBeGreaterThanOrEqual(16);
  }
});
