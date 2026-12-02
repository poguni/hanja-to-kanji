// 탐색 (PRD F4): 탐색 그림(규칙 노선도·단어 노선) + 검색 결과 + 한자 상세(역 정보).
// #/explore?q=학 → 검색 결과, #/explore?k=生&path=港,空港&view=words → 그림·역 정보(path는 지나온 역·단어, 브레드크럼).
// 배치: 데스크톱은 오른쪽 1/3 패널, 스마트폰은 탭 바 위 하단 시트(요약 + "정보 열기"로 펼침).

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { search, tradIndex, plainKun } from '../../core/search.js';
import { recentlyWrong, stateOf } from '../../core/mastery.js';
import { recommendWords, todayWords } from '../../core/recommend.js';
import { familyOf } from '../../core/family.js';
import { mergeFalseFriends } from '../../core/falsefriends.js';
import { wordMeaning } from '../../core/questions.js';
import { toHiragana } from '../../core/kana.js';
import { addToStudyList } from '../../core/storage.js';
import { layoutRules, layoutWords, wordBranches } from '../../core/layout-transit.js';
import { hitRate, myAccuracy } from '../../core/rules.js';
import { now } from '../../core/clock.js';
import { studyDay } from '../../core/srs.js';
import { infoBoard } from '../components/info-board.js';
import { tradBadge } from '../components/trad-badge.js';
import { exampleSentences } from '../components/example-sentences.js';
import { primaryButton } from '../components/button.js';
import { searchBox } from '../components/search-box.js';
import { sheet } from '../components/sheet.js';
import { viewToggle } from '../components/view-toggle.js';
import { ttsButton } from '../components/tts-button.js';
import { speechText } from '../../tts.js';
import { loadCore, loadData } from '../data.js';
import { screenHead } from './shell.js';

const WORDS_SHOWN = 20; // 이 한자가 들어간 단어(PRD F4: 1단계 이웃 최대 20개)
const BOARD_WORDS = 3;
const GOOD_WORDS = 3; // '배우기 좋은 단어' 표시: 추천 점수(F8) 상위 몇 개만(전부 표시하면 구별이 안 됨)
const PATH_MAX = 8; // 브레드크럼에 남기는 지나온 역 수

