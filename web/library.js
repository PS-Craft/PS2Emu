// Spielebibliothek: Disc-Images werden per Streaming in das OPFS kopiert (nie komplett im RAM),
// Metadaten liegen in IndexedDB (Fallback localStorage, dann Speicher). Reines ES-Modul.

const CHUNK = 8 * 1024 * 1024;
const SECTOR = 2048;
const DEFAULT_DIR = 'ps2library';
const DEFAULT_DB = 'ps2emu-library';
const LS_KEY = 'ps2emu.library.meta';

// ---------------------------------------------------------------- readSerial

const NO_SERIAL_EXT = /\.(cso|zso|chd|isz|gz|zip|7z|rar|elf|cue)$/i;

async function readBytes(file, offset, length) {
  if (offset < 0 || offset >= file.size) return new Uint8Array(0);
  const end = Math.min(file.size, offset + length);
  return new Uint8Array(await file.slice(offset, end).arrayBuffer());
}

function ascii(u8, start, len) {
  let s = '';
  for (let i = start; i < start + len && i < u8.length; i++) s += String.fromCharCode(u8[i]);
  return s;
}

/** Findet Sektorgroesse + Datenoffset anhand des ISO9660-Primary-Volume-Descriptors (Sektor 16). */
async function detectLayout(file) {
  const candidates = [[2048, 0], [2352, 24], [2352, 16]];
  for (const [ss, off] of candidates) {
    const pos = 16 * ss + off;
    if (file.size < pos + 6) continue;
    const b = await readBytes(file, pos, 6);
    if (b[0] === 1 && ascii(b, 1, 5) === 'CD001') return { ss, off };
  }
  return null;
}

/** Liest `byteLen` Bytes ab logischem Sektor `lba` (Rohsektoren werden entpackt). Begrenzt auf 1 MiB. */
async function readLogical(file, layout, lba, byteLen) {
  byteLen = Math.min(byteLen, 1024 * 1024);
  const sectors = Math.ceil(byteLen / SECTOR);
  const out = new Uint8Array(sectors * SECTOR);
  if (layout.ss === SECTOR) {
    const b = await readBytes(file, lba * SECTOR, sectors * SECTOR);
    out.set(b);
  } else {
    const raw = await readBytes(file, lba * layout.ss, sectors * layout.ss);
    for (let i = 0; i < sectors; i++) {
      const s = raw.subarray(i * layout.ss + layout.off, i * layout.ss + layout.off + SECTOR);
      out.set(s, i * SECTOR);
    }
  }
  return out.subarray(0, byteLen);
}

const u32le = (b, o) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

function normaliseSerial(token) {
  const name = token.replace(/;.*$/, '').split(/[\\/]/).pop().trim();
  const m = /([A-Z]{4})[_-]?(\d{3})[._]?(\d{2})/i.exec(name);
  if (m) return `${m[1].toUpperCase()}_${m[2]}.${m[3]}`;
  return name ? name.toUpperCase() : null;
}

/**
 * Liest die Seriennummer (z. B. "SLUS_123.45") aus SYSTEM.CNF (BOOT2) eines ISO9660-Images.
 * Unterstuetzt .iso/.bin mit 2048- oder 2352-Byte-Sektoren. Komprimierte Formate (CSO/CHD/ISZ) -> null.
 * @param {File|Blob} file
 * @returns {Promise<string|null>}
 */
export async function readSerial(file) {
  try {
    if (!file || file.size < 17 * SECTOR) return null;
    if (file.name && NO_SERIAL_EXT.test(file.name)) return null;
    const head = ascii(await readBytes(file, 0, 8), 0, 8);
    if (/^(CISO|ZISO|IsZ!|MComprHD)/.test(head)) return null;
    const layout = await detectLayout(file);
    if (!layout) return null;
    const pvd = await readLogical(file, layout, 16, SECTOR);
    // Root-Directory-Record bei PVD+156 (34 Byte): Extent LBA @2, Groesse @10
    const rootLba = u32le(pvd, 156 + 2);
    const rootLen = u32le(pvd, 156 + 10);
    if (!rootLen || rootLen > 4 * 1024 * 1024) return null;
    const dir = await readLogical(file, layout, rootLba, rootLen);
    let pos = 0, cnf = null;
    while (pos < dir.length) {
      const len = dir[pos];
      if (len === 0) { pos = (Math.floor(pos / SECTOR) + 1) * SECTOR; continue; }
      if (pos + len > dir.length || len < 34) break;
      const nameLen = dir[pos + 32];
      const name = ascii(dir, pos + 33, nameLen).replace(/;\d+$/, '');
      if (!(dir[pos + 25] & 2) && name.toUpperCase() === 'SYSTEM.CNF') {
        cnf = { lba: u32le(dir, pos + 2), size: u32le(dir, pos + 10) };
        break;
      }
      pos += len;
    }
    if (!cnf || !cnf.size) return null;
    const text = ascii(await readLogical(file, layout, cnf.lba, Math.min(cnf.size, 4096)), 0, Math.min(cnf.size, 4096));
    const m = /BOOT2?\s*=\s*(?:cdrom0?:)?\s*([^\r\n]+)/i.exec(text);
    if (!m) return null;
    return normaliseSerial(m[1].trim());
  } catch (e) {
    return null;
  }
}

