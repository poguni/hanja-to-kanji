// 설정·정보 (PRD F18): 학습량·표시 · 발음 듣기 · 테마 · 백업(내보내기·가져오기) · 초기화 · 데이터 출처.
// 바꾸면 바로 저장한다(저장 버튼 없음). 스마트폰에서는 '더보기' 탭이 이 화면이다.

import { h, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { isoLocal, now } from '../../core/clock.js';
import { exportData, importData, previewImport, resetRecords } from '../../core/storage.js';
import { RATE_MAX, RATE_MIN } from '../../tts.js';
import { primaryButton, secondaryButton } from '../components/button.js';
import { loadCore } from '../data.js';
import { THEME_EVENT } from '../theme.js';
import { screenHead } from './shell.js';

const NEW_PER_DAY = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const REVIEW_CAPS = [10, 20, 30, 50, 80, 100];
const TTS_SAMPLE = 'こんにちは';
const JA_TEXT = /[぀-ヿ㐀-鿿]/;
// GitHub Pages는 .md를 원문 그대로 보여 주므로, 표가 정리되어 보이는 저장소 화면으로 연결한다
const ATTRIBUTION_URL = 'https://github.com/poguni/hanja-to-kanji/blob/main/ATTRIBUTION.md';

/** 이름표 + 입력 요소(+ 도움말). label로 감싸 누를 수 있는 높이를 44px 이상으로 */
const field = (label, control, note = null) => h('label', { class: 'field' },
  h('span', { class: 'field-label' }, label), control, note ? h('span', { class: 'field-note' }, note) : null);

/** options: [[값, 보이는 글자, 끔?]] */
const select = (value, options, onChange) => h('select', { class: 'field-input', onchange: (e) => onChange(e.target.value) },
  options.map(([v, label, disabled]) => h('option', { value: v, selected: String(v) === String(value), disabled, lang: JA_TEXT.test(label) ? 'ja' : null }, label)));

const actions = (...buttons) => h('div', { class: 'settings-actions' }, buttons);
const status = () => h('p', { class: 'settings-status', role: 'status' });

/** 학습량·순서·표시 */
function studyCard(storage) {
  const s = storage.read('settings');
  const set = (patch) => storage.write('settings', { ...storage.read('settings'), ...patch });
  const caps = REVIEW_CAPS.includes(s.reviewCap) ? REVIEW_CAPS : [...REVIEW_CAPS, s.reviewCap].sort((a, b) => a - b);
  return h('section', { class: 'card settings-study' },
    h('h2', { class: 'card-title' }, t('settings.study')),
    h('div', { class: 'fields' },
      field(t('settings.newPerDay'), select(s.newPerDay, NEW_PER_DAY.map((n) => [n, t('settings.count', { n })]), (v) => set({ newPerDay: Number(v) }))),
      field(t('settings.reviewCap'), select(s.reviewCap, caps.map((n) => [n, t('settings.count', { n })]), (v) => set({ reviewCap: Number(v) })), t('settings.reviewCapNote')),
      field(t('settings.order'), select(s.order, [['family', t('settings.orderFamily')], ['level', t('settings.orderLevel')]], (v) => set({ order: v }))),
      field(t('settings.meaning'), select(s.meaningLang, [['ko', t('settings.meaningKo')], ['en', t('settings.meaningEn')], ['both', t('settings.meaningBoth')]], (v) => set({ meaningLang: v }))),
      field(t('settings.furigana'), select(s.furigana, [['auto', t('settings.furiganaAuto')], ['always', t('settings.furiganaAlways')], ['never', t('settings.furiganaNever')]], (v) => set({ furigana: v })), t('settings.furiganaNote'))),
    actions(h('a', { class: 'btn btn-secondary', href: buildHash('placement') }, t('placement.retake'))));
}

/** 발음 듣기 (PRD F17): 음성·속도·자동 재생. 일본어 음성이 없으면 설치 방법만 */
function ttsCard(storage, tts) {
  const state = h('p', { role: 'status' }, t('tts.checking'));
  const body = h('div', { class: 'fields' });
  const card = h('section', { class: 'card settings-tts' }, h('h2', { class: 'card-title' }, t('settings.tts')), state, body);
  const setTts = (patch) => {
    const s = storage.read('settings');
    storage.write('settings', { ...s, tts: { ...s.tts, ...patch } });
  };
  const showVoice = () => state.replaceChildren(...mixed(t('tts.voice', { name: tts.voiceName() })));

  tts.ready.then((on) => {
    if (!on) {
      state.replaceChildren(...mixed(t('tts.missing')));
      body.replaceChildren(h('p', { class: 'muted' }, t('tts.howto')));
      return;
    }
    showVoice();
    const s = storage.read('settings').tts;
    const rateOut = h('output', { class: 'num' }, Number(s.rate).toFixed(1));
    body.replaceChildren(
      field(t('settings.voice'), select(s.voice, [['ja-JP', t('settings.voiceAuto')], ...tts.voices().map((v) => [v.id, v.name])], (v) => {
        setTts({ voice: v });
        tts.refresh();
        showVoice();
      })),
      // output도 label이 가리킬 수 있는 요소라, 입력칸보다 뒤에 둬야 label이 입력칸을 가리킨다
      field(t('settings.rate'), [h('input', {
        type: 'range', class: 'field-range', min: RATE_MIN, max: RATE_MAX, step: 0.1, value: s.rate,
        oninput: (e) => { rateOut.textContent = Number(e.target.value).toFixed(1); },
        onchange: (e) => setTts({ rate: Number(e.target.value) }),
      }), rateOut]),
      h('label', { class: 'field field-check' },
        h('input', { type: 'checkbox', checked: s.autoPlay, onchange: (e) => setTts({ autoPlay: e.target.checked }) }),
        h('span', {}, t('settings.autoPlay'))),
      actions(secondaryButton({ label: t('settings.ttsTest'), onClick: () => tts.speak(TTS_SAMPLE) })));
  });
  return card;
}

/** 테마 (PRD F19): 바꾸면 바로 저장하고 지금 화면을 새 테마로 다시 그린다 */
export function setTheme(storage, theme) {
  storage.write('settings', { ...storage.read('settings'), theme, themeOffered: true });
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
}

function themeCard(storage) {
  return h('section', { class: 'card settings-theme' },
    h('h2', { class: 'card-title' }, t('settings.theme')),
    h('div', { class: 'fields' },
      field(t('settings.themePick'), select(storage.read('settings').theme, [['transit', t('settings.themeTransit')], ['constellation', t('settings.themeConstellation')]],
        (v) => setTheme(storage, v)), t('settings.themeNote'))));
}

/** 내보내기 파일 이름: hanja-to-kanji-backup-YYYYMMDD.json */
export const backupFileName = (at) => `hanja-to-kanji-backup-${isoLocal(at).slice(0, 10).replaceAll('-', '')}.json`;

function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = h('a', { href: url, download: name, hidden: true });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** 백업: 내보내기 · 가져오기(미리 보기 → 덮어쓰기/병합) */
function backupCard(storage, redraw) {
  const last = storage.read('backup').lastExport;
  const msg = status();
  const preview = h('div', { class: 'settings-confirm', hidden: true });

  const doExport = async () => {
    const at = now();
    const { version } = await loadCore();
    download(backupFileName(at), JSON.stringify(exportData(storage, { now: at, dataVersion: version }), null, 2));
    storage.write('backup', { lastExport: isoLocal(at) });
    redraw(t('backup.exported'));
  };

  const onFile = async (e) => {
    const file = e.target.files[0];
    e.target.value = ''; // 같은 파일을 다시 골라도 change가 일어나게
    if (!file) return;
    let obj = null;
    try { obj = JSON.parse(await file.text()); } catch { /* 아래에서 '백업 파일이 아님'으로 안내 */ }
    const p = previewImport(obj);
    if (!p.ok) {
      preview.hidden = true;
      msg.textContent = t(p.error === 'schema' ? 'backup.errorSchema' : 'backup.errorFile');
      return;
    }
    msg.textContent = '';
    const apply = (mode) => {
      importData(storage, obj, mode);
      redraw(t(mode === 'replace' ? 'backup.replaced' : 'backup.merged'));
    };
    preview.hidden = false;
    preview.replaceChildren(
      h('p', { class: 'settings-confirm-title' }, t('backup.previewTitle')),
      h('p', {}, t('backup.preview', { cards: p.cards, last: p.lastStudied ?? t('backup.none'), at: (p.exportedAt ?? '').slice(0, 10) })),
      h('p', { class: 'muted' }, t('backup.modeNote')),
      actions(
        secondaryButton({ label: t('backup.merge'), onClick: () => apply('merge') }),
        secondaryButton({ label: t('backup.replace'), onClick: () => apply('replace') }),
        secondaryButton({ label: t('backup.cancel'), onClick: () => { preview.hidden = true; } })));
    preview.querySelector('button').focus();
  };

  return h('section', { class: 'card settings-backup' },
    h('h2', { class: 'card-title' }, t('backup.title')),
    h('p', {}, last ? t('backup.last', { date: last.slice(0, 10) }) : t('backup.never')),
    h('p', { class: 'muted' }, t('backup.lead')),
    actions(
      primaryButton({ label: t('backup.export'), onClick: doExport, arrow: false }),
      h('label', { class: 'btn btn-secondary file-btn' },
        t('backup.import'),
        h('input', { type: 'file', accept: '.json,application/json', class: 'visually-hidden', onchange: onFile }))),
    preview, msg);
}

/** 학습 기록 초기화: 두 번 확인 */
function resetCard(storage, redraw) {
  const box = h('div', { class: 'settings-confirm', hidden: true });
  const close = () => { box.hidden = true; };
  const step = (title, body, label, next) => {
    box.hidden = false;
    box.replaceChildren(
      h('p', { class: 'settings-confirm-title' }, title),
      h('p', {}, body),
      actions(secondaryButton({ label, onClick: next }), secondaryButton({ label: t('backup.cancel'), onClick: close })));
    box.querySelector('button').focus();
  };
  const final = () => step(t('reset.confirm2Title'), t('reset.confirm2Body'), t('reset.confirm2'), () => {
    resetRecords(storage);
    redraw(t('reset.done'));
  });
  return h('section', { class: 'card settings-reset' },
    h('h2', { class: 'card-title' }, t('reset.title')),
    h('p', { class: 'muted' }, t('reset.lead')),
    actions(secondaryButton({ label: t('reset.start'), onClick: () => step(t('reset.confirm1Title'), t('reset.confirm1Body'), t('reset.confirm1'), final) })),
    box);
}

/** 앱 정보: 데이터 출처·라이선스, JLPT 급수는 비공식 추정 */
function aboutCard() {
  const version = h('span', { class: 'num' });
  loadCore().then(({ version: v }) => { version.textContent = v; }, () => {});
  return h('section', { class: 'card settings-about' },
    h('h2', { class: 'card-title' }, t('about.title')),
    h('p', {}, t('about.sources')),
    h('p', {}, t('about.license')),
    h('p', { class: 'muted' }, t('about.jlpt')),
    h('p', { class: 'muted' }, t('about.version'), ' ', version),
    h('ul', { class: 'link-list' }, h('li', {}, h('a', { href: ATTRIBUTION_URL }, t('about.more')))));
}

// 스마트폰 탭 바의 '더보기'는 이 화면이며, 탭에 없는 주의 어휘·기록으로 가는 길을 둔다
const moreLinks = () => h('section', { class: 'card' },
  h('h2', { class: 'card-title' }, t('settings.more')),
  h('ul', { class: 'link-list' },
    h('li', {}, h('a', { href: buildHash('false') }, t('nav.false'))),
    h('li', {}, h('a', { href: buildHash('log') }, t('nav.log')))));

export function settingsScreen({ storage, tts }) {
  const root = h('div', { class: 'screen settings' });
  // 가져오기·초기화 뒤에는 저장된 값으로 화면을 다시 그리고, 결과를 맨 위에 알린다
  const draw = (message = '') => {
    root.replaceChildren(
      screenHead({ title: t('nav.settings') }),
      h('div', { class: 'screen-body' },
        h('div', { class: 'col-main' },
          message ? h('p', { class: 'card settings-done', role: 'status' }, message) : null,
          studyCard(storage), ttsCard(storage, tts), themeCard(storage)),
        h('div', { class: 'col-side' }, backupCard(storage, draw), resetCard(storage, draw), aboutCard(), moreLinks())));
  };
  draw();
  return root;
}
