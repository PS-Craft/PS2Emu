// Lokalisierung (Deutsch Standard, Englisch). Reines ES-Modul ohne Abhaengigkeiten.
//
//   import { t, register, setLang, lang } from './i18n.js';
//   register({ 'menu.resume': 'Fortsetzen' }, { 'menu.resume': 'Resume' });   // jedes Modul registriert seine Texte
//   t('menu.resume');  t('lib.count', { n: 3 });
//
// Werte sind Strings mit {platzhalter} oder Plural-Objekte { one, other } (Intl.PluralRules, Variable "n").
// Fehlende Schluessel fallen auf Englisch, dann Deutsch, dann den Schluessel selbst zurueck.

const LS_KEY = 'ps2emu.lang';
const LANGS = ['de', 'en'];

/** Verfuegbare Sprachcodes. */
export const languages = LANGS.slice();

/** Aenderungen: Event 'change' (detail {lang}) wird bei setLang() ausgeloest. */
export const events = new EventTarget();

const dict = { de: Object.create(null), en: Object.create(null) };
const missing = new Set();

function lsGet() { try { return localStorage.getItem(LS_KEY); } catch { return null; } }
function lsSet(v) { try { v ? localStorage.setItem(LS_KEY, v) : localStorage.removeItem(LS_KEY); } catch { /* Speicher gesperrt */ } }

/** Sprache aus Nutzerwahl oder navigator.language ableiten (unbekannt -> Deutsch). */
function detect() {
  const saved = lsGet();
  if (LANGS.includes(saved)) return saved;
  let cands = [];
  try { cands = (navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language]).filter(Boolean); } catch { /* kein navigator (Node) */ }
  for (const c of cands) {
    const p = String(c).slice(0, 2).toLowerCase();
    if (LANGS.includes(p)) return p;
  }
  return 'de';
}

/** Aktuelle Sprache ('de' | 'en'). Live-Binding: bei setLang() aktualisiert. */
export let lang = detect();

function applyDocLang() {
  try { if (typeof document !== 'undefined') document.documentElement.lang = lang; } catch { /* ignore */ }
}

/**
 * Texte eines Moduls registrieren (mehrfach aufrufbar, spaetere Aufrufe ueberschreiben gleiche Schluessel).
 * @param {Record<string, string|object>} dictDe @param {Record<string, string|object>} dictEn
 */
export function register(dictDe, dictEn) {
  if (dictDe) Object.assign(dict.de, dictDe);
  if (dictEn) Object.assign(dict.en, dictEn);
}

/**
 * Sprache setzen. null/'auto' = Auto-Erkennung. Persistiert in localStorage.
 * @param {string|null} l
 */
export function setLang(l) {
  if (l === null || l === 'auto' || l === undefined) { lsSet(null); lang = detect(); }
  else {
    const p = String(l).slice(0, 2).toLowerCase();
    lang = LANGS.includes(p) ? p : 'de';
    lsSet(lang);
  }
  applyDocLang();
  events.dispatchEvent(new CustomEvent('change', { detail: { lang } }));
  return lang;
}

/** @returns {string} aktuelle Sprache */
export function getLang() { return lang; }

