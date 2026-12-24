// Internationalisation. English is the source language: every user-facing
// string in the code is written in English and passed through t(), which looks
// it up in the active language's dictionary and falls back to the English
// text. Placeholders are written {name} and filled from the vars object.
//
//   t('Level {n}', { n: 4 })        -> "Nivå 4" in Swedish
//
// Add a language: create js/i18n/<code>.js exporting a default object that
// maps English strings to translations, then list it in LANGS below.
import sv from '../i18n/sv.js';

export const LANGS = [
  { id: 'en', name: 'English', dict: null },
  { id: 'sv', name: 'Svenska', dict: sv },
];

let cur = LANGS[0];
let fallback = 'en';

// The server's default language: only for browsers that ask for none of LANGS.
export function setFallbackLang(id) { if (LANGS.some((l) => l.id === id)) fallback = id; }

export function browserLang() {
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || 'en'];
  for (const p of prefs) {
    const code = String(p).toLowerCase().split('-')[0];
    if (LANGS.some((l) => l.id === code)) return code;
  }
  return fallback;
}

// id: 'en' | 'sv' | 'auto' (follow the browser)
export function setLang(id) {
  const want = !id || id === 'auto' ? browserLang() : id;
  cur = LANGS.find((l) => l.id === want) || LANGS[0];
  document.documentElement.lang = cur.id;
  return cur.id;
}
export const lang = () => cur.id;

export function t(s, vars) {
  if (s === undefined || s === null) return '';
  s = String(s);
  let out = (cur.dict && cur.dict[s]) ?? s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined ? vars[k] : m));
  return out;
}

