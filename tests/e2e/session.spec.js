import { test, expect } from './fixtures.js';
import { auditPage } from './audit.js';

// 실제 시각을 쓴다(응답 시간 ms·performance.now를 재야 하므로). 기한은 아주 옛날로 둔다.
const due = (c) => [`k:${c}:on`, { stage: 2, due: '2020-01-01T07:00:00+09:00', lapses: 0, added: '2019-12-25', last: '2019-12-31T07:00:00+09:00' }];
const reviewCards = (chars) => Object.fromEntries([...chars].map(due));

/** 저장 상태는 처음 한 번만 넣는다(새로 고침해도 다시 넣지 않음) */
async function setup(page, { cards = {}, newPerDay = 0, route = 'session' } = {}) {
  await page.addInitScript(([c, s]) => {
    if (sessionStorage.getItem('seeded')) return;
    localStorage.setItem('h2k.cards', c);
    localStorage.setItem('h2k.settings', s);
    sessionStorage.setItem('seeded', '1');
  }, [JSON.stringify(cards), JSON.stringify({ newPerDay })]);
  await page.goto(`/#/${route}`);
}

const store = (page, key) => page.evaluate((k) => JSON.parse(localStorage.getItem(k)), key);
const board = (page) => page.locator('.quiz-board');
const openChoices = (page) => page.locator('.choice:not([disabled])');

/**
 * 세션 화면 하나를 키 하나로 넘긴다. 결과 화면이면 false.
 * 누르기 전에는 화면이 다 그려졌는지(보기가 열림, 또는 주 버튼에 포커스), 누른 뒤에는 화면이 바뀌었는지 기다린다.
 * 기다리지 않으면 부하가 클 때 그리기 전에 눌러 헛누름이 생긴다(집중 퀴즈 E2E가 가끔 실패하던 원인과 같음).
 * pick: 고를 보기 번호(0부터)
 */
async function advance(page, pick = async () => 0) {
  const result = page.locator('.session-result');
  const focused = page.locator('.btn-primary:focus');
  await expect(openChoices(page).or(result).or(focused).first()).toBeVisible();
  if (await result.isVisible()) return false;
  if (await openChoices(page).count()) {
    await page.keyboard.press(String((await pick()) + 1));
    await expect(page.locator('.quiz-explain')).toBeVisible();
  } else {
    const before = await focused.elementHandle();
    await page.keyboard.press('Enter');
    await expect.poll(() => before.evaluate((el) => !el.isConnected)).toBe(true); // 화면을 새로 그림
  }
  return true;
}

test('숫자키(보기)와 Enter(다음)만으로 세션 하나를 끝까지 푼다', async ({ page, T }) => {
  await setup(page, { cards: reviewCards('一二'), newPerDay: 1 });
  await expect(board(page)).toBeVisible();
  for (let i = 0; i < 40 && await advance(page); i++);
  await expect(page.locator('.session-result')).toBeVisible();
  const session = await store(page, 'h2k.session');
  expect(session.items.some((i) => i.kind === 'new')).toBe(true); // 새 한자 소개도 Enter로 지나감
  expect(session.pos).toBe(session.items.length);
});

test('답한 뒤 해설이 100ms 이내에 보인다', async ({ page, T }) => {
  await setup(page, { cards: reviewCards('一') });
  await expect(openChoices(page)).toHaveCount(4);
  const [shown, ms] = await page.evaluate(() => {
    const t0 = performance.now();
    document.querySelector('.choice').click();
    return [Boolean(document.querySelector('.quiz-explain')), performance.now() - t0];
  });
  expect(shown).toBe(true);
  expect(ms).toBeLessThan(100);
});

test('세션 중간에 새로 고침하면 같은 문제(같은 보기)부터 이어진다, 홈에는 이어서 타기', async ({ page, T }) => {
  await setup(page, { cards: reviewCards('一二三') });
  await expect(openChoices(page)).toHaveCount(4);
  await advance(page); // 답하기
  await advance(page); // 다음 문제로
  await expect(openChoices(page)).toHaveCount(4);
  const card = await board(page).getAttribute('data-card');
  const choices = await page.locator('.choice-text').allTextContents();
  await page.reload();
  await expect(board(page)).toHaveAttribute('data-card', card);
  await expect(page.locator('.choice-text')).toHaveText(choices);

  await page.goto('/#/today');
  await expect(page.getByRole('button', { name: T('today.resume') })).toBeVisible();
  await expect(page.locator('.tp-review')).toContainText('3');
});

