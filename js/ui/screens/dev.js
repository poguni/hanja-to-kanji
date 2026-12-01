// #/dev: 공통 컴포넌트와 테마 전용 부품을 실제 데이터로 한곳에 늘어놓은 개발용 화면(메뉴에는 없음).
// 시안 B와 색·글꼴을 비교하고, E2E에서 터치 크기·lang="ja"·가로 스크롤을 검사하는 데 쓴다.

import { h, ja, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { buildKoIndex, readingChoices } from '../../core/distractors.js';
import { seededRandom } from '../../core/random.js';
import { toHiragana } from '../../core/kana.js';
import { primaryButton, secondaryButton, iconButton } from '../components/button.js';
import { viewToggle } from '../components/view-toggle.js';
import { ruleBadge } from '../components/rule-badge.js';
import { infoBoard } from '../components/info-board.js';
import { quizChoices } from '../components/quiz-choices.js';
import { warnCard } from '../components/warn-card.js';
import { sheet } from '../components/sheet.js';
import { searchBox } from '../components/search-box.js';
import { screenHead } from './shell.js';
import { speechText } from '../../tts.js';

const load = (name) => fetch(`data/${name}.json`).then((r) => r.json());
const card = (title, ...children) => h('section', { class: 'card' }, h('h2', { class: 'card-title' }, title), children);

function toggleDemo() {
  const box = h('div');
  const draw = (view) => box.replaceChildren(viewToggle({ value: view, onChange: draw }));
  draw('rules');
  return box;
}

export function devScreen({ parts, tts }) {
  const body = h('div', { class: 'screen-body' }, h('p', { class: 'muted' }, t('app.loading')));
  Promise.all([load('kanji'), load('rules'), load('words'), load('families')]).then(([{ k: kanji }, { r: rules }, { w: words }, { f: families }]) => {
    const rulesOf = (c) => kanji[c].rules.map((id) => ({ id, ...rules[id] }));
    const reading = (c) => [`${kanji[c].ko[0]} → `, ja(kanji[c].rep)];

    // 港: 대표 음독 퀴즈를 오답으로 답한 상태
    const k = kanji['港'];
    const fillers = Object.values(kanji).filter((x) => x.jlpt === k.jlpt).map((x) => x.rep);
    const q = readingChoices({
      answer: k.rep, segs: [['港', k.rep, k.rep]], alts: k.on.map(toHiragana),
      kanji, koIndex: buildKoIndex(kanji), fillers, rand: seededRandom(7),
    });
    const startWords = Object.entries(words).filter(([w]) => w.includes('港')).sort(([, a], [, b]) => a.freq - b.freq).slice(0, 3)
      .map(([w, v]) => ({ w, r: v.r, ko: v.ko }));
    const famChar = families[k.fam]?.members.find((c) => c !== '港');

    body.replaceChildren(
      h('div', { class: 'col-main' },
        card(t('dev.buttons'),
          h('div', { class: 'row' }, primaryButton({ label: t('today.start') }), secondaryButton({ label: t('dev.secondary') }),
            iconButton({ name: 'search', label: t('dev.icon') })),
          toggleDemo()),
        card(t('today.title'), parts.TodayProgress({
          reviews: { total: 18, done: 0 },
          newKanji: ['港', '浸', '透', '湾'].map((c) => ({ char: c, ko: kanji[c].ko[0], rules: rulesOf(c) })),
          etaMin: 7,
        })),
        card(t('dev.badges'), h('ul', { class: 'badge-list' },
          Object.entries(rules).filter(([, r]) => r.badge).map(([id, r]) => h('li', { 'data-rule': id }, ruleBadge(r), h('span', {}, mixed(r.name)))))),
        card(t('dev.quiz'), h('p', { class: 'quiz-prompt' }, ja('港', { class: 'quiz-char' })),
          quizChoices({ choices: q.choices, answer: q.answer, picked: (q.answer + 1) % 4 })),
        card(t('dev.sheet'), sheet({ summary: [ja('港', { class: 'sheet-char' }), ' ', reading('港')], href: buildHash('explore', [], { k: '港' }), label: t('board.kanji') })),
        card(t('search.label'), searchBox())),
      h('aside', { class: 'col-side' },
        infoBoard({
          kanji: { char: '港', ko: k.ko[0], hun: k.hun[0], rep: k.rep, kun: k.kun[0], jlpt: k.jlpt },
          rules: rulesOf('港').filter((r) => r.badge).map((rule) => ({ rule, example: reading('港') })),
          words: startWords,
          family: famChar ? { char: famChar, ko: kanji[famChar].ko[0], rep: kanji[famChar].rep } : null,
          onSpeak: () => tts?.speak(speechText('港', { kanji })),
        }),
        warnCard({
          rule: rules.fin_b_u,
          title: t('weak.title', { line: rules.fin_b_u.line }),
          body: t('weak.body', { rule: rules.fin_b_u.name, pct: 62 }),
          action: { label: t('weak.action'), href: buildHash('rules', ['fin_b_u']) },
        })));
  }).catch(() => body.replaceChildren(h('p', { class: 'muted' }, t('app.loadError'))));

  return h('div', { class: 'screen' }, screenHead({ title: t('dev.title'), lead: t('dev.lead') }), body);
}
