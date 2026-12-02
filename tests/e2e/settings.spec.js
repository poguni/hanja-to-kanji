import { test, expect } from './fixtures.js';
import { readFile } from 'node:fs/promises';
import { auditPage } from './audit.js';

// 시각 고정: 2026-12-01 08:00 (서울)
const NOW = new Date('2026-12-01T08:00:00+09:00');
const card = (stage, due, last) => ({ stage, due, lapses: 0, added: '2026-11-20', last });
const CARDS = {
  'k:港:on': card(3, '2026-12-03T07:00:00+09:00', '2026-11-30T07:00:00+09:00'),
  'w:空港:read': card(2, '2026-12-02T07:00:00+09:00', '2026-11-30T07:10:00+09:00'),
};
const DAILY = { '2026-11-30': { reviews: 18, new: 4, correct: 15, minutes: 7 } };

/** 저장 상태는 처음 한 번만 넣는다(새로 고침해도 다시 넣지 않음) */
async function seed(page, state) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((s) => {
    if (sessionStorage.getItem('seeded')) return;
    for (const [k, v] of Object.entries(s)) localStorage.setItem(`h2k.${k}`, JSON.stringify(v));
    sessionStorage.setItem('seeded', '1');
  }, state);
}

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);

async function openSettings(page, state = {}) {
  await seed(page, state);
  await page.goto('/#/settings');
  await expect(page.getByRole('heading', { name: '기록 백업' })).toBeVisible();
}

async function exportFile(page) {
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: '기록 내보내기' }).click()]);
  return download;
}

async function newPage(browser) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, timezoneId: 'Asia/Seoul', locale: 'ko-KR' });
  return context.newPage();
}

test('내보낸 파일을 새 브라우저에서 가져오면(덮어쓰기) 카드 단계·기한·일별 통계가 같다', async ({ page, browser, T }) => {
  await openSettings(page, { cards: CARDS, daily: DAILY, studylist: ['川'] });
  const download = await exportFile(page);
  expect(download.suggestedFilename()).toBe('hanja-to-kanji-backup-20261201.json');
  await expect(page.getByText('마지막 내보내기: 2026-12-01')).toBeVisible();
  const file = await download.path();
  const json = JSON.parse(await readFile(file, 'utf8'));
  expect(json).toMatchObject({ app: 'hanja-to-kanji', schema: 1, cards: CARDS, daily: DAILY, studyList: ['川'] });

  const other = await newPage(browser);
  await openSettings(other, { cards: { 'k:一:on': card(1, '2026-12-01T07:00:00+09:00', '2026-11-30T07:00:00+09:00') } });
  await other.locator('input[type=file]').setInputFiles(file);
  await expect(other.getByText('카드 2개 · 마지막 학습일 2026-11-30 · 내보낸 날 2026-12-01')).toBeVisible();
  await other.getByRole('button', { name: '덮어쓰기' }).click();
  await expect(other.getByText('파일 내용으로 기록을 바꿨어요.')).toBeVisible();
  expect(await store(other, 'h2k.cards')).toEqual(CARDS);
  expect(await store(other, 'h2k.daily')).toEqual(DAILY);
  expect(await store(other, 'h2k.studylist')).toEqual(['川']);
  await other.context().close();
});

test('병합하면 같은 카드는 더 최근에 학습한 기록이 남고, 다른 카드는 합쳐진다', async ({ page, browser, T }) => {
  await openSettings(page, { cards: CARDS, daily: DAILY });
  const file = await (await exportFile(page)).path();

  const other = await newPage(browser);
  const newer = card(5, '2026-12-20T07:00:00+09:00', '2026-12-01T07:00:00+09:00'); // 파일보다 최근
  const older = card(0, '2026-11-29T07:00:00+09:00', '2026-11-28T07:00:00+09:00'); // 파일보다 예전
  const mine = card(1, '2026-12-02T07:00:00+09:00', '2026-12-01T06:00:00+09:00');
  await openSettings(other, { cards: { 'k:港:on': newer, 'w:空港:read': older, 'k:川:on': mine } });
  await other.locator('input[type=file]').setInputFiles(file);
  await other.getByRole('button', { name: '병합' }).click();
  await expect(other.getByText('기록을 병합했어요.')).toBeVisible();
  expect(await store(other, 'h2k.cards')).toEqual({ 'k:港:on': newer, 'w:空港:read': CARDS['w:空港:read'], 'k:川:on': mine });
  expect(await store(other, 'h2k.daily')).toEqual(DAILY);
  await other.context().close();
});

test('이 앱의 백업 파일이 아니면 가져오지 않고 안내한다', async ({ page, T }) => {
  await openSettings(page, { cards: CARDS });
  await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(page.getByText('이 앱의 백업 파일이 아니에요')).toBeVisible();
  await expect(page.getByRole('button', { name: '덮어쓰기' })).toHaveCount(0);
  expect(await store(page, 'h2k.cards')).toEqual(CARDS);
});

