// 같은 E2E 묶음을 두 테마로 돌리기 위한 공통 준비 (구현 계획 M4-5).
// - theme: 프로젝트마다 정한다(playwright.config.js). 별자리면 페이지를 열 때마다 설정의 theme을 별자리로 맞춘다.
//   테스트가 h2k.settings를 통째로 바꿔 넣어도(addInitScript) 앱 모듈이 돌기 직전에 다시 맞추므로 테마가 유지된다.
// - T(키, 값): 그 테마의 문구 표로 화면 문구를 만든다. 은유가 들어간 문구(승차하기/별 밝히기 등)는 이것으로 찾는다.

import { test as base, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';

const table = (name) => JSON.parse(readFileSync(new URL(`../../themes/${name}/strings.ko.json`, import.meta.url), 'utf8'));
const TABLES = { transit: table('transit'), constellation: table('constellation') };

export const test = base.extend({
  theme: ['transit', { option: true }],
  page: async ({ page, theme }, use) => {
    if (theme !== 'transit') {
      await page.addInitScript((name) => {
        const apply = () => {
          const s = JSON.parse(localStorage.getItem('h2k.settings') ?? '{}');
          if (s.theme !== name) localStorage.setItem('h2k.settings', JSON.stringify({ ...s, theme: name }));
        };
        apply();
        // 문서 읽기가 끝나면(모듈 스크립트 실행 직전) 한 번 더: 뒤에 등록된 시드 스크립트가 설정을 덮어쓴 경우
        document.addEventListener('readystatechange', () => { if (document.readyState === 'interactive') apply(); });
      }, theme);
    }
    await use(page);
  },
  T: async ({ theme }, use) => {
    await use((key, params = {}) => {
      const s = TABLES[theme][key];
      if (s === undefined) throw new Error(`문구 키 없음: ${key}`);
      return s.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
    });
  },
});

export { expect };

/** 화면 너비로 판단(프로젝트 이름은 테마마다 달라서): 640px 미만이면 스마트폰 */
export const isPhone = (info) => info.project.use.viewport.width < 640;
export const isTransit = (info) => (info.project.use.theme ?? 'transit') === 'transit';
