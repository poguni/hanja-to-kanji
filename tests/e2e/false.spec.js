import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

const getJson = async (page, name) => (await (await page.request.get(`/data/${name}.json`)).json());
const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const item = (page, w) => page.locator(`.false-item[data-w="${w}"]`);
const OLD_DUE = { stage: 2, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' };

async function seed(page, state) {
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

/** 새 항목 추가 */
async function addItem(page, f) {
  await page.getByRole('button', { name: '항목 추가' }).click();
  const form = page.locator('.false-form');
  for (const [name, value] of Object.entries(f)) {
    const el = form.locator(`[name="${name}"]`);
    if (await el.evaluate((e) => e.tagName === 'SELECT')) await el.selectOption(String(value));
    else await el.fill(String(value));
  }
  await form.getByRole('button', { name: '저장' }).click();
  await expect(page.locator('.false-message')).toContainText('저장했어요');
}

// 큐레이션 목록에 없는 단어(覚悟: 각오 — 실제로는 뜻이 비슷하지만 입력 테스트용)
const KAKUGO = { w: '覚悟', r: 'かくご', type: 'nuance', ja: '각오', koFalse: '깨달음', risk: 2, ex: '覚悟はできている。', exKo: '각오는 되어 있다.' };

test('목록: 큐레이션 전부, 분류 탭, 위험도 높은 순, 항목마다 착각하기 쉬운 뜻과 예문', async ({ page, T }) => {
  const { f: curated } = await getJson(page, 'falsefriends');
  await page.goto('/#/false');
  await expect(page.locator('.false-item')).toHaveCount(curated.length);
  const risks = await page.locator('.false-risk').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
  const nums = risks.map((x) => Number(x.match(/\d/)[0]));
  expect(nums).toEqual([...nums].sort((a, b) => b - a));
  for (const f of curated.slice(0, 5)) {
    await expect(item(page, f.w).locator('.false-ko')).toHaveText(f.koFalse);
    await expect(item(page, f.w).locator('.false-ex-ja')).toHaveText(f.ex);
  }
  await page.getByRole('tab', { name: /^뜻이 완전히 다름/ }).click();
  await expect(page.locator('.false-item')).toHaveCount(curated.filter((f) => f.type === 'diff').length);
  await expect(page.getByRole('tab', { name: /^뜻이 완전히 다름/ })).toHaveAttribute('aria-selected', 'true');
});

test('추가한 항목이 새로 고침 뒤에도 있고, 내보내기 → 가져오기 뒤에도 있다', async ({ page, browser, T }) => {
  await page.goto('/#/false');
  await addItem(page, KAKUGO);
  await expect(item(page, '覚悟')).toContainText('내가 추가');
  await expect(item(page, '覚悟').locator('.false-ko')).toHaveText('깨달음');
  await page.reload();
  await expect(item(page, '覚悟')).toContainText('각오');

  await page.goto('/#/settings');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '기록 내보내기' }).click()]);
  const file = await download.path();

  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
  const other = await context.newPage();
  await other.goto('/#/settings');
  await other.locator('input[type=file]').setInputFiles(file);
  await other.getByRole('button', { name: '덮어쓰기' }).click();
  await expect(other.getByText('파일 내용으로 기록을 바꿨어요.')).toBeVisible();
  await other.goto('/#/false');
  await expect(item(other, '覚悟')).toContainText('내가 추가');
  await expect(item(other, '覚悟').locator('.false-ex-ja')).toHaveText('覚悟はできている。');
  await context.close();
});

