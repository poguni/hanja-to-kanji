// 탐색 (PRD F4): 규칙 노선도(M3-2) + 검색 결과 + 한자 상세(역 정보). 단어 노선은 M3-3에서 보기 전환으로 붙인다.
// #/explore?q=학 → 검색 결과, #/explore?k=港&path=生,学 → 규칙 노선도·역 정보(path는 지나온 역, 브레드크럼).
// 배치: 데스크톱은 오른쪽 1/3 패널, 스마트폰은 탭 바 위 하단 시트(요약 + "정보 열기"로 펼침).

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { search, tradIndex, plainKun } from '../../core/search.js';
import { recentlyWrong, stateOf } from '../../core/mastery.js';
import { recommendWords } from '../../core/recommend.js';
import { wordMeaning } from '../../core/questions.js';
import { toHiragana } from '../../core/kana.js';
import { addToStudyList } from '../../core/storage.js';
import { layoutRules } from '../../core/layout-transit.js';
import { hitRate, myAccuracy } from '../../core/rules.js';
import { now } from '../../core/clock.js';
import { studyDay } from '../../core/srs.js';
import { infoBoard } from '../components/info-board.js';
import { primaryButton } from '../components/button.js';
import { searchBox } from '../components/search-box.js';
import { sheet } from '../components/sheet.js';
import { ttsButton } from '../components/tts-button.js';
import { speechText } from '../../tts.js';
import { loadCore, loadData } from '../data.js';
import { screenHead } from './shell.js';

const WORDS_SHOWN = 20; // 이 한자가 들어간 단어(PRD F4: 1단계 이웃 최대 20개)
const BOARD_WORDS = 3;
const PATH_MAX = 8; // 브레드크럼에 남기는 지나온 역 수

export function exploreScreen(ctx) {
  const root = h('div', { class: 'screen explore' },
    screenHead({ title: t('nav.explore') }),
    h('div', { class: 'screen-body' }, h('p', { class: 'muted', role: 'status' }, t('app.loading'))));
  Promise.all([loadCore(), loadData('words'), loadData('families')]).then(
    ([core, { w: words }, { f: families }]) => draw(root, { ...core, words, families }, ctx),
    () => root.lastChild.replaceChildren(h('p', { role: 'alert' }, t('app.loadError'))));
  return root;
}

function draw(root, data, { route, parts, storage, tts }) {
  const { kanji, words } = data;
  const trad = tradIndex(kanji);
  let q = route.query.q ?? '';
  let k = route.query.k ? (trad[route.query.k] ?? route.query.k) : null;
  if (k && !(k in kanji)) { // 한자가 아닌 k(예전 검색 주소)는 검색어로 다룬다
    q ||= k;
    k = null;
  }
  const found = q ? search(q, { kanji, words, trad }) : null;
  k ??= found?.exact ?? null;

  const go = (query) => buildHash('explore', [], query);
  const head = screenHead({
    title: t('nav.explore'),
    lead: t('explore.lead'),
    actions: h('div', { class: 'explore-search' }, searchBox({ value: q, onSubmit: (v) => { if (v) location.hash = go({ q: v }); } })),
  });

  const path = (route.query.path ?? '').split(',').filter((c) => c in kanji && c !== k).slice(-PATH_MAX);
  const main = h('div', { class: 'col-main' },
    k ? ruleMap(k, path, data, { parts, storage, go }) : null,
    found ? results(q, found, data, go) : null,
    k ? wordList(k, data, storage, tts) : null,
    !found && !k ? guide(go) : null);
  const side = k
    ? detail(k, data, { storage, tts })
    : h('div', { class: 'col-side explore-side', 'data-empty': '' },
      h('section', { class: 'card' }, h('h2', { class: 'card-title' }, t('board.kanji')), h('p', { class: 'muted' }, t('explore.pick'))));
  root.replaceChildren(head, h('div', { class: 'screen-body' }, main, side));
}

