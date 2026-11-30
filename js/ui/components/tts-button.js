// TTS 버튼: 스피커 아이콘, 가나 표기로 읽는다(재생은 M1-5의 tts.js) — DESIGN 8.1

import { t } from '../i18n.js';
import { iconButton } from './button.js';

export function ttsButton({ text, onClick }) {
  return iconButton({ name: 'speaker', label: t('tts.listen', { text }), onClick, className: 'tts-btn' });
}