test('큐레이션 항목을 고치면 "내가 고침", 원래대로로 되돌리고, 내가 추가한 항목은 지운다', async ({ page, T }) => {
  const { f: curated } = await getJson(page, 'falsefriends');
  const first = curated.find((f) => f.w === '勉強');
  await seed(page, { 'user.falsefriends': [{ ...KAKUGO, st: 'user' }] });
  await page.goto('/#/false');
  await item(page, '勉強').getByRole('button', { name: '고치기' }).click();
  const form = item(page, '勉強').locator('.false-form');
  await expect(form.locator('[name="w"]')).toHaveAttribute('readonly', '');
  await form.locator('[name="koFalse"]').fill('억지로 공부시킴');
  await form.getByRole('button', { name: '저장' }).click();
  await expect(item(page, '勉強')).toContainText('내가 고침');
  await expect(item(page, '勉強').locator('.false-ko')).toHaveText('억지로 공부시킴');
  await item(page, '勉強').getByRole('button', { name: '원래대로' }).click();
  await expect(item(page, '勉強').locator('.false-ko')).toHaveText(first.koFalse);

  await item(page, '覚悟').getByRole('button', { name: '지우기' }).click();
  await expect(item(page, '覚悟')).toHaveCount(0);
  expect(await store(page, 'h2k.user.falsefriends')).toEqual([]);
});

test('필수 칸이 빠지면 저장하지 않고 알려 준다', async ({ page, T }) => {
  await page.goto('/#/false');
  await page.getByRole('button', { name: '항목 추가' }).click();
  const form = page.locator('.false-form');
  await form.locator('[name="w"]').fill('覚悟');
  await form.locator('[name="r"]').fill('enryo');
  await form.evaluate((f) => f.requestSubmit ? f.dispatchEvent(new Event('submit', { cancelable: true })) : null);
  await expect(form.locator('.false-form-error')).toContainText('빠졌거나 잘못된 칸');
  expect(await store(page, 'h2k.user.falsefriends')).toBeNull();
});

test('한꺼번에 학습에 넣기: 단어 데이터에 있는 항목이 뜻 카드로 들어가고, 없는 것은 알려 준다', async ({ page, T }) => {
  const { f: curated } = await getJson(page, 'falsefriends');
  const { w: words } = await getJson(page, 'words');
  const inWords = curated.filter((f) => f.w in words);
  await page.goto('/#/false');
  await page.getByRole('button', { name: new RegExp(`이 목록 ${curated.length}개를 학습에 넣기`) }).click();
  await expect(page.locator('.false-message')).toContainText(`${inWords.length}개를 뜻 카드로`);
  await expect(page.locator('.false-message')).toContainText(`${curated.length - inWords.length}개는 단어 데이터에 없어`);
  const cards = await store(page, 'h2k.cards');
  expect(Object.keys(cards).sort()).toEqual(inWords.map((f) => `w:${f.w}:meaning`).sort());
  await expect(item(page, inWords[0].w)).toContainText('학습 중');
});

test('뜻 문제: 주의 어휘 단어에는 ⚠ 꼬리표, 오답 보기에 한국어 직역 뜻(내가 고친 뜻 포함) 1개', async ({ page, T }) => {
  await seed(page, {
    cards: { 'w:勉強:meaning': OLD_DUE },
    settings: { newPerDay: 0 },
    'user.falsefriends': [{ w: '勉強', r: 'べんきょう', type: 'diff', ja: '공부', koFalse: '억지로 공부시킴', risk: 3, ex: '', exKo: '', st: 'user' }],
  });
  await page.goto('/#/session');
  await expect(page.locator('.quiz-board')).toHaveAttribute('data-card', 'w:勉強:meaning');
  await expect(page.locator('.quiz-false')).toHaveText('⚠ 주의 어휘');
  await expect(page.locator('.choice', { hasText: '억지로 공부시킴' })).toHaveCount(1);
});

test('단어 노선: 내가 추가한 주의 어휘도 경고 표시', async ({ page, T }) => {
  await seed(page, { 'user.falsefriends': [{ ...KAKUGO, w: '学生', r: 'がくせい', st: 'user' }] });
  await page.goto('/#/explore?k=%E7%94%9F&view=words');
  await expect(page.locator('.ev-w[data-id="学生"]')).toHaveAttribute('data-ff', '');
});

test('주의 어휘 화면: 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음(입력 칸 포함)', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/false');
  await expect(page.locator('.false-item').first()).toBeVisible();
  await page.getByRole('button', { name: '항목 추가' }).click();
  await auditPage(page);
  expect(errors).toEqual([]);
});

