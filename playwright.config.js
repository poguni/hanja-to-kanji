import { defineConfig, devices } from '@playwright/test';

const PORT = 8000;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  // DESIGN.md 6장 기준 너비 3종(데스크톱, 스마트폰 시안 390, 최소 지원 너비 360) × 테마 2종(노선도, 별자리 c-)
  // 같은 E2E 묶음을 두 테마로 모두 돌린다(구현 계획 M4-5). 테마는 tests/e2e/fixtures.js의 theme 옵션으로 정한다.
  projects: [
    ['desktop', { viewport: { width: 1440, height: 900 } }],
    ['mobile', { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true }],
    ['mobile-min', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true }],
  ].flatMap(([name, use]) => [
    { name, use: { ...devices['Desktop Chrome'], ...use, theme: 'transit' } },
    { name: `c-${name}`, use: { ...devices['Desktop Chrome'], ...use, theme: 'constellation' } },
  ]),
  webServer: {
    command: `python tools/serve.py ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
  },
});