/** 한자별 학습 상태(그 한자 카드 중 가장 높은 단계) */
function stateFinder(cards) {
  const stage = {};
  for (const [id, c] of Object.entries(cards)) {
    if (!id.startsWith('k:')) continue;
    const char = id.split(':')[1];
    stage[char] = Math.max(stage[char] ?? -1, c.stage);
  }
  return (char) => stateOf(stage[char]);
}

/** 오늘 세션에서 배우는 새 한자 */
function todayNew(storage) {
  const s = storage.read('session');
  if (!s || s.day !== studyDay(now())) return new Set();
  return new Set(s.items.filter((i) => i.kind === 'new').map((i) => i.card.split(':')[1]));
}

/** 규칙 노선도: 브레드크럼 + 그림(테마 부품 ExploreView). 역을 누르면 그 역을 가운데로 다시 그린다 */
function ruleMap(center, path, { kanji, rules }, { parts, storage, go }) {
  const layout = layoutRules({ center, kanji, rules });
  const state = stateFinder(storage.read('cards'));
  const today = todayNew(storage);
  const log = storage.read('log');
  const chars = [center, ...layout.lines.flatMap((l) => l.stations.map((s) => s.char))];
  const nodes = Object.fromEntries(chars.map((c) => [c, { ko: kanji[c].ko[0], rep: kanji[c].rep, state: state(c), today: today.has(c) }]));
  const lineInfo = Object.fromEntries(layout.lines.map((l) => {
    const mine = myAccuracy(log, l.rule);
    return [l.rule, { hit: hitRate(rules[l.rule]), mine: mine.total ? Math.floor((mine.ok / mine.total) * 100) : null }];
  }));
  const trail = [...path, center];
  const crumbs = h('nav', { class: 'explore-crumbs', 'aria-label': t('explore.crumbs') },
    h('ol', {}, trail.map((c, i) => h('li', {}, i === trail.length - 1
      ? h('span', { class: 'crumb', 'aria-current': 'page', lang: 'ja' }, c)
      : h('a', { class: 'crumb', href: go({ k: c, path: trail.slice(0, i).join(',') }), lang: 'ja' }, c)))));
  return h('section', { class: 'card explore-map' },
    h('div', { class: 'explore-map-head' },
      h('h2', { class: 'card-title' }, t('view.rules')),
      path.length ? crumbs : null),
    h('p', { class: 'muted explore-map-lead' }, mixed(t('explore.mapLead', { char: center, n: layout.lines.length }))),
    parts.ExploreView({ layout, rules, nodes, lineInfo, href: (c) => go({ k: c, path: trail.slice(-PATH_MAX).join(',') }) }),
    h('ul', { class: 'ev-key muted' },
      h('li', {}, h('i', { class: 'ev-dot', 'data-s': 'familiar', 'aria-hidden': 'true' }), t('explore.keyFamiliar')),
      h('li', {}, h('i', { class: 'ev-dot', 'data-s': 'learning', 'aria-hidden': 'true' }), t('explore.keyLearning')),
      h('li', {}, h('i', { class: 'ev-dot', 'data-s': 'unknown', 'aria-hidden': 'true' }), t('explore.keyUnknown')),
      h('li', {}, h('i', { class: 'ev-x', 'aria-hidden': 'true' }), t('node.interchange'))));
}

/** 처음 들어왔을 때: 검색 예시 */
function guide(go) {
  const examples = ['학', '學', 'くうこう', 'airport', '배울'];
  return h('section', { class: 'card' },
    h('h2', { class: 'card-title' }, t('explore.guideTitle')),
    h('p', {}, mixed(t('explore.guide'))),
    h('ul', { class: 'explore-examples' }, examples.map((x) => h('li', {}, h('a', { class: 'chip', href: go({ q: x }) }, mixed(x))))));
}

