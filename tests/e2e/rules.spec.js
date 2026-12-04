import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const getJson = async (page, name) => (await (await page.request.get(`/data/${name}.json`)).json());

test('모든 규칙 카드에 적중률·예외 목록이 표시되고, 숫자가 rules.json 값과 같다', async ({ page, T }, info) => {
  test.skip(info.project.use.viewport.width !== 1440, '28개 카드를 한 너비에서 확인');
  test.setTimeout(90_000);
  const { r: rules } = await getJson(page, 'rules');
  await page.goto('/#/rules');
  await expect(page.locator('.rule-row')).toHaveCount(Object.keys(rules).length);
  for (const [id, rule] of Object.entries(rules)) {
    await page.goto(`/#/rules/${id}`);
    const unit = rule.group === 'cmb' ? '단어' : '자';
    const pct = Math.floor((rule.hit / rule.total) * 100);
    await expect(page.locator('.rule-hit-text'), id).toHaveText(`해당 ${rule.total}${unit} 중 ${rule.hit}${unit}, ${pct}%`);
    await expect(page.locator('.rule-exceptions .card-title'), id).toHaveText(`예외 모음 ${rule.exceptions.length}개`);
    await expect(page.locator('.rule-exc-list li'), id).toHaveCount(Math.min(rule.exceptions.length, 60));
    if (!rule.exceptions.length) await expect(page.getByText('예외가 없어요')).toBeVisible();
    await expect(page.locator('.rule-ex-list > li'), id).toHaveCount(rule.examples.length);
  }
});

test('집중 퀴즈: 10문항 모두 그 규칙대로 읽히는 한자이고, 카드·오늘 세션은 바뀌지 않는다', async ({ page, T }) => {
  const { k: kanji } = await getJson(page, 'kanji');
  await page.goto('/#/rules/fin_k');
  await page.getByRole('button', { name: T('rules.focus') }).click();
  const seen = [];
  const result = page.locator('.session-result');
  const open = page.locator('.choice:not([disabled])');
  // 키를 누를 때마다 화면이 바뀐 것을 기다린 뒤 다음 키를 누른다. 기다리지 않으면 부하가 클 때 그리기 전에 눌러
  // 헛누름이 생기고, 10문항 + 재출제 최대 10문항(키 40번)에 여유가 없어 가끔 결과 화면 전에 끝났다.
  for (let i = 0; i < 20; i++) { // 문항은 첫 출제 10 + 재출제 최대 10
    await expect(open.first().or(result)).toBeVisible();
    if (await result.isVisible()) break;
    const id = await page.locator('.quiz-board').getAttribute('data-card');
    if (!seen.includes(id)) seen.push(id);
    await expect(page.locator('.quiz-kind')).toHaveText(new RegExp(`${T('quiz.kindFocus')}|${T('quiz.kindRetry')}`));
    await page.keyboard.press('1');
    await expect(page.locator('.quiz-explain')).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(result).toBeVisible();
  expect(seen).toHaveLength(10);
  for (const id of seen) {
    const c = id.split(':')[1];
    expect(kanji[c].rules, c).toContain('fin_k');
    expect(kanji[c].ruleOk.fin_k, c).toBe(true);
  }
  expect(await store(page, 'h2k.cards')).toBeNull();
  expect(await store(page, 'h2k.session')).toBeNull();
  const log = await store(page, 'h2k.log');
  expect(log.filter((e) => !e.retry)).toHaveLength(10);
  expect(log.every((e) => e.focus === 'fin_k')).toBe(true);

  await page.getByRole('button', { name: '규칙 카드로' }).click();
  await expect(page.locator('.rule-mine')).toContainText('이 규칙이 쓰인 10문항 중');
});

test('퀴즈 해설과 새 한자 정보판의 규칙에서 규칙 카드로 간다', async ({ page, T }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('h2k.settings', JSON.stringify({ newPerDay: 1 }));
    sessionStorage.setItem('seeded', '1');
  });
  await page.goto('/#/session');
  await page.getByRole('button', { name: '읽기 추측하기' }).click();
  await page.keyboard.press('1');
  const link = page.locator('.rule-links .rule-link').first();
  await expect(link).toBeVisible();
  await expect(page.locator('.board .board-rule-link').first()).toHaveAttribute('href', /^#\/rules\//);
  const href = await link.getAttribute('href');
  await link.click();
  await expect(page).toHaveURL(new RegExp(`${href.replace('/', '\\/')}$`));
  await expect(page.locator('.rule-hit')).toBeVisible();
});

test('결합 규칙 카드는 단어 단위로 세고, 단어 읽기로 집중 운행한다(M4-2)', async ({ page, T }) => {
  await page.goto('/#/rules/cmb_sokuon_k');
  await expect(page.locator('.rule-hit-text')).toContainText('단어');
  await expect(page.getByRole('button', { name: T('rules.focus') })).toHaveCount(1);
  await expect(page.getByText('규칙대로 바뀐 단어와 바뀌지 않은 단어를 섞어')).toBeVisible();
});

test('규칙 목록·카드: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/rules');
  await expect(page.locator('.rule-row').first()).toBeVisible();
  await auditPage(page);
  await page.goto('/#/rules/cmb_rendaku'); // 예외가 가장 많은 카드
  await expect(page.locator('.rule-hit')).toBeVisible();
  await auditPage(page);
  await page.goto('/#/rules/fin_k');
  await expect(page.locator('.rule-hit')).toBeVisible();
  await auditPage(page);
  expect(errors).toEqual([]);
});
