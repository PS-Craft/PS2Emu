// Spielstaende: Slots 1-8 + 'auto'. Der Core schreibt/liest Dateien im Emscripten-FS (mod.saveState/loadState),
// die Bytes + ein JPEG-Thumbnail werden in IndexedDB abgelegt (Fallback: Arbeitsspeicher).
// Reines ES-Modul ohne Globals.

const DB_NAME = 'ps2emu-states';
const STORE = 'states';
const BLOBS = 'blobs';
const STATE_DIR = '/states';
export const SLOTS = [1, 2, 3, 4, 5, 6, 7, 8];
export const AUTO = 'auto';

/** @param {any} slot @returns {number|'auto'|null} normalisierter Slot oder null */
export function normSlot(slot) {
  if (slot === AUTO || slot === 'auto') return AUTO;
  const n = Number(slot);
  return Number.isInteger(n) && n >= 1 && n <= 8 ? n : null;
}
const keyOf = (gameId, slot) => `${gameId}\u0000${slot}`;
const safeName = (s) => String(s).replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 64) || 'game';

/** Speicher im Arbeitsspeicher (Fallback und Testhilfe). */
export class MemoryStore {
  constructor() { this.m = new Map(); }
  async put(rec) { this.m.set(keyOf(rec.gameId, rec.slot), rec); }
  async get(gameId, slot) { return this.m.get(keyOf(gameId, slot)) || null; }
  async del(gameId, slot) { this.m.delete(keyOf(gameId, slot)); }
  async all(gameId) { return [...this.m.values()].filter((r) => r.gameId === gameId); }
}

/**
 * IndexedDB-Speicher. Metadaten {id, gameId, slot, time, thumb, size} und Bytes liegen in getrennten Stores,
 * damit list() keine mehrere MB grossen Blobs deserialisieren muss.
 */
export class IdbStore {
  constructor(name = DB_NAME) { this.name = name; this._db = null; }
  _open() {
    if (this._db) return this._db;
    this._db = new Promise((res, rej) => {
      const r = indexedDB.open(this.name, 2);
      r.onupgradeneeded = (ev) => {
        const db = r.result, tx = r.transaction;
        const meta = ev.oldVersion < 1 ? db.createObjectStore(STORE, { keyPath: 'id' }) : tx.objectStore(STORE);
        if (ev.oldVersion < 1) meta.createIndex('gameId', 'gameId');
        const blobs = db.createObjectStore(BLOBS, { keyPath: 'id' });
        if (ev.oldVersion === 1) { // v1-Datensaetze trennen
          meta.openCursor().onsuccess = (e) => {
            const c = e.target.result; if (!c) return;
            const v = c.value;
            if (v.bytes) { blobs.put({ id: v.id, bytes: v.bytes }); const { bytes, ...rest } = v; c.update({ ...rest, size: bytes.byteLength }); }
            c.continue();
          };
        }
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('blocked'));
    });
    this._db.catch(() => { this._db = null; });
    return this._db;
  }
  async _tx(mode, fn, stores = [STORE]) {
    const db = await this._open();
    return new Promise((res, rej) => {
      const tx = db.transaction(stores, mode);
      let out;
      try { out = fn(...stores.map((n) => tx.objectStore(n))); } catch (e) { rej(e); return; }
      tx.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error('aborted'));
    });
  }
  put(rec) {
    const id = keyOf(rec.gameId, rec.slot), { bytes, ...meta } = rec;
    return this._tx('readwrite', (m, b) => { b.put({ id, bytes }); return m.put({ ...meta, id, size: bytes ? bytes.byteLength : 0 }); }, [STORE, BLOBS]);
  }
  async get(gameId, slot) {
    const id = keyOf(gameId, slot);
    const meta = await this._tx('readonly', (m) => m.get(id));
    if (!meta) return null;
    const blob = await this._tx('readonly', (_m, b) => b.get(id), [STORE, BLOBS]);
    return blob ? { ...meta, bytes: blob.bytes } : null;
  }
  del(gameId, slot) { const id = keyOf(gameId, slot); return this._tx('readwrite', (m, b) => { b.delete(id); return m.delete(id); }, [STORE, BLOBS]); }
  /** Nur Metadaten (ohne bytes). */
  async all(gameId) { return (await this._tx('readonly', (s) => s.index('gameId').getAll(gameId))) || []; }
}

/**
 * Zeichnet das Canvas auf ein 4:3-Thumbnail. Liefert null, wenn das Bild leer ist (z. B. WebGL ohne
 * preserveDrawingBuffer) oder keine Canvas-API vorhanden ist.
 * @param {HTMLCanvasElement} canvas @param {number} [w=320] @param {number} [h=240]
 * @returns {HTMLCanvasElement|null}
 */
