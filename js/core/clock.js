// 현재 시각. 테스트·E2E에서는 setNow로 고정한다.

let fixed = null;

export function now() {
  return fixed === null ? new Date() : new Date(fixed);
}

/** 시각 고정(Date·문자열·밀리초). null이면 해제 */
export function setNow(value) {
  fixed = value == null ? null : new Date(value).getTime();
}

const pad = (n) => String(n).padStart(2, '0');

/** 현지 시차를 붙인 ISO 문자열(초 단위): '2026-11-30T08:00:00+09:00' */
export function isoLocal(d) {
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
    + `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}

/** 현지 날짜 'YYYY-MM-DD' */
export function localDate(d) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
