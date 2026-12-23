// The language of the app's own text (menus, settings, the banner), set apart from the voice languages.
//
// English is written in the source, and is the key: tr('Save {km} km', { km: 10 }). Another language is a
// table from the English text to its own (js/lang/). A text missing from the table shows in English;
// tests/i18n.test.mjs makes sure none is.
import { DE } from './lang/de.js';

const TABLES = { de: DE };
export const UI_LANGS = [{ id: 'en', name: 'English' }, { id: 'de', name: 'Deutsch' }];

let lang = 'en';
export const uiLang = () => lang;
// 'auto' follows the phone's language, English when there is no table for it.
export function setUiLang(choice, device = (typeof navigator !== 'undefined' && navigator.language) || 'en') {
  const want = choice === 'auto' ? String(device).slice(0, 2).toLowerCase() : choice;
  lang = UI_LANGS.some((l) => l.id === want) ? want : 'en';
  return lang;
}

// A key may end in |note where the same English word needs another translation ("Settings|button", where there
// is little room); the note is never shown.
export function tr(text, vars) {
  const table = TABLES[lang];
  const s = (table && Object.hasOwn(table, text) ? table[text] : text.replace(/\|\w+$/, ''));
  return vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s;
}

// 1.2 or 1,2
export const decimal = (x) => (lang === 'de' ? String(x).replace('.', ',') : String(x));

// The text that stands in index.html: remembered in English once, before the app changes anything, then
// written in the chosen language, as often as that changes.
const fixed = [];
export function collectPage(root = document.body) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walk.nextNode()) {
    const n = walk.currentNode, s = n.nodeValue.trim();
    if (/[A-Za-z]{2}/.test(s) && !n.parentElement.closest('script')) fixed.push({ s: n.parentElement.dataset.tr || s, put: (x) => { n.nodeValue = x; } });
  }
  for (const attr of ['title', 'aria-label', 'placeholder']) {
    for (const el of root.querySelectorAll(`[${attr}]`)) fixed.push({ s: el.getAttribute(attr), put: (x) => el.setAttribute(attr, x) });
  }
}
export function translatePage() {
  document.documentElement.lang = lang;
  for (const f of fixed) f.put(tr(f.s));
}
