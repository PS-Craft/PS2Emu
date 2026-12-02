// Selbsttest fuer web/library.js: readSerial/makeCover in Node, Library gegen echtes OPFS in Chromium.
// Start: NODE_PATH=$(npm root -g) node tests/library.test.mjs
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.join(here, '..', 'web');
const { readSerial, makeCover } = await import(pathToFileURL(path.join(webDir, 'library.js')).href);

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } else console.log('ok  ', m); };

// ---- synthetische ISO ----
function buildIso({ boot = 'cdrom0:\\SLUS_123.45;1', ss = 2048, off = 0, sysName = 'SYSTEM.CNF;1', head = null }) {
  const sectors = 24;
  const img = new Uint8Array(sectors * ss);
  const put = (lba, bytes, at = 0) => img.set(bytes, lba * ss + off + at);
  const enc = s => new TextEncoder().encode(s);
  const pvd = new Uint8Array(2048);
  pvd[0] = 1; pvd.set(enc('CD001'), 1); pvd[6] = 1;
  const rec = (lba, size, flags, name) => {
    const n = enc(name); const len = 33 + n.length + (n.length % 2 === 0 ? 1 : 0);
    const r = new Uint8Array(len); const dv = new DataView(r.buffer);
    r[0] = len; dv.setUint32(2, lba, true); dv.setUint32(6, lba, false); dv.setUint32(10, size, true); dv.setUint32(14, size, false);
    r[25] = flags; r[32] = n.length; r.set(n, 33); return r;
  };
  pvd.set(rec(18, 2048, 2, '\0').subarray(0, 34), 156);
  put(16, pvd);
  const cnfText = enc(`${boot ? 'BOOT2 = ' + boot : ''}\r\nVER = 1.00\r\nVMODE = NTSC\r\n`);
  const dir = new Uint8Array(2048); let p = 0;
  for (const r of [rec(18, 2048, 2, '\0'), rec(18, 2048, 2, '\x01'), rec(19, 10, 0, 'README.TXT;1'), rec(20, cnfText.length, 0, sysName)]) { dir.set(r, p); p += r.length; }
  put(18, dir);
  put(20, cnfText);
  if (head) img.set(enc(head), 0);
  return img;
}
const file = (u8, name = 'game.iso') => new File([u8], name);

ok(await readSerial(file(buildIso({}))) === 'SLUS_123.45', 'readSerial 2048');
ok(await readSerial(file(buildIso({ ss: 2352, off: 24 }), 'g.bin')) === 'SLUS_123.45', 'readSerial 2352 mode2 (offset 24)');
ok(await readSerial(file(buildIso({ ss: 2352, off: 16 }), 'g.bin')) === 'SLUS_123.45', 'readSerial 2352 mode1 (offset 16)');
ok(await readSerial(file(buildIso({ boot: 'cdrom0:\\SLES_500.12;1' }))) === 'SLES_500.12', 'readSerial PAL');
ok(await readSerial(file(buildIso({ boot: 'cdrom0:\\SCUS971.99;1' }))) === 'SCUS_971.99', 'readSerial normalises SCUS971.99');
ok(await readSerial(file(buildIso({ boot: 'cdrom0:\\SLPS_250.12;1' }))) === 'SLPS_250.12', 'readSerial SLPS');
ok(await readSerial(file(buildIso({ boot: null }))) === null, 'no BOOT2 -> null');
ok(await readSerial(file(buildIso({ sysName: 'OTHER.CNF;1' }))) === null, 'no SYSTEM.CNF -> null');
ok(await readSerial(file(buildIso({}), 'game.chd')) === null, '.chd -> null');
ok(await readSerial(file(buildIso({ head: 'MComprHD' }), 'game.bin')) === null, 'CHD magic -> null');
ok(await readSerial(file(buildIso({ head: 'CISO' }), 'game.iso')) === null, 'CSO magic -> null');
ok(await readSerial(file(new Uint8Array(100000), 'x.iso')) === null, 'garbage -> null');
ok(await readSerial(file(new Uint8Array(10), 'x.iso')) === null, 'tiny -> null');

const c1 = makeCover('Gran Turismo 4', 'SCUS_973.28'), c2 = makeCover('Other', 'SCUS_973.28'), c3 = makeCover('Gran Turismo 4', 'SLES_500.12');
ok(c1.startsWith('data:image/svg+xml'), 'cover is svg data url');
ok(c1 === makeCover('Gran Turismo 4', 'SCUS_973.28'), 'cover deterministic');
ok(c1 !== c3 && c2 !== c3, 'cover varies by serial');
ok(decodeURIComponent(makeCover('A <b> & "c"', null)).includes('&lt;b&gt;'), 'cover escapes XML');