test('마지막 내보내기 8일 뒤 홈에 백업 알림, 6일 뒤에는 없음', async ({ page, T }) => {
  await seed(page, { cards: CARDS, daily: DAILY, backup: { lastExport: '2026-11-23T08:00:00+09:00' } }); // 8일 전
  await page.goto('/#/today');
  await expect(page.getByText('기록을 백업할 때예요')).toBeVisible();
  await page.getByRole('link', { name: '내보내러 가기' }).click();
  await expect(page.getByRole('button', { name: '기록 내보내기' })).toBeVisible();

  await page.evaluate(() => localStorage.setItem('h2k.backup', JSON.stringify({ lastExport: '2026-11-25T08:00:00+09:00' }))); // 6일 전
  await page.goto('/#/today');
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(page.getByText('기록을 백업할 때예요')).toHaveCount(0);
});

test('설정은 바로 저장되고 오늘 계획에 반영된다', async ({ page, T }) => {
  await openSettings(page);
  await page.getByLabel(T('settings.newPerDay')).selectOption('2');
  await page.getByLabel('뜻 표기').selectOption('both');
  await page.getByLabel(T('settings.order')).selectOption('level');
  expect(await store(page, 'h2k.settings')).toMatchObject({ newPerDay: 2, meaningLang: 'both', order: 'level' });
  await page.reload();
  await expect(page.getByLabel(T('settings.newPerDay'))).toHaveValue('2');
  await page.goto('/#/today');
  await expect(page.locator('.tp-new .tp-kanji')).toHaveCount(2);
});

test('초기화는 두 번 확인한 뒤에만 기록을 지우고, 설정은 남긴다', async ({ page, T }) => {
  await openSettings(page, { cards: CARDS, daily: DAILY, settings: { newPerDay: 6 } });
  await page.getByRole('button', { name: '초기화하기' }).click();
  await page.getByRole('button', { name: '계속' }).click();
  await page.getByRole('button', { name: '취소' }).click(); // 두 번째에서 그만두면 그대로
  expect(await store(page, 'h2k.cards')).toEqual(CARDS);

  await page.getByRole('button', { name: '초기화하기' }).click();
  await page.getByRole('button', { name: '계속' }).click();
  await expect(page.getByText('지운 기록은 되돌릴 수 없어요.')).toBeVisible();
  await page.getByRole('button', { name: '모두 지우기' }).click();
  await expect(page.getByText('학습 기록을 초기화했어요.')).toBeVisible();
  expect(await store(page, 'h2k.cards')).toBeNull();
  expect(await store(page, 'h2k.daily')).toBeNull();
  expect(await store(page, 'h2k.settings')).toMatchObject({ newPerDay: 6 });
});

test('발음 설정: 음성·속도·자동 재생을 바꾸면 저장되고, 들어 보기는 고른 음성으로 읽는다', async ({ page, T }) => {
  await page.addInitScript(() => {
    window.__spoken = [];
    const voices = [{ name: 'Kyoko', lang: 'ja-JP', voiceURI: 'Kyoko', localService: true }, { name: 'Google 日本語', lang: 'ja-JP', voiceURI: 'google-ja', localService: false }];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: { getVoices: () => voices, speak: (u) => window.__spoken.push({ text: u.text, rate: u.rate, voice: u.voice?.name }), cancel() {}, addEventListener() {} },
    });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  });
  await openSettings(page);
  await expect(page.getByText('일본어 음성: Kyoko')).toBeVisible();
  await page.getByRole('combobox', { name: /^음성/ }).selectOption('google-ja');
  await expect(page.getByText('일본어 음성: Google 日本語')).toBeVisible();
  await page.getByLabel('읽기 속도').fill('0.8');
  await page.getByLabel('정답을 보여 줄 때 바로 읽기').check();
  await page.getByRole('button', { name: '들어 보기' }).click();
  expect(await page.evaluate(() => window.__spoken)).toEqual([{ text: 'こんにちは', rate: 0.8, voice: 'Google 日本語' }]);
  expect((await store(page, 'h2k.settings')).tts).toEqual({ voice: 'google-ja', rate: 0.8, autoPlay: true });
  await auditPage(page);
});

test('설정 화면: 가로 스크롤 없음, 44px, lang="ja", 데이터 출처·비공식 급수 안내, 스크립트 오류 없음', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await openSettings(page, { cards: CARDS });
  await expect(page.getByText(/KANJIDIC2·JMdict/)).toBeVisible();
  await expect(page.getByText('앱의 급수는 비공식 추정이에요')).toBeVisible();
  await expect(page.getByRole('link', { name: '출처와 라이선스 전체 보기' })).toHaveAttribute('href', /ATTRIBUTION\.md$/);
  await auditPage(page);
  await page.getByRole('button', { name: '초기화하기' }).click();
  await auditPage(page); // 확인 상자
  expect(errors).toEqual([]);
});
