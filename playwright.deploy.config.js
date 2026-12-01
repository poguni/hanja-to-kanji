// 배포 주소 점검 (구현 계획 M1-7): BASE_URL=https://<계정>.github.io/<저장소>/ npm run test:deploy
// 로컬 서버로 미리 돌려 볼 때: BASE_URL=http://localhost:8000/ (npm run serve를 먼저 켠다)
import { defineConfig, devices } from '@playwright/test';

const BASE_URL = process.env.BASE_URL;
if (!BASE_URL) throw new Error('BASE_URL을 정해 주세요. 예: BASE_URL=https://poguni.github.io/hanja-to-kanji/');

export default defineConfig({
  testDir: './tests/deploy',
  reporter: 'list',
  timeout: 60_000,
  use: {
    baseURL: BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`,
    locale: 'ko-KR',
    timezoneId: 'Asia/Seoul',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', use: { ...devices['Desktop Chrome'], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } },
  ],
});