export function exploreScreen(ctx) {
  const root = h('div', { class: 'screen explore' },
    screenHead({ title: t('nav.explore') }),
    h('div', { class: 'screen-body' }, h('p', { class: 'muted', role: 'status' }, t('app.loading'))));
  Promise.all([loadCore(), loadData('words'), loadData('families'), loadData('falsefriends')]).then(
    ([core, { w: words }, { f: families }, { f: curated }]) => draw(root, {
      ...core, words, families, falseSet: new Set(mergeFalseFriends(curated, ctx.storage.read('userFalseFriends')).map((f) => f.w)),
    }, ctx),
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

  const path = (route.query.path ?? '').split(',').filter((c) => (c in kanji || c in words) && c !== k).slice(-PATH_MAX);
  const main = h('div', { class: 'col-main' },
    k ? mapCard(k, path, data, { parts, storage, route }) : null,
    found ? results(q, found, data, go) : null,
    k ? wordList(k, data, storage, tts) : null,
    !found && !k ? [guide(go), todayCard(data, storage, tts, go)] : null);
  const side = k
    ? detail(k, data, { storage, tts })
    : h('div', { class: 'col-side explore-side', 'data-empty': '' },
      h('section', { class: 'card' }, h('h2', { class: 'card-title' }, t('board.kanji')), h('p', { class: 'muted' }, t('explore.pick'))));
  root.replaceChildren(head, h('div', { class: 'screen-body' }, main, side));
}

/** 학습 상태(그 한자·단어 카드 중 가장 높은 단계). kind: 'k' 한자 카드, 'w' 단어 카드 */
function stateFinder(cards, kind = 'k') {
  const stage = {};
  for (const [id, c] of Object.entries(cards)) {
    if (!id.startsWith(`${kind}:`)) continue;
    const key = id.split(':')[1];
    stage[key] = Math.max(stage[key] ?? -1, c.stage);
  }
  return (key) => stateOf(stage[key]);
}

/** 카드가 있는 한자(아는 한자) */
const knownKanji = (cards) => new Set(Object.keys(cards).filter((id) => id.startsWith('k:')).map((id) => id.split(':')[1]));

/** 오늘 세션에서 배우는 새 한자 */
function todayNew(storage) {
  const s = storage.read('session');
  if (!s || s.day !== studyDay(now())) return new Set();
  return new Set(s.items.filter((i) => i.kind === 'new').map((i) => i.card.split(':')[1]));
}

const LEVELS = [0, 5, 4, 3, 2]; // 0: 전체, 3: N3까지(N5·N4·N3)

/**
 * 탐색 그림 카드: 보기 전환(규칙으로 보기·단어로 보기) · 지나온 역 · 그림(테마 부품 ExploreView).
 * 보기와 단어 필터는 해시(view·lv·known·good·fam)에 담아 새로 고침·뒤로 가기 뒤에도 유지하고,
 * 바꿀 때는 주소만 고쳐(replaceState) 이 카드만 다시 그린다(화면 맨 위로 튀지 않게).
 */
function mapCard(center, path, data, { parts, storage, route }) {
  const { kanji, rules, words } = data;
  const st = {
    view: route.query.view === 'words' ? 'words' : 'rules',
    lv: LEVELS.includes(Number(route.query.lv)) ? Number(route.query.lv) : 0,
    known: route.query.known === '1',
    good: route.query.good === '1',
    fam: route.query.fam !== '0',
  };
  const keep = () => ({ view: st.view === 'words' ? 'words' : null, lv: st.lv || null, known: st.known ? 1 : null, good: st.good ? 1 : null, fam: st.fam ? null : 0 });
  const nav = (query) => buildHash('explore', [], { ...query, ...keep() });
  const trail = [...path, center];
  const cards = storage.read('cards');
  const state = stateFinder(cards);
  const card = h('section', { class: 'card explore-map', 'data-view': st.view });
  let page = 0;
  let expanded = [];

  const set = (patch) => {
    Object.assign(st, patch);
    history.replaceState(null, '', nav({ k: center, path: path.join(',') }));
    paint();
  };
  const crumbs = () => h('nav', { class: 'explore-crumbs', 'aria-label': t('explore.crumbs') },
    h('ol', {}, trail.map((c, i) => h('li', {}, i === trail.length - 1
      ? h('span', { class: 'crumb', 'aria-current': 'page', lang: 'ja' }, c)
      : c in kanji
        ? h('a', { class: 'crumb', href: nav({ k: c, path: trail.slice(0, i).join(',') }), lang: 'ja' }, c)
        : h('span', { class: 'crumb crumb-word', lang: 'ja' }, c)))));

  function ruleBody() {
    const layout = layoutRules({ center, kanji, rules });
    const today = todayNew(storage);
    const log = storage.read('log');
    const chars = [center, ...layout.lines.flatMap((l) => l.stations.map((s) => s.char))];
    const nodes = Object.fromEntries(chars.map((c) => [c, { ko: kanji[c].ko[0], rep: kanji[c].rep, state: state(c), today: today.has(c) }]));
    const lineInfo = Object.fromEntries(layout.lines.map((l) => {
      const mine = myAccuracy(log, l.rule);
      return [l.rule, { hit: hitRate(rules[l.rule]), mine: mine.total ? Math.floor((mine.ok / mine.total) * 100) : null }];
    }));
    return [
      h('p', { class: 'muted explore-map-lead' }, mixed(t('explore.mapLead', { char: center, n: layout.lines.length }))),
      parts.ExploreView({ view: 'rules', layout, rules, nodes, lineInfo, href: (c) => nav({ k: c, path: trail.slice(-PATH_MAX).join(',') }) }),
      h('ul', { class: 'ev-key muted' },
        h('li', {}, h('i', { class: 'ev-dot', 'data-s': 'familiar', 'aria-hidden': 'true' }), t('explore.keyFamiliar')),
        h('li', {}, h('i', { class: 'ev-dot', 'data-s': 'learning', 'aria-hidden': 'true' }), t('explore.keyLearning')),
        h('li', {}, h('i', { class: 'ev-dot', 'data-s': 'unknown', 'aria-hidden': 'true' }), t('explore.keyUnknown')),
        h('li', {}, h('i', { class: 'ev-x', 'aria-hidden': 'true' }), t('node.interchange'))),
    ];
  }

  function wordBody() {
    const known = knownKanji(cards);
    const wordState = stateFinder(cards, 'w');
    const good = recommendWords({ char: center, words, kanji, known, limit: GOOD_WORDS });
    const branchWords = wordBranches({ center, kanji, words, known, good, filter: { level: st.lv, known: st.known, good: st.good } });
    const layout = layoutWords({ center, kanji, words, branchWords, page, expanded });
    expanded = layout.expanded;
    // 그림의 노드 정보: 한자는 { ko, rep, state }, 단어는 { r, ko, state, good, ff }
    const kanjiInfo = (c) => ({ ko: kanji[c].ko[0], rep: kanji[c].rep, state: state(c) });
    const wordInfo = (w) => ({ r: words[w].r, ko: wordMeaning(words[w], 'ko') ?? '', state: wordState(w), good: good.includes(w), ff: data.falseSet.has(w) });
    const nodes = { [center]: kanjiInfo(center) };
    for (const b of layout.branches) for (const n of b.nodes) nodes[n.id] = n.kind === 'kanji' ? kanjiInfo(n.id) : wordInfo(n.id);

    const check = (key, label) => h('label', { class: 'ev-filter' },
      h('input', { type: 'checkbox', checked: st[key], onchange: (e) => { page = 0; set({ [key]: e.target.checked }); } }), h('span', {}, label));
    const LEVEL_LABEL = { 0: t('explore.levelAll'), 5: t('explore.levelN5'), 4: t('explore.levelN4'), 3: t('explore.levelN3'), 2: t('explore.levelN2') };
    const filters = h('div', { class: 'ev-filters' },
      h('label', { class: 'ev-filter' }, h('span', {}, t('explore.level')),
        h('select', { onchange: (e) => { page = 0; set({ lv: Number(e.target.value) }); } },
          LEVELS.map((lv) => h('option', { value: String(lv), selected: lv === st.lv }, LEVEL_LABEL[lv])))),
      check('known', t('explore.knownOnly')),
      check('good', t('explore.goodOnly')),
      check('fam', t('explore.familyLines')));
    const more = layout.pages > 1
      ? h('button', { type: 'button', class: 'btn btn-secondary ev-more', onclick: () => { page = (layout.page + 1) % layout.pages; expanded = []; paint(); } },
        t('explore.moreWords', { page: layout.page + 1, pages: layout.pages }))
      : null;
    return [
      h('p', { class: 'muted explore-map-lead' }, mixed(t('explore.wordsLead', { char: center }))),
      filters,
      branchWords.length
        ? parts.ExploreView({
          view: 'words', layout, nodes, family: st.fam,
          href: (c, word) => nav({ k: c, path: [...trail, word].slice(-PATH_MAX).join(',') }),
          onToggle: (w) => {
            expanded = expanded.includes(w) ? expanded.filter((x) => x !== w) : [...expanded, w];
            paint();
          },
        })
        : h('p', { class: 'muted', role: 'status' }, t('explore.noBranch')),
      more,
      h('ul', { class: 'ev-key muted' },
        h('li', {}, h('i', { class: 'ev-pill-key', 'data-s': 'familiar', 'aria-hidden': 'true' }), t('explore.keyKnownWord')),
        h('li', {}, h('i', { class: 'ev-pill-key', 'data-s': 'learning', 'aria-hidden': 'true' }), t('state.learning')),
        h('li', {}, h('i', { class: 'ev-pill-key', 'data-s': 'unknown', 'aria-hidden': 'true' }), t('explore.keyUnknown')),
        h('li', {}, h('i', { class: 'ev-pill-key', 'data-s': 'unknown', 'data-good': '', 'aria-hidden': 'true' }), t('explore.goodWordKey')),
        h('li', {}, h('i', { class: 'ev-pill-key', 'data-s': 'unknown', 'data-ff': '', 'aria-hidden': 'true' }), t('explore.falseKey')),
        h('li', {}, h('i', { class: 'ev-level2-key', 'aria-hidden': 'true' }), t('explore.level2Key'))),
    ];
  }

  function paint() {
    card.dataset.view = st.view;
    const head = h('div', { class: 'explore-map-head' },
      h('h2', { class: 'card-title' }, st.view === 'words' ? t('view.words') : t('view.rules')),
      viewToggle({ value: st.view, onChange: (v) => { if (v !== st.view) set({ view: v }); } }),
      path.length ? crumbs() : null);
    card.replaceChildren(head, ...(st.view === 'words' ? wordBody() : ruleBody()).filter(Boolean));
  }
  paint();
  return card;
}

/** 오늘의 추천 단어 10개(PRD F8): 아는 한자가 많고 모르는 한자는 하나뿐인 자주 쓰는 단어 */
function todayCard({ kanji, words }, storage, tts, go) {
  const cards = storage.read('cards');
  const exclude = new Set(Object.keys(cards).filter((id) => id.startsWith('w:')).map((id) => id.split(':')[1]));
  const list = todayWords({ words, kanji, known: knownKanji(cards), exclude });
  const say = (text) => tts?.speak(speechText(text, { kanji, words }));
  return h('section', { class: 'card explore-today' },
    h('h2', { class: 'card-title' }, t('recommend.title')),
    list.length
      ? [h('p', { class: 'muted' }, t('recommend.lead')),
        h('ol', { class: 'explore-word-list' }, list.map(({ w, unknown }) => h('li', { class: 'explore-word' },
          ja(w, { class: 'explore-word-w' }), ja(words[w].r, { class: 'explore-word-r' }),
          h('span', { class: 'explore-word-ko muted' }, wordMeaning(words[w], 'ko') ?? ''),
          h('span', { class: 'explore-word-links' },
            unknown.map((c) => h('a', { class: 'chip', href: go({ k: c, view: 'words' }), 'aria-label': `${t('recommend.newKanji')} ${c}` },
              h('span', { class: 'chip-tag' }, t('recommend.newKanji')), ja(c))),
            ttsButton({ text: w, onClick: () => say(w) })))))]
      : h('p', { class: 'muted' }, t('recommend.none')));
}

/** 같은 소리 가족 카드(PRD F5): 한국 한자음·음독 표와 일치율. 가족이 없는 한자는 카드를 두지 않는다 */
function familyCard(char, { kanji, families }, storage) {
  const f = familyOf(char, { kanji, families });
  if (!f) return null;
  const state = stateFinder(storage.read('cards'));
  const STATE = { unknown: t('state.unknown'), learning: t('state.learning'), familiar: t('state.familiar'), graduated: t('state.graduated') };
  const members = [...f.members].sort((a, b) => (kanji[a].rep !== f.rep) - (kanji[b].rep !== f.rep) || (kanji[a].freq ?? Infinity) - (kanji[b].freq ?? Infinity));
  return h('section', { class: 'card explore-family' },
    h('h2', { class: 'card-title' }, t('family')),
    h('p', { class: 'muted' }, t('family.match', { pct: Math.round(f.match * 100) }), ' ', ja(f.rep, { class: 'explore-family-rep' })),
    h('table', { class: 'explore-family-table' },
      h('thead', {}, h('tr', {},
        h('th', { scope: 'col' }, t('family.colKanji')), h('th', { scope: 'col' }, t('family.colKo')),
        h('th', { scope: 'col' }, t('family.colOn')), h('th', { scope: 'col' }, t('family.colState')))),
      h('tbody', {}, members.map((c) => h('tr', { 'aria-current': c === char ? 'true' : null, 'data-same': kanji[c].rep === f.rep ? '' : null },
        h('td', {}, c === char
          ? ja(c, { class: 'explore-family-char' })
          : h('a', { class: 'explore-family-link', href: buildHash('explore', [], { k: c }), lang: 'ja' }, c)),
        h('td', {}, kanji[c].ko[0]),
        h('td', {}, ja(kanji[c].rep ?? '')),
        h('td', { class: 'muted' }, STATE[state(c)]))))));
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
      ja(c, { class: 'explore-kanji-char' }), h('span', { class: 'explore-kanji-ko' }, kanji[c].ko[0]), tradBadge(kanji[c].trad))));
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
  const good = recommendWords({ char, words, kanji, known, limit: GOOD_WORDS });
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
        ttsButton({ text: w, onClick: () => say(w) }),
        examplesToggle(w, storage, tts))))
      : h('p', { class: 'muted' }, t('explore.noWords')));
}