// ----------------------------------------------------------------- makeCover

function hash32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
const xmlEsc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

function wrapTitle(title, maxChars, maxLines) {
  const words = String(title).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (let w of words) {
    while (w.length > maxChars) { // sehr lange Woerter hart umbrechen
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, maxChars)); w = w.slice(maxChars);
    }
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    lines.length = maxLines;
    lines[maxLines - 1] = lines[maxLines - 1].replace(/.{0,1}$/, '') + '…';
  }
  return lines;
}

/**
 * Erzeugt ein Platzhalter-Cover (SVG-Data-URL, 3:4) mit Apple-artigem Verlauf, deterministisch nach Seriennummer.
 * @param {string} title
 * @param {string|null} [serial]
 * @returns {string} data:image/svg+xml URL
 */
export function makeCover(title, serial) {
  const h = hash32(serial || title || '');
  const hue = h % 360;
  const hue2 = (hue + 40 + ((h >>> 9) % 50)) % 360;
  const angle = (h >>> 17) % 360;
  const lines = wrapTitle(title || '', 14, 4);
  const fs = lines.some(l => l.length > 11) ? 30 : 34;
  const startY = 270 - ((lines.length - 1) * (fs + 8)) / 2;
  const tspans = lines.map((l, i) => `<text x="150" y="${startY + i * (fs + 8)}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="#fff" filter="url(#s)">${xmlEsc(l)}</text>`).join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 400" width="300" height="400" font-family="-apple-system,BlinkMacSystemFont,'SF Pro Display','Helvetica Neue',Arial,sans-serif">
<defs><linearGradient id="g" gradientTransform="rotate(${angle} .5 .5)"><stop offset="0" stop-color="hsl(${hue},78%,58%)"/><stop offset="1" stop-color="hsl(${hue2},72%,32%)"/></linearGradient>
<radialGradient id="r" cx=".25" cy=".1" r=".9"><stop offset="0" stop-color="#fff" stop-opacity=".38"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
<filter id="s" x="-10%" y="-10%" width="120%" height="140%"><feDropShadow dx="0" dy="1.5" stdDeviation="2" flood-opacity=".35"/></filter></defs>
<rect width="300" height="400" fill="url(#g)"/><rect width="300" height="400" fill="url(#r)"/>
<circle cx="150" cy="118" r="44" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="5"/><circle cx="150" cy="118" r="10" fill="#fff" fill-opacity=".55"/>
${tspans}
${serial ? `<text x="150" y="372" text-anchor="middle" font-size="15" font-weight="600" letter-spacing="1.5" fill="#fff" fill-opacity=".8">${xmlEsc(serial)}</text>` : ''}
</svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

// ------------------------------------------------------------ Metadaten-Store

class MetaStore {
  constructor(dbName) { this.dbName = dbName; this.mode = 'mem'; this.db = null; this.mem = new Map(); }

  async init() {
    try {
      if (typeof indexedDB === 'undefined') throw new Error('no idb');
      this.db = await new Promise((res, rej) => {
        const r = indexedDB.open(this.dbName, 1);
        r.onupgradeneeded = () => r.result.createObjectStore('entries', { keyPath: 'id' });
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
        r.onblocked = () => rej(new Error('blocked'));
      });
      this.mode = 'idb';
      return;
    } catch (e) { /* weiter */ }
    try {
      localStorage.getItem(LS_KEY);
      this.mode = 'ls';
    } catch (e) { this.mode = 'mem'; }
  }

  _req(store, mode, fn) {
    return new Promise((res, rej) => {
      const tx = this.db.transaction('entries', mode);
      const r = fn(tx.objectStore('entries'));
      tx.oncomplete = () => res(r && r.result);
      tx.onerror = tx.onabort = () => rej(tx.error);
    });
  }

  async all() {
    try {
      if (this.mode === 'idb') return (await this._req(null, 'readonly', s => s.getAll())) || [];
      if (this.mode === 'ls') return Object.values(JSON.parse(localStorage.getItem(LS_KEY) || '{}'));
    } catch (e) { /* fallthrough */ }
    return [...this.mem.values()];
  }

  async put(entry) {
    this.mem.set(entry.id, entry);
    try {
      if (this.mode === 'idb') await this._req(null, 'readwrite', s => s.put(entry));
      else if (this.mode === 'ls') {
        const o = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
        o[entry.id] = entry;
        localStorage.setItem(LS_KEY, JSON.stringify(o));
      }
    } catch (e) { /* Speicher voll/gesperrt: Eintrag bleibt zumindest in dieser Sitzung */ }
  }

  async del(id) {
    this.mem.delete(id);
    try {
      if (this.mode === 'idb') await this._req(null, 'readwrite', s => s.delete(id));
      else if (this.mode === 'ls') {
        const o = JSON.parse(localStorage.getItem(LS_KEY) || '{}');
        delete o[id];
        localStorage.setItem(LS_KEY, JSON.stringify(o));
      }
    } catch (e) { /* ignorieren */ }
  }
}

// ---------------------------------------------------------- OPFS-Schreiber

const WORKER_SRC = `
let h=null,pos=0;
self.onmessage=async e=>{const m=e.data;try{
if(m.t==='open'){const r=await navigator.storage.getDirectory();const d=await r.getDirectoryHandle(m.dir,{create:true});
const fh=await d.getFileHandle(m.name,{create:true});h=await fh.createSyncAccessHandle();h.truncate(0);pos=0;self.postMessage({t:'ok'});}
else if(m.t==='chunk'){const u=new Uint8Array(m.buf);let w=0;while(w<u.length){const n=h.write(u.subarray(w),{at:pos+w});if(!n)throw new Error('write failed');w+=n;}pos+=u.length;self.postMessage({t:'ok'});}
else if(m.t==='close'){if(h){h.flush();h.close();h=null;}self.postMessage({t:'ok'});}
}catch(err){try{if(h){h.close();h=null;}}catch(_){}self.postMessage({t:'err',name:String((err&&err.name)||''),msg:String((err&&err.message)||err)});}};`;

/** Schreibt ueber einen kleinen Inline-Worker mit SyncAccessHandle (iOS Safari < 26 hat kein createWritable). */
class WorkerWriter {
  constructor(dirName, name) { this.dirName = dirName; this.name = name; }
  _call(msg, transfer) {
    return new Promise((res, rej) => {
      this.w.onmessage = e => (e.data.t === 'ok' ? res() : rej(Object.assign(new Error(e.data.msg), e.data.name ? { name: e.data.name } : {})));
      this.w.onerror = e => rej(new Error(e.message || 'worker error'));
      this.w.postMessage(msg, transfer || []);
    });
  }
  async open() {
    this.url = URL.createObjectURL(new Blob([WORKER_SRC], { type: 'text/javascript' }));
    this.w = new Worker(this.url);
    await this._call({ t: 'open', dir: this.dirName, name: this.name });
  }
  write(buf) { return this._call({ t: 'chunk', buf }, [buf]); }
  async close() { try { await this._call({ t: 'close' }); } finally { this._dispose(); } }
  async abort() { try { await this._call({ t: 'close' }); } catch (e) { /* egal */ } this._dispose(); }
  _dispose() { try { this.w.terminate(); URL.revokeObjectURL(this.url); } catch (e) { /* egal */ } }
}

class WritableWriter {
  constructor(fh) { this.fh = fh; }
  async open() { this.s = await this.fh.createWritable(); }
  write(buf) { return this.s.write(buf); }
  close() { return this.s.close(); }
  async abort() { try { await this.s.abort(); } catch (e) { /* egal */ } }
}

// ----------------------------------------------------------------- Library

const newId = () => (globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : 'g' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10));