/** 검색 결과: 한자(눌러서 역 정보) · 단어(그 단어의 한자로) */
function results(q, found, { kanji, words }, go) {
  const kanjiItems = found.kanji.map((c) => h('li', {},
    h('a', { class: 'explore-kanji', href: go({ q, k: c }), 'aria-label': `${c} ${kanji[c].ko.join('·')}` },
      ja(c, { class: 'explore-kanji-char' }), h('span', { class: 'explore-kanji-ko' }, kanji[c].ko[0]))));
  const wordItems = found.words.map((w) => h('li', { class: 'explore-word' },
    ja(w, { class: 'explore-word-w' }), ja(words[w].r, { class: 'explore-word-r' }),
    h('span', { class: 'explore-word-ko muted' }, wordMeaning(words[w], 'ko') ?? ''),
    h('span', { class: 'explore-word-links' }, [...new Set(w)].filter((c) => c in kanji).map((c) => h('a', { class: 'chip', href: go({ q, k: c }), lang: 'ja' }, c)))));
  const none = !found.kanji.length && !found.words.length;
  return h('section', { class: 'card explore-results' },
    h('h2', { class: 'card-title' }, mixed(t('explore.results', { q }))),
    none ? h('p', { class: 'muted', role: 'status' }, t('explore.none')) : null,
    found.kanji.length ? [h('h3', { class: 'explore-sub' }, t('explore.kanjiCount', { n: found.kanji.length })),
      h('ul', { class: 'explore-kanji-list' }, kanjiItems)] : null,
    found.words.length ? [h('h3', { class: 'explore-sub' }, t('explore.wordCount', { n: found.words.length })),
      h('ul', { class: 'explore-word-list' }, wordItems)] : null);
}

/** 이 한자가 들어간 단어: 배우기 좋은 단어(F8) 먼저, 나머지는 자주 쓰는 순 */
function startWords(char, { kanji, words }, storage) {
  const cards = Object.keys(storage.read('cards'));
  const known = new Set(cards.filter((id) => id.startsWith('k:')).map((id) => id.split(':')[1]));
  const good = recommendWords({ char, words, kanji, known, limit: WORDS_SHOWN });
  const rest = Object.keys(words).filter((w) => w.includes(char) && !good.includes(w))
    .sort((a, b) => (words[a].freq ?? Infinity) - (words[b].freq ?? Infinity));
  return { good, list: [...good, ...rest].slice(0, WORDS_SHOWN) };
}

function wordList(char, data, storage, tts) {
  const { words, kanji } = data;
  const { good, list } = startWords(char, data, storage);
  const say = (text) => tts?.speak(speechText(text, { kanji, words }));
  return h('section', { class: 'card explore-words' },
    h('h2', { class: 'card-title' }, mixed(t('explore.wordsTitle', { char }))),
    list.length
      ? h('ul', { class: 'explore-word-list' }, list.map((w) => h('li', { class: 'explore-word' },
        ja(w, { class: 'explore-word-w' }), ja(words[w].r, { class: 'explore-word-r' }),
        h('span', { class: 'explore-word-ko muted' }, wordMeaning(words[w], 'ko') ?? ''),
        good.includes(w) ? h('span', { class: 'rule-tag' }, t('explore.goodWord')) : null,
        ttsButton({ text: w, onClick: () => say(w) }))))
      : h('p', { class: 'muted' }, t('explore.noWords')));
}