/** 예문 펼치기(F14): 처음 펼칠 때 예문 파일을 받는다 */
function examplesToggle(w, storage, tts) {
  const box = h('div', { class: 'explore-examples-box', hidden: true });
  const button = h('button', {
    type: 'button', class: 'btn-link explore-ex-toggle', 'aria-expanded': 'false',
    onclick: () => {
      const open = button.getAttribute('aria-expanded') !== 'true';
      button.setAttribute('aria-expanded', String(open));
      box.hidden = !open;
      if (!open || box.childNodes.length) return;
      box.replaceChildren(h('p', { class: 'muted', role: 'status' }, t('app.loading')));
      loadData('sentences').then(
        ({ s }) => box.replaceChildren(s[w]?.length ? exampleSentences({ items: s[w], word: w, storage, tts }) : h('p', { class: 'muted' }, t('example.none'))),
        () => box.replaceChildren(h('p', { role: 'alert' }, t('app.loadError'))));
    },
  }, t('example.show'));
  return [button, box];
}

/** 역 정보(한자 상세): 정보판 + 자세한 정보 + 학습 상태. 스마트폰에서는 하단 시트 */
function detail(char, data, { storage, tts }) {
  const { kanji, rules, words, families } = data;
  const k = kanji[char];
  const say = () => tts?.speak(speechText(char, { kanji, words }));
  const fam = families[k.fam]?.members.find((c) => c !== char && kanji[c]?.rep);

  const board = infoBoard({
    kanji: { char, ko: k.ko[0], hun: k.hun[0], rep: k.rep, kun: k.kun[0] && plainKun(k.kun[0]), jlpt: k.jlpt, trad: k.trad },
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
    k.trad ? row(t('explore.trad'), h('span', { class: 'explore-trad', lang: 'ko' }, k.trad)) : null, // 한국 자형으로 (F13)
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

  const body = h('div', { class: 'explore-detail', id: 'explore-detail' }, board, h('section', { class: 'card' }, facts), familyCard(char, data, storage), study);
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
