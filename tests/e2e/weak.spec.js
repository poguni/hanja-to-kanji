import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const T = '2026-12-01T08:00:00+09:00';
/** 응답 기록 n줄: 앞의 ok개는 정답, 나머지는 wrongType 오답 */
const entries = (card, rules, n, ok, wrongType = 'long') => Array.from({ length: n }, (_, i) => ({
  t: T, card, ok: i < ok, ms: 3000, hint: false, rules, wrongType: i < ok ? null : wrongType, fast: false, unk: false,
}));

// 받침 ㅂ 33%(가장 낮음) · 받침 ㄱ 60% · 초성 ㅎ 80%(지연 아님) · 모음 ㅐ 0%(참고 규칙이라 추천 안 함)
const LOG = [
  ...entries('k:急:on', ['fin_b_u'], 6, 2, 'long'),
  ...entries('k:学:on', ['fin_k'], 10, 6, 'sokuon'),
  ...entries('k:海:on', ['ini_h_k'], 5, 4, 'voicing'),
  ...entries('k:大:on', ['vow_ae_ai'], 5, 0, 'long'),
];

async function seed(page, log) {
  await page.addInitScript((l) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('h2k.log', JSON.stringify(l));
    localStorage.setItem('h2k.placement', JSON.stringify({ done: true }));
    sessionStorage.setItem('seeded', '1');
  }, log);
}

test('정답률이 가장 낮은 규칙이 오늘 화면과 규칙 목록의 지연 안내에 뜬다', async ({ page, T }) => {
  await seed(page, LOG);
  await page.goto('/#/today');
  const card = page.locator('.warn-card:has(a[href*="focus="])');
  await expect(card).toHaveCount(1);
  await expect(card.locator('.warn-title')).toHaveText(T('weak.title', { line: 3 }));
  await expect(card.locator('.warn-text')).toHaveText('받침 ㅂ → う 정답률 33% · 자주 틀리는 유형: 장음 혼동');

  await page.goto('/#/rules');
  await expect(page.locator('.warn-card .warn-title')).toHaveText(T('weak.title', { line: 3 }));
  await page.getByRole('link', { name: '규칙 약점 보기' }).click();
  await expect(page).toHaveURL(/#\/rules\/weak$/);
});

test('규칙 약점: 집중 운행 추천(낮은 순, 참고 규칙 제외), 규칙별 정답률·시도 수, 오답 원인, 약점 한자', async ({ page, T }) => {
  await seed(page, LOG);
  await page.goto('/#/rules/weak');
  await expect(page.locator('.weak-recommend .warn-title')).toHaveText([T('weak.title', { line: 3 }), T('weak.title', { line: 1 })]);

  await expect(page.locator('.weak-row')).toHaveCount(4);
  const rowOf = (id) => page.locator(`.weak-row[data-rule="${id}"]`);
  await expect(rowOf('fin_b_u').locator('.weak-pct')).toHaveText('33%');
  await expect(rowOf('fin_b_u')).toContainText('6문항');
  await expect(rowOf('fin_k').locator('.weak-pct')).toHaveText('60%');
  await expect(rowOf('ini_h_k').locator('.weak-pct')).toHaveText('80%');

  await expect(page.locator('.weak-cause-list li').first()).toHaveAttribute('data-type', 'long');
  await expect(page.locator('.weak-cause-list li[data-type="long"]')).toContainText('9번'); // 4 + 5
  await expect(page.locator('.weak-cause-list li[data-type="sokuon"]')).toContainText('4번');

  await expect(page.locator('.weak-recent .weak-char')).toHaveText(['大', '海', '学', '急']);
  await expect(page.locator('.weak-repeated li').first()).toContainText('大×5');

  await page.locator('.weak-recommend .warn-action').first().click();
  await expect(page).toHaveURL(/#\/session\?focus=fin_b_u/);
  await expect(page.locator('.quiz-kind')).toHaveText(T('quiz.kindFocus'));
});

test('기록이 없으면 지연 안내가 없고, 약점 화면은 안내만 보인다', async ({ page, T }) => {
  await seed(page, []);
  await page.goto('/#/today');
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(page.locator('.warn-card:has(a[href*="focus="])')).toHaveCount(0);
  await page.goto('/#/rules/weak');
  await expect(page.getByText('아직 푼 문제가 없어요.')).toBeVisible();
});

test('규칙 약점 화면: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await seed(page, LOG);
  await page.goto('/#/rules/weak');
  await expect(page.locator('.weak-row').first()).toBeVisible();
  await auditPage(page);
  expect(errors).toEqual([]);
});
