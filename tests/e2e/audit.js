import { expect } from '@playwright/test';

/** 모든 화면 공통 검사: 가로 스크롤 없음, 누를 수 있는 요소 44px 이상, 가나·한자에 lang="ja"(한국 정자체는 따로 단 lang="ko") (DESIGN 4.1·12.2) */
export async function auditPage(page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  const small = await page.evaluate(() => [...document.querySelectorAll('a, button, input, [role="tab"], [role="radio"]')]
    .filter((el) => el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden' && !el.classList.contains('skip-link'))
    .map((el) => {
      // 입력칸은 감싼 label 크기로 잰다
      const r = (el.tagName === 'INPUT' ? el.closest('label') ?? el : el).getBoundingClientRect();
      return { name: el.textContent.trim() || el.getAttribute('aria-label') || el.tagName, w: Math.round(r.width), h: Math.round(r.height) };
    })
    .filter((x) => x.w < 44 || x.h < 44));
  expect(small).toEqual([]);

  const noLang = await page.evaluate(() => {
    const JA = /[぀-ヿ㐀-鿿]/;
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      const el = node.parentElement.closest('[lang]');
      const ok = el && (el.getAttribute('lang') === 'ja' || (el.getAttribute('lang') === 'ko' && el !== document.documentElement));
      if (JA.test(node.textContent) && !ok) out.push(node.textContent.trim());
    }
    return out;
  });
  expect(noLang).toEqual([]);
}
