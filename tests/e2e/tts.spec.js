import { test, expect } from '@playwright/test';

// 브라우저 음성 엔진을 가짜로 바꾼다: voices 목록을 정하고, 읽은 내용을 window.__spoken에 남긴다.
async function fakeSpeech(page, voices, { settings = {} } = {}) {
  await page.addInitScript(([list, s]) => {
    window.__spoken = [];
    Object.defineProperty(window, 'speechSynthesis', {
      configurable: true,
      value: {
        getVoices: () => list,
        speak: (u) => window.__spoken.push({ text: u.text, lang: u.lang, rate: u.rate, voice: u.voice?.name }),
        cancel() {},
        addEventListener() {},
      },
    });
    window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('h2k.cards', JSON.stringify({ 'k:港:on': { stage: 2, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25' } }));
      localStorage.setItem('h2k.settings', JSON.stringify({ newPerDay: 0, ...s }));
      sessionStorage.setItem('seeded', '1');
    }
  }, [voices, settings]);
}

const JA = [{ name: 'Kyoko', lang: 'ja-JP', voiceURI: 'Kyoko', localService: true }];
const spoken = (page) => page.evaluate(() => window.__spoken);

async function answerFirst(page) {
  await page.goto('/#/session');
  await expect(page.locator('.choice')).toHaveCount(4);
  await page.keyboard.press('1');
  await expect(page.locator('.quiz-explain')).toBeVisible();
}

test('일본어 음성이 없으면 발음 듣기 버튼이 사라지고, 설정 화면에 설치 안내', async ({ page }) => {
  await fakeSpeech(page, [{ name: 'Samantha', lang: 'en-US', voiceURI: 'Samantha', localService: true }]);
  await answerFirst(page);
  await expect(page.locator('.tts-btn')).toHaveCount(1);
  await expect(page.locator('.tts-btn')).toBeHidden();
  await page.keyboard.press(' ');
  expect(await spoken(page)).toEqual([]);

  await page.goto('/#/settings');
  await expect(page.getByText('일본어 음성이 없어서 발음 듣기 버튼을 숨겼어요')).toBeVisible();
  await expect(page.getByText('손쉬운 사용 → 읽기 및 말하기')).toBeVisible();
});

test('음성 목록이 아예 비어 있어도 버튼이 사라진다', async ({ page }) => {
  await fakeSpeech(page, []);
  await answerFirst(page);
  await expect(page.locator('.tts-btn')).toBeHidden();
});

test('버튼과 Space 키는 한자를 가나(こう)로 읽고, Space는 다음 문제로 넘기지 않는다', async ({ page }) => {
  await fakeSpeech(page, JA, { settings: { tts: { rate: 0.9 } } });
  await answerFirst(page);
  await page.getByRole('button', { name: '港 발음 듣기' }).click();
  await page.keyboard.press(' ');
  expect(await spoken(page)).toEqual([
    { text: 'こう', lang: 'ja-JP', rate: 0.9, voice: 'Kyoko' },
    { text: 'こう', lang: 'ja-JP', rate: 0.9, voice: 'Kyoko' },
  ]);
  await expect(page.locator('.quiz-explain')).toBeVisible(); // 여전히 같은 문제의 해설

  await page.goto('/#/settings');
  await expect(page.getByText('일본어 음성: Kyoko')).toBeVisible();
});

test('자동 재생을 켜면 답을 공개하자마자 읽는다', async ({ page }) => {
  await fakeSpeech(page, JA, { settings: { tts: { autoPlay: true } } });
  await answerFirst(page);
  expect((await spoken(page)).map((s) => s.text)).toEqual(['こう']);
});
