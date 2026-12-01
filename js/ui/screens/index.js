// 화면 목록. 아직 만들지 않은 화면은 제목과 "다음 단계에서 열려요" 안내만 보여 준다(구현 계획 M1-6 이후).

import { h, mixed } from '../dom.js';
import { t } from '../i18n.js';
import { buildHash } from '../router.js';
import { screenHead } from './shell.js';
import { devScreen } from './dev.js';
import { todayScreen } from './today.js';
import { sessionScreen } from './session.js';

function upcoming(titleKey, extra = () => null) {
  return (ctx) => h('div', { class: 'screen' },
    screenHead({ title: t(titleKey) }),
    h('div', { class: 'screen-body' },
      h('div', { class: 'col-main' }, h('section', { class: 'card' }, h('p', { class: 'muted' }, t('screen.soon'))), extra(ctx))));
}

// 스마트폰 탭 바의 '더보기'는 설정 화면이며, 탭에 없는 주의 어휘·기록으로 가는 길을 둔다
const moreLinks = () => h('section', { class: 'card' },
  h('h2', { class: 'card-title' }, t('settings.more')),
  h('ul', { class: 'link-list' },
    h('li', {}, h('a', { href: buildHash('false') }, t('nav.false'))),
    h('li', {}, h('a', { href: buildHash('log') }, t('nav.log')))));

// 발음 듣기 안내 (PRD F17): 일본어 음성이 없으면 버튼을 숨기고 여기서 설치 방법을 알려 준다
function ttsCard({ tts }) {
  const status = h('p', { role: 'status' }, t('tts.checking'));
  const howto = h('p', { class: 'muted', hidden: true }, t('tts.howto'));
  tts.ready.then((on) => {
    status.replaceChildren(...mixed(on ? t('tts.voice', { name: tts.voiceName() }) : t('tts.missing')));
    howto.hidden = on;
  });
  return h('section', { class: 'card' }, h('h2', { class: 'card-title' }, t('settings.tts')), status, howto);
}

const settingsExtra = (ctx) => [ttsCard(ctx), moreLinks()];

export const SCREENS = {
  today: todayScreen,
  session: sessionScreen,
  placement: upcoming('placement.title'),
  explore: upcoming('nav.explore'),
  rules: upcoming('nav.rules'),
  map: upcoming('nav.map'),
  false: upcoming('nav.false'),
  log: upcoming('nav.log'),
  settings: upcoming('nav.settings', settingsExtra),
  dev: devScreen,
};
