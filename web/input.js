// Eingabe: Bildschirm-Controller (datengetriebenes Layout + Editor), Gamepad-API, Hardware-Tastatur.
// Reines ES-Modul. Alle digitalen Tasten gehen ueber mod.setButton(name, down), Sticks ueber
// mod.setAnalog(stick, x, y) (stick 0=links, 1=rechts; x/y in -1..1, y positiv = nach unten wie in der Gamepad-API).
// Layout-Einheiten: x/y = Mittelpunkt als Bruchteil (0..1) der Safe-Area, s = Groessenfaktor (1 = Standard).

// ---- i18n (optional: faellt auf eingebaute deutsche Texte zurueck, falls i18n.js fehlt) ----
const DE = {
  'input.edit.title': 'Steuerung anpassen',
  'input.edit.hint': 'Ziehen zum Verschieben, zwei Finger zum Skalieren.',
  'input.edit.size': 'Größe',
  'input.edit.none': 'Element auswählen',
  'input.edit.hide': 'Ausblenden',
  'input.edit.show': 'Einblenden',
  'input.edit.reset': 'Zurücksetzen',
  'input.edit.done': 'Fertig',
  'input.ctl.dpad': 'Steuerkreuz', 'input.ctl.stickL': 'Linker Stick', 'input.ctl.stickR': 'Rechter Stick',
  'input.ctl.tri': 'Dreieck', 'input.ctl.sq': 'Quadrat', 'input.ctl.cir': 'Kreis', 'input.ctl.crs': 'Kreuz',
  'input.ctl.l1': 'L1', 'input.ctl.l2': 'L2', 'input.ctl.r1': 'R1', 'input.ctl.r2': 'R2',
  'input.ctl.l3': 'L3', 'input.ctl.r3': 'R3', 'input.ctl.start': 'Start', 'input.ctl.select': 'Select', 'input.ctl.menu': 'Menü',
  'input.act.Menu': 'Menü',
};
const EN = {
  'input.edit.title': 'Customize controls',
  'input.edit.hint': 'Drag to move, use two fingers to resize.',
  'input.edit.size': 'Size',
  'input.edit.none': 'Select a control',
  'input.edit.hide': 'Hide',
  'input.edit.show': 'Show',
  'input.edit.reset': 'Reset',
  'input.edit.done': 'Done',
  'input.ctl.dpad': 'D-pad', 'input.ctl.stickL': 'Left stick', 'input.ctl.stickR': 'Right stick',
  'input.ctl.tri': 'Triangle', 'input.ctl.sq': 'Square', 'input.ctl.cir': 'Circle', 'input.ctl.crs': 'Cross',
  'input.ctl.l1': 'L1', 'input.ctl.l2': 'L2', 'input.ctl.r1': 'R1', 'input.ctl.r2': 'R2',
  'input.ctl.l3': 'L3', 'input.ctl.r3': 'R3', 'input.ctl.start': 'Start', 'input.ctl.select': 'Select', 'input.ctl.menu': 'Menu',
  'input.act.Menu': 'Menu',
};
let t = (key) => DE[key] ?? key;
try {
  const m = await import('./i18n.js');
  if (typeof m.register === 'function') m.register(DE, EN);
  if (typeof m.t === 'function') t = (k, v) => m.t(k, v);
} catch { /* i18n.js nicht vorhanden: Fallback */ }

// ---------------------------------------------------------------- reine Logik

/** Aktionen, auf die Eingaben gemappt werden koennen. */
export const BUTTONS = ['Up', 'Down', 'Left', 'Right', 'Cross', 'Circle', 'Square', 'Triangle', 'L1', 'L2', 'L3', 'R1', 'R2', 'R3', 'Start', 'Select'];
export const STICK_ACTIONS = ['LUp', 'LDown', 'LLeft', 'LRight', 'RUp', 'RDown', 'RLeft', 'RRight'];
export const ACTIONS = [...BUTTONS, ...STICK_ACTIONS, 'Menu'];

/**
 * Radiale Totzone mit Reskalierung (Betrag 0 ab dz, 1 bei 1). Gibt [x, y] mit |v| <= 1 zurueck.
 * @param {number} x @param {number} y @param {number} dz 0..0.9
 */
export function radialDeadzone(x, y, dz) {
  const m = Math.hypot(x, y);
  dz = Math.min(Math.max(dz || 0, 0), 0.95);
  if (m <= dz || m === 0) return [0, 0];
  const k = (Math.min(m, 1) - dz) / (1 - dz) / m;
  return [x * k, y * k];
}

/** Standard-Bindings. Gamepad-Schluessel = Button-Index (Standard-Mapping), Tastatur = KeyboardEvent.code. */
export const DEFAULT_BINDINGS = {
  gamepad: {
    0: 'Cross', 1: 'Circle', 2: 'Square', 3: 'Triangle', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2',
    8: 'Select', 9: 'Start', 10: 'L3', 11: 'R3', 12: 'Up', 13: 'Down', 14: 'Left', 15: 'Right', 16: 'Menu',
  },
  keyboard: {
    ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right',
    KeyZ: 'Cross', KeyX: 'Circle', KeyA: 'Square', KeyS: 'Triangle',
    KeyQ: 'L1', Digit1: 'L2', KeyE: 'R1', Digit3: 'R2', KeyC: 'L3', KeyV: 'R3',
    Enter: 'Start', Backspace: 'Select', ShiftRight: 'Select', Escape: 'Menu',
    KeyT: 'LUp', KeyG: 'LDown', KeyF: 'LLeft', KeyH: 'LRight',
    KeyI: 'RUp', KeyK: 'RDown', KeyJ: 'RLeft', KeyL: 'RRight',
  },
  deadzone: 0.15,
};

