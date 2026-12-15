// Voice support for elderly users, using the browser's built-in text-to-speech (free, offline-capable).
import { LANGS } from './i18n.js';

export const speechSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export function hasVoiceFor(lang) {
  if (!speechSupported()) return false;
  const code = LANGS.find((l) => l.id === lang)?.speech || 'en-IN';
  return window.speechSynthesis.getVoices().some((v) => v.lang.replace('_', '-').toLowerCase().startsWith(code.slice(0, 2).toLowerCase()));
}

export function speak(text, lang = 'en', { onEnd } = {}) {
  if (!speechSupported()) return false;
  const code = LANGS.find((l) => l.id === lang)?.speech || 'en-IN';
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = code;
  u.rate = 0.88; // a little slower for older listeners
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-') === code)
    || window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith(code.slice(0, 2)));
  if (voice) u.voice = voice;
  u.onend = () => onEnd?.();
  u.onerror = () => onEnd?.();
  window.speechSynthesis.speak(u);
  return true;
}

export function stopSpeaking() {
  if (speechSupported()) window.speechSynthesis.cancel();
}
