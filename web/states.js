// Spielstaende: Slots 1-8 + 'auto'. Der Core schreibt/liest Dateien im Emscripten-FS (mod.saveState/loadState),
// die Bytes + ein JPEG-Thumbnail werden in IndexedDB abgelegt (Fallback: Arbeitsspeicher).
// Reines ES-Modul ohne Globals.

const DB_NAME = 'ps2emu-states';
const STORE = 'states';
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

/** IndexedDB-Speicher; Datensaetze {id, gameId, slot, time, bytes:Uint8Array, thumb:string|null}. */
export class IdbStore {
  constructor(name = DB_NAME) { this.name = name; this._db = null; }
  _open() {
    if (this._db) return this._db;
    this._db = new Promise((res, rej) => {
      const r = indexedDB.open(this.name, 1);
      r.onupgradeneeded = () => {
        const s = r.result.createObjectStore(STORE, { keyPath: 'id' });
        s.createIndex('gameId', 'gameId');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
      r.onblocked = () => rej(new Error('blocked'));
    });
    this._db.catch(() => { this._db = null; });
    return this._db;
  }
  async _tx(mode, fn) {
    const db = await this._open();
    return new Promise((res, rej) => {
      const tx = db.transaction(STORE, mode);
      let out;
      try { out = fn(tx.objectStore(STORE)); } catch (e) { rej(e); return; }
      tx.oncomplete = () => res(out && 'result' in out ? out.result : undefined);
      tx.onerror = () => rej(tx.error);
      tx.onabort = () => rej(tx.error || new Error('aborted'));
    });
  }
  put(rec) { return this._tx('readwrite', (s) => s.put({ ...rec, id: keyOf(rec.gameId, rec.slot) })); }
  async get(gameId, slot) { return (await this._tx('readonly', (s) => s.get(keyOf(gameId, slot)))) || null; }
  del(gameId, slot) { return this._tx('readwrite', (s) => s.delete(keyOf(gameId, slot))); }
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
    this._chain = Promise.resolve();
    this._timer = null; this._auto = null;
    this._onVis = () => { if (document.hidden && this._auto) this._autosaveTick(true); };
  }

  // Alle Core-/Speicherzugriffe laufen seriell, damit nie zwei Saves/Loads gleichzeitig die FS-Datei benutzen.
  _serial(fn) { const p = this._chain.then(fn, fn); this._chain = p.catch(() => {}); return p; }
  async _s(op, ...a) {
    try { return await this.store[op](...a); } catch (e) {
      if (this.store === this._fallback) throw e;
      return this._fallback[op](...a); // IndexedDB gesperrt/voll: wenigstens fuer diese Sitzung
    }
  }
  _path(gameId, slot) { return `${STATE_DIR}/${safeName(gameId)}_${slot}.p2s`; }
  _ensureDir() { const FS = this.mod.FS; try { FS.mkdir(STATE_DIR); } catch { /* existiert */ } }
  _rm(path) { try { this.mod.FS.unlink(path); } catch { /* weg */ } }

  /**
   * Speichert den aktuellen Zustand in einen Slot.
   * @param {string} gameId @param {number|'auto'} slot 1-8 oder 'auto' @param {HTMLCanvasElement} [canvas] fuer das Thumbnail
   * @returns {Promise<boolean>} true bei Erfolg
   */
  saveSlot(gameId, slot, canvas) {
    const sl = normSlot(slot); if (sl === null) return Promise.reject(new Error('bad slot'));
    return this._serial(async () => {
      this._ensureDir();
      const path = this._path(gameId, sl);
      this._rm(path);
      // Thumbnail zuerst: der Framebuffer ist direkt nach dem Anhalten am ehesten noch gueltig
      const tc = captureThumb(canvas || this.canvas);
      let ok = false;
      try { ok = !!this.mod.saveState(path); } catch (e) { console.warn('saveState failed', e); }
      if (!ok) { this._rm(path); return false; }
      try {
        const bytes = new Uint8Array(this.mod.FS.readFile(path));
        if (!bytes.length) return false;
        await this._s('put', { gameId, slot: sl, time: Date.now(), bytes, thumb: tc ? canvasJpeg(tc) : null });
        return true;
      } catch (e) { console.warn('saveSlot store failed', e); return false; }
      finally { this._rm(path); }
    });
  }

  /**
   * Laedt einen Slot (Bytes -> FS -> mod.loadState).
   * @param {string} gameId @param {number|'auto'} slot @returns {Promise<boolean>}
   */
  loadSlot(gameId, slot) {
    const sl = normSlot(slot); if (sl === null) return Promise.reject(new Error('bad slot'));
    return this._serial(async () => {
      const rec = await this._s('get', gameId, sl);
      if (!rec || !rec.bytes) return false;
      this._ensureDir();
      const path = this._path(gameId, sl);
      try {
        this.mod.FS.writeFile(path, rec.bytes instanceof Uint8Array ? rec.bytes : new Uint8Array(rec.bytes));
        return !!this.mod.loadState(path);
      } catch (e) { console.warn('loadSlot failed', e); return false; }
      finally { this._rm(path); }
    });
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
      .map((r) => ({ slot: r.slot, time: r.time, thumbDataUrl: r.thumb || null, size: r.bytes ? r.bytes.byteLength : 0 }));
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
  async _autosaveTick(force) {
    const a = this._auto; if (!a) return;
    try {
      if (!force && this.mod.isPaused && this.mod.isPaused()) return;
      if (this._busy) return;
      this._busy = true;
      // Core kurz anhalten, damit der Zustand konsistent ist (war er schon pausiert, bleibt er es)
      const wasPaused = !!(this.mod.isPaused && this.mod.isPaused());
      if (!wasPaused && this.mod.pause) this.mod.pause();
      try { await this.saveSlot(a.gameId, AUTO, this.canvas); }
      finally { if (!wasPaused && this.mod.resume) this.mod.resume(); }
    } catch (e) { console.warn('autosave', e); } finally { this._busy = false; }
  }
}
