// 예문 (PRD F14): 후리가나 자동 조절 · 엿보기 · 한국어 번역 · 발음 듣기.
// 숨긴 후리가나는 한자를 눌러 3초 동안 볼 수 있고(엿보기), 엿본 한자는 약점 후보로 기록한다.
// 엿보기 칸은 문장 속 글자라 44px 대상에서 뺀다(WCAG 2.5.8 '문장 안' 예외).

import { h } from '../dom.js';
import { t } from '../i18n.js';
import { familiarKanji, recordPeek, rubyPieces } from '../../core/furigana.js';
import { ttsButton } from './tts-button.js';

export const PEEK_MS = 3000;

/** items: sentences.json의 [{ id, ko, ru }], word: 이 예문을 고른 단어(엿보기 기록용) */
export function exampleSentences({ items, word, storage, tts }) {
  const mode = storage.read('settings').furigana;
  const familiar = familiarKanji(storage.read('cards'));

  const ruby = (p) => h('ruby', {}, p.text, h('rt', {}, p.rt));
  const peekable = (p) => {
    const el = h('span', {
      class: 'ex-peek', role: 'button', tabindex: '0', 'aria-label': t('example.peek', { text: p.text }),
      onclick: () => reveal(), onkeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); reveal(); } },
    }, p.text);
    let timer = null;
    function reveal() {
      if (timer) return;
      recordPeek(storage, { chars: p.kanji, word });
      el.replaceChildren(ruby(p));
      el.dataset.open = '';
      timer = setTimeout(() => { el.replaceChildren(p.text); delete el.dataset.open; timer = null; }, PEEK_MS);
    }
    return el;
  };

  const sentence = (item) => {
    const pieces = rubyPieces(item.ru, { familiar, mode });
    const reading = pieces.map((p) => p.rt ?? p.text).join(''); // 발음 듣기는 읽기로(한자 읽기 오류를 줄임)
    return h('li', { class: 'ex', 'data-id': String(item.id) },
      h('p', { class: 'ex-ja', lang: 'ja' }, pieces.map((p) => (p.show ? ruby(p) : p.rt ? peekable(p) : p.text))),
      ttsButton({ text: pieces.map((p) => p.text).join(''), onClick: () => tts?.speak(reading) }),
      item.ko ? h('p', { class: 'ex-ko muted' }, item.ko) : null);
  };
  return h('ul', { class: 'ex-list', 'data-mode': mode }, items.map(sentence));
}
