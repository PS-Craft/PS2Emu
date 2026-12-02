// Pausenmenue im iPadOS-Stil: Glas-Popover (breit) bzw. Bottom-Sheet (schmal), Inset-Grouped-Listen,
// Segmented Controls, Switches, Slot-Raster, Bestaetigungs-Action-Sheets. Reines ES-Modul; Styles in css/menu.css.
import { SLOTS, AUTO } from './states.js';

// ------------------------------------------------------------------ i18n (i18n.js optional, sonst Fallback)
const ACTION_DE = {
  Up: 'Hoch', Down: 'Runter', Left: 'Links', Right: 'Rechts', Cross: 'Kreuz ✕', Circle: 'Kreis ○', Square: 'Quadrat □', Triangle: 'Dreieck △',
  L1: 'L1', L2: 'L2', L3: 'L3', R1: 'R1', R2: 'R2', R3: 'R3', Start: 'Start', Select: 'Select', Menu: 'Menü',
  LUp: 'Linker Stick hoch', LDown: 'Linker Stick runter', LLeft: 'Linker Stick links', LRight: 'Linker Stick rechts',
  RUp: 'Rechter Stick hoch', RDown: 'Rechter Stick runter', RLeft: 'Rechter Stick links', RRight: 'Rechter Stick rechts',
};
const ACTION_EN = {
  Up: 'Up', Down: 'Down', Left: 'Left', Right: 'Right', Cross: 'Cross ✕', Circle: 'Circle ○', Square: 'Square □', Triangle: 'Triangle △',
  L1: 'L1', L2: 'L2', L3: 'L3', R1: 'R1', R2: 'R2', R3: 'R3', Start: 'Start', Select: 'Select', Menu: 'Menu',
  LUp: 'Left stick up', LDown: 'Left stick down', LLeft: 'Left stick left', LRight: 'Left stick right',
  RUp: 'Right stick up', RDown: 'Right stick down', RLeft: 'Right stick left', RRight: 'Right stick right',
};
const pre = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => ['menu.act.' + k, v]));
const DE = {
  'menu.title': 'Pause', 'menu.resume': 'Fortsetzen', 'menu.done': 'Fertig', 'menu.back': 'Zurück', 'menu.cancel': 'Abbrechen',
  'menu.save': 'Zustand speichern', 'menu.load': 'Zustand laden', 'menu.reset': 'Zurücksetzen', 'menu.delete': 'Löschen',
  'menu.reset.title': 'Spiel zurücksetzen?', 'menu.reset.msg': 'Nicht gespeicherter Fortschritt geht verloren.',
  'menu.quit': 'Beenden', 'menu.quit.title': 'Spiel beenden?', 'menu.quit.msg': 'Nicht gespeicherter Fortschritt geht verloren.',
  'menu.sec.state': 'Spielstand', 'menu.sec.game': 'Wiedergabe', 'menu.sec.controls': 'Steuerung', 'menu.sec.more': 'Mehr',
  'menu.speed': 'Geschwindigkeit', 'menu.resolution': 'Auflösung', 'menu.aspect': 'Seitenverhältnis',
  'menu.aspect.fit': 'Einpassen', 'menu.aspect.fill': 'Füllen', 'menu.aspect.stretch': 'Strecken',
  'menu.sound': 'Ton', 'menu.perGame': 'Nur für dieses Spiel',
  'menu.perGame.foot': 'Wenn aktiv, gelten Geschwindigkeit, Auflösung, Seitenverhältnis, Ton und Steuerung nur für dieses Spiel.',
  'menu.touch': 'Touch-Steuerung', 'menu.opacity': 'Deckkraft', 'menu.haptics': 'Haptisches Feedback', 'menu.editLayout': 'Layout bearbeiten',
  'menu.controller': 'Controller', 'menu.screenshot': 'Screenshot', 'menu.report': 'Problem melden',
  'menu.slot': 'Slot {n}', 'menu.slot.auto': 'Autosave', 'menu.slot.empty': 'Leer',
  'menu.slot.overwrite': 'Slot {n} überschreiben?', 'menu.slot.overwrite.msg': 'Der vorhandene Zustand wird ersetzt.',
  'menu.slot.delete': 'Zustand löschen?', 'menu.slot.delete.msg': 'Dieser Zustand kann nicht wiederhergestellt werden.',
  'menu.states.save': 'Zustand speichern', 'menu.states.load': 'Zustand laden',
  'menu.states.hint.save': 'Wähle einen Slot, um den aktuellen Spielstand zu sichern.',
  'menu.states.hint.load': 'Wähle einen gespeicherten Zustand, um dort weiterzuspielen.',
  'menu.states.none': 'Noch keine Zustände gespeichert.',
  'menu.toast.saved': 'Zustand gespeichert', 'menu.toast.savedMem': 'Nicht genug Speicher: Zustand nur bis zum Schließen der App gesichert', 'menu.toast.saveFail': 'Speichern fehlgeschlagen',
  'menu.toast.loaded': 'Zustand geladen', 'menu.toast.loadFail': 'Laden fehlgeschlagen',
  'menu.toast.deleted': 'Zustand gelöscht', 'menu.toast.shotFail': 'Screenshot fehlgeschlagen', 'menu.toast.shotSaved': 'Screenshot gesichert',
  'menu.ctl.title': 'Controller', 'menu.ctl.connected': 'Verbundene Geräte', 'menu.ctl.none': 'Kein Controller verbunden',
  'menu.ctl.none.foot': 'Verbinde einen MFi-, DualSense- oder Xbox-Controller per Bluetooth und drücke eine Taste.',
  'menu.ctl.deadzone': 'Stick-Totzone', 'menu.ctl.remap': 'Tasten belegen', 'menu.ctl.device.pad': 'Controller', 'menu.ctl.device.kbd': 'Tastatur',
  'menu.ctl.press': 'Taste drücken …', 'menu.ctl.unbound': 'Nicht belegt', 'menu.ctl.reset': 'Auf Standard zurücksetzen',
  'menu.ctl.remap.foot': 'Tippe eine Zeile an und drücke dann die gewünschte Taste. Esc bricht ab.',
  ...pre(ACTION_DE),
};
const EN = {
  'menu.title': 'Paused', 'menu.resume': 'Resume', 'menu.done': 'Done', 'menu.back': 'Back', 'menu.cancel': 'Cancel',
  'menu.save': 'Save State', 'menu.load': 'Load State', 'menu.reset': 'Reset', 'menu.delete': 'Delete',
  'menu.reset.title': 'Reset game?', 'menu.reset.msg': 'Unsaved progress will be lost.',
  'menu.quit': 'Quit', 'menu.quit.title': 'Quit game?', 'menu.quit.msg': 'Unsaved progress will be lost.',
  'menu.sec.state': 'Save Data', 'menu.sec.game': 'Playback', 'menu.sec.controls': 'Controls', 'menu.sec.more': 'More',
  'menu.speed': 'Speed', 'menu.resolution': 'Resolution', 'menu.aspect': 'Aspect Ratio',
  'menu.aspect.fit': 'Fit', 'menu.aspect.fill': 'Fill', 'menu.aspect.stretch': 'Stretch',
  'menu.sound': 'Sound', 'menu.perGame': 'This game only',
  'menu.perGame.foot': 'When on, speed, resolution, aspect ratio, sound and controls apply to this game only.',
  'menu.touch': 'On-Screen Controls', 'menu.opacity': 'Opacity', 'menu.haptics': 'Haptic Feedback', 'menu.editLayout': 'Edit Layout',
  'menu.controller': 'Controllers', 'menu.screenshot': 'Screenshot', 'menu.report': 'Report a problem',
  'menu.slot': 'Slot {n}', 'menu.slot.auto': 'Autosave', 'menu.slot.empty': 'Empty',
  'menu.slot.overwrite': 'Overwrite Slot {n}?', 'menu.slot.overwrite.msg': 'The existing state will be replaced.',
  'menu.slot.delete': 'Delete state?', 'menu.slot.delete.msg': 'This state cannot be recovered.',
  'menu.states.save': 'Save State', 'menu.states.load': 'Load State',
  'menu.states.hint.save': 'Choose a slot to store the current progress.',
  'menu.states.hint.load': 'Choose a saved state to continue from there.',
  'menu.states.none': 'No states saved yet.',
  'menu.toast.saved': 'State saved', 'menu.toast.savedMem': 'Not enough storage: state is only kept until the app closes', 'menu.toast.saveFail': 'Saving failed',
  'menu.toast.loaded': 'State loaded', 'menu.toast.loadFail': 'Loading failed',
  'menu.toast.deleted': 'State deleted', 'menu.toast.shotFail': 'Screenshot failed', 'menu.toast.shotSaved': 'Screenshot saved',
  'menu.ctl.title': 'Controllers', 'menu.ctl.connected': 'Connected Devices', 'menu.ctl.none': 'No controller connected',
  'menu.ctl.none.foot': 'Connect an MFi, DualSense or Xbox controller over Bluetooth and press a button.',
  'menu.ctl.deadzone': 'Stick Deadzone', 'menu.ctl.remap': 'Button Mapping', 'menu.ctl.device.pad': 'Controller', 'menu.ctl.device.kbd': 'Keyboard',
  'menu.ctl.press': 'Press a button …', 'menu.ctl.unbound': 'Not assigned', 'menu.ctl.reset': 'Reset to Defaults',
  'menu.ctl.remap.foot': 'Tap a row, then press the button you want to use. Esc cancels.',
  ...pre(ACTION_EN),
};
let i18nMod = null;
try { i18nMod = await import('./i18n.js'); if (typeof i18nMod.register === 'function') i18nMod.register(DE, EN); } catch { /* Fallback */ }
const curLang = () => { try { return (i18nMod && i18nMod.lang) || navigator.language || 'de'; } catch { return 'de'; } };
const isEn = () => String(curLang()).toLowerCase().startsWith('en');
const fmtT = (s, v) => (v ? String(s).replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m)) : s);
const t = (key, vars) => {
  if (i18nMod && typeof i18nMod.t === 'function') { const r = i18nMod.t(key, vars); if (r && r !== key) return r; }
  return fmtT((isEn() ? EN : DE)[key] ?? DE[key] ?? key, vars);
};
const fmtX = (v) => (isEn() ? String(v) : String(v).replace('.', ',')) + '×';