/** Sanitisiert ein (evtl. gespeichertes) Bindings-Objekt, fehlende Teile = Standard. */
export function normalizeBindings(raw) {
  const out = { gamepad: {}, keyboard: {}, deadzone: DEFAULT_BINDINGS.deadzone };
  const src = raw && typeof raw === 'object' ? raw : {};
  const pick = (dev, keyFn) => {
    const s = src[dev] && typeof src[dev] === 'object' ? src[dev] : DEFAULT_BINDINGS[dev];
    for (const [k, v] of Object.entries(s)) {
      const kk = keyFn(k);
      if (kk !== null && ACTIONS.includes(v)) out[dev][kk] = v;
    }
  };
  pick('gamepad', (k) => (Number.isInteger(+k) && +k >= 0 && +k < 64 ? +k : null));
  pick('keyboard', (k) => (typeof k === 'string' && k ? k : null));
  if (typeof src.deadzone === 'number' && isFinite(src.deadzone)) out.deadzone = Math.min(Math.max(src.deadzone, 0), 0.9);
  return out;
}

/**
 * Wertet einen Gamepad-Snapshot aus.
 * @param {{buttons:{pressed?:boolean,value?:number}[], axes:number[]}} gp
 * @param {{gamepad:Object<number,string>, deadzone:number}} b
 * @returns {{actions:Set<string>, left:number[], right:number[]}}
 */
export function resolveGamepad(gp, b) {
  const actions = new Set();
  const btns = gp.buttons || [];
  for (const [idx, act] of Object.entries(b.gamepad)) {
    const bt = btns[+idx];
    if (bt && (bt.pressed || bt.value > 0.5)) actions.add(act);
  }
  const ax = gp.axes || [];
  const left = radialDeadzone(ax[0] || 0, ax[1] || 0, b.deadzone);
  const right = radialDeadzone(ax[2] || 0, ax[3] || 0, b.deadzone);
  return { actions, left, right };
}

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const SCALE_MIN = 0.5, SCALE_MAX = 1.8;

/** Steuerelement-Definitionen (Reihenfolge = DOM-Reihenfolge). */
export const CONTROLS = [
  { id: 'dpad', type: 'dpad' },
  { id: 'stickL', type: 'stick', stick: 0 },
  { id: 'stickR', type: 'stick', stick: 1 },
  { id: 'tri', type: 'btn', name: 'Triangle', cls: 'face tri' },
  { id: 'sq', type: 'btn', name: 'Square', cls: 'face sq' },
  { id: 'cir', type: 'btn', name: 'Circle', cls: 'face cir' },
  { id: 'crs', type: 'btn', name: 'Cross', cls: 'face crs' },
  { id: 'l2', type: 'btn', name: 'L2', cls: 'pill' },
  { id: 'l1', type: 'btn', name: 'L1', cls: 'pill' },
  { id: 'r2', type: 'btn', name: 'R2', cls: 'pill' },
  { id: 'r1', type: 'btn', name: 'R1', cls: 'pill' },
  { id: 'l3', type: 'btn', name: 'L3', cls: 'pill small' },
  { id: 'r3', type: 'btn', name: 'R3', cls: 'pill small' },
  { id: 'select', type: 'btn', name: 'Select', cls: 'pill small' },
  { id: 'start', type: 'btn', name: 'Start', cls: 'pill small' },
  { id: 'menu', type: 'menu', cls: 'menu' },
];

/** Standardlayouts je Ausrichtung: id -> {x, y, s, hidden?}. */
export const DEFAULT_LAYOUT = {
  landscape: {
    dpad: { x: 0.115, y: 0.44, s: 1 }, stickL: { x: 0.27, y: 0.8, s: 1 }, stickR: { x: 0.73, y: 0.8, s: 1 },
    tri: { x: 0.885, y: 0.34, s: 1 }, sq: { x: 0.825, y: 0.52, s: 1 }, cir: { x: 0.945, y: 0.52, s: 1 }, crs: { x: 0.885, y: 0.7, s: 1 },
    l2: { x: 0.07, y: 0.07, s: 1 }, l1: { x: 0.07, y: 0.19, s: 1 }, r2: { x: 0.93, y: 0.07, s: 1 }, r1: { x: 0.93, y: 0.19, s: 1 },
    l3: { x: 0.06, y: 0.82, s: 1, hidden: true }, r3: { x: 0.94, y: 0.9, s: 1, hidden: true },
    select: { x: 0.4, y: 0.92, s: 1 }, start: { x: 0.6, y: 0.92, s: 1 }, menu: { x: 0.5, y: 0.8, s: 1 },
  },
  portrait: {
    dpad: { x: 0.24, y: 0.7, s: 1 }, stickL: { x: 0.27, y: 0.89, s: 1 }, stickR: { x: 0.73, y: 0.89, s: 1 },
    tri: { x: 0.78, y: 0.635, s: 1 }, sq: { x: 0.66, y: 0.7, s: 1 }, cir: { x: 0.9, y: 0.7, s: 1 }, crs: { x: 0.78, y: 0.765, s: 1 },
    l2: { x: 0.12, y: 0.47, s: 1 }, l1: { x: 0.12, y: 0.54, s: 1 }, r2: { x: 0.88, y: 0.47, s: 1 }, r1: { x: 0.88, y: 0.54, s: 1 },
    l3: { x: 0.1, y: 0.97, s: 1, hidden: true }, r3: { x: 0.9, y: 0.97, s: 1, hidden: true },
    select: { x: 0.32, y: 0.54, s: 1 }, start: { x: 0.68, y: 0.54, s: 1 }, menu: { x: 0.5, y: 0.54, s: 1 },
  },
};

