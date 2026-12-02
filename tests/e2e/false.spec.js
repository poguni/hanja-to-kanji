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