// ------------------------------------------------------------------ Einstellungen (reine Logik, exportiert fuer Tests)
/** Standardwerte aller Menue-Einstellungen. */
export const DEFAULTS = Object.freeze({ speed: 100, resolution: 1, aspect: 0, muted: false, touch: true, opacity: 0.85, haptics: true });
/** Schluessel, die per Spiel ueberschrieben werden koennen. */
export const SETTING_KEYS = Object.keys(DEFAULTS);
const SPEEDS = [50, 100, 150, 200, 300];
const clampN = (v, a, b) => Math.min(b, Math.max(a, v));

/**
 * Prueft/normalisiert ein Einstellungsobjekt; ungueltige oder unbekannte Felder entfallen.
 * @param {any} o @returns {Partial<typeof DEFAULTS>}
 */
export function sanitizeSettings(o) {
  const r = {}; if (!o || typeof o !== 'object') return r;
  if (Number.isFinite(+o.speed) && o.speed !== null && o.speed !== '') r.speed = Math.round(clampN(+o.speed, 50, 400));
  if (Number.isFinite(+o.resolution) && o.resolution !== null) r.resolution = Math.round(clampN(+o.resolution, 1, 4));
  if ([0, 1, 2].includes(o.aspect)) r.aspect = o.aspect;
  for (const k of ['muted', 'touch', 'haptics']) if (typeof o[k] === 'boolean') r[k] = o[k];
  if (typeof o.opacity === 'number' && Number.isFinite(o.opacity)) r.opacity = clampN(o.opacity, 0.1, 1);
  return r;
}
/**
 * Effektive Einstellungen = Standard < global < Spiel-Override (nur wenn perGame aktiv).
 * @param {object} globalObj gespeicherte globale Werte
 * @param {{perGame?:boolean, values?:object}} [gameMenu] Eintrag settings.menu aus library.getSettings
 */
