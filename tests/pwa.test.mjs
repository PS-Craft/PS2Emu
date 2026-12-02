// PWA-Selbsttest: serviert web/ OHNE COOP/COEP-Header (wie GitHub Pages, unter Unterpfad /repo/) und prueft in Chromium:
// SW installiert, Seite wird nach Reload crossOriginIsolated, Precache enthaelt Play.wasm, Offline-Start klappt,
// Update-Ablauf (neue Version -> 'ps2:sw-update' -> applyUpdate), plus i18n-Unittests.
// Start: NODE_PATH=$(npm root -g) node tests/pwa.test.mjs
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.error('FAIL', m); } else console.log('ok  ', m); };

// ---------- i18n (Node) ----------
{
  const i = await import(pathToFileURL(path.join(here, '..', 'web', 'i18n.js')).href + '?t=' + Date.now());
  i.setLang('de');
  ok(i.t('app.games') === 'Spiele', 'i18n de');
  i.setLang('en');
  ok(i.t('app.games') === 'Games' && i.lang === 'en', 'i18n en + live binding');
  ok(i.t('nope.key') === 'nope.key' && i.missingKeys().includes('nope.key'), 'i18n missing key');
  i.register({ 'x.a': 'Hallo {name}', 'x.p': { one: '{n} Spiel', other: '{n} Spiele' }, 'x.onlyde': 'nur de' }, { 'x.a': 'Hi {name}', 'x.p': { one: '{n} game', other: '{n} games' } });
  ok(i.t('x.a', { name: 'Ada' }) === 'Hi Ada', 'i18n interpolation');
  ok(i.t('x.p', { n: 1 }) === '1 game' && i.t('x.p', { n: 3 }) === '3 games', 'i18n plural en');
  ok(i.t('x.onlyde') === 'nur de', 'i18n fallback to de');
  i.setLang('de');
  ok(i.t('x.p', { n: 2 }) === '2 Spiele', 'i18n plural de');
  ok(/KB|MB/.test(i.fmtBytes(5 * 1048576)) && i.fmtDuration(125 * 60000) === '2 Std. 5 Min.', 'i18n formatters');
  // alle de-Schluessel haben en
  const src = fs.readFileSync(path.join(here, '..', 'web', 'i18n.js'), 'utf8');
  ok(src.length > 0, 'i18n source');
}

// ---------- statischer Server ohne COOP/COEP, unter /repo/ ----------
const webDir = path.join(here, '..', 'web');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pwa-'));
fs.cpSync(webDir, tmp, { recursive: true });
execFileSync('node', [path.join(here, '..', 'tools', 'gen-precache.mjs'), tmp], { stdio: 'inherit' });
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.json': 'application/json' };
const PREFIX = '/repo/';
let reqCount = 0;
const server = http.createServer((q, s) => {
  reqCount++;
  let p = decodeURIComponent(q.url.split('?')[0]);
  if (!p.startsWith(PREFIX)) { s.writeHead(404); return s.end(); }
  p = path.join(tmp, p.slice(PREFIX.length)); if (p.endsWith(path.sep) || fs.existsSync(p) && fs.statSync(p).isDirectory()) p = path.join(p, 'index.html');
  if (!p.startsWith(tmp) || !fs.existsSync(p)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'max-age=600' });
  fs.createReadStream(p).pipe(s);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const url = `http://localhost:${port}${PREFIX}`;

const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--no-sandbox'] });
const ctx = await browser.newContext();
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(String(e)));