// ── 착각 문장 퀴즈 (PRD F16, 구현 계획 M5-2) ──

test('착각 문장 퀴즈: 목록에서 들어가 10문제를 숫자키·Enter로 끝까지 풀고, 다시 풀 수 있다', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/#/false');
  const card = page.locator('.false-quiz-card');
  await expect(card).toContainText('문장 33개 중 10문제');
  await card.getByRole('link', { name: '퀴즈 풀기' }).click();
  await expect(page).toHaveURL(/#\/false\/quiz$/);
  await expect(page.locator('main h1')).toHaveText('착각 문장 퀴즈');
  for (let i = 1; i <= 10; i++) {
    await expect(page.locator('.ffq .session-count')).toHaveText(`${i}/10`);
    await expect(page.locator('.choice:not([disabled])')).toHaveCount(4);
    await page.keyboard.press('2');
    await expect(page.locator('.ffq-explain')).toBeVisible();
    await page.keyboard.press('Enter');
  }
  await expect(page.locator('.ffq-score')).toHaveText(/^10문제 중 \d+문제를 맞혔어요\.$/);
  await page.getByRole('button', { name: '다시 풀기' }).click();
  await expect(page.locator('.ffq .session-count')).toHaveText('1/10');
  await page.getByRole('link', { name: '주의 어휘 목록으로' }).click();
  await expect(page.locator('.false-item').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('착각 문장 퀴즈: 보기에 한국어 직역 뜻이 꼭 있고, 고르면 착각이라고 알려 주며 직역 뜻과 실제 뜻을 나란히 보여 준다', async ({ page }) => {
  const { f } = await getJson(page, 'falsefriends');
  await page.goto('/#/false/quiz');
  const w = await page.locator('.ffq-board').getAttribute('data-w');
  const q = f.find((x) => x.w === w).q[0];
  await expect(page.locator('.ffq-sentence')).toHaveText(q.s);
  await expect(page.locator('.ffq-sentence')).toHaveAttribute('lang', 'ja');
  await expect(page.locator('.ffq-word')).toHaveText(w);
  const texts = await page.locator('.choice-text').allTextContents();
  expect(texts.sort()).toEqual([q.ok, q.lit, ...q.o].sort());
  await page.locator('.choice', { hasText: q.lit }).click();
  await expect(page.locator('.choice[data-state="correct"]')).toContainText(q.ok);
  await expect(page.locator('.choice[data-state="wrong"] .choice-tag')).toHaveText('한국어 직역 뜻');
  const explain = page.locator('.ffq-explain');
  await expect(explain).toContainText('틀렸어요');
  await expect(explain.locator('.explain-warn')).toContainText('직역한 보기');
  const ff = f.find((x) => x.w === w);
  await expect(explain.locator('dd').nth(0)).toHaveText(ff.ja);
  await expect(explain.locator('dd').nth(1)).toHaveText(ff.koFalse);
  await auditPage(page);
});

test('착각 문장 퀴즈: 맞히면 경고 없이 해설, 주의 어휘 목록에 문장 문제가 없으면 안내', async ({ page }) => {
  const { f } = await getJson(page, 'falsefriends');
  await page.goto('/#/false/quiz');
  const w = await page.locator('.ffq-board').getAttribute('data-w');
  await page.locator('.choice', { hasText: f.find((x) => x.w === w).q[0].ok }).click();
  await expect(page.locator('.ffq-explain')).toContainText('맞았어요');
  await expect(page.locator('.ffq-explain .explain-warn')).toHaveCount(0);
  await auditPage(page);
  // 데이터에 문장 문제가 하나도 없을 때
  await page.route('**/data/falsefriends.json', async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: { ...body, f: body.f.map((x) => ({ ...x, q: [] })) } });
  });
  await page.goto('/#/today');
  await page.reload();
  await page.goto('/#/false');
  await expect(page.locator('.false-item').first()).toBeVisible();
  await expect(page.locator('.false-quiz-card')).toHaveCount(0);
  await page.goto('/#/false/quiz');
  await expect(page.getByText('문장 문제가 있는 항목이 없어요.')).toBeVisible();
});