export function mergeSettings(globalObj, gameMenu) {
  const g = gameMenu && gameMenu.perGame ? sanitizeSettings(gameMenu.values) : {};
  return { ...DEFAULTS, ...sanitizeSettings(globalObj), ...g };
}

const LS_KEY = 'ps2emu.menu.v1';
const lsGet = () => { try { return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {}; } catch { return {}; } };
const lsSet = (o) => { try { localStorage.setItem(LS_KEY, JSON.stringify(o)); } catch { /* voll/gesperrt */ } };

// ------------------------------------------------------------------ DOM-Helfer
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k === 'on') for (const [ev, fn] of Object.entries(v)) e.addEventListener(ev, fn);
    else if (k in e && k !== 'list' && k !== 'type' && k !== 'role') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat()) if (c !== undefined && c !== null && c !== false) e.append(c.nodeType ? c : document.createTextNode(c));
  return e;
}
const ICONS = {
  chevron: '<svg viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  back: '<svg viewBox="0 0 10 17" aria-hidden="true"><path d="M8.5 1.5L2 8.5l6.5 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V4h6v3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>',
};
const svg = (name) => { const s = h('span', { class: 'pm-ico', 'aria-hidden': 'true' }); s.innerHTML = ICONS[name]; return s; };
const FOCUSABLE = 'button:not([disabled]),input:not([disabled]),[href],[tabindex]:not([tabindex="-1"])';

function group(header, footer, rows) {
  return h('section', { class: 'pm-section' },
    header ? h('h3', { class: 'pm-sec-head', text: header }) : null,
    h('ul', { class: 'pm-group', role: 'list' }, rows.filter(Boolean)),
    footer ? h('p', { class: 'pm-sec-foot', text: footer }) : null);
}
function rowButton({ label, value, chevron, destructive, tint, icon, onClick, disabled }) {
  const b = h('button', {
    class: 'pm-row-btn' + (destructive ? ' pm-destructive' : '') + (tint ? ' pm-tint' : ''), type: 'button', disabled: !!disabled, on: { click: onClick },
  }, icon ? svg(icon) : null, h('span', { class: 'pm-row-label', text: label }),
  value !== undefined ? h('span', { class: 'pm-row-value', text: value }) : null, chevron ? svg('chevron') : null);
  const li = h('li', { class: 'pm-row' }, b); li.btn = b; return li;
}
function rowSwitch({ label, checked, onChange, disabled }) {
  let on = !!checked;
  const knob = h('span', { class: 'pm-switch', 'aria-hidden': 'true' }, h('span', { class: 'pm-knob' }));
  const b = h('button', { class: 'pm-row-btn', type: 'button', role: 'switch', 'aria-checked': String(on), disabled: !!disabled },
    h('span', { class: 'pm-row-label', text: label }), knob);
  const sync = () => { b.setAttribute('aria-checked', String(on)); };
  b.addEventListener('click', () => { on = !on; sync(); onChange(on); });
  const li = h('li', { class: 'pm-row' }, b);
  li.set = (v) => { on = !!v; sync(); }; li.btn = b;
  return li;
}
function segmented({ label, options, value, onChange }) {
  const btns = options.map((o) => h('button', { class: 'pm-seg-btn', type: 'button', role: 'radio', text: o.label, 'data-v': String(o.v) }));
  const wrap = h('div', { class: 'pm-seg', role: 'radiogroup', 'aria-label': label }, btns);
  const set = (v) => btns.forEach((b, i) => {
    const sel = String(options[i].v) === String(v);
    b.setAttribute('aria-checked', String(sel)); b.tabIndex = sel ? 0 : -1; b.classList.toggle('sel', sel);
  });
  btns.forEach((b, i) => {
    b.addEventListener('click', () => { set(options[i].v); onChange(options[i].v); });
    b.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault(); const n = btns[(i + d + btns.length) % btns.length]; n.focus(); n.click();
    });
  });
  set(value);
  const li = h('li', { class: 'pm-row pm-stack' }, h('span', { class: 'pm-row-label', text: label }), wrap);
  li.set = set; return li;
}
function rowSlider({ label, min, max, step, value, format, onInput, disabled }) {
  const val = h('span', { class: 'pm-row-value', text: format(value), 'aria-hidden': 'true' });
  const inp = h('input', { class: 'pm-range', type: 'range', min, max, step, value, 'aria-label': label, disabled: !!disabled });
  inp.style.setProperty('--pm-fill', ((value - min) / (max - min) * 100) + '%');
  inp.addEventListener('input', () => {
    const v = +inp.value; val.textContent = format(v); inp.style.setProperty('--pm-fill', ((v - min) / (max - min) * 100) + '%'); onInput(v);
  });
  const li = h('li', { class: 'pm-row pm-stack' }, h('div', { class: 'pm-row-head' }, h('span', { class: 'pm-row-label', text: label }), val), inp);
  li.input = inp;
  li.set = (v) => { inp.value = v; val.textContent = format(v); inp.style.setProperty('--pm-fill', ((v - min) / (max - min) * 100) + '%'); };
  return li;
}

