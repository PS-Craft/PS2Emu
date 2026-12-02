// JS-Seite des Disc-Image-Lesers. Play! ruft read/getFileSize/isDone aus einem WASM-Thread auf (synchron proxied
// auf den Main-Thread) und pollt isDone(). Statt pro 2-KB-Sektor ein Blob zu lesen, liest dieser Leser große,
// ausgerichtete Blöcke, hält sie in einem LRU-Cache und liest sequenziell voraus.
const CHUNK = 4 * 1024 * 1024;     // 4 MiB pro Block
const MAX_CHUNKS = 24;             // ~96 MiB Cache

export default class DiscImageDevice {
  constructor(module){ this.module = module; this.doneFlag = false; this.file = null; this._reset(); }
  _reset(){ this.cache = new Map(); this.pending = new Map(); this.lastChunk = -2; this.stats = { reads: 0, hits: 0, bytes: 0 }; }
  setFile(file){ this.file = file; this._reset(); }
  getFileSize(){ if(!this.file) throw new Error("No file set."); return this.file.size; }
  isDone(){ return this.doneFlag; }

  _chunk(i){
    const hit = this.cache.get(i);
    if(hit){ this.cache.delete(i); this.cache.set(i, hit); return hit; }
    let p = this.pending.get(i);
    if(!p){
      const start = i * CHUNK, file = this.file;
      p = file.slice(start, Math.min(file.size, start + CHUNK)).arrayBuffer().then(buf => {
        if(file !== this.file) return new Uint8Array(0);
        const u8 = new Uint8Array(buf);
        this.cache.set(i, u8); this.pending.delete(i); this.stats.bytes += u8.length;
        while(this.cache.size > MAX_CHUNKS) this.cache.delete(this.cache.keys().next().value);
        return u8;
      });
      this.pending.set(i, p);
    }
    return p;
  }

  read(dstPtr, offset, size){
    if(!this.file) throw new Error("No file set.");
    this.doneFlag = false; this.stats.reads++;
    const end = Math.min(offset + size, this.file.size);
    const first = Math.floor(offset / CHUNK), last = Math.floor((Math.max(end, offset + 1) - 1) / CHUNK);
    const finish = async () => {
      for(let i = first; i <= last; i++){
        const c = this.cache.get(i) || await this._chunk(i);
        const cs = i * CHUNK;
        const from = Math.max(offset, cs), to = Math.min(end, cs + c.length);
        if(to > from) this.module.HEAPU8.set(c.subarray(from - cs, to - cs), dstPtr + (from - offset));
      }
      // Sequenzielles Lesen erkennen und den nächsten Block vorladen.
      if(first === this.lastChunk || first === this.lastChunk + 1){
        const next = last + 1;
        if(next * CHUNK < this.file.size && !this.cache.has(next)) this._chunk(next);
      }
      this.lastChunk = last;
      this.doneFlag = true;
    };
    if(first === last && this.cache.has(first)){ this.stats.hits++; finish(); return; }   // Cache-Treffer: kein Warten
    finish().catch(e => { console.error("Disc read failed", e); this.doneFlag = true; });
  }
}