/** 역 정보(한자 상세): 정보판 + 자세한 정보 + 학습 상태. 스마트폰에서는 하단 시트 */
function detail(char, data, { storage, tts }) {
  const { kanji, rules, words, families } = data;
  const k = kanji[char];
  const say = () => tts?.speak(speechText(char, { kanji, words }));
  const fam = families[k.fam]?.members.find((c) => c !== char && kanji[c]?.rep);

  const board = infoBoard({
    kanji: { char, ko: k.ko[0], hun: k.hun[0], rep: k.rep, kun: k.kun[0] && plainKun(k.kun[0]), jlpt: k.jlpt },
    rules: k.rules.map((id) => ({ rule: { id, ...rules[id] }, example: k.ruleOk[id] ? t('explore.ruleOk') : t('explore.ruleEx') })),
    words: startWords(char, data, storage).list.slice(0, BOARD_WORDS).map((w) => ({ w, r: words[w].r, ko: wordMeaning(words[w], 'ko') })),
    family: fam ? { char: fam, ko: kanji[fam].ko[0], rep: kanji[fam].rep } : null,
    onSpeak: say,
  });

  const row = (label, ...value) => [h('dt', {}, label), h('dd', {}, value)];
  const school = k.grade && k.grade <= 6 ? t('explore.grade', { n: k.grade }) : t('explore.gradeUpper');
  const facts = h('dl', { class: 'explore-facts' },
    row(t('explore.on'), k.on.map((on, i) => [i ? ', ' : '', ja(on), ' (', ja(toHiragana(on)), ')'])),
    k.kun.length ? row(t('board.kun'), k.kun.map((x, i) => [i ? ', ' : '', ja(plainKun(x))])) : null,
    row(t('explore.meaningKo'), `${k.hun.join(', ')} ${k.ko.join('·')}`),
    k.en?.length ? row(t('explore.meaningEn'), k.en.join(', ')) : null,
    k.trad ? row(t('explore.trad'), ja(k.trad, { class: 'explore-trad' })) : null,
    row(t('explore.level'), k.jlpt ? `N${k.jlpt}` : t('map.extra'), ` · ${t('explore.joyo')} · ${school}`),
    row(t('explore.strokes'), t('explore.strokesN', { n: k.strokes })),
    row(t('explore.freq'), k.freq ? t('explore.freqN', { n: k.freq }) : t('explore.freqNone')));

  // 학습 상태와 "학습 목록에 추가"
  const cards = storage.read('cards');
  const stages = Object.entries(cards).filter(([id]) => id.startsWith(`k:${char}:`)).map(([, c]) => c.stage);
  const state = stateOf(stages.length ? Math.max(...stages) : undefined);
  const STATE = { unknown: t('state.unknown'), learning: t('state.learning'), familiar: t('state.familiar'), graduated: t('state.graduated') };
  const wrong = recentlyWrong(storage.read('log')).has(char);
  const message = h('p', { class: 'explore-message', role: 'status' });
  const inList = storage.read('studyList').includes(char);
  const canAdd = k.rep && state === 'unknown' && !inList;
  const study = h('section', { class: 'card explore-study' },
    h('h2', { class: 'card-title' }, t('explore.studyTitle')),
    h('p', {}, t('explore.state', { state: STATE[state] }), wrong ? ` · ${t('state.wrong')}` : ''),
    canAdd
      ? h('div', { class: 'settings-actions' }, primaryButton({
        label: t('map.add'),
        arrow: false,
        onClick: (e) => {
          addToStudyList(storage, [char]);
          e.currentTarget.disabled = true;
          message.textContent = t('explore.added');
        },
      }))
      : h('p', { class: 'muted' }, inList ? t('explore.inList') : state === 'unknown' ? t('explore.cannotAdd') : t('explore.studying')),
    message);

  const body = h('div', { class: 'explore-detail', id: 'explore-detail' }, board, h('section', { class: 'card' }, facts), study);
  const side = h('aside', { class: 'col-side explore-side', 'data-open': 'false', 'aria-label': t('board.kanji') });
  const toggle = (e) => {
    const open = side.dataset.open !== 'true';
    side.dataset.open = String(open);
    e.currentTarget.setAttribute('aria-expanded', String(open));
    e.currentTarget.textContent = t(open ? 'sheet.close' : 'sheet.open');
  };
  side.append(
    sheet({
      summary: [ja(char, { class: 'sheet-char' }), ' ', `${k.ko[0]} → `, ja(k.rep ?? '')],
      label: t('board.kanji'),
      onToggle: toggle,
      controls: 'explore-detail',
    }),
    body);
  return side;
}