function fmtTime(ts) {
  try { return new Intl.DateTimeFormat(curLang(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(ts)); } catch { return new Date(ts).toLocaleString(); }
}
const GP_NAMES = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', '↑', '↓', '←', '→', 'Home'];
const KEY_NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: '⏎', Backspace: '⌫', ShiftRight: '⇧ R', ShiftLeft: '⇧ L', Space: '␣', Escape: 'Esc', Tab: '⇥' };
const inputName = (device, key) => (device === 'gamepad' ? (GP_NAMES[+key] ?? 'Button ' + key) : (KEY_NAMES[key] ?? String(key).replace(/^(Key|Digit)/, '')));
const PAD_ACTIONS = ['Up', 'Down', 'Left', 'Right', 'Cross', 'Circle', 'Square', 'Triangle', 'L1', 'L2', 'L3', 'R1', 'R2', 'R3', 'Start', 'Select', 'Menu'];
const KEY_ACTIONS = [...PAD_ACTIONS, 'LUp', 'LDown', 'LLeft', 'LRight', 'RUp', 'RDown', 'RLeft', 'RRight'];

// ------------------------------------------------------------------ PauseMenu
/**
 * Pausenmenue. Ereignisse (EventTarget): 'resume', 'quit', 'setting' {key,value}, 'open'.
 * Einstellungen: global in localStorage, pro Spiel optional ueberschrieben (library.setSettings, Feld "menu").
 */
export class PauseMenu extends EventTarget {
  /**
   * @param {{root:HTMLElement, mod:object, states:object, library:object, input:object, i18n?:object}} o
   * root: Container, in den das Menue bei Bedarf gebaut wird (z. B. #menu-root)
   */
  constructor({ root, mod, states, library, input, i18n, onReport }) {
    super();
    Object.assign(this, { root, mod, states, library, input, onReport });
    if (i18n && typeof i18n.t === 'function') i18nMod = i18n;
    this.gameId = null; this.title = ''; this._open = false; this._stack = []; this._wasPaused = false;
    this._global = sanitizeSettings(lsGet());
    this._gameMenu = {}; this.cur = mergeSettings(this._global, null);
    this._wchain = Promise.resolve(); this._capturing = false;
    this._onKey = this._onKey.bind(this);
  }

  /** @returns {boolean} Menue sichtbar? */
  get isOpen() { return this._open; }
  /** Oeffnet oder schliesst (fuer die Menue-Taste des Controllers). @param {string} [gameId] */
  toggle(gameId) { return this._open ? this.close() : this.open(gameId || this.gameId); }

  _call(fn, ...a) { try { const f = this.mod && this.mod[fn]; if (typeof f === 'function') return f.apply(this.mod, a); } catch (e) { console.warn(fn, e); } return undefined; }
  _in(fn, ...a) { try { const f = this.input && this.input[fn]; if (typeof f === 'function') return f.apply(this.input, a); } catch (e) { console.warn(fn, e); } return undefined; }

  async _load(gameId) {
    this._global = sanitizeSettings(lsGet());
    let gs = {};
    try { if (gameId && this.library && this.library.getSettings) gs = (await this.library.getSettings(gameId)) || {}; } catch { gs = {}; }
    this._gameMenu = gs.menu && typeof gs.menu === 'object' ? { perGame: !!gs.menu.perGame, values: sanitizeSettings(gs.menu.values) } : { perGame: false, values: {} };
    this.cur = mergeSettings(this._global, this._gameMenu);
  }
  _apply(key, v) {
    switch (key) {
      case 'speed': this._call('setSpeed', v); break;
      case 'resolution': this._call('setResolutionFactor', v); break;
      case 'aspect': this._call('setAspectMode', v); break;
      case 'muted': this._call('setMuted', v); break;
      case 'touch': this._in('enableTouch', v); break;
      case 'opacity': this._in('setOpacity', v); break;
      case 'haptics': this._in('setHaptics', v); break;
      default:
    }
  }
  /**
   * Wendet die effektiven Einstellungen (global + Spiel-Override) auf Core und Eingabe an. Nach dem Spielstart aufrufen.
   * @param {string} [gameId]
   */
  async applySettings(gameId = this.gameId) {
    await this._load(gameId); if (gameId) this.gameId = gameId;
    for (const k of SETTING_KEYS) this._apply(k, this.cur[k]);
    return { ...this.cur };
  }
  _persist() {
    const id = this.gameId, gm = { perGame: !!this._gameMenu.perGame, values: { ...this._gameMenu.values } }, glob = { ...this._global };
    lsSet(glob);
    this._wchain = this._wchain.then(async () => {
      if (!id || !this.library || !this.library.setSettings) return;
      const gs = (await this.library.getSettings(id)) || {};
      gs.menu = gm; await this.library.setSettings(id, gs);
    }).catch((e) => console.warn('settings persist', e));
    return this._wchain;
  }
  _set(key, value) {
    value = sanitizeSettings({ [key]: value })[key]; if (value === undefined) return;
    this.cur[key] = value;
    if (this._gameMenu.perGame) this._gameMenu.values[key] = value; else this._global[key] = value;
    this._apply(key, value); this._persist();
    this.dispatchEvent(new CustomEvent('setting', { detail: { key, value } }));
  }
  _setPerGame(on) {
    this._gameMenu.perGame = !!on;
    if (on) this._gameMenu.values = { ...this.cur }; // aktuelle Werte einfrieren, nichts springt
    else this._gameMenu.values = {};
    this.cur = mergeSettings(this._global, this._gameMenu);
    for (const k of SETTING_KEYS) { this._apply(k, this.cur[k]); }
    this._persist(); this._refreshMain && this._refreshMain();
    this.dispatchEvent(new CustomEvent('setting', { detail: { key: 'perGame', value: !!on } }));
  }