/**
 * Sanitisiert ein Layout einer Ausrichtung (fehlende/ungueltige Werte = Standard).
 * @param {object} raw @param {'landscape'|'portrait'} orientation
 * @returns {Object<string,{x:number,y:number,s:number,hidden:boolean}>}
 */
export function normalizeLayout(raw, orientation = 'landscape') {
  const def = DEFAULT_LAYOUT[orientation] || DEFAULT_LAYOUT.landscape;
  const src = raw && typeof raw === 'object' ? raw : {};
  const out = {};
  for (const c of CONTROLS) {
    const d = def[c.id], r = src[c.id] && typeof src[c.id] === 'object' ? src[c.id] : {};
    const num = (v, fb) => (typeof v === 'number' && isFinite(v) ? v : fb);
    out[c.id] = {
      x: clamp(num(r.x, d.x), 0, 1), y: clamp(num(r.y, d.y), 0, 1),
      s: clamp(num(r.s, d.s), SCALE_MIN, SCALE_MAX), hidden: typeof r.hidden === 'boolean' ? r.hidden : !!d.hidden,
    };
  }
  return out;
}

/** Layout -> JSON-String (nur gueltige Felder) und zurueck. */
export const serializeLayout = (layout) => JSON.stringify({
  landscape: normalizeLayout(layout && layout.landscape, 'landscape'),
  portrait: normalizeLayout(layout && layout.portrait, 'portrait'),
});
export function parseLayout(str) {
  let o = null;
  try { o = JSON.parse(str); } catch { /* ignore */ }
  return { landscape: normalizeLayout(o && o.landscape, 'landscape'), portrait: normalizeLayout(o && o.portrait, 'portrait') };
}

// ---------------------------------------------------------------- Helfer

