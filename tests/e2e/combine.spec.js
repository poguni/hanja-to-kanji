import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const getJson = async (page, name) => (await (await page.request.get(`/data/${name}.json`)).json());
const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const OLD_DUE = { stage: 2, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' };
const CMB = ['cmb_sokuon_k', 'cmb_sokuon_l', 'cmb_sokuon_b', 'cmb_handaku', 'cmb_rendaku'];

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

test('결합 규칙 카드: 2자 한자어 후보의 실제 비율, 조건, 예시마다 환승 경로', async ({ page, T }) => {
  const { r: rules } = await getJson(page, 'rules');
  for (const id of CMB) {
    const rule = rules[id];
    await page.goto(`/#/rules/${id}`);
    await expect(page.locator('.rule-hit-text'), id).toHaveText(`해당 ${rule.total}단어 중 ${rule.hit}단어, ${Math.floor((rule.hit / rule.total) * 100)}%`);
    await expect(page.locator('.rule-condition'), id).toBeVisible();
    await expect(page.locator('.rule-transfer-list .transfer'), id).toHaveCount(rule.examples.length);
    await expect(page.getByRole('button', { name: T('rules.focus') }), id).toBeVisible();
  }
  await page.goto('/#/rules/cmb_sokuon_k');
  const gakko = page.locator('.transfer[data-word="学校"]');
  await expect(gakko.locator('.transfer-route')).toContainText('がく');
  await expect(gakko.locator('.transfer-result')).toHaveText('がっこう');
  await expect(gakko.locator('li[data-rule="cmb_sokuon_k"]')).toContainText('がく → がっ');
});

test('결합 규칙 집중 운행: 10문항 모두 조건에 맞는 단어 읽기이고, 예외 단어도 섞이며, 기록에 규칙 ID가 남는다', async ({ page, T }) => {
  await page.goto('/#/rules/cmb_sokuon_k');
  await page.getByRole('button', { name: T('rules.focus') }).click();
  const seen = [];
  for (let i = 0; i < 40 && !(await page.locator('.session-result').isVisible()); i++) {
    if (await page.locator('.choice:not([disabled])').count()) {
      const id = await page.locator('.quiz-board').getAttribute('data-card');
      if (!seen.includes(id)) seen.push(id);
      await page.keyboard.press('1');
    } else {
      await page.keyboard.press('Enter');
    }
  }
  await expect(page.locator('.session-result')).toBeVisible();
  expect(seen).toHaveLength(10);
  const cases = await page.evaluate(async (ids) => {
    const { combinationCases } = await import('/js/core/combine.js');
    const [{ k }, { w }] = await Promise.all([fetch('/data/kanji.json').then((r) => r.json()), fetch('/data/words.json').then((r) => r.json())]);
    return ids.map((id) => {
      const word = id.split(':')[1];
      return { id, ok: combinationCases(word, w[word], k).cmb_sokuon_k };
    });
  }, seen);
  for (const c of cases) {
    expect(c.id).toMatch(/^w:.+:read$/);
    expect(typeof c.ok, c.id).toBe('boolean');
  }
  expect(cases.filter((c) => c.ok === false).length).toBeGreaterThan(0);
  const log = await store(page, 'h2k.log');
  expect(log.every((e) => e.rules.includes('cmb_sokuon_k') && e.focus === 'cmb_sokuon_k')).toBe(true);
  expect(await store(page, 'h2k.cards')).toBeNull();
  await page.getByRole('button', { name: '규칙 카드로' }).click();
  await expect(page.locator('.rule-mine')).toContainText('이 규칙이 쓰인 10문항 중');
});

test('읽기 문제 해설: 환승 경로(学校), 조건에 맞지만 바뀌지 않는 예외(適格)', async ({ page, T }) => {
  await seed(page, { cards: { 'w:学校:read': OLD_DUE, 'w:適格:read': { ...OLD_DUE, due: '2020-01-02T07:00:00+09:00' } }, settings: { newPerDay: 0 } });
  await page.goto('/#/session');
  await expect(page.locator('.quiz-board')).toHaveAttribute('data-card', 'w:学校:read');
  await page.keyboard.press('1');
  const transfer = page.locator('.explain-transfer');
  await expect(transfer).toContainText(T('sokuon.title'));
  await expect(transfer.locator('li[data-rule="cmb_sokuon_k"]')).toContainText('がく → がっ');
  await expect(page.locator('.rule-links')).toContainText('ㄱ 받침 촉음화');
  await auditPage(page);

  await page.keyboard.press('Enter');
  await expect(page.locator('.quiz-board')).toHaveAttribute('data-card', 'w:適格:read');
  await page.keyboard.press('1');
  await expect(page.locator('.explain-transfer li[data-rule="cmb_sokuon_k"]')).toHaveAttribute('data-ok', 'false');
  await expect(page.locator('.explain-transfer .transfer-exception')).toHaveText('조건에 맞지만 바뀌지 않는 예외예요.');
});

test('결합 규칙도 정답률이 낮으면 "환승 지연 안내"에 뜬다', async ({ page, T }) => {
  const log = Array.from({ length: 6 }, (_, i) => ({
    t: '2026-12-01T08:00:00+09:00', card: 'w:学校:read', ok: i === 0, ms: 3000, hint: false, rules: ['cmb_sokuon_k'], wrongType: i === 0 ? null : 'sokuon', fast: false, unk: false,
  }));
  await seed(page, { log, placement: { done: true } });
  await page.goto('/#/today');
  const card = page.locator('.warn-card:has(a[href*="focus="])');
  await expect(card.locator('.warn-title')).toHaveText(T('weak.titleCmb'));
  await expect(card.locator('.warn-text')).toContainText('ㄱ 받침 촉음화');
  await expect(card.locator('.warn-text')).toContainText('정답률 16%');
});