  // ------------------------------------------------------------ Lebenszyklus
  /**
   * Oeffnet das Menue (pausiert den Core).
   * @param {string} [gameId] Spiel-ID aus der Library
   */
  async open(gameId) {
    if (this._open) return;
    this._open = true; this._closing = false;
    this.gameId = gameId ?? this.gameId;
    this._restoreFocus = document.activeElement;
    if (this.states && this.states.hold) { this.states.hold(); this._held = true; this._wasPaused = false; }
    else { this._wasPaused = !!this._call('isPaused'); if (!this._wasPaused) this._call('pause'); }
    this._in('setPaused', true);
    await this._load(this.gameId);
    this.title = this.gameId || '';
    try {
      if (this.gameId && this.library && this.library.list) {
        const e = (await this.library.list()).find((x) => x.id === this.gameId); if (e && e.title) this.title = e.title;
      }
    } catch { /* Titel optional */ }
    if (!this._open) return; // waehrend des Ladens geschlossen
    this._build();
    this._stack = []; this._push(this._mainPage(), false);
    document.addEventListener('keydown', this._onKey, true);
    requestAnimationFrame(() => { if (!this._ov) return; this._ov.classList.add('pm-in'); });
    setTimeout(() => { const f = this._ov && this._ov.querySelector('.pm-resume'); if (f) f.focus({ preventScroll: true }); }, 30);
    this.dispatchEvent(new CustomEvent('open'));
  }

  /**
   * Schliesst das Menue.
   * @param {{resume?:boolean}} [o] resume=false: Core pausiert lassen (z. B. beim Beenden)
   */
  close({ resume = true } = {}) {
    if (!this._open || this._closing) return;
    this._closing = true; this._open = false;
    document.removeEventListener('keydown', this._onKey, true);
    this._clearEditor();
    this._disposePage();
    const ov = this._ov;
    const done = () => { if (ov && ov.parentNode) ov.remove(); if (this._ov === ov) this._ov = null; this._closing = false; };
    if (ov) { ov.classList.remove('pm-in'); ov.classList.add('pm-out'); setTimeout(done, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 260); }
    else this._closing = false;
    this._in('setPaused', false);
    if (this._held) { this._held = false; if (resume) this.states.release(); }
    else if (resume && !this._wasPaused) this._call('resume');
    try { if (this._restoreFocus && this._restoreFocus.focus && document.contains(this._restoreFocus)) this._restoreFocus.focus({ preventScroll: true }); } catch { /* */ }
    if (resume) this.dispatchEvent(new CustomEvent('resume'));
  }

  // ------------------------------------------------------------ Geruest
  _build() {
    if (this._ov) this._ov.remove();
    const nav = {
      back: h('button', { class: 'pm-nav-btn pm-back', type: 'button', 'aria-label': t('menu.back'), on: { click: () => this._pop() } }, svg('back'), h('span', { text: t('menu.back') })),
      title: h('h2', { class: 'pm-nav-title', id: 'pm-nav-title' }),
      done: h('button', { class: 'pm-nav-btn pm-done', type: 'button', text: t('menu.done'), on: { click: () => this.close() } }),
    };
    this._nav = nav;
    this._content = h('div', { class: 'pm-scroll' });
    this._toastEl = h('div', { class: 'pm-toast', role: 'status', 'aria-live': 'polite' });
    this._grab = h('div', { class: 'pm-grab' }, h('div', { class: 'pm-handle', 'aria-hidden': 'true' }),
      h('header', { class: 'pm-nav' }, h('div', { class: 'pm-nav-l' }, nav.back), nav.title, h('div', { class: 'pm-nav-r' }, nav.done)));
    this._sheet = h('div', { class: 'pm-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pm-nav-title', tabindex: '-1' }, this._grab, this._content);
    this._ov = h('div', { class: 'pm-overlay' },
      h('div', { class: 'pm-backdrop', on: { click: () => this.close() } }), this._sheet, this._toastEl);
    this._dragInit();
    this.root.append(this._ov);
  }
  _dragInit() {
    const g = this._grab, s = this._sheet; let st = null;
    g.addEventListener('pointerdown', (e) => {
      if (e.target.closest('button')) return;
      st = { y: e.clientY, t: performance.now(), dy: 0, id: e.pointerId }; try { g.setPointerCapture(e.pointerId); } catch { /* */ }
      s.classList.add('pm-drag');
    });
    g.addEventListener('pointermove', (e) => {
      if (!st || e.pointerId !== st.id) return;
      st.dy = Math.max(0, e.clientY - st.y); s.style.transform = `translateY(${st.dy}px)`;
    });
    const end = (e) => {
      if (!st || e.pointerId !== st.id) return;
      const { dy, t: t0 } = st; st = null; s.classList.remove('pm-drag'); s.style.transform = '';
      const v = dy / Math.max(1, performance.now() - t0);
      if (e.type === 'pointerup' && (dy > 110 || (dy > 40 && v > 0.6))) this.close();
    };
    g.addEventListener('pointerup', end); g.addEventListener('pointercancel', end);
  }

  // ------------------------------------------------------------ Seitenstapel (Push-Navigation)
  _push(page, animate = true) {
    this._disposePage();
    this._stack.push(page); this._render(animate ? 'fwd' : null);
  }
  _pop() {
    if (this._stack.length < 2) return;
    this._disposePage(); this._stack.pop(); this._render('back');
    const p = this._stack[this._stack.length - 1]; if (p && p.refresh) p.refresh();
  }
  _disposePage() { const p = this._stack[this._stack.length - 1]; if (p && p.dispose) { try { p.dispose(); } catch { /* */ } } }
  _render(dir) {
    const p = this._stack[this._stack.length - 1], root = this._stack.length === 1;
    this._content.replaceChildren(p.el); this._content.scrollTop = 0;
    this._nav.title.textContent = p.title; this._nav.back.hidden = root;
    this._nav.title.classList.toggle('pm-hide', root);
    this._sheet.classList.toggle('pm-root', root);
    this._sheet.setAttribute('aria-label', p.title);
    p.el.classList.remove('pm-fwd', 'pm-back'); void p.el.offsetWidth;
    if (dir) p.el.classList.add(dir === 'fwd' ? 'pm-fwd' : 'pm-back');
    if (!root) setTimeout(() => { const f = this._content.querySelector(FOCUSABLE); if (f && this._open) f.focus({ preventScroll: true }); }, 30);
  }

