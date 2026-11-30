// 작은 DOM 생성 도우미. h('button', { class: 'btn', onclick }, '글자', 자식요소)

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter((c) => c != null && c !== false));
  return el;
}

/** 일본어 글자 (DESIGN 4.1: 반드시 lang="ja") */
export function ja(text, attrs = {}) {
  return h('span', { ...attrs, lang: 'ja' }, text);
}

const JA_RUN = /([぀-ヿ㐀-鿿々]+)/;

/** 한국어 속 일본어(가나·한자) 부분만 lang="ja"로 감싼다: '받침 ㄱ → く·き' */
export function mixed(text) {
  return String(text).split(JA_RUN).filter(Boolean).map((part) => (JA_RUN.test(part) ? ja(part) : part));
}