// ---- Browser-Teil ----
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><title>t</title>'); }
  const f = path.join(webDir, u);
  if (!f.startsWith(webDir) || !fs.existsSync(f)) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', f.endsWith('.js') ? 'text/javascript' : 'text/plain'); res.end(fs.readFileSync(f));
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on('pageerror', e => { fails++; console.error('pageerror', e.message); });
  await page.goto(`http://localhost:${port}/`);
  const iso = Array.from(buildIso({}));
  const res = await page.evaluate(async (isoBytes) => {
    const { Library } = await import('/library.js');
    const out = {};
    const isoFile = new File([new Uint8Array(isoBytes)], 'Test_Game (USA).iso');
    for (const forceWorker of [false, true]) {
      const lib = new Library({ dirName: 'lt' + forceWorker, dbName: 'lt' + forceWorker, forceWorker });
      await lib.init();
      const k = forceWorker ? 'w' : 'n';
      out[k + 'persistent'] = lib.persistent;
      const prog = [];
      const e = await lib.add(isoFile, { onProgress: (d, t) => prog.push([d, t]) });
      out[k + 'entry'] = e; out[k + 'prog'] = prog;
      const dup = await lib.add(isoFile); out[k + 'dup'] = dup.id === e.id;
      const f = await lib.getFile(e.id);
      const a = new Uint8Array(await f.arrayBuffer());
      out[k + 'same'] = a.length === isoBytes.length && a.every((v, i) => v === isoBytes[i]);
      await lib.rename(e.id, 'Mein Spiel'); await lib.touch(e.id); await lib.addPlayTime(e.id, 1500); await lib.addPlayTime(e.id, 500);
      await lib.setSettings(e.id, { speed: 200 });
      const png = await (await fetch('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==')).blob();
      await lib.setCover(e.id, png);
      // Persistenz: neue Instanz
      const lib2 = new Library({ dirName: 'lt' + forceWorker, dbName: 'lt' + forceWorker, forceWorker });
      await lib2.init();
      const l = await lib2.list();
      out[k + 'list'] = l.map(x => ({ title: x.title, serial: x.serial, ptm: x.playTimeMs, lp: x.lastPlayed > 0, cover: (x.coverDataUrl || '').slice(0, 15) }));
      out[k + 'settings'] = await lib2.getSettings(e.id);
      await lib2.remove(e.id);
      out[k + 'afterRemove'] = (await lib2.list()).length;
      let threw = false; try { await lib2.getFile(e.id); } catch (_) { threw = true; }
      out[k + 'threw'] = threw;
    }
    // grosse Datei: 256 MiB (lazy Blob aus 1-MiB-Teilen), Fortschritt monoton, Header = ISO
    const lib = new Library({ dirName: 'ltbig', dbName: 'ltbig' }); await lib.init();
    const mb = new Uint8Array(1 << 20);
    const parts = [new Uint8Array(isoBytes)]; const total = 256 * 1048576;
    parts.push(new Uint8Array(1048576 * 1 - isoBytes.length % 1048576 || 0));
    let size = parts[0].length + parts[1].length;
    while (size < total) { parts.push(mb); size += mb.length; }
    const big = new File(parts, 'big.iso');
    let last = 0, mono = true, calls = 0;
    const t0 = performance.now();
    const be = await lib.add(big, { onProgress: (d) => { if (d < last) mono = false; last = d; calls++; } });
    out.big = { size: be.size === big.size, mono, calls, last: last === big.size, serial: be.serial, ms: Math.round(performance.now() - t0) };
    const bf = await lib.getFile(be.id); out.big.stored = bf.size === big.size;
    await lib.remove(be.id);
    // Abbruch
    const ac = new AbortController(); ac.abort();
    let aborted = false; try { await lib.add(new File([mb, mb], 'abort.iso'), { signal: ac.signal }); } catch (e) { aborted = e.name === 'AbortError'; }
    out.aborted = aborted && (await lib.list()).length === 0;
    // Fallback ohne OPFS
    const orig = navigator.storage.getDirectory;
    Object.defineProperty(navigator.storage, 'getDirectory', { value: undefined, configurable: true });
    const lm = new Library({ dbName: 'ltmem' }); await lm.init();
    const me = await lm.add(new File([new Uint8Array(isoBytes)], 'mem.iso'));
    out.mem = { persistent: lm.persistent, size: (await lm.getFile(me.id)).size === isoBytes.length, serial: me.serial };
    return out;
  }, iso);

  for (const k of ['n', 'w']) {
    const tag = k === 'n' ? 'createWritable' : 'worker';
    ok(res[k + 'persistent'], `[${tag}] OPFS available`);
    ok(res[k + 'entry'].serial === 'SLUS_123.45' && res[k + 'entry'].title === 'Test Game', `[${tag}] entry serial/title: ${res[k + 'entry'].title}`);
    ok(res[k + 'prog'].length >= 1 && res[k + 'prog'].at(-1)[0] === res[k + 'prog'].at(-1)[1], `[${tag}] progress reaches 100%`);
    ok(res[k + 'dup'], `[${tag}] duplicate add returns existing`);
    ok(res[k + 'same'], `[${tag}] stored bytes identical`);
    const l = res[k + 'list'][0];
    ok(res[k + 'list'].length === 1 && l.title === 'Mein Spiel' && l.ptm === 2000 && l.lp && l.cover.startsWith('data:image/jpeg'), `[${tag}] persisted metadata ${JSON.stringify(l)}`);
    ok(res[k + 'settings'].speed === 200, `[${tag}] per-game settings`);
    ok(res[k + 'afterRemove'] === 0 && res[k + 'threw'], `[${tag}] remove`);
  }
  const b = res.big;
  ok(b.size && b.stored && b.mono && b.last && b.calls >= 32 && b.serial === 'SLUS_123.45', `256 MiB streamed (${b.ms} ms, ${b.calls} chunks)`);
  ok(res.aborted, 'abort cleans up');
  ok(res.mem.persistent === false && res.mem.size && res.mem.serial === 'SLUS_123.45', 'in-memory fallback without OPFS');
} finally {
  await browser.close(); server.close();
}
console.log(fails ? `\n${fails} FAILED` : '\nall passed');
process.exit(fails ? 1 : 0);