export function captureThumb(canvas, w = 320, h = 240) {
  try {
    if (!canvas || !canvas.width || !canvas.height) return null;
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    // Mitte 4:3 zuschneiden, damit Fuell-/Streckmodus die Vorschau nicht verzerrt
    let sw = canvas.width, sh = canvas.height;
    if (sw / sh > w / h) sw = sh * w / h; else sh = sw * h / w;
    g.drawImage(canvas, (canvas.width - sw) / 2, (canvas.height - sh) / 2, sw, sh, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data;
    let any = false;
    for (let i = 0; i < d.length; i += 4 * 97) if (d[i] | d[i + 1] | d[i + 2]) { any = true; break; }
    return any ? c : null;
  } catch { return null; }
}
const canvasJpeg = (c) => { try { return c.toDataURL('image/jpeg', 0.72); } catch { return null; } };

export class StateManager {
  /**
   * @param {object} mod Core-Modul (FS, saveState, loadState, isPaused ...)
   * @param {object} [library] Library (derzeit ungenutzt, fuer spaetere Metadaten)
   * @param {{store?:object, canvas?:HTMLCanvasElement}} [opts] store: eigener Speicher (Tests)
   */
  constructor(mod, library, opts = {}) {
    this.mod = mod; this.library = library;
    this.canvas = opts.canvas || null;
    this.store = opts.store || (typeof indexedDB !== 'undefined' ? new IdbStore() : new MemoryStore());
    this._fallback = new MemoryStore();
    /** true, wenn der letzte saveSlot nur im Arbeitsspeicher (nicht dauerhaft) gelandet ist */
    this.lastDegraded = false; this._degraded = false; this.lastLoadError = null;
    this._holds = 0; this._ownPause = false;
    this._chain = Promise.resolve();
    this._timer = null; this._auto = null;
    this._onVis = () => { if (document.hidden && this._auto) this._autosaveTick(true); };
  }

  // Alle Core-/Speicherzugriffe laufen seriell, damit nie zwei Saves/Loads gleichzeitig die FS-Datei benutzen.
  _serial(fn) { const p = this._chain.then(fn, fn); this._chain = p.catch(() => {}); return p; }
  async _s(op, ...a) {
    try { return await this.store[op](...a); } catch (e) {
      if (this.store === this._fallback) throw e;
      if (op === 'put') this._degraded = true;
      return this._fallback[op](...a); // IndexedDB gesperrt/voll: wenigstens fuer diese Sitzung
    }
  }
  _path(gameId, slot) { return `${STATE_DIR}/${safeName(gameId)}_${slot}.p2s`; }
  _ensureDir() { const FS = this.mod.FS; try { FS.mkdir(STATE_DIR); } catch { /* existiert */ } }
  _rm(path) { try { this.mod.FS.unlink(path); } catch { /* weg */ } }

  /**
   * Speichert den aktuellen Zustand in einen Slot.
   * @param {string} gameId @param {number|'auto'} slot 1-8 oder 'auto' @param {HTMLCanvasElement} [canvas] fuer das Thumbnail
   * @param {Function} [onCaptured] wird gerufen, sobald der Core nicht mehr gebraucht wird (Bytes gelesen)
   * @returns {Promise<boolean>} true bei Erfolg; this.lastDegraded zeigt, ob nur im Arbeitsspeicher gesichert wurde
   */
  saveSlot(gameId, slot, canvas, onCaptured) {
    const sl = normSlot(slot); if (sl === null) return Promise.reject(new Error('bad slot'));
    return this._serial(async () => {
      this._degraded = false; this.lastDegraded = false;
      this._ensureDir();
      const path = this._path(gameId, sl);
      this._rm(path);
      // Thumbnail zuerst: der Framebuffer ist direkt nach dem Anhalten am ehesten noch gueltig
      const tc = captureThumb(canvas || this.canvas);
      let ok = false;
      try { ok = await this._stateOp(true, path); } catch (e) { console.warn('saveState failed', e); }
      if (!ok) { this._rm(path); if (onCaptured) onCaptured(); return false; }
      try {
        const bytes = new Uint8Array(this.mod.FS.readFile(path));
        this._rm(path);
        if (onCaptured) onCaptured(); // Core wieder freigeben, bevor die (langsame) IDB-Schreibung laeuft
        if (!bytes.length) return false;
        await this._s('put', { gameId, slot: sl, time: Date.now(), bytes, thumb: tc ? canvasJpeg(tc) : null });
        this.lastDegraded = this._degraded;
        return true;
      } catch (e) { console.warn('saveSlot store failed', e); return false; }
      finally { this._rm(path); if (onCaptured) onCaptured(); }
    });
  }

  /**
   * Laedt einen Slot (Bytes -> FS -> mod.loadState).
   * @param {string} gameId @param {number|'auto'} slot @returns {Promise<boolean>}
   */
  loadSlot(gameId, slot) {
    const sl = normSlot(slot); if (sl === null) return Promise.reject(new Error('bad slot'));
    return this._serial(async () => {
      this.lastLoadError = null;
      const rec = await this._s('get', gameId, sl);
      if (!rec || !rec.bytes) { this.lastLoadError = 'missing'; return false; }
      this._ensureDir();
      const path = this._path(gameId, sl);
      try {
        this.mod.FS.writeFile(path, rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes));
        if (await this._stateOp(false, path)) return true;
        this._discardPartial();
        return false;
      } catch (e) { console.warn('loadSlot failed', e); this._discardPartial(); return false; }
      finally { this._rm(path); }
    });
  }

  /**
   * Fuehrt saveState/loadState aus, ohne den Main-Thread zu blockieren: Der Emulator-Thread braucht dessen Event-Loop,
   * um Disc-Reads abzuschliessen. Ein synchrones Warten waere ein Deadlock, sobald ein Read gerade laeuft.
   */
  async _stateOp(save, path) {
    const m = this.mod;
    if (typeof m.stateOpBegin !== 'function') return !!(save ? m.saveState(path) : m.loadState(path)); // aelterer Core / Tests
    if (!m.stateOpBegin(save, path)) return false;
    const t0 = Date.now();
    for (;;) {
      const r = m.stateOpPoll();
      if (r >= 0) return r === 1;
      if (r === -2 || Date.now() - t0 > 120000) return false;
      await new Promise((res) => setTimeout(res, 8));
    }
  }

  // Ein fehlgeschlagenes loadState kann den VM-Zustand halb ueberschrieben haben: neu starten statt halb geladen weiterlaufen.
  _discardPartial() {
    this.lastLoadError = 'core';
    try {
      if (this.mod.reset) this.mod.reset();
      if (this._holds > 0 && this.mod.pause) this.mod.pause(); // Menue offen: pausiert bleiben, release() setzt fort
      else if (this.mod.resume) this.mod.resume();
    } catch (e) { console.warn('reset after failed load', e); }
  }

  /** @param {string} gameId @returns {Promise<{slot:number|'auto',time:number,thumbDataUrl:string|null,size:number}[]>} 'auto' zuerst, dann 1-8 */
  async list(gameId) {
    let recs = [];
    try { recs = await this.store.all(gameId); } catch { /* leer */ }
    if (this.store !== this._fallback) { try { recs = recs.concat(await this._fallback.all(gameId)); } catch { /* */ } }
    const by = new Map();
    for (const r of recs) { const p = by.get(r.slot); if (!p || p.time < r.time) by.set(r.slot, r); }
    const order = (s) => (s === AUTO ? 0 : s);
    return [...by.values()].sort((a, b) => order(a.slot) - order(b.slot))
      .map((r) => ({ slot: r.slot, time: r.time, thumbDataUrl: r.thumb || null, size: r.size || (r.bytes ? r.bytes.byteLength : 0) }));
  }

  /** @param {string} gameId @param {number|'auto'} slot */
  async delete(gameId, slot) {
    const sl = normSlot(slot); if (sl === null) return;
    await this._serial(async () => {
      try { await this.store.del(gameId, sl); } catch { /* */ }
      try { await this._fallback.del(gameId, sl); } catch { /* */ }
    });
  }

  /**
   * Startet periodisches Autosave in Slot 'auto' (nur wenn der Core laeuft) und zusaetzlich beim Verbergen der Seite.
   * @param {string} gameId @param {number} [intervalMs=60000]
   */
  async startAutosave(gameId, intervalMs = 60000) {
    this.stopAutosave();
    this._auto = { gameId, intervalMs: Math.max(5000, intervalMs | 0) };
    this._timer = setInterval(() => this._autosaveTick(false), this._auto.intervalMs);
    document.addEventListener('visibilitychange', this._onVis);
  }
  /** Beendet Autosave. */
  stopAutosave() {
    if (this._timer) clearInterval(this._timer);
    this._timer = null; this._auto = null;
    document.removeEventListener('visibilitychange', this._onVis);
  }
  /**
   * Pausiert den Core mit Referenzzaehler: Menue und Autosave halten ihn gemeinsam an; erst die letzte
   * Freigabe setzt fort (und nur, wenn der Core vor dem ersten hold() lief).
   */
  hold() {
    if (this._holds++ === 0) {
      const was = !!(this.mod.isPaused && this.mod.isPaused());
      this._ownPause = !was;
      if (!was && this.mod.pause) this.mod.pause();
    }
  }
  /** Gegenstueck zu hold(). */
  release() {
    if (this._holds === 0) return;
    if (--this._holds === 0 && this._ownPause && this.mod.resume) this.mod.resume();
    if (this._holds === 0) this._ownPause = false;
  }
  async _autosaveTick(force) {
    const a = this._auto; if (!a) return;
    try {
      if (!force && this.mod.isPaused && this.mod.isPaused()) return;
      if (this._busy) return;
      this._busy = true;
      // Core kurz anhalten, damit der Zustand konsistent ist (war er schon pausiert, bleibt er es)
      this.hold();
      let released = false; const rel = () => { if (!released) { released = true; this.release(); } };
      try { await this.saveSlot(a.gameId, AUTO, this.canvas, rel); }
      finally { rel(); }
    } catch (e) { console.warn('autosave', e); } finally { this._busy = false; }
  }
}
