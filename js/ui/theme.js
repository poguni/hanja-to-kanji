// 테마 적용: data-theme, 토큰 CSS, 글꼴, 문구 표, 전용 부품(parts.js)을 한꺼번에 바꾼다.

import { setStrings } from './i18n.js';

export const THEMES = ['transit', 'constellation'];
export const THEME_EVENT = 'h2k:theme'; // 설정에서 테마를 바꾸면 이 이벤트로 알린다(detail: 테마 이름)
export const DEFAULT_THEME = 'transit';

function setLink(id, href) {
  let link = document.getElementById(id);
  if (!link) {
    link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    document.head.append(link);
  }
  if (link.getAttribute('href') === href) return Promise.resolve();
  return new Promise((resolve) => {
    link.addEventListener('load', resolve, { once: true });
    link.addEventListener('error', resolve, { once: true }); // 글꼴을 못 받아도 앱은 돌아가야 함
    link.href = href;
  });
}

/** 테마를 적용하고 그 테마의 전용 부품을 돌려준다 */
export async function applyTheme(name, { strict = false } = {}) {
  const theme = THEMES.includes(name) ? name : DEFAULT_THEME;
  const base = new URL(`../../themes/${theme}/`, import.meta.url);
  const [strings, fonts, parts] = await Promise.all([
    fetch(new URL('strings.ko.json', base)).then((r) => r.json()),
    fetch(new URL('fonts.json', base)).then((r) => r.json()),
    import(new URL('parts.js', base).href),
  ]);
  setStrings(strings, { strict });
  await Promise.all([setLink('theme-tokens', `themes/${theme}/tokens.css`), setLink('theme-parts', `themes/${theme}/parts.css`)]);
  setLink('theme-fonts', fonts.href);
  document.documentElement.dataset.theme = theme;
  return { name: theme, parts };
}
