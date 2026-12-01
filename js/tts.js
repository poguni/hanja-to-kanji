// 발음 듣기 (PRD F17): 브라우저 Web Speech API의 일본어(ja-JP) 음성.
// 단독 한자는 오독을 막기 위해 한자가 아니라 가나 표기(대표 음독)로 읽는다. 단어도 읽기(가나)로 넘긴다.

import { toHiragana } from './core/kana.js';

export const RATE_MIN = 0.7;
export const RATE_MAX = 1.2;
const VOICE_WAIT_MS = 2000; // 음성 목록이 늦게 오는 브라우저(Chrome·Safari)를 기다리는 시간

/** 읽을 글자: 한자 한 글자 → 대표 음독, 데이터에 있는 단어 → 읽기, 그 밖(가나 등) → 히라가나 */
export function speechText(text, { kanji = {}, words = {} } = {}) {
  if ([...text].length === 1 && kanji[text]?.rep) return toHiragana(kanji[text].rep);
  if (words[text]?.r) return words[text].r;
  return toHiragana(text);
}

const japanese = (voices) => voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('ja'));

/** 일본어 음성 고르기: 설정의 음성(이름·URI)이 있으면 그것, 없으면 기기 음성 → 첫 일본어 음성 */
export function pickVoice(voices, preferred = null) {
  const ja = japanese(voices);
  return ja.find((v) => v.voiceURI === preferred || v.name === preferred)
    ?? ja.find((v) => v.localService)
    ?? ja[0]
    ?? null;
}

export const clampRate = (rate) => Math.min(RATE_MAX, Math.max(RATE_MIN, Number(rate) || 1));

/**
 * 음성 엔진. getSettings()는 설정의 tts 값({ voice, rate, autoPlay })을 돌려준다.
 * ready: 일본어 음성을 찾았는지(Promise<boolean>), onChange(있음 여부)는 음성 목록이 바뀔 때마다.
 */
export function createTts({ synth = globalThis.speechSynthesis, Utterance = globalThis.SpeechSynthesisUtterance, getSettings = () => ({}), onChange = () => {}, waitMs = VOICE_WAIT_MS } = {}) {
  let voice = null;
  const refresh = () => {
    voice = synth && Utterance ? pickVoice(synth.getVoices(), getSettings().voice) : null;
    onChange(Boolean(voice));
  };

  const ready = new Promise((resolve) => {
    refresh();
    if (voice || !synth) {
      resolve(Boolean(voice));
      return;
    }
    synth.addEventListener?.('voiceschanged', () => {
      refresh();
      if (voice) resolve(true);
    });
    setTimeout(() => resolve(Boolean(voice)), waitMs);
  });

  return {
    ready,
    available: () => Boolean(voice),
    voiceName: () => voice?.name ?? null,
    /** 고를 수 있는 일본어 음성 [{ id(voiceURI), name }] (설정 화면) */
    voices: () => (synth && Utterance ? japanese(synth.getVoices()).map((v) => ({ id: v.voiceURI, name: v.name })) : []),
    /** 설정에서 음성을 바꾼 뒤 다시 고른다 */
    refresh,
    /** 읽기 시작하면 true. 이전 소리는 끊는다 */
    speak(text) {
      if (!voice || !text) return false;
      synth.cancel();
      const u = new Utterance(text);
      u.lang = 'ja-JP';
      u.voice = voice;
      u.rate = clampRate(getSettings().rate);
      synth.speak(u);
      return true;
    },
  };
}