function interpolate(s, vars) {
  if (!vars) return s;
  return s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

function lookup(key) {
  return dict[lang][key] ?? dict.en[key] ?? dict.de[key];
}

/**
 * Text uebersetzen.
 * @param {string} key @param {Record<string, any>} [vars] Platzhalter {name}; fuer Plural-Objekte "n".
 * @returns {string}
 */
export function t(key, vars) {
  let v = lookup(key);
  if (v === undefined) { if (!missing.has(key)) missing.add(key); return key; }
  if (typeof v === 'function') v = v(vars || {});
  if (v && typeof v === 'object') {
    let cat = 'other';
    try { cat = new Intl.PluralRules(lang).select(Number(vars && vars.n)); } catch { /* ignore */ }
    v = v[cat] ?? v.other ?? '';
  }
  return interpolate(String(v), vars);
}

/** @returns {boolean} ob der Schluessel in der aktuellen Sprache (oder als Fallback) existiert */
export function has(key) { return lookup(key) !== undefined; }

/** @returns {string[]} bisher angefragte, aber nicht registrierte Schluessel (Debug/Tests) */
export function missingKeys() { return [...missing]; }

/**
 * Statische DOM-Texte uebersetzen. Attribute: data-i18n (textContent), data-i18n-html NICHT unterstuetzt (XSS),
 * data-i18n-aria-label, data-i18n-title, data-i18n-placeholder, data-i18n-alt.
 * @param {ParentNode} [root]
 */
export function applyDom(root) {
  if (typeof document === 'undefined') return;
  root = root || document;
  const attrs = ['aria-label', 'title', 'placeholder', 'alt'];
  root.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  for (const a of attrs) {
    const ds = 'i18n' + a.replace(/(^|-)(\w)/g, (m, p, c) => c.toUpperCase());
    root.querySelectorAll('[data-i18n-' + a + ']').forEach(el => el.setAttribute(a, t(el.dataset[ds])));
  }
}

// ---- Formatierung (an die aktuelle Sprache gebunden) ----

/** @param {number} n Bytes -> "1,4 GB" */
export function fmtBytes(n) {
  if (!isFinite(n) || n < 0) return '–';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0;
  while (n >= 1024 && i < u.length - 1) { n /= 1024; i++; }
  const f = new Intl.NumberFormat(lang, { maximumFractionDigits: i === 0 ? 0 : n < 10 ? 1 : 0 });
  return f.format(n) + ' ' + u[i];
}

/** @param {number} ms Dauer -> "2 Std. 5 Min." / "2 h 5 min" */
export function fmtDuration(ms) {
  const m = Math.floor((ms || 0) / 60000);
  const h = Math.floor(m / 60), r = m % 60;
  if (h > 0) return t('fmt.hm', { h, m: r });
  if (m > 0) return t('fmt.m', { m });
  return t('fmt.lt1m');
}

/** @param {number|Date} ts Zeitpunkt -> relative Angabe ("vor 3 Tagen") */
export function fmtRelative(ts) {
  const d = ts instanceof Date ? ts.getTime() : Number(ts);
  if (!d) return '';
  const diff = d - Date.now(), abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' });
  const steps = [[3600e3, 'minute', 60e3], [86400e3, 'hour', 3600e3], [2592000e3, 'day', 86400e3], [31536000e3, 'month', 2592000e3], [Infinity, 'year', 31536000e3]];
  if (abs < 60e3) return rtf.format(0, 'second');
  let unit = 'minute', size = 60e3;
  for (const [lim, u, s] of steps) { if (abs < lim) { unit = u; size = s; break; } }
  return rtf.format(Math.round(diff / size), unit);
}

/** @param {number|Date} ts -> lokalisiertes Datum + Uhrzeit */
export function fmtDate(ts) {
  try { return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(ts); } catch { return String(ts); }
}

// ---------------------------------------------------------------- Basistexte

register({
  // allgemein
  'common.ok': 'OK', 'common.cancel': 'Abbrechen', 'common.done': 'Fertig', 'common.close': 'Schließen',
  'common.delete': 'Löschen', 'common.rename': 'Umbenennen', 'common.save': 'Sichern', 'common.load': 'Laden',
  'common.on': 'An', 'common.off': 'Aus', 'common.back': 'Zurück', 'common.error': 'Fehler', 'common.unknown': 'Unbekannt',
  'common.reset': 'Zurücksetzen', 'common.retry': 'Erneut versuchen', 'common.edit': 'Bearbeiten',
  // Formatierung
  'fmt.hm': '{h} Std. {m} Min.', 'fmt.m': '{m} Min.', 'fmt.lt1m': 'weniger als 1 Min.',
  // App-Hülle (index.html / app.js)
  'app.title': 'PS2 Emulator',
  'app.games': 'Spiele',
  'app.loading': 'Emulator wird geladen …',
  'app.preparing': 'Wird für Multithreading vorbereitet …',
  'app.ready': 'Bereit',
  'app.startFailed': 'Der Emulator konnte nicht gestartet werden. Aktualisiere die Seite.',
  'app.pick': 'Spiel auswählen',
  'app.pickSub': 'ISO, CSO, CHD, ISZ, BIN oder ELF',
  'app.pickAria': 'Spiel starten',
  'app.pickFooter': 'Die Datei bleibt auf deinem Gerät und wird direkt gestreamt. Es wird kein BIOS benötigt.',
  'app.recent': 'Zuletzt gespielt',
  'app.reselect': 'Datei erneut auswählen',
  'app.settings': 'Einstellungen',
  'app.touch': 'Touch-Steuerung',
  'app.showFps': 'Bilder pro Sekunde anzeigen',
  'app.fps': '{n} fps',
  'app.autoRes': 'Auflösung auf {n}× gesenkt, weil das Spiel sonst ruckelt. Im Pausenmenü änderbar.',
  'app.exit': 'Beenden',
  'app.fullscreen': 'Vollbild',
  'app.about': 'PS2 Emulator · Kern: Play! (BSD-2-Clause)',
  'app.language': 'Sprache',
  'app.langAuto': 'Automatisch',
  'app.langDe': 'Deutsch',
  'app.langEn': 'English',
  'app.pad.triangle': 'Dreieck', 'app.pad.square': 'Quadrat', 'app.pad.circle': 'Kreis', 'app.pad.cross': 'Kreuz',
  'app.pad.select': 'Select', 'app.pad.start': 'Start',
  // PWA
  'pwa.updateAvailable': 'Update verfügbar',
  'pwa.updateAction': 'Aktualisieren',
  'pwa.updateLater': 'Später',
  'pwa.offlineReady': 'Offline bereit',
  'pwa.offlinePreparing': 'Offline-Modus wird vorbereitet … {pct} %',
  'pwa.offline': 'Offline',
  'pwa.storagePersisted': 'Speicher dauerhaft gesichert',
  'pwa.storageNotPersisted': 'Speicher kann vom System geleert werden',
  'pwa.storageUsage': '{used} von {quota} belegt',
  'pwa.installHint': 'Tippe auf „Teilen“ und dann „Zum Home-Bildschirm“, um die App zu installieren.',
  'pwa.version': 'Version {v}',
  'pwa.checkUpdate': 'Nach Updates suchen',
  'pwa.upToDate': 'Die App ist aktuell.',
}, {
  'common.ok': 'OK', 'common.cancel': 'Cancel', 'common.done': 'Done', 'common.close': 'Close',
  'common.delete': 'Delete', 'common.rename': 'Rename', 'common.save': 'Save', 'common.load': 'Load',
  'common.on': 'On', 'common.off': 'Off', 'common.back': 'Back', 'common.error': 'Error', 'common.unknown': 'Unknown',
  'common.reset': 'Reset', 'common.retry': 'Try again', 'common.edit': 'Edit',
  'fmt.hm': '{h} h {m} min', 'fmt.m': '{m} min', 'fmt.lt1m': 'less than 1 min',
  'app.title': 'PS2 Emulator',
  'app.games': 'Games',
  'app.loading': 'Loading emulator …',
  'app.preparing': 'Preparing for multithreading …',
  'app.ready': 'Ready',
  'app.startFailed': 'The emulator could not be started. Reload the page.',
  'app.pick': 'Choose Game',
  'app.pickSub': 'ISO, CSO, CHD, ISZ, BIN or ELF',
  'app.pickAria': 'Start a game',
  'app.pickFooter': 'The file stays on your device and is streamed directly. No BIOS is required.',
  'app.recent': 'Recently Played',
  'app.reselect': 'Choose the file again',
  'app.settings': 'Settings',
  'app.touch': 'Touch Controls',
  'app.showFps': 'Show Frames per Second',
  'app.fps': '{n} fps',
  'app.autoRes': 'Resolution lowered to {n}× because the game was running slowly. You can change it in the pause menu.',
  'app.exit': 'Quit',
  'app.fullscreen': 'Full Screen',
  'app.about': 'PS2 Emulator · Core: Play! (BSD-2-Clause)',
  'app.language': 'Language',
  'app.langAuto': 'Automatic',
  'app.langDe': 'Deutsch',
  'app.langEn': 'English',
  'app.pad.triangle': 'Triangle', 'app.pad.square': 'Square', 'app.pad.circle': 'Circle', 'app.pad.cross': 'Cross',
  'app.pad.select': 'Select', 'app.pad.start': 'Start',
  'pwa.updateAvailable': 'Update available',
  'pwa.updateAction': 'Update',
  'pwa.updateLater': 'Later',
  'pwa.offlineReady': 'Ready for offline use',
  'pwa.offlinePreparing': 'Preparing offline mode … {pct}%',
  'pwa.offline': 'Offline',
  'pwa.storagePersisted': 'Storage is protected from eviction',
  'pwa.storageNotPersisted': 'Storage may be cleared by the system',
  'pwa.storageUsage': '{used} of {quota} used',
  'pwa.installHint': 'Tap Share, then Add to Home Screen, to install the app.',
  'pwa.version': 'Version {v}',
  'pwa.checkUpdate': 'Check for Updates',
  'pwa.upToDate': 'The app is up to date.',
});

applyDocLang();
