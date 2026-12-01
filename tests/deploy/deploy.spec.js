import { test, expect } from '@playwright/test';

// 배포 주소에서 확인할 것 (구현 계획 M1-7). 주소가 하위 경로(/저장소/)라도 모든 파일을 찾는지,
// 4G에서 첫 화면이 3초 안에 뜨는지, 학습·설정이 동작하는지 본다. 경로는 모두 './'로 시작해야 한다.

// Chrome 개발자 도구의 'Fast 4G' 프리셋과 같은 값
const FAST_4G = { offline: false, latency: 165, downloadThroughput: (9e6 / 8) * 0.9, uploadThroughput: (1.5e6 / 8) * 0.9 };
const FIRST_VIEW_MS = 3000;

/** 실패한 요청(4xx·5xx·연결 실패)과 스크립트 오류를 모은다 */
function watch(page) {
  const problems = [];
  page.on('response', (r) => { if (r.status() >= 400) problems.push(`${r.status()} ${r.url()}`); });
  page.on('requestfailed', (r) => problems.push(`실패 ${r.url()} ${r.failure()?.errorText}`));
  page.on('pageerror', (e) => problems.push(`오류 ${e.message}`));
  return problems;
}

test('첫 화면이 열리고, 빠진 파일·스크립트 오류가 없다', async ({ page }) => {
  const problems = watch(page);
  await page.goto('./#/today');
  await expect(page.locator('.today-route')).toBeVisible();
  await expect(page).toHaveTitle('한자음으로 읽는 일본어');
  await page.goto('./#/settings');
  await expect(page.getByText(/일본어 음성|이 기기에는 일본어 음성이 없어서/)).toBeVisible();
  expect(problems).toEqual([]);
});

test('데이터 파일은 압축(gzip 등)되어 내려온다', async ({ page }) => {
  const [res] = await Promise.all([page.waitForResponse(/data\/kanji\.json/), page.goto('./#/today')]);
  const encoding = (await res.allHeaders())['content-encoding'];
  test.skip(new URL(page.url()).hostname === 'localhost', '로컬 개발 서버는 압축하지 않는다');
  expect(encoding).toMatch(/gzip|br|zstd/);
});

test('4G(Fast 4G)·캐시 없음에서 첫 화면이 3초 안에 뜬다', async ({ page, browserName }, info) => {
  test.skip(browserName !== 'chromium' || info.project.name !== 'desktop', '한 번만 잰다(Chrome)');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  await cdp.send('Network.emulateNetworkConditions', FAST_4G);
  const t0 = Date.now();
  await page.goto('./#/today');
  await expect(page.locator('.today-route')).toBeVisible({ timeout: 15_000 });
  const ms = Date.now() - t0;
  info.annotations.push({ type: '첫 화면', description: `${ms}ms` });
  console.log(`첫 화면 표시: ${ms}ms (기준 ${FIRST_VIEW_MS}ms)`);
  expect(ms).toBeLessThan(FIRST_VIEW_MS);
});

test('학습을 시작해 한 문제를 풀고 해설을 본다', async ({ page }) => {
  const problems = watch(page);
  await page.goto('./#/today');
  await page.getByRole('button', { name: '승차하기' }).click();
  await page.getByRole('button', { name: '읽기 추측하기' }).click();
  await page.keyboard.press('1');
  await expect(page.locator('.quiz-explain')).toBeVisible();
  expect(problems).toEqual([]);
});

test('출처·라이선스 링크가 열린다', async ({ page }) => {
  await page.goto('./#/settings');
  const href = await page.getByRole('link', { name: '출처와 라이선스 전체 보기' }).getAttribute('href');
  const res = await page.request.get(new URL(href, page.url()).href);
  expect(res.status()).toBe(200);
});