test('틀린 카드는 세션 끝에 한 번 더 나오고, 저장된 단계는 첫 답 기준', async ({ page, T }) => {
  await setup(page, { cards: reviewCards('一二') });
  await expect(openChoices(page)).toHaveCount(4);
  const first = await board(page).getAttribute('data-card');
  await page.getByRole('button', { name: '모르겠음' }).click();
  const correct = await page.locator('.choice').evaluateAll((els) => els.findIndex((e) => e.dataset.state === 'correct'));
  await page.keyboard.press('Enter');

  // 남은 문제: 두 번째 카드는 정답으로, 첫 카드의 재출제도 정답으로
  const pick = async () => {
    const card = await board(page).getAttribute('data-card');
    if (card === first) await expect(page.locator('.quiz-kind')).toHaveText('다시 한 번');
    return card === first ? correct : 0;
  };
  for (let i = 0; i < 10 && await advance(page, pick); i++);
  await expect(page.locator('.session-result')).toBeVisible();

  const cards = await store(page, 'h2k.cards');
  expect(cards[first]).toMatchObject({ stage: 1, lapses: 1 }); // 재출제 정답(→2)이 아니라 첫 답(오답 → 1)
  const log = (await store(page, 'h2k.log')).filter((e) => e.card === first);
  expect(log.map((e) => [e.ok, e.unk, e.retry ?? false])).toEqual([[false, true, false], [true, false, true]]);
});

test('응답 기록에 card·ok·ms·hint·rules·wrongType이 모두 저장된다', async ({ page, T }) => {
  await setup(page, { cards: reviewCards('学') });
  await expect(openChoices(page)).toHaveCount(4);
  await page.getByRole('button', { name: '힌트 · 한국 한자음' }).click();
  await expect(page.locator('.quiz-ko')).toContainText('학');
  await page.keyboard.press('2');
  await expect(page.locator('.quiz-explain')).toBeVisible(); // 답이 저장된 뒤 읽는다
  const [entry] = await store(page, 'h2k.log');
  for (const key of ['card', 'ok', 'ms', 'hint', 'rules', 'wrongType']) expect(entry, key).toHaveProperty(key);
  expect(entry).toMatchObject({ card: 'k:学:on', hint: true, rules: ['fin_k', 'ini_h_k'] });
  expect(entry.ok ? entry.wrongType : typeof entry.wrongType).toBe(entry.ok ? null : 'string');
});

test('새 한자: 소개(한국 한자음·노선) → 읽기 추측 → 정보판과 추천 단어 추가', async ({ page, T }) => {
  await setup(page, { newPerDay: 1 });
  await expect(page.locator('.intro-rules')).toBeVisible();
  const card = await board(page).getAttribute('data-card');
  await page.getByRole('button', { name: '읽기 추측하기' }).click();
  await expect(page.locator('.quiz-ko')).toBeVisible(); // 처음 보는 한자는 한국 한자음을 보여 준다
  await page.keyboard.press('1');
  await expect(page.locator('.quiz-explain')).toBeVisible();
  await expect(page.locator('.board')).toBeVisible();
  await expect(page.getByText(new RegExp(T('quiz.wordsAdded', { n: '\\d' })))).toBeVisible();
  const cards = await store(page, 'h2k.cards');
  expect(cards[card].stage).toBe(1);
});

test('세션의 모든 단계(소개·문제·해설·결과)에서 가로 스크롤 없음, 44px, lang="ja", 스크립트 오류 없음', async ({ page, T }) => {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await setup(page, { cards: reviewCards('学'), newPerDay: 1 });
  await expect(openChoices(page)).toHaveCount(4);
  await page.getByRole('button', { name: '힌트 · 한국 한자음' }).click();
  await page.getByRole('button', { name: '힌트 · 규칙' }).click();
  await auditPage(page); // 문제 + 힌트 2단계
  await advance(page);
  await auditPage(page); // 해설
  await advance(page);
  await expect(page.locator('.intro-rules')).toBeVisible();
  await auditPage(page); // 새 한자 소개
  await advance(page); // 소개 → 읽기 추측
  await advance(page); // 답하기
  await expect(page.locator('.board')).toBeVisible();
  await auditPage(page); // 새 한자 정보판
  for (let i = 0; i < 30 && await advance(page); i++);
  await expect(page.locator('.session-result')).toBeVisible();
  await auditPage(page); // 결과
  expect(errors).toEqual([]);
});