  // ------------------------------------------------------------ Hauptseite
  _mainPage() {
    const c = this.cur, self = this;
    const el = h('div', { class: 'pm-page' }, h('h1', { class: 'pm-large', text: this.title || t('menu.title') }));
    const resume = rowButton({ label: t('menu.resume'), icon: 'play', tint: true, onClick: () => this.close() });
    resume.btn.classList.add('pm-resume');
    const speed = segmented({ label: t('menu.speed'), options: SPEEDS.map((v) => ({ v, label: fmtX(v / 100) })), value: SPEEDS.includes(c.speed) ? c.speed : '', onChange: (v) => this._set('speed', +v) });
    const res = segmented({ label: t('menu.resolution'), options: [1, 2, 3, 4].map((v) => ({ v, label: v + '×' })), value: c.resolution, onChange: (v) => this._set('resolution', +v) });
    const asp = segmented({ label: t('menu.aspect'), options: [{ v: 0, label: t('menu.aspect.fit') }, { v: 1, label: t('menu.aspect.fill') }, { v: 2, label: t('menu.aspect.stretch') }], value: c.aspect, onChange: (v) => this._set('aspect', +v) });
    const snd = rowSwitch({ label: t('menu.sound'), checked: !c.muted, onChange: (on) => this._set('muted', !on) });
    const touch = rowSwitch({ label: t('menu.touch'), checked: c.touch, onChange: (on) => { this._set('touch', on); op.input.disabled = !on; hap.btn.disabled = !on; edit.btn.disabled = !on; } });
    const op = rowSlider({ label: t('menu.opacity'), min: 10, max: 100, step: 5, value: Math.round(c.opacity * 100), format: (v) => v + ' %', disabled: !c.touch, onInput: (v) => this._set('opacity', v / 100) });
    const hap = rowSwitch({ label: t('menu.haptics'), checked: c.haptics, disabled: !c.touch, onChange: (on) => this._set('haptics', on) });
    const edit = rowButton({ label: t('menu.editLayout'), chevron: true, disabled: !c.touch, onClick: () => this._editLayout() });
    const pg = rowSwitch({ label: t('menu.perGame'), checked: !!this._gameMenu.perGame, disabled: !this.gameId, onChange: (on) => this._setPerGame(on) });
    el.append(
      group(null, null, [resume]),
      group(t('menu.sec.state'), null, [
        rowButton({ label: t('menu.save'), chevron: true, onClick: () => this._push(this._statesPage('save')) }),
        rowButton({ label: t('menu.load'), chevron: true, onClick: () => this._push(this._statesPage('load')) }),
        rowButton({ label: t('menu.reset'), destructive: true, onClick: () => this._reset() }),
      ]),
      group(t('menu.sec.game'), null, [speed, res, asp, snd]),
      group(t('menu.sec.controls'), null, [touch, op, hap, edit,
        rowButton({ label: t('menu.controller'), chevron: true, value: this._padSummary(), onClick: () => this._push(this._controllerPage()) })]),
      group(null, t('menu.perGame.foot'), [pg]),
      group(t('menu.sec.more'), null, [
        rowButton({ label: t('menu.screenshot'), onClick: () => this._screenshot() }),
        ...(this.onReport ? [rowButton({ label: t('menu.report'), onClick: () => this.onReport() })] : []),
        rowButton({ label: t('menu.quit'), destructive: true, onClick: () => this._quit() }),
      ]));
    this._refreshMain = () => {
      const k = this.cur;
      speed.set(SPEEDS.includes(k.speed) ? k.speed : ''); res.set(k.resolution); asp.set(k.aspect); snd.set(!k.muted); touch.set(k.touch);
      op.set(Math.round(k.opacity * 100)); hap.set(k.haptics); pg.set(!!self._gameMenu.perGame);
      op.input.disabled = !k.touch; hap.btn.disabled = !k.touch; edit.btn.disabled = !k.touch;
    };
    return { title: t('menu.title'), el, refresh: this._refreshMain };
  }
  _padSummary() { try { const n = (this.input.getConnectedPads() || []).length; return n ? String(n) : ''; } catch { return ''; } }