const LS_LAYOUT = 'ps2.input.layout';
const LS_SETTINGS = 'ps2.input.settings';
const LS_BINDINGS = 'ps2.input.bindings';
const lsGet = (k) => { try { return localStorage.getItem(k); } catch { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICONS = {
  tri: '<path d="M12 5 20 19H4z"/>', sq: '<rect x="5" y="5" width="14" height="14"/>',
  cir: '<circle cx="12" cy="12" r="7"/>', crs: '<path d="m6 6 12 12M18 6 6 18"/>',
};
const PILL_LABEL = { l1: 'L1', l2: 'L2', r1: 'R1', r2: 'R2', l3: 'L3', r3: 'R3', select: 'Select', start: 'Start' };
const isTextTarget = (el) => !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable);

function mkSvg(inner) {
  const s = document.createElementNS(SVG_NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); s.innerHTML = inner;
  return s;
}

/**
 * Eingabeverwaltung. Events (EventTarget): 'padchange' {detail:{pads}}, 'layoutchange', 'editorexit'.
 */
export class InputManager extends EventTarget {
  /**
   * @param {{mod:object, canvas:HTMLElement, root:HTMLElement, onMenu:()=>void}} o
   */
  constructor({ mod, canvas, root, onMenu }) {
    super();
    this.mod = mod; this.canvas = canvas; this.root = root; this.onMenu = onMenu || (() => {});
    const st = (() => { try { return JSON.parse(lsGet(LS_SETTINGS) || '{}') || {}; } catch { return {}; } })();
    this.settings = {
      touch: st.touch !== false, opacity: typeof st.opacity === 'number' ? clamp(st.opacity, 0.1, 1) : 0.85, haptics: st.haptics !== false,
    };
    this.layout = parseLayout(lsGet(LS_LAYOUT));
    let bj = null; try { bj = JSON.parse(lsGet(LS_BINDINGS) || 'null'); } catch { /* ignore */ }
    this.bindings = normalizeBindings(bj);

    this._src = new Map();        // Aktion(Button) -> Set(Quelle)
    this._ana = [new Map(), new Map()]; // Stick -> Map(Quelle -> [x,y])
    this._anaSent = [[0, 0], [0, 0]];
    this._els = new Map();        // control id -> Element
    this._lit = new Map();        // Button-Name -> [Elemente]
    this._pads = [];              // zuletzt gemeldete Pad-IDs
    this._padPrev = new Map();    // pad index -> Set(Aktionen) letzter Frame
    this._comboT = new Map();
    this._editing = false; this._paused = false; this._capture = null; this._sel = null;
    this._orient = 'landscape';
    this._destroyed = false;

    this._build();
    this._bindGlobal();
    this.enableTouch(this.settings.touch); this.setOpacity(this.settings.opacity);
    this._relayout();
    this._raf = requestAnimationFrame(this._poll);
  }

  // ------------------------------------------------------------ Einstellungen
  _saveSettings() { lsSet(LS_SETTINGS, JSON.stringify(this.settings)); }
  /** Bildschirm-Controller ein/aus. @param {boolean} on */
  enableTouch(on) {
    this.settings.touch = !!on; this._saveSettings();
    this.root.dataset.touch = this.settings.touch || this._editing ? 'on' : 'off';
    if (!on) this._releasePrefix('touch');
  }
  /** Deckkraft der Controls. @param {number} v 0..1 */
  setOpacity(v) {
    this.settings.opacity = clamp(+v || 0, 0.1, 1); this._saveSettings();
    this.root.style.setProperty('--pad-opacity', String(this.settings.opacity));
  }
  /** Haptik ein/aus (navigator.vibrate, sonst iOS-Switch-Trick, sonst nichts). @param {boolean} on */
  setHaptics(on) { this.settings.haptics = !!on; this._saveSettings(); }
  /** Pausiert die Eingabe (z. B. waehrend das Menue offen ist): alle Tasten werden losgelassen. @param {boolean} p */
  setPaused(p) { this._paused = !!p; if (p) this._releaseAll(); }
  /** @returns {{touch:boolean,opacity:number,haptics:boolean}} */
  getSettings() { return { ...this.settings }; }

  // ------------------------------------------------------------ Layout
  /** @returns {{landscape:object, portrait:object}} Tiefe Kopie des Layouts. */
  getLayout() { return JSON.parse(serializeLayout(this.layout)); }
  /** Setzt (Teil-)Layout {landscape?, portrait?}; fehlende Werte = Standard. @param {object} obj */
  setLayout(obj) {
    this.layout = { landscape: normalizeLayout(obj && obj.landscape, 'landscape'), portrait: normalizeLayout(obj && obj.portrait, 'portrait') };
    this._saveLayout(); this._applyLayout();
  }
  _saveLayout() { lsSet(LS_LAYOUT, serializeLayout(this.layout)); this.dispatchEvent(new Event('layoutchange')); }
  _applyLayout() {
    const lay = this.layout[this._orient];
    for (const [id, el] of this._els) {
      const l = lay[id];
      el.style.setProperty('--x', String(l.x)); el.style.setProperty('--y', String(l.y)); el.style.setProperty('--s', String(l.s));
      el.hidden = l.hidden && !this._editing;
      el.classList.toggle('ghost', l.hidden && this._editing);
    }
    this.root.dataset.orient = this._orient;
    this._syncBar();
  }
  _relayout() {
    const r = this.root.getBoundingClientRect();
    const w = r.width || innerWidth, h = r.height || innerHeight;
    this._orient = w >= h ? 'landscape' : 'portrait';
    this._applyLayout();
  }
  _safeRect() { return this._probe.getBoundingClientRect(); }

  // ------------------------------------------------------------ DOM
  _build() {
    const root = this.root;
    root.classList.add('ps2-pad');
    root.replaceChildren();
    this._probe = document.createElement('div'); this._probe.className = 'pad-safe'; this._probe.setAttribute('aria-hidden', 'true');
    root.append(this._probe);
    for (const c of CONTROLS) {
      const el = document.createElement(c.type === 'dpad' || c.type === 'stick' ? 'div' : 'button');
      if (el.tagName === 'BUTTON') el.type = 'button';
      el.className = `ctl ${c.type} ${c.cls || ''}`.trim();
      el.dataset.ctl = c.id; el.setAttribute('aria-label', t('input.ctl.' + c.id));
      if (c.type === 'dpad') {
        for (const d of ['Up', 'Down', 'Left', 'Right']) {
          const a = document.createElement('span'); a.className = 'arm ' + d.toLowerCase(); a.dataset.dir = d;
          a.append(mkSvg('<path d="M7 15l5-6 5 6"/>')); el.append(a);
        }
        this._lit.set('Up', [el.children[0]]); this._lit.set('Down', [el.children[1]]);
        this._lit.set('Left', [el.children[2]]); this._lit.set('Right', [el.children[3]]);
        this._wireDpad(c, el);
      } else if (c.type === 'stick') {
        const k = document.createElement('i'); el.append(k); this._wireStick(c, el, k);
      } else if (c.type === 'menu') {
        el.append(mkSvg('<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>'));
        this._wireMenu(c, el);
      } else {
        if (ICONS[c.id]) el.append(mkSvg(ICONS[c.id])); else el.textContent = PILL_LABEL[c.id];
        (this._lit.get(c.name) || this._lit.set(c.name, []).get(c.name)).push(el);
        this._wireButton(c, el);
      }
      this._els.set(c.id, el); root.append(el);
    }
    // Editor-Leiste
    const bar = document.createElement('div'); bar.className = 'pad-editbar'; bar.setAttribute('role', 'toolbar'); bar.hidden = true;
    bar.setAttribute('aria-label', t('input.edit.title'));
    bar.innerHTML = '<div class="eb-title"></div><div class="eb-hint"></div><div class="eb-row"><span class="eb-sel"></span>' +
      '<label class="eb-size"><span class="eb-sizel"></span><input type="range" min="' + SCALE_MIN + '" max="' + SCALE_MAX + '" step="0.05"></label></div>' +
      '<div class="eb-row eb-actions"><button type="button" class="eb-hide"></button><button type="button" class="eb-reset"></button><button type="button" class="eb-done"></button></div>';
    bar.querySelector('.eb-title').textContent = t('input.edit.title');
    bar.querySelector('.eb-hint').textContent = t('input.edit.hint');
    bar.querySelector('.eb-sizel').textContent = t('input.edit.size');
    bar.querySelector('.eb-reset').textContent = t('input.edit.reset');
    bar.querySelector('.eb-done').textContent = t('input.edit.done');
    this._bar = bar; root.append(bar);
    const range = bar.querySelector('input');
    range.addEventListener('input', () => { if (this._sel) { this.layout[this._orient][this._sel].s = clamp(+range.value, SCALE_MIN, SCALE_MAX); this._applyLayout(); } });
    range.addEventListener('change', () => this._saveLayout());
    bar.querySelector('.eb-hide').addEventListener('click', () => {
      if (!this._sel) return; const l = this.layout[this._orient][this._sel]; l.hidden = !l.hidden; this._saveLayout(); this._applyLayout();
    });
    bar.querySelector('.eb-reset').addEventListener('click', () => {
      this.layout[this._orient] = normalizeLayout(null, this._orient); this._saveLayout(); this._applyLayout();
    });
    bar.querySelector('.eb-done').addEventListener('click', () => this.exitLayoutEditor());
    bar.addEventListener('pointerdown', (e) => e.stopPropagation());
    root.addEventListener('pointerdown', (e) => { if (this._editing && e.target === root) this._select(null); });
    // iOS-Haptik ueber <input switch>
    try {
      if (!navigator.vibrate && typeof CSS !== 'undefined' && CSS.supports && CSS.supports('-webkit-appearance', 'switch')) {
        const lab = document.createElement('label'); lab.className = 'pad-haptic'; lab.setAttribute('aria-hidden', 'true');
        const inp = document.createElement('input'); inp.type = 'checkbox'; inp.setAttribute('switch', ''); inp.tabIndex = -1;
        lab.append(inp); root.append(lab); this._sw = lab;
      }
    } catch { /* ignore */ }
  }

  _haptic() {
    if (!this.settings.haptics) return;
    try { if (navigator.vibrate) { navigator.vibrate(8); return; } } catch { /* ignore */ }
    try { if (this._sw) this._sw.click(); } catch { /* ignore */ }
  }

  _canTouch() { return !this._editing && !this._paused && this.settings.touch; }
  _cap(el, id) { try { el.setPointerCapture(id); } catch { /* ignore */ } }

  _wireButton(c, el) {
    const ptrs = new Set();
    const src = 'touch:' + c.id;
    el.addEventListener('pointerdown', (e) => {
      if (this._editing) return this._editDown(c, el, e);
      if (!this._canTouch()) return;
      e.preventDefault(); this._cap(el, e.pointerId);
      if (!ptrs.size) { this._press(c.name, src, true); this._haptic(); }
      ptrs.add(e.pointerId);
    });
    const up = (e) => {
      if (!ptrs.delete(e.pointerId)) return;
      if (!ptrs.size) this._press(c.name, src, false);
    };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
  }

  _wireMenu(c, el) {
    el.addEventListener('pointerdown', (e) => {
      if (this._editing) return this._editDown(c, el, e);
      if (!this._canTouch()) return;
      e.preventDefault(); this._haptic(); el.classList.add('on');
      setTimeout(() => el.classList.remove('on'), 150);
      try { this.onMenu(); } catch { /* ignore */ }
    });
  }

  _wireStick(c, el, knob) {
    let pid = null; const src = 'touch:' + c.id;
    const move = (e) => {
      const r = el.getBoundingClientRect(), R = r.width / 2;
      const dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
      const len = Math.hypot(dx, dy) || 1;
      const full = R * 0.72;                       // volle Auslenkung bei 72 % des Radius
      const [ax, ay] = radialDeadzone(dx / full, dy / full, 0.08);
      const travel = Math.min(len, R * 0.58);
      knob.style.transform = `translate(${dx / len * travel}px,${dy / len * travel}px)`;
      this._analog(c.stick, src, ax, ay);
    };
    const end = (e) => {
      if (e.pointerId !== pid) return;
      pid = null; knob.style.transform = ''; el.classList.remove('on'); this._analog(c.stick, src, 0, 0);
    };
    el.addEventListener('pointerdown', (e) => {
      if (this._editing) return this._editDown(c, el, e);
      if (!this._canTouch() || pid !== null) return;
      pid = e.pointerId; e.preventDefault(); this._cap(el, pid); el.classList.add('on'); this._haptic(); move(e);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === pid) move(e); });
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  }

  _wireDpad(c, el) {
    let pid = null; const src = 'touch:dpad'; let cur = new Set();
    const set = (dirs) => {
      let changed = false;
      for (const d of cur) if (!dirs.has(d)) { this._press(d, src, false); changed = true; }
      for (const d of dirs) if (!cur.has(d)) { this._press(d, src, true); changed = true; }
      if (changed && dirs.size) this._haptic();
      cur = dirs;
    };
    const move = (e) => {
      const r = el.getBoundingClientRect(), R = r.width / 2;
      const nx = (e.clientX - (r.left + R)) / R, ny = (e.clientY - (r.top + R)) / R, th = 0.3;
      const d = new Set();
      if (nx > th) d.add('Right'); if (nx < -th) d.add('Left'); if (ny > th) d.add('Down'); if (ny < -th) d.add('Up');
      set(d);
    };
    const end = (e) => { if (e.pointerId !== pid) return; pid = null; set(new Set()); };
    el.addEventListener('pointerdown', (e) => {
      if (this._editing) return this._editDown(c, el, e);
      if (!this._canTouch() || pid !== null) return;
      pid = e.pointerId; e.preventDefault(); this._cap(el, pid); move(e);
    });
    el.addEventListener('pointermove', (e) => { if (e.pointerId === pid) move(e); });
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end); el.addEventListener('lostpointercapture', end);
  }

  // ------------------------------------------------------------ Zustandsaggregation (Touch/Pad/Tastatur)
  _call(fn, ...a) { try { if (this.mod && typeof this.mod[fn] === 'function') this.mod[fn](...a); } catch (e) { console.warn('input:', fn, e); } }

  _press(name, src, down) {
    let set = this._src.get(name);
    if (!set) this._src.set(name, set = new Set());
    const was = set.size > 0;
    if (down) set.add(src); else set.delete(src);
    const now = set.size > 0;
    if (was === now) return;
    this._call('setButton', name, now);
    const els = this._lit.get(name);
    if (els) for (const e of els) e.classList.toggle('on', now);
  }

  _analog(stick, src, x, y) {
    const m = this._ana[stick];
    if (x === 0 && y === 0) m.delete(src); else m.set(src, [x, y]);
    let bx = 0, by = 0, bm = 0;
    for (const [vx, vy] of m.values()) { const mm = Math.hypot(vx, vy); if (mm > bm) { bm = mm; bx = vx; by = vy; } }
    const s = this._anaSent[stick];
    if (Math.abs(s[0] - bx) < 1e-3 && Math.abs(s[1] - by) < 1e-3) return;
    this._anaSent[stick] = [bx, by];
    this._call('setAnalog', stick, bx, by);
  }

  _releasePrefix(prefix) {
    for (const [name, set] of this._src) for (const s of [...set]) if (s.startsWith(prefix)) this._press(name, s, false);
    for (let i = 0; i < 2; i++) for (const s of [...this._ana[i].keys()]) if (s.startsWith(prefix)) this._analog(i, s, 0, 0);
    if (prefix === 'touch') for (const k of this.root.querySelectorAll('.stick i')) k.style.transform = '';
  }
  _releaseAll() { this._releasePrefix(''); }

  // ------------------------------------------------------------ Tastatur
  _bindGlobal() {
    this._onKey = (e) => {
      if (this._destroyed) return;
      const down = e.type === 'keydown';
      if (this._capture && this._capture.device === 'keyboard') {
        if (!down) return;
        e.preventDefault(); const c = this._capture; this._capture = null; clearTimeout(c.timer);
        c.resolve(e.code === 'Escape' ? null : e.code); return;
      }
      if (isTextTarget(e.target)) { if (!down) this._releasePrefix('key:'); return; }
      const act = this.bindings.keyboard[e.code];
      if (!act) return;
      if (down && (e.metaKey || e.ctrlKey || e.altKey)) return;
      if (this._editing) return;
      // Menue/Dialoge/Buttons brauchen Enter, Pfeile, Backspace selbst: nicht abfangen
      if (this._paused && act !== 'Menu') return;
      if (act !== 'Menu' && e.target && e.target.closest && e.target.closest('button,[role=button],[role=radio],[role=switch],a[href],.pm-overlay,.dlg,.rp-sheet,#settings')) return;
      e.preventDefault();
      if (e.repeat) return;
      this._action(act, 'key:' + e.code, down, true);
    };
    this._onBlur = () => { this._releaseAll(); };
    this._onVis = () => { if (document.hidden) this._releaseAll(); };
    this._onResize = () => this._relayout();
    this._onPadEvt = () => this._checkPads();
    addEventListener('keydown', this._onKey); addEventListener('keyup', this._onKey);
    addEventListener('blur', this._onBlur); document.addEventListener('visibilitychange', this._onVis);
    addEventListener('resize', this._onResize); addEventListener('orientationchange', this._onResize);
    addEventListener('gamepadconnected', this._onPadEvt); addEventListener('gamepaddisconnected', this._onPadEvt);
    if (typeof ResizeObserver !== 'undefined') { this._ro = new ResizeObserver(() => this._relayout()); this._ro.observe(this.root); }
  }

  /** Eine Aktion (Button, Stickrichtung oder Menu) aus Tastatur-Quelle anwenden. */
  _action(act, src, down, edgeMenu) {
    if (act === 'Menu') { if (down && edgeMenu) { try { this.onMenu(); } catch { /* ignore */ } } return; }
    if (BUTTONS.includes(act)) { this._press(act, src, down); return; }
    // Stickrichtung: Summe aller gehaltenen Richtungen dieser Quelle-Gruppe
    const stick = act[0] === 'L' ? 0 : 1;
    const key = 'key:' + (stick ? 'R' : 'L');
    const dirs = (this._kdirs ||= [new Map(), new Map()])[stick];
    if (down) dirs.set(src, act.slice(1)); else dirs.delete(src);
    let x = 0, y = 0;
    for (const d of dirs.values()) { if (d === 'Left') x -= 1; if (d === 'Right') x += 1; if (d === 'Up') y -= 1; if (d === 'Down') y += 1; }
    const m = Math.hypot(x, y) || 1;
    this._analog(stick, key, x ? x / m * Math.min(1, m) : 0, y ? y / m * Math.min(1, m) : 0);
  }

  // ------------------------------------------------------------ Gamepad
  _getPads() {
    try { return Array.from((navigator.getGamepads && navigator.getGamepads()) || []).filter(Boolean); } catch { return []; }
  }
  /** @returns {string[]} IDs der verbundenen Controller. */
  getConnectedPads() { return this._getPads().map((g) => g.id); }
  _checkPads() {
    const ids = this.getConnectedPads();
    if (ids.length === this._pads.length && ids.every((v, i) => v === this._pads[i])) return;
    this._pads = ids;
    this.dispatchEvent(new CustomEvent('padchange', { detail: { pads: ids.slice() } }));
  }

  _poll = (now) => {
    if (this._destroyed) return;
    this._raf = requestAnimationFrame(this._poll);
    const pads = this._getPads();
    if (pads.length !== this._pads.length) this._checkPads();
    const seen = new Set();
    for (const gp of pads) {
      const key = 'pad' + gp.index; seen.add(key);
      const prev = this._padPrev.get(key) || new Set();
      if (this._capture && this._capture.device === 'gamepad') {
        for (let i = 0; i < gp.buttons.length; i++) {
          const b = gp.buttons[i];
          if ((b.pressed || b.value > 0.5) && !(this._capture.base && this._capture.base.has(key + ':' + i))) {
            const c = this._capture; this._capture = null; clearTimeout(c.timer); c.resolve(i); break;
          }
        }
        if (this._capture) {
          // Start: gehaltene Tasten ignorieren bis sie losgelassen wurden
          const base = this._capture.base ||= new Set();
          for (let i = 0; i < gp.buttons.length; i++) { const k = key + ':' + i; const p = gp.buttons[i].pressed; if (p) base.add(k); else base.delete(k); }
        }
        continue;
      }
      const r = resolveGamepad(gp, this.bindings);
      if (this._editing || this._paused) {
        // Eingabe gesperrt: nur die Menue-Taste (Flanke) bleibt aktiv, damit das Menue wieder schliessbar ist
        if (this._paused && r.actions.has('Menu') && !prev.has('Menu')) { try { this.onMenu(); } catch { /* ignore */ } }
        this._padPrev.set(key, new Set(r.actions.has('Menu') ? ['Menu'] : []));
        this._analog(0, key, 0, 0); this._analog(1, key, 0, 0);
        continue;
      }
      for (const a of r.actions) if (!prev.has(a)) this._padAct(a, key, true);
      for (const a of prev) if (!r.actions.has(a)) this._padAct(a, key, false);
      this._padPrev.set(key, r.actions);
      this._analog(0, key, r.left[0], r.left[1]); this._analog(1, key, r.right[0], r.right[1]);
      // Kombination Select+Start (800 ms) oeffnet das Menue, falls kein Menue-Button existiert
      if (r.actions.has('Select') && r.actions.has('Start')) {
        const t0 = this._comboT.get(key) ?? now;
        this._comboT.set(key, t0);
        if (t0 > 0 && now - t0 > 800) { this._comboT.set(key, -1); try { this.onMenu(); } catch { /* ignore */ } }
      } else this._comboT.delete(key);
    }
    for (const key of [...this._padPrev.keys()]) if (!seen.has(key)) {
      for (const a of this._padPrev.get(key)) this._padAct(a, key, false);
      this._padPrev.delete(key); this._releasePrefix(key); this._comboT.delete(key);
    }
  };
  _padAct(a, key, down) {
    if (a === 'Menu') { if (down) { try { this.onMenu(); } catch { /* ignore */ } } return; }
    if (BUTTONS.includes(a)) this._press(a, key, down);
    // Stick-Aktionen vom Gamepad (Achsen sind fest) werden ignoriert
  }

  // ------------------------------------------------------------ Bindings
  /** @returns {{gamepad:Object<number,string>, keyboard:Object<string,string>, deadzone:number}} Kopie der Bindings. */
  getBindings() { return JSON.parse(JSON.stringify(this.bindings)); }
  /**
   * Bindet eine Eingabe an eine Aktion (oder loest sie bei action=null).
   * @param {'gamepad'|'keyboard'} device @param {number|string} input Button-Index bzw. KeyboardEvent.code
   * @param {string|null} action einer aus ACTIONS
   */
  setBinding(device, input, action) {
    if (device !== 'gamepad' && device !== 'keyboard') throw new Error('device');
    const key = device === 'gamepad' ? +input : String(input);
    if (action === null || action === undefined) delete this.bindings[device][key];
    else if (ACTIONS.includes(action)) this.bindings[device][key] = action;
    else throw new Error('unknown action ' + action);
    this._releaseAll(); this._padPrev.clear(); this._saveBindings();
  }
  /** Setzt Bindings (und Totzone) auf Standard zurueck. */
  resetBindings() { this.bindings = normalizeBindings(null); this._releaseAll(); this._saveBindings(); }
  /** Radiale Totzone der Pad-Sticks (0..0.9). @param {number} v */
  setDeadzone(v) { this.bindings.deadzone = clamp(+v || 0, 0, 0.9); this._saveBindings(); }
  _saveBindings() { lsSet(LS_BINDINGS, JSON.stringify(this.bindings)); }
  /**
   * Wartet auf die naechste Eingabe fuer die Remap-UI (Escape bricht bei Tastatur ab).
   * @param {'gamepad'|'keyboard'} device @param {number} [timeoutMs=10000]
   * @returns {Promise<number|string|null>} Button-Index / code, null bei Abbruch/Timeout
   */
  captureNext(device, timeoutMs = 10000) {
    if (this._capture) { clearTimeout(this._capture.timer); this._capture.resolve(null); }
    return new Promise((resolve) => {
      const timer = setTimeout(() => { if (this._capture && this._capture.timer === timer) this._capture = null; resolve(null); }, timeoutMs);
      this._capture = { device, resolve, timer };
    });
  }

  // ------------------------------------------------------------ Layout-Editor
  /** Startet den Layout-Editor (Ziehen = verschieben, Pinch/Slider = Groesse). */
  enterLayoutEditor() {
    if (this._editing) return;
    this._releaseAll(); this._editing = true; this.root.classList.add('editing'); this.root.dataset.touch = 'on';
    this._bar.hidden = false; this._relayout(); this._select(null);
  }
  /** Beendet den Editor und speichert das Layout. */
  exitLayoutEditor() {
    if (!this._editing) return;
    this._editing = false; this.root.classList.remove('editing'); this._bar.hidden = true; this._select(null);
    this.enableTouch(this.settings.touch); this._saveLayout(); this._applyLayout();
    this.dispatchEvent(new Event('editorexit'));
  }
  _select(id) {
    this._sel = id;
    for (const [k, el] of this._els) el.classList.toggle('selected', k === id);
    this._syncBar();
  }
  _syncBar() {
    if (!this._bar) return;
    const b = this._bar, id = this._sel, l = id && this.layout[this._orient][id];
    b.querySelector('.eb-sel').textContent = id ? t('input.ctl.' + id) : t('input.edit.none');
    const range = b.querySelector('input'); range.disabled = !id; if (l) range.value = String(l.s);
    const hb = b.querySelector('.eb-hide'); hb.disabled = !id; hb.textContent = l && l.hidden ? t('input.edit.show') : t('input.edit.hide');
  }
  _editDown(c, el, e) {
    e.preventDefault(); e.stopPropagation(); this._cap(el, e.pointerId);
    this._select(c.id);
    const l = this.layout[this._orient][c.id];
    const ed = this._ed && this._ed.id === c.id && this._ed.ptrs.size ? this._ed : (this._ed = { id: c.id, ptrs: new Map() });
    ed.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    ed.start = { x: l.x, y: l.y, s: l.s };
    ed.origin = [...ed.ptrs.values()].map((p) => ({ ...p }));
    ed.dist0 = ed.ptrs.size > 1 ? this._dist(ed) : 0;
    if (!el._editWired) {
      el._editWired = true;
      el.addEventListener('pointermove', (ev) => this._editMove(c, ev));
      const up = (ev) => this._editUp(ev);
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
    }
  }
  _dist(ed) { const [a, b] = [...ed.ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y) || 1; }
  _editMove(c, e) {
    const ed = this._ed;
    if (!this._editing || !ed || ed.id !== c.id || !ed.ptrs.has(e.pointerId)) return;
    ed.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const l = this.layout[this._orient][c.id];
    if (ed.ptrs.size >= 2 && ed.dist0) {
      l.s = clamp(ed.start.s * this._dist(ed) / ed.dist0, SCALE_MIN, SCALE_MAX);
    } else if (ed.ptrs.size === 1) {
      const sr = this._safeRect(), p = [...ed.ptrs.values()][0], o = ed.origin[0];
      l.x = clamp(ed.start.x + (p.x - o.x) / (sr.width || 1), 0, 1);
      l.y = clamp(ed.start.y + (p.y - o.y) / (sr.height || 1), 0, 1);
    }
    this._applyLayout();
  }
  _editUp(e) {
    const ed = this._ed; if (!ed || !ed.ptrs.delete(e.pointerId)) return;
    const l = this.layout[this._orient][ed.id];
    // verbleibender Finger: Referenz neu setzen, damit nichts springt
    ed.start = { x: l.x, y: l.y, s: l.s }; ed.origin = [...ed.ptrs.values()].map((p) => ({ ...p })); ed.dist0 = 0;
    if (!ed.ptrs.size) this._saveLayout();
  }

  /** Raeumt Listener und DOM auf. */
  destroy() {
    this._destroyed = true; cancelAnimationFrame(this._raf); this._releaseAll();
    removeEventListener('keydown', this._onKey); removeEventListener('keyup', this._onKey);
    removeEventListener('blur', this._onBlur); document.removeEventListener('visibilitychange', this._onVis);
    removeEventListener('resize', this._onResize); removeEventListener('orientationchange', this._onResize);
    removeEventListener('gamepadconnected', this._onPadEvt); removeEventListener('gamepaddisconnected', this._onPadEvt);
    if (this._ro) this._ro.disconnect();
    this.root.replaceChildren(); this.root.classList.remove('ps2-pad', 'editing');
  }
}
