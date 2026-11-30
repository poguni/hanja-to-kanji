// 화면 문구는 t(문구 키)로만 낸다. 문구 표는 테마의 strings.ko.json.

let table = {};
let strict = false;

/** strict: 없는 키를 쓰면 오류(개발 모드) */
export function setStrings(strings, options = {}) {
  table = strings;
  strict = Boolean(options.strict);
}

/** t('progress.reviews', { n: 18 }) → '복습 18' */
export function t(key, params = {}) {
  const s = table[key];
  if (s === undefined) {
    if (strict) throw new Error(`문구 키 없음: ${key}`);
    return key;
  }
  return s.replace(/\{(\w+)\}/g, (m, name) => (name in params ? String(params[name]) : m));
}
