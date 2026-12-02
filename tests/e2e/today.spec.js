import { test, expect } from './fixtures.js';

// 시각 고정: 2026-12-01 08:00 (서울). 저장 상태는 페이지 스크립트보다 먼저 넣는다.
const NOW = new Date('2026-12-01T08:00:00+09:00');
const N5 = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十', '百', '千', '万', '円', '日', '月', '火', '水', '木', '金',
  '土', '曜', '年', '時', '間', '分', '半', '午', '前', '後', '上', '下', '左', '右', '中', '外', '東', '西', '南', '北',
  '名', '人', '子', '女', '男', '父', '母', '友', '先', '生', '学', '校', '国', '語', '本', '話', '読', '書', '聞', '見', '言'];

/** 기한이 지난 카드 n개 (어제 아침이 기한) */
function overdueCards(n) {
  return Object.fromEntries(N5.slice(0, n).map((c, i) => [`k:${c}:on`,
    { stage: 2, due: `2026-11-30T0${i % 10}:00:00+09:00`, lapses: 0, added: '2026-11-20', last: '2026-11-29T08:00:00+09:00' }]));
}

async function openToday(page, { cards = {}, settings = null } = {}) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript(([c, s]) => {
    localStorage.setItem('h2k.cards', c);
    if (s) localStorage.setItem('h2k.settings', s);
  }, [JSON.stringify(cards), settings && JSON.stringify(settings)]);
  await page.goto('/#/today');
  await expect(page.locator('.today-route')).toBeVisible();
}

const isMobile = (page) => page.viewportSize().width < 640;

async function expectSummary(page, [reviews, news, min]) {
  if (isMobile(page)) {
    await expect(page.locator('.today-stats dd')).toHaveText([String(reviews), String(news), String(min)]);
  } else {
    await expect(page.locator('.screen-lead')).toHaveText(`복습 ${reviews}개 · 새 한자 ${news}개 · 예상 ${min}분`);
  }
}

test('기한 지난 카드 18개·새 4개: "복습 18개 · 새 한자 4개 · 예상 7분"', async ({ page, T }) => {
  await openToday(page, { cards: overdueCards(18) });
  await expectSummary(page, [18, 4, 7]); // 18×8 + 4×60 = 384초 → 7분 올림
  // 복습 카드가 있는 円·七·九·十과 음부가 같은 한자(員·切·究·針)가 급수보다 먼저 (PRD F1 ②)
  await expect(page.locator('.tp-new .tp-kanji')).toHaveText(['員', '切', '究', '針']);
  await expect(page.locator('.tp-review')).toContainText('18');
  await expect(page.locator('.tp-stop[aria-current="step"]')).toHaveClass(/tp-review/);
});

test('승차하기 버튼이 첫 화면 안(스크롤 없이)에 보이고, 누르면 학습 세션으로', async ({ page, T }) => {
  await openToday(page, { cards: overdueCards(18) });
  const button = page.getByRole('button', { name: T('today.start') });
  await expect(button).toBeVisible();
  const box = await button.boundingBox();
  const tabbar = isMobile(page) ? 76 : 0;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize().height - tabbar);
  await button.click();
  await expect(page).toHaveURL(/#\/session$/);
});

test('카드가 없으면 새 한자 4개를 N5 빈도순으로 고른다', async ({ page, T }) => {
  await openToday(page);
  await expectSummary(page, [0, 4, 4]);
  await expect(page.locator('.tp-new .tp-kanji')).toHaveText(['日', '一', '国', '人']); // N5 빈도 1·2·3·5위
  await expect(page.locator('.tp-stop.tp-review')).toHaveCount(0);
  await expect(page.locator('.tp-stop[aria-current="step"]')).toHaveClass(/tp-new/);
});

test('밀린 복습이 상한의 2배를 넘으면 따라잡기 모드 안내, 새 한자 0개', async ({ page, T }) => {
  await openToday(page, { cards: overdueCards(61) });
  await expectSummary(page, [30, 0, 4]); // 30×8 = 240초 → 4분
  await expect(page.locator('.warn-card')).toContainText('복습 따라잡기 모드');
  await expect(page.locator('.warn-card')).toContainText('61');
});

test('할 일이 없으면 승차하기 대신 마침 안내', async ({ page, T }) => {
  await openToday(page, { settings: { newPerDay: 0 } });
  await expectSummary(page, [0, 0, 0]);
  await expect(page.getByRole('button', { name: T('today.start') })).toHaveCount(0);
  await expect(page.locator('.today-done')).toBeVisible();
});

test('첫 화면은 kanji·rules만 기다리고, 단어 데이터는 그 뒤에 받는다', async ({ page, T }) => {
  const order = [];
  page.on('request', (r) => { const m = r.url().match(/data\/(\w+)\.json/); if (m) order.push(m[1]); });
  await openToday(page);
  await expect.poll(() => order.includes('words')).toBe(true);
  expect(order.slice(0, 2).sort()).toEqual(['kanji', 'rules']);
  expect(order).not.toContain('sentences');
});