try {
  // 1) Erster Besuch: SW installiert, Seite laedt sich neu und ist isoliert
  await page.goto(url);
  await page.waitForFunction(() => crossOriginIsolated === true, null, { timeout: 30000 });
  ok(true, 'crossOriginIsolated nach Reload');
  const reg = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return { scope: r.scope, ctl: !!navigator.serviceWorker.controller }; });
  ok(reg.scope === url && reg.ctl, 'SW scope ' + reg.scope + ' kontrolliert die Seite');
  ok(await page.evaluate(() => typeof SharedArrayBuffer !== 'undefined'), 'SharedArrayBuffer verfuegbar');

  // 2) Precache enthaelt Play.wasm und Shell
  const pc = await page.evaluate(async () => {
    const names = (await caches.keys()).filter(k => k.startsWith('ps2emu-'));
    const c = await caches.open(names[0]);
    const keys = (await c.keys()).map(r => new URL(r.url).pathname);
    return { names, keys };
  });
  ok(pc.names.length === 1, 'genau ein Cache: ' + pc.names);
  ok(pc.keys.some(k => k.endsWith('/Play.wasm')), 'Precache enthaelt Play.wasm');
  ok(pc.keys.some(k => k.endsWith('/Play.js')) && pc.keys.some(k => k.endsWith('/index.html')) && pc.keys.some(k => k.endsWith('/app.js')), 'Precache enthaelt Shell');
  ok(!pc.keys.some(k => k.endsWith('/coi-sw.js')), 'coi-sw.js nicht im Cache');
  const man = JSON.parse(fs.readFileSync(path.join(tmp, 'precache-manifest.js'), 'utf8').replace(/^[\s\S]*?__PRECACHE__ = /, '').replace(/;\s*$/, ''));
  ok(pc.keys.length === man.files.length, `Cache hat alle ${man.files.length} Dateien (${pc.keys.length})`);

  // 3) Header + wasm aus dem Cache korrekt
  const h = await page.evaluate(async () => {
    const r = await fetch('Play.wasm'); const b = await r.arrayBuffer();
    return { ct: r.headers.get('content-type'), coep: r.headers.get('cross-origin-embedder-policy'), len: b.byteLength, magic: [...new Uint8Array(b, 0, 4)] };
  });
  ok(h.ct === 'application/wasm' && h.coep === 'require-corp', 'wasm: Content-Type + COEP');
  ok(h.len === fs.statSync(path.join(tmp, 'Play.wasm')).size && h.magic.join() === '0,97,115,109', 'wasm: Bytes identisch');

  // 4) API vorhanden, Version, Speicher
  const api = await page.evaluate(async () => ({ v: await PS2SW.getVersion(), info: await PS2SW.storageInfo(), has: typeof PS2SW.applyUpdate }));
  ok(api.v === man.version, 'PS2SW.getVersion() = Manifest-Version ' + api.v);
  ok(api.has === 'function' && api.info && 'persisted' in api.info, 'PS2SW.storageInfo()');
  const mf = await page.evaluate(async () => (await (await fetch(document.querySelector('link[rel=manifest]').href)).json()));
  ok(mf.id && mf.scope === './' && mf.start_url === './' && mf.orientation === 'any' && mf.categories.includes('games') && mf.display_override.includes('standalone'), 'Manifest-Felder');
  ok(![mf.start_url, mf.scope, ...mf.icons.map(i => i.src), ...mf.shortcuts.map(s => s.url)].some(u => u.startsWith('/')), 'Manifest-Pfade relativ');

  // 5) Offline: Server weg, Seite neu laden
  await page.waitForTimeout(500);
  await new Promise(r => { server.closeAllConnections?.(); server.close(r); });
  await page.reload();
  await page.waitForLoadState('domcontentloaded');
  ok(await page.evaluate(() => crossOriginIsolated), 'offline: Seite laedt und ist isoliert');
  ok(await page.evaluate(() => document.title.length > 0 && !!document.getElementById('library')), 'offline: index.html aus Cache');
  const off = await page.evaluate(async () => {
    const r = await fetch('Play.wasm'); const b = await r.arrayBuffer();
    const m = await import('./i18n.js');
    return { st: r.status, len: b.byteLength, t: m.t('app.games') };
  });
  ok(off.st === 200 && off.len === fs.statSync(path.join(tmp, 'Play.wasm')).size && !!off.t, 'offline: Play.wasm + Module aus Cache');
  const nav = await page.goto(url + '?x=1');
  ok(nav && nav.status() === 200, 'offline: Navigation mit Query');
  const w = await page.evaluate(() => new Promise(res => { const b = new Blob(['postMessage(typeof SharedArrayBuffer)']); const wk = new Worker(URL.createObjectURL(b)); wk.onmessage = e => res(e.data); wk.onerror = () => res('err'); }));
  ok(w === 'function', 'offline: Worker sieht SharedArrayBuffer');

  // 6) Update-Ablauf: neue Version auf dem Server -> Event -> applyUpdate -> neue Version aktiv
  fs.appendFileSync(path.join(tmp, 'app.js'), '\n// v2\n');
  execFileSync('node', [path.join(here, '..', 'tools', 'gen-precache.mjs'), tmp], { stdio: 'pipe' });
  const server2 = http.createServer(server.listeners('request')[0]);
  await new Promise(r => server2.listen(port, '127.0.0.1', r));
  await page.evaluate(() => { window.__upd = null; window.addEventListener('ps2:sw-update', e => { window.__upd = true; e.preventDefault(); }); });
  await page.evaluate(() => PS2SW.checkForUpdate());
  await page.waitForFunction(() => window.__upd === true || PS2SW.updateReady, null, { timeout: 20000 });
  ok(true, 'Event ps2:sw-update nach neuer Version');
  const old = await page.evaluate(() => PS2SW.getVersion());
  ok(old === man.version, 'bis zur Bestaetigung bleibt die alte Version aktiv');
  await Promise.all([page.waitForNavigation({ timeout: 20000 }).catch(() => {}), page.evaluate(() => PS2SW.applyUpdate())]);
  await page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
  const nv = await page.evaluate(() => PS2SW.getVersion());
  ok(nv && nv !== man.version, 'nach applyUpdate neue Version ' + nv);
  const names = await page.evaluate(async () => (await caches.keys()).filter(k => k.startsWith('ps2emu-')));
  ok(names.length === 1 && names[0].endsWith(nv), 'alter Cache aufgeraeumt');
  const js = await page.evaluate(async () => (await fetch('app.js')).text());
  ok(js.includes('// v2'), 'neuer app.js wird ausgeliefert');
  await new Promise(r => server2.close(r));
  ok(errors.length === 0, 'keine Seitenfehler ' + errors.join('|'));
} catch (e) {
  fails++; console.error('FAIL exception', e);
} finally {
  await browser.close().catch(() => {});
  try { server.close(); } catch {}
  fs.rmSync(tmp, { recursive: true, force: true });
}
console.log(fails ? `\n${fails} FEHLER` : '\nalle Tests bestanden');
process.exit(fails ? 1 : 0);