  // ------------------------------------------------------------ Bestaetigung (Action Sheet)
  /**
   * @param {{title:string, message?:string, confirm:string, destructive?:boolean}} o
   * @returns {Promise<boolean>}
   */
  _confirm({ title, message, confirm, destructive = true }) {
    return new Promise((resolve) => {
      const prev = document.activeElement;
      const fin = (v) => {
        if (!layer.parentNode) return; this._alert = null; layer.classList.remove('pm-in'); setTimeout(() => layer.remove(), 180);
        try { if (prev && prev.focus && document.contains(prev)) prev.focus({ preventScroll: true }); } catch { /* */ }
        resolve(v);
      };
      const ok = h('button', { class: 'pm-act' + (destructive ? ' pm-destructive' : ' pm-tint'), type: 'button', text: confirm, on: { click: () => fin(true) } });
      const cancel = h('button', { class: 'pm-act pm-cancel', type: 'button', text: t('menu.cancel'), on: { click: () => fin(false) } });
      const box = h('div', { class: 'pm-alert-box', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'pm-alert-card' }, h('h4', { class: 'pm-alert-title', text: title }), message ? h('p', { class: 'pm-alert-msg', text: message }) : null, ok),
        h('div', { class: 'pm-alert-card' }, cancel));
      const layer = h('div', { class: 'pm-alert' }, h('div', { class: 'pm-alert-dim', on: { click: () => fin(false) } }), box);
      layer.cancel = () => fin(false);
      this._ov.append(layer); this._alert = layer;
      requestAnimationFrame(() => layer.classList.add('pm-in'));
      setTimeout(() => cancel.focus({ preventScroll: true }), 30);
    });
  }

  async _reset() {
    if (!(await this._confirm({ title: t('menu.reset.title'), message: t('menu.reset.msg'), confirm: t('menu.reset') }))) return;
    this._call('reset'); this.close();
  }
  async _quit() {
    if (!(await this._confirm({ title: t('menu.quit.title'), message: t('menu.quit.msg'), confirm: t('menu.quit') }))) return;
    this.close({ resume: false }); this.dispatchEvent(new CustomEvent('quit'));
  }

  // ------------------------------------------------------------ Toast
  _toast(msg, bad) {
    const e = this._toastEl; if (!e) return;
    e.textContent = msg; e.classList.toggle('pm-bad', !!bad); e.classList.add('pm-show');
    clearTimeout(this._toastT); this._toastT = setTimeout(() => e.classList.remove('pm-show'), 2000);
  }

  // ------------------------------------------------------------ Zustaende
  _canvas() { return (this.input && this.input.canvas) || (this.states && this.states.canvas) || document.getElementById('outputCanvas'); }

  _statesPage(mode) {
    const id = this.gameId, saving = mode === 'save';
    const grid = h('ul', { class: 'pm-slots' });
    const hint = h('p', { class: 'pm-sec-foot', text: t(saving ? 'menu.states.hint.save' : 'menu.states.hint.load') });
    const el = h('div', { class: 'pm-page' }, hint, grid);
    let alive = true;
    const slotLabel = (s) => (s === AUTO ? t('menu.slot.auto') : t('menu.slot', { n: s }));

    const refresh = async () => {
      let list = []; try { list = await this.states.list(id); } catch { list = []; }
      if (!alive) return;
      const by = new Map(list.map((r) => [r.slot, r]));
      const slots = saving ? SLOTS : (by.has(AUTO) ? [AUTO, ...SLOTS] : SLOTS);
      grid.replaceChildren(...slots.map((s) => cell(s, by.get(s))));
      if (!saving && !list.length) hint.textContent = t('menu.states.none');
      else hint.textContent = t(saving ? 'menu.states.hint.save' : 'menu.states.hint.load');
    };
    const cell = (s, rec) => {
      const label = slotLabel(s), when = rec ? fmtTime(rec.time) : t('menu.slot.empty');
      const thumb = h('span', { class: 'pm-thumb' + (rec ? '' : ' pm-empty') }, rec && rec.thumbDataUrl ? h('img', { src: rec.thumbDataUrl, alt: '', draggable: false }) : null,
        rec && !rec.thumbDataUrl ? h('span', { class: 'pm-thumb-ph', text: '▶︎' }) : null);
      const b = h('button', {
        class: 'pm-slot', type: 'button', 'aria-label': `${label}, ${when}`, disabled: !saving && !rec,
        on: { click: () => (saving ? this._saveTo(s, !!rec, refresh) : this._loadFrom(s)) },
      }, thumb, h('span', { class: 'pm-slot-name', text: label }), h('span', { class: 'pm-slot-time', text: when }));
      const wrap = h('li', { class: 'pm-slot-wrap' }, b);
      if (rec) wrap.append(h('button', {
        class: 'pm-slot-del', type: 'button', 'aria-label': `${t('menu.delete')}: ${label}`, on: { click: async () => {
          if (!(await this._confirm({ title: t('menu.slot.delete'), message: t('menu.slot.delete.msg'), confirm: t('menu.delete') }))) return;
          try { await this.states.delete(id, s); this._toast(t('menu.toast.deleted')); } catch { /* */ }
          refresh();
        } },
      }, svg('trash')));
      return wrap;
    };
    grid.replaceChildren(...(saving ? SLOTS : SLOTS).map((s) => cell(s, null)));
    refresh();
    return { title: t(saving ? 'menu.states.save' : 'menu.states.load'), el, dispose: () => { alive = false; } };
  }

  async _saveTo(slot, occupied, refresh) {
    if (occupied && !(await this._confirm({
      title: t('menu.slot.overwrite', { n: slot }), message: t('menu.slot.overwrite.msg'), confirm: t('menu.save'), destructive: false,
    }))) return;
    let ok = false;
    try { ok = await this.states.saveSlot(this.gameId, slot, this._canvas()); } catch (e) { console.warn(e); }
    const mem = ok && this.states.lastDegraded;
    this._toast(t(!ok ? 'menu.toast.saveFail' : mem ? 'menu.toast.savedMem' : 'menu.toast.saved'), !ok || mem);
    if (this._open) refresh();
  }
  async _loadFrom(slot) {
    let ok = false;
    try { ok = await this.states.loadSlot(this.gameId, slot); } catch (e) { console.warn(e); }
    if (!ok) { this._toast(t('menu.toast.loadFail'), true); return; }
    this.close(); // Spiel laeuft an der geladenen Stelle weiter
  }

  // ------------------------------------------------------------ Screenshot
  async _screenshot() {
    try {
      const src = this._canvas(); if (!src || !src.width) throw new Error('no canvas');
      const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
      c.getContext('2d').drawImage(src, 0, 0);
      const blob = await new Promise((res) => c.toBlob(res, 'image/png'));
      if (!blob) throw new Error('toBlob');
      const base = (this.title || 'PS2').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'PS2';
      const name = `${base}-${new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19)}.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] }) && navigator.share) {
        try { await navigator.share({ files: [file], title: this.title || 'Screenshot' }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      const url = URL.createObjectURL(blob);
      const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      this._toast(t('menu.toast.shotSaved'));
    } catch (e) { console.warn('screenshot', e); this._toast(t('menu.toast.shotFail'), true); }
  }

  // ------------------------------------------------------------ Layout-Editor
  _editLayout() {
    const inp = this.input; if (!inp || !inp.enterLayoutEditor) return;
    this._ov.classList.add('pm-away');
    this._in('setPaused', false); // der Editor deaktiviert die Spieleingabe selbst
    this._editorExit = () => {
      this._clearEditor();
      if (!this._open) return;
      this._in('setPaused', true); this._ov.classList.remove('pm-away');
      const b = this._content.querySelector('.pm-row-btn:not([disabled])'); if (b) b.focus({ preventScroll: true });
    };
    inp.addEventListener('editorexit', this._editorExit, { once: true });
    inp.enterLayoutEditor();
  }
  _clearEditor() {
    if (this._editorExit && this.input && this.input.removeEventListener) this.input.removeEventListener('editorexit', this._editorExit);
    this._editorExit = null; if (this._ov) this._ov.classList.remove('pm-away');
  }

  // ------------------------------------------------------------ Controller
  _controllerPage() {
    const inp = this.input; let device = 'gamepad';
    const el = h('div', { class: 'pm-page' }, h('h1', { class: 'pm-large pm-large-sub', text: t('menu.ctl.title') }));
    const padsBox = h('div'); const mapBox = h('div');
    const renderPads = () => {
      let pads = []; try { pads = inp.getConnectedPads() || []; } catch { /* */ }
      padsBox.replaceChildren(pads.length
        ? group(t('menu.ctl.connected'), null, pads.map((n) => h('li', { class: 'pm-row' }, h('span', { class: 'pm-row-label pm-wrap', text: n }))))
        : group(null, t('menu.ctl.none.foot'), [h('li', { class: 'pm-row' }, h('span', { class: 'pm-row-label pm-dim', text: t('menu.ctl.none') }))]));
    };
    const dz = rowSlider({
      label: t('menu.ctl.deadzone'), min: 0, max: 50, step: 1, value: Math.round(((inp.getBindings && inp.getBindings().deadzone) ?? 0.15) * 100),
      format: (v) => v + ' %', onInput: (v) => this._in('setDeadzone', v / 100),
    });
    const seg = segmented({
      label: t('menu.ctl.remap'), options: [{ v: 'gamepad', label: t('menu.ctl.device.pad') }, { v: 'keyboard', label: t('menu.ctl.device.kbd') }], value: device,
      onChange: (v) => { device = v; renderMap(); },
    });
    const renderMap = () => {
      const b = inp.getBindings ? inp.getBindings() : { gamepad: {}, keyboard: {} };
      const map = b[device] || {};
      const rows = (device === 'gamepad' ? PAD_ACTIONS : KEY_ACTIONS).map((a) => {
        const keys = Object.entries(map).filter(([, v]) => v === a).map(([k]) => inputName(device, k));
        const r = rowButton({ label: t('menu.act.' + a), value: keys.length ? keys.join(', ') : t('menu.ctl.unbound'), onClick: () => remap(a, r) });
        return r;
      });
      mapBox.replaceChildren(
        group(null, t('menu.ctl.remap.foot'), [seg]),
        group(null, null, rows),
        group(null, null, [rowButton({ label: t('menu.ctl.reset'), destructive: true, onClick: () => { this._in('resetBindings'); dz.set(Math.round(inp.getBindings().deadzone * 100)); renderMap(); } })]));
    };
    const remap = async (action, row) => {
      const val = row.querySelector('.pm-row-value'); if (val) { val.textContent = t('menu.ctl.press'); val.classList.add('pm-listening'); }
      this._capturing = true;
      let res = null; try { res = await inp.captureNext(device, 8000); } catch { res = null; }
      this._capturing = false;
      if (res !== null && res !== undefined && this._open) {
        try {
          const cur = inp.getBindings()[device];
          for (const [k, v] of Object.entries(cur)) if (v === action) inp.setBinding(device, device === 'gamepad' ? +k : k, null);
          inp.setBinding(device, res, action);
        } catch (e) { console.warn('remap', e); }
      }
      if (this._open && alive) renderMap();
    };
    let alive = true;
    const onPad = () => renderPads();
    if (inp.addEventListener) inp.addEventListener('padchange', onPad);
    renderPads(); renderMap();
    el.append(padsBox, group(null, null, [dz]), mapBox);
    return {
      title: t('menu.ctl.title'), el,
      dispose: () => { alive = false; if (inp.removeEventListener) inp.removeEventListener('padchange', onPad); },
      refresh: () => { if (this._refreshMain) this._refreshMain(); },
    };
  }

  // ------------------------------------------------------------ Tastatur: Esc, Fokusfalle
  _onKey(e) {
    if (!this._open) return;
    if (document.querySelector('.rp-back')) return; // Berichtsblatt liegt oben und verwaltet Fokus/Esc selbst
    if (e.key === 'Escape') {
      if (this._capturing) return; // Esc bricht nur die Tasten-Belegung ab
      e.preventDefault(); e.stopPropagation();
      if (this._alert) this._alert.cancel(); else if (this._stack.length > 1) this._pop(); else this.close();
      return;
    }
    if (e.key !== 'Tab') return;
    const scope = this._alert || this._sheet;
    const f = [...scope.querySelectorAll(FOCUSABLE)].filter((x) => x.offsetParent !== null || x === document.activeElement);
    if (!f.length) { e.preventDefault(); return; }
    const first = f[0], last = f[f.length - 1], a = document.activeElement;
    if (!scope.contains(a)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
  }
}