const PUBLIC_FIELDS = ['id', 'title', 'serial', 'fileName', 'size', 'addedAt', 'lastPlayed', 'playTimeMs', 'coverDataUrl'];

/** Spielebibliothek mit persistenter Ablage im OPFS. */
export class Library {
  /**
   * @param {{dirName?:string, dbName?:string, forceWorker?:boolean}} [opts] Optionen (v. a. fuer Tests)
   */
  constructor(opts = {}) {
    this.dirName = opts.dirName || DEFAULT_DIR;
    this.forceWorker = !!opts.forceWorker;
    this.meta = new MetaStore(opts.dbName || DEFAULT_DB);
    this.entries = new Map();
    this.memFiles = new Map(); // Fallback ohne OPFS
    this.dir = null;
    /** true, wenn Dateien dauerhaft im OPFS liegen */
    this.persistent = false;
  }

  /** Oeffnet OPFS + Metadaten. Muss vor allen anderen Aufrufen erfolgen. */
  async init() {
    try {
      if (navigator.storage && navigator.storage.getDirectory) {
        const root = await navigator.storage.getDirectory();
        this.dir = await root.getDirectoryHandle(this.dirName, { create: true });
        this.persistent = true;
      }
    } catch (e) { this.dir = null; this.persistent = false; }
    try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) { /* optional */ }
    await this.meta.init();
    for (const e of await this.meta.all()) {
      if (e.storage === 'opfs') {
        e.missing = false;
        try { if (!this.dir) throw 0; await this.dir.getFileHandle(e.storedName); } catch (err) { e.missing = true; }
      }
      this.entries.set(e.id, e);
    }
    await this._sweepOrphans();
    return this;
  }

  /** Loescht OPFS-Dateien ohne Metadaten-Eintrag (Reste abgebrochener Importe). */
  async _sweepOrphans() {
    if (!this.dir || !this.dir.entries) return;
    try {
      const known = new Set([...this.entries.values()].map((e) => e.storedName).filter(Boolean));
      const orphans = [];
      for await (const [name, h] of this.dir.entries()) if (h.kind === 'file' && !known.has(name)) orphans.push(name);
      for (const n of orphans) { try { await this.dir.removeEntry(n); } catch (e) { /* belegt */ } }
    } catch (e) { /* optional */ }
  }

  _pub(e) {
    const o = {};
    for (const k of PUBLIC_FIELDS) o[k] = e[k] === undefined ? null : e[k];
    if (e.missing) o.missing = true;
    if (e.storage === 'mem') o.volatile = true; // nur im Arbeitsspeicher, nach Neustart weg
    return o;
  }
  _get(id) {
    const e = this.entries.get(id);
    if (!e) throw new Error('Unknown game: ' + id);
    return e;
  }
  _save(e) { return e.storage === 'opfs' ? this.meta.put(e) : Promise.resolve(); }

  /** Titel aus Dateinamen ableiten: Endung, Klammern und Unterstriche entfernen. */
  static titleFromFileName(name) {
    const t = String(name).replace(/\.[^.]+$/, '').replace(/[\[(][^\])]*[\])]/g, ' ').replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();
    return t || String(name);
  }

  /**
   * Alle Spiele, zuletzt gespielte zuerst, danach neu hinzugefuegte.
   * @returns {Promise<Array<{id:string,title:string,serial:string|null,fileName:string,size:number,addedAt:number,lastPlayed:number,playTimeMs:number,coverDataUrl:string|null}>>}
   */
  async list() {
    return [...this.entries.values()]
      .sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.addedAt - a.addedAt)
      .map(e => this._pub(e));
  }

  /**
   * Fuegt ein Image hinzu und kopiert es gestreamt ins OPFS (Chunks, kein Voll-Read).
   * Identische Datei (Name + Groesse) wird nicht doppelt angelegt, der bestehende Eintrag wird geliefert.
   * @param {File} file
   * @param {{onProgress?:(done:number,total:number)=>void, signal?:AbortSignal}} [opts]
   * @returns {Promise<object>} der neue Eintrag
   */
  async add(file, opts = {}) {
    for (const e of this.entries.values()) {
      if (e.fileName === file.name && e.size === file.size && !e.missing) return this._pub(e);
    }
    const id = newId();
    const ext = (/\.([A-Za-z0-9]{1,6})$/.exec(file.name) || [])[1];
    const storedName = ext ? `${id}.${ext.toLowerCase()}` : id;
    const serial = await readSerial(file);
    let storage = 'mem';
    if (this.dir) {
      // frueh scheitern, wenn der Platz erkennbar nicht reicht
      try {
        const est = navigator.storage && navigator.storage.estimate ? await navigator.storage.estimate() : null;
        if (est && est.quota && est.quota - (est.usage || 0) < file.size) {
          throw Object.assign(new Error('Not enough storage (quota)'), { name: 'QuotaExceededError' });
        }
      } catch (err) { if (err && err.name === 'QuotaExceededError') throw err; }
      try {
        await this._copyToOpfs(file, storedName, opts);
        storage = 'opfs';
      } catch (err) {
        try { await this.dir.removeEntry(storedName); } catch (e) { /* nichts da */ }
        // Jeder Schreibfehler ist ein harter Fehler: sonst bliebe das Spiel nur im Speicher und waere nach dem Neustart weg
        throw err;
      }
    }
    if (storage === 'mem') {
      this.memFiles.set(id, file);
      if (opts.onProgress) opts.onProgress(file.size, file.size);
    }
    const entry = {
      id, title: Library.titleFromFileName(file.name), serial, fileName: file.name, size: file.size,
      addedAt: Date.now(), lastPlayed: 0, playTimeMs: 0, coverDataUrl: null, settings: {},
      storage, storedName: storage === 'opfs' ? storedName : null,
    };
    this.entries.set(id, entry);
    await this._save(entry);
    return this._pub(entry);
  }

  async _copyToOpfs(file, name, opts) {
    const fh = await this.dir.getFileHandle(name, { create: true });
    let writer;
    if (!this.forceWorker && typeof fh.createWritable === 'function') writer = new WritableWriter(fh);
    else if (typeof Worker !== 'undefined') writer = new WorkerWriter(this.dirName, name);
    else throw new Error('no OPFS writer');
    await writer.open();
    try {
      const total = file.size;
      for (let off = 0; off < total; off += CHUNK) {
        if (opts.signal && opts.signal.aborted) throw new DOMException('Aborted', 'AbortError');
        const buf = await file.slice(off, Math.min(total, off + CHUNK)).arrayBuffer();
        await writer.write(buf);
        if (opts.onProgress) opts.onProgress(Math.min(total, off + CHUNK), total);
      }
      await writer.close();
    } catch (e) {
      await writer.abort();
      throw e;
    }
  }

  /**
   * Liefert das (lazy von der Platte gelesene) File-Objekt des Spiels.
   * @param {string} id
   * @returns {Promise<File>}
   */
  async getFile(id) {
    const e = this._get(id);
    if (e.storage === 'mem') {
      const f = this.memFiles.get(id);
      if (!f) throw new Error('File no longer available (not persisted)');
      return f;
    }
    const fh = await this.dir.getFileHandle(e.storedName);
    return fh.getFile();
  }

  /** Entfernt Spiel und gespeicherte Datei. @param {string} id */
  async remove(id) {
    const e = this._get(id);
    if (e.storage === 'opfs' && this.dir) { try { await this.dir.removeEntry(e.storedName); } catch (err) { /* schon weg */ } }
    this.memFiles.delete(id);
    this.entries.delete(id);
    await this.meta.del(id);
  }

  /** @param {string} id @param {string} title */
  async rename(id, title) {
    const e = this._get(id);
    e.title = String(title).trim() || e.title;
    await this._save(e);
  }

  /** Setzt lastPlayed auf jetzt. @param {string} id */
  async touch(id) { const e = this._get(id); e.lastPlayed = Date.now(); await this._save(e); }

  /** Addiert Spielzeit. @param {string} id @param {number} ms */
  async addPlayTime(id, ms) {
    const e = this._get(id);
    if (ms > 0) { e.playTimeMs = (e.playTimeMs || 0) + Math.round(ms); await this._save(e); }
  }

  /**
   * Setzt ein eigenes Cover (wird auf max. 480 px Hoehe als JPEG verkleinert). null entfernt es.
   * @param {string} id @param {Blob|File|null} blob
   */
  async setCover(id, blob) {
    const e = this._get(id);
    e.coverDataUrl = blob ? await shrinkImage(blob, 480) : null;
    await this._save(e);
  }

  /** @param {string} id @returns {Promise<object>} per-Spiel-Einstellungen */
  async getSettings(id) { const e = this.entries.get(id); return e && e.settings ? JSON.parse(JSON.stringify(e.settings)) : {}; }

  /** Ersetzt die per-Spiel-Einstellungen. @param {string} id @param {object} obj */
  async setSettings(id, obj) {
    const e = this._get(id);
    e.settings = JSON.parse(JSON.stringify(obj || {}));
    await this._save(e);
  }
}

function blobToDataUrl(blob) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(blob);
  });
}

async function shrinkImage(blob, maxH) {
  try {
    const bmp = await createImageBitmap(blob);
    const k = Math.min(1, maxH / bmp.height);
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    let c;
    if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, h);
    else { c = document.createElement('canvas'); c.width = w; c.height = h; }
    c.getContext('2d').drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const out = c.convertToBlob ? await c.convertToBlob({ type: 'image/jpeg', quality: 0.85 })
      : await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
    return await blobToDataUrl(out);
  } catch (e) {
    return blobToDataUrl(blob);
  }
}
