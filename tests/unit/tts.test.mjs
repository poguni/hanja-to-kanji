import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { clampRate, createTts, pickVoice, speechText } from '../../js/tts.js';

const load = async (name) => JSON.parse(await readFile(new URL(`../../data/${name}.json`, import.meta.url), 'utf8'));
const [{ k: kanji }, { w: words }] = await Promise.all([load('kanji'), load('words')]);

test('한자 단독 음독은 한자가 아니라 가나 문자열로 넘어간다', () => {
  assert.equal(speechText('港', { kanji, words }), 'こう');
  assert.equal(speechText('生', { kanji, words }), kanji['生'].rep);
  assert.match(speechText('日', { kanji, words }), /^[ぁ-ゖー]+$/);
});

test('단어는 읽기(가나)로, 가타카나는 히라가나로', () => {
  assert.equal(speechText('学校', { kanji, words }), 'がっこう');
  assert.equal(speechText('コウ', { kanji, words }), 'こう');
});

const V = (name, lang, localService = false) => ({ name, lang, voiceURI: name, localService });

test('일본어 음성 고르기: 설정한 음성 → 기기 음성 → 첫 일본어 음성, 없으면 null', () => {
  const voices = [V('Samantha', 'en-US', true), V('Google 日本語', 'ja-JP'), V('Kyoko', 'ja_JP', true)];
  assert.equal(pickVoice(voices).name, 'Kyoko');
  assert.equal(pickVoice(voices, 'Google 日本語').name, 'Google 日本語');
  assert.equal(pickVoice([V('Samantha', 'en-US')]), null);
});

test('속도는 0.7~1.2로 제한', () => {
  assert.equal(clampRate(2), 1.2);
  assert.equal(clampRate(0.1), 0.7);
  assert.equal(clampRate(undefined), 1);
});

function fakeSynth(voices) {
  const listeners = [];
  return {
    voices, spoken: [], cancelled: 0,
    getVoices() { return this.voices; },
    addEventListener(type, fn) { if (type === 'voiceschanged') listeners.push(fn); },
    fire() { listeners.forEach((fn) => fn()); },
    speak(u) { this.spoken.push(u); },
    cancel() { this.cancelled += 1; },
  };
}
class Utterance { constructor(text) { this.text = text; } }

test('음성이 있으면 ja-JP·설정 속도로 읽고, 이전 소리는 끊는다', async () => {
  const synth = fakeSynth([V('Kyoko', 'ja-JP', true)]);
  const states = [];
  const tts = createTts({ synth, Utterance, getSettings: () => ({ rate: 0.8 }), onChange: (on) => states.push(on) });
  assert.equal(await tts.ready, true);
  assert.equal(tts.speak('こう'), true);
  assert.deepEqual([synth.spoken[0].text, synth.spoken[0].lang, synth.spoken[0].rate, synth.spoken[0].voice.name], ['こう', 'ja-JP', 0.8, 'Kyoko']);
  assert.equal(synth.cancelled, 1);
  assert.deepEqual(states, [true]);
});

test('음성 목록이 늦게 오면 voiceschanged를 기다리고, 끝내 없으면 읽지 않는다', async () => {
  const late = fakeSynth([]);
  const tts = createTts({ synth: late, Utterance, waitMs: 50 });
  late.voices = [V('Kyoko', 'ja-JP')];
  late.fire();
  assert.equal(await tts.ready, true);

  const none = fakeSynth([V('Samantha', 'en-US')]);
  const off = createTts({ synth: none, Utterance, waitMs: 10 });
  assert.equal(await off.ready, false);
  assert.equal(off.speak('こう'), false);
  assert.equal(none.spoken.length, 0);
  assert.equal(await createTts({ synth: undefined, Utterance }).ready, false); // Web Speech API가 없는 브라우저
});

test('설정 화면용 일본어 음성 목록, 음성을 바꾸면 refresh로 다시 고른다', async () => {
  const synth = fakeSynth([V('Kyoko', 'ja-JP', true), V('Otoya', 'ja-JP'), V('Samantha', 'en-US')]);
  let voice = 'ja-JP';
  const tts = createTts({ synth, Utterance, getSettings: () => ({ voice }) });
  await tts.ready;
  assert.deepEqual(tts.voices(), [{ id: 'Kyoko', name: 'Kyoko' }, { id: 'Otoya', name: 'Otoya' }]);
  assert.equal(tts.voiceName(), 'Kyoko');
  voice = 'Otoya';
  tts.refresh();
  assert.equal(tts.voiceName(), 'Otoya');
});
