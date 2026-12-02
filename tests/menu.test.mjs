// Tests fuer web/menu.js + web/states.js (Playwright/Chromium, Fake-Core/Library/Input).
// Start: NODE_PATH=$(npm root -g) node tests/menu.test.mjs  [SHOTS=/pfad fuer Screenshots]
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, '..', 'web');
const SHOTS = process.env.SHOTS || '';
const types = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' };
const PAGE = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/css/menu.css"><style>body{margin:0;background:#1a1a2e;color:#fff;font-family:system-ui}#outputCanvas{width:640px;height:480px;display:block}</style></head>
<body><canvas id="outputCanvas" width="640" height="480" tabindex="0"></canvas><div id="menu-root"></div><button id="opener">open</button></body></html>`;
const srv = http.createServer((q, s) => {
  const u = q.url.split('?')[0];
  if (u === '/t.html') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(PAGE); }
  const p = path.join(web, u);
  if (!p.startsWith(web) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(s);
});
await new Promise((r) => srv.listen(0, r));
const base = `http://localhost:${srv.address().port}`;
const browser = await chromium.launch();
let n = 0; const ok = (m) => console.log('ok', ++n, m);
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };

async function fresh(viewport = { width: 1024, height: 768 }, opts = {}) {
  const ctx = await browser.newContext({ viewport, acceptDownloads: true, locale: 'de-DE', ...opts });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.goto(base + '/t.html');
  await page.evaluate(async () => {
    const S = await import('/states.js'); const M = await import('/menu.js');
    window.S = S; window.M = M;
    // Fake-FS + Fake-Core
    const files = new Map();
    const FS = {
      mkdir(p) { if (FS.dirs.has(p)) throw new Error('EEXIST'); FS.dirs.add(p); }, dirs: new Set(),
      writeFile(p, b) { files.set(p, new Uint8Array(b)); }, readFile(p) { if (!files.has(p)) throw new Error('ENOENT'); return files.get(p); },
      unlink(p) { if (!files.delete(p)) throw new Error('ENOENT'); },
    };
    let counter = 0;
    const mod = {
      FS, calls: [], paused: false, files, failSave: false,
      saveState(p) { this.calls.push(['saveState', p]); if (this.failSave) return false; FS.writeFile(p, new TextEncoder().encode('STATE' + (++counter))); return true; },
      loadState(p) { const b = FS.readFile(p); this.loaded = new TextDecoder().decode(b); this.calls.push(['loadState', p]); return true; },
      pause() { this.paused = true; this.calls.push(['pause']); }, resume() { this.paused = false; this.calls.push(['resume']); },
      isPaused() { return this.paused; }, reset() { this.calls.push(['reset']); },
      setSpeed(v) { this.calls.push(['setSpeed', v]); }, setResolutionFactor(v) { this.calls.push(['setResolutionFactor', v]); },
      setAspectMode(v) { this.calls.push(['setAspectMode', v]); }, setMuted(v) { this.calls.push(['setMuted', v]); },
    };
    const gs = {};
    const library = {
      list: async () => [{ id: 'g1', title: 'Gran Turismo 4' }, { id: 'g2', title: 'ICO' }],
      getSettings: async (id) => JSON.parse(JSON.stringify(gs[id] || {})), setSettings: async (id, o) => { gs[id] = JSON.parse(JSON.stringify(o)); }, gs,
    };
    class FakeInput extends EventTarget {
      constructor() { super(); this.calls = []; this.canvas = document.getElementById('outputCanvas'); this.b = { gamepad: { 0: 'Cross', 1: 'Circle', 16: 'Menu' }, keyboard: { KeyZ: 'Cross', Escape: 'Menu' }, deadzone: 0.15 }; this.pads = ['Xbox Wireless Controller (STANDARD GAMEPAD)']; this.next = null; }
      enableTouch(v) { this.calls.push(['enableTouch', v]); } setOpacity(v) { this.calls.push(['setOpacity', v]); } setHaptics(v) { this.calls.push(['setHaptics', v]); }
      setPaused(v) { this.calls.push(['setPaused', v]); } enterLayoutEditor() { this.calls.push(['enterLayoutEditor']); }
      getConnectedPads() { return this.pads.slice(); } getBindings() { return JSON.parse(JSON.stringify(this.b)); }
      setBinding(d, k, a) { this.calls.push(['setBinding', d, k, a]); if (a === null) delete this.b[d][k]; else this.b[d][k] = a; }
      setDeadzone(v) { this.calls.push(['setDeadzone', v]); this.b.deadzone = v; } resetBindings() { this.calls.push(['resetBindings']); }
      captureNext() { return Promise.resolve(this.next); }
    }
    // Canvas mit sichtbarem Inhalt
    const c = document.getElementById('outputCanvas'), g = c.getContext('2d');
    const gr = g.createLinearGradient(0, 0, 640, 480); gr.addColorStop(0, '#e63946'); gr.addColorStop(1, '#1d3557'); g.fillStyle = gr; g.fillRect(0, 0, 640, 480);
    const input = new FakeInput();
    const states = new S.StateManager(mod, library, { store: new S.MemoryStore() });
    const menu = new M.PauseMenu({ root: document.getElementById('menu-root'), mod, states, library, input });
    Object.assign(window, { mod, library, input, states, menu });
  });
  return { ctx, page, errs };
}

// ================= reine Logik: Einstellungen =================
{
  const { page, ctx, errs } = await fresh();
  const r = await page.evaluate(() => {
    const { mergeSettings, sanitizeSettings, DEFAULTS } = window.M;
    return {
      def: mergeSettings({}, null),
      g: mergeSettings({ speed: 150, muted: true }, null),
      noPer: mergeSettings({ speed: 150 }, { perGame: false, values: { speed: 300 } }),
      per: mergeSettings({ speed: 150, muted: true }, { perGame: true, values: { speed: 300, resolution: 3 } }),
      bad: sanitizeSettings({ speed: 9999, resolution: 0, aspect: 7, muted: 'x', opacity: 5, foo: 1, touch: false }),
      nul: sanitizeSettings(null), DEFAULTS,
    };
  });
  assert.deepEqual(r.def, r.DEFAULTS); ok('merge: Standard');
  assert.equal(r.g.speed, 150); assert.equal(r.g.muted, true); assert.equal(r.g.resolution, 1); ok('merge: global ueberschreibt Standard');
  assert.equal(r.noPer.speed, 150); ok('merge: Spiel-Werte ohne perGame ignoriert');
  assert.equal(r.per.speed, 300); assert.equal(r.per.resolution, 3); assert.equal(r.per.muted, true); ok('merge: perGame ueberschreibt, Rest bleibt global');
  assert.deepEqual(r.bad, { speed: 400, resolution: 1, opacity: 1, touch: false }); assert.deepEqual(r.nul, {}); ok('sanitize klemmt/verwirft ungueltig');
  assert.deepEqual(errs, []); await ctx.close();
}

// ================= StateManager =================
{
  const { page, ctx, errs } = await fresh();
  const r = await page.evaluate(async () => {
    const out = {};
    const bytes = (b) => new TextDecoder().decode(b);
    out.save1 = await states.saveSlot('SLUS_123.45', 1, document.getElementById('outputCanvas'));
    out.dirMade = mod.FS.dirs.has('/states');
    out.leftover = mod.files.size; // Datei nach dem Speichern wieder aus dem FS entfernt
    out.save3 = await states.saveSlot('SLUS_123.45', 3);
    out.saveAuto = await states.saveSlot('SLUS_123.45', 'auto');
    out.other = await states.saveSlot('OTHER', 1);
    let list = await states.list('SLUS_123.45');
    out.order = list.map((x) => x.slot); out.thumb = list.find((x) => x.slot === 1).thumbDataUrl; out.thumb3 = list.find((x) => x.slot === 3).thumbDataUrl;
    out.size = list[1].size; out.timeOk = list.every((x) => Math.abs(Date.now() - x.time) < 5000);
    // Thumbnail-Abmessungen und Inhalt pruefen
    const img = new Image(); img.src = out.thumb; await img.decode(); out.tw = img.naturalWidth; out.th = img.naturalHeight;
    const cc = document.createElement('canvas'); cc.width = 8; cc.height = 6; const gg = cc.getContext('2d'); gg.drawImage(img, 0, 0, 8, 6); out.px = [...gg.getImageData(0, 0, 1, 1).data];
    // Round trip: Slot 3 enthaelt anderen Inhalt als Slot 1
    out.load1 = await states.loadSlot('SLUS_123.45', 1); out.l1 = mod.loaded;
    out.load3 = await states.loadSlot('SLUS_123.45', 3); out.l3 = mod.loaded;
    out.loadAuto = await states.loadSlot('SLUS_123.45', 'auto'); out.lA = mod.loaded;
    out.loadEmpty = await states.loadSlot('SLUS_123.45', 5);
    out.loadOther = await states.loadSlot('OTHER', 1); out.lO = mod.loaded;
    out.leftover2 = mod.files.size;
    // Ueberschreiben
    await states.saveSlot('SLUS_123.45', 1, document.getElementById('outputCanvas')); await states.loadSlot('SLUS_123.45', 1); out.lOver = mod.loaded;
    // Fehler im Core
    mod.failSave = true; out.saveFail = await states.saveSlot('SLUS_123.45', 2); mod.failSave = false;
    out.has2 = (await states.list('SLUS_123.45')).some((x) => x.slot === 2);
    // ungueltige Slots
    out.bad = []; for (const s of [0, 9, 'x', 1.5]) { try { await states.saveSlot('g', s); out.bad.push('ok'); } catch { out.bad.push('throw'); } }
    // Loeschen
    await states.delete('SLUS_123.45', 3); out.afterDel = (await states.list('SLUS_123.45')).map((x) => x.slot);
    out.loadDeleted = await states.loadSlot('SLUS_123.45', 3);
    // leeres Canvas -> kein Thumbnail, Save klappt trotzdem
    const blank = document.createElement('canvas'); blank.width = 64; blank.height = 48;
    out.saveBlank = await states.saveSlot('BL', 1, blank); out.blankThumb = (await states.list('BL'))[0].thumbDataUrl;
    // gleichzeitige Saves werden serialisiert (keine Ueberlappung/Fehler)
    const rs = await Promise.all([1, 2, 3, 4].map((s) => states.saveSlot('PAR', s))); out.par = rs; out.parList = (await states.list('PAR')).length;
    // Gespeicherte Bytes sind wirklich Kopien (nicht FS-Referenz)
    out.callsLoad = mod.calls.filter((c) => c[0] === 'loadState').every((c) => c[1].startsWith('/states/'));
    // Pfad-Saeuberung
    await states.saveSlot('../../etc/pass wd', 1); out.paths = mod.calls.filter((c) => c[0] === 'saveState').map((c) => c[1]).filter((p) => p.includes('etc'));
    // IndexedDB-Store
    const idb = new S.IdbStore('ps2emu-test-' + Math.random());
    const sm = new S.StateManager(mod, null, { store: idb });
    out.idbSave = await sm.saveSlot('IDB', 2, document.getElementById('outputCanvas'));
    const sm2 = new S.StateManager(mod, null, { store: idb }); // "neue Sitzung"
    out.idbList = (await sm2.list('IDB')).map((x) => [x.slot, !!x.thumbDataUrl]);
    out.idbLoad = await sm2.loadSlot('IDB', 2); out.idbLoaded = mod.loaded.startsWith('STATE');
    await sm2.delete('IDB', 2); out.idbDel = (await sm2.list('IDB')).length;
    // kaputter Store -> Fallback im Speicher
    const broken = { put: async () => { throw new Error('quota'); }, get: async () => { throw new Error('x'); }, del: async () => { throw new Error('x'); }, all: async () => { throw new Error('x'); } };
    const sb = new S.StateManager(mod, null, { store: broken });
    out.brokenSave = await sb.saveSlot('BRK', 1); out.brokenList = (await sb.list('BRK')).length; out.brokenLoad = await sb.loadSlot('BRK', 1);
    // Autosave: pausiert Core kurz, Slot 'auto' entsteht
    mod.calls.length = 0; sm.canvas = document.getElementById('outputCanvas');
    await sm._auto === null; sm._auto = { gameId: 'AUTO', intervalMs: 10000 }; await sm._autosaveTick(false);
    out.autoSeq = mod.calls.map((c) => c[0]); out.autoList = (await sm.list('AUTO')).map((x) => x.slot);
    // pausiert (Menue offen): Intervall-Tick tut nichts, Sichtbarkeitswechsel (force) speichert
    mod.paused = true; mod.calls.length = 0; await sm._autosaveTick(false); out.autoSkipped = mod.calls.length === 0;
    await sm._autosaveTick(true); out.autoForced = mod.calls.map((c) => c[0]); out.stillPaused = mod.paused;
    await sm.startAutosave('X', 20); out.timerSet = !!sm._timer; out.minInterval = sm._auto.intervalMs; sm.stopAutosave(); out.timerCleared = sm._timer === null;
    return out;
  });
  assert.equal(r.save1, true); assert.equal(r.dirMade, true); assert.equal(r.leftover, 0); ok('saveSlot legt /states an und raeumt FS-Datei auf');
  assert.deepEqual(r.order, ['auto', 1, 3]); ok('list: auto zuerst, dann Slots aufsteigend, nur dieses Spiel');
  assert.ok(r.thumb.startsWith('data:image/jpeg')); assert.equal(r.tw, 320); assert.equal(r.th, 240); assert.ok(r.px[0] > r.px[2]); ok('Thumbnail JPEG 320x240 aus Canvas (rot links oben)');
  assert.equal(r.thumb3, null); ok('ohne Canvas kein Thumbnail');
  assert.ok(r.size > 4 && r.timeOk); ok('list: size/time');
  assert.equal(r.l1, 'STATE1'); assert.equal(r.l3, 'STATE2'); assert.equal(r.lA, 'STATE3'); assert.equal(r.lO, 'STATE4'); ok('Round trip: jeder Slot liefert genau seine Bytes');
  assert.equal(r.loadEmpty, false); assert.equal(r.leftover2, 0); ok('leerer Slot -> false, FS bleibt sauber');
  assert.equal(r.lOver, 'STATE5'); ok('Ueberschreiben ersetzt den Inhalt');
  assert.equal(r.saveFail, false); assert.equal(r.has2, false); ok('Core-Fehler -> false, nichts gespeichert');
  assert.deepEqual(r.bad, ['throw', 'throw', 'throw', 'throw']); ok('ungueltige Slots lehnen ab');
  assert.deepEqual(r.afterDel, ['auto', 1]); assert.equal(r.loadDeleted, false); ok('delete');
  assert.equal(r.saveBlank, true); assert.equal(r.blankThumb, null); ok('leeres Canvas: Save ok, kein Thumbnail');
  assert.deepEqual(r.par, [true, true, true, true]); assert.equal(r.parList, 4); ok('parallele Saves serialisiert');
  assert.equal(r.paths.length, 1); assert.ok(!r.paths[0].slice('/states/'.length).includes('/') && !r.paths[0].includes(' ')); ok('Spiel-ID im FS-Pfad bereinigt (kein Verzeichnis-Ausbruch)');
  assert.equal(r.idbSave, true); assert.deepEqual(r.idbList, [[2, true]]); assert.equal(r.idbLoad, true); assert.equal(r.idbLoaded, true); assert.equal(r.idbDel, 0); ok('IndexedDB: persistiert, neue Instanz liest, loescht');
  assert.equal(r.brokenSave, true); assert.equal(r.brokenList, 1); assert.equal(r.brokenLoad, true); ok('kaputte IndexedDB -> Speicher-Fallback');
  assert.deepEqual(r.autoSeq, ['pause', 'saveState', 'resume']); assert.deepEqual(r.autoList, ['auto']); ok('Autosave pausiert Core kurz und schreibt Slot auto');
  assert.equal(r.autoSkipped, true); assert.deepEqual(r.autoForced, ['saveState']); assert.equal(r.stillPaused, true); ok('Autosave: pausiert -> Tick uebersprungen, force bleibt pausiert');
  assert.equal(r.timerSet, true); assert.equal(r.minInterval, 5000); assert.equal(r.timerCleared, true); ok('start/stopAutosave, Mindestintervall 5 s');
  assert.deepEqual(errs, []); await ctx.close();
}

// ================= PauseMenu: Oberflaeche =================
{
  const { page, ctx, errs } = await fresh({ width: 1024, height: 768 });
  const q = (s) => page.locator(s);
  await page.evaluate(() => { window.events = []; for (const e of ['resume', 'quit', 'setting', 'open']) menu.addEventListener(e, (ev) => events.push([e, ev.detail])); });
  await page.evaluate(() => menu.open('g1'));
  await q('.pm-sheet').waitFor();
  assert.equal(await page.evaluate(() => mod.paused), true); ok('open pausiert Core');
  assert.ok((await page.evaluate(() => input.calls)).some((c) => c[0] === 'setPaused' && c[1] === true)); ok('open pausiert Eingabe');
  assert.equal(await q('.pm-large').textContent(), 'Gran Turismo 4'); ok('Grosser Titel = Spieltitel');
  assert.equal(await q('.pm-sheet').getAttribute('role'), 'dialog'); assert.equal(await q('.pm-sheet').getAttribute('aria-modal'), 'true'); ok('ARIA dialog/modal');
  await page.waitForTimeout(450);
  assert.equal(await page.evaluate(() => document.activeElement.classList.contains('pm-resume')), true); ok('Fokus startet auf Fortsetzen');
  await shot(page, 'menu-main');
  // Alle Ziele >= 44pt
  const small = await page.evaluate(() => [...document.querySelectorAll('.pm-row-btn,.pm-seg-btn,.pm-nav-btn,.pm-range')].filter((e) => e.offsetParent && (e.getBoundingClientRect().height < 43.5 || e.getBoundingClientRect().width < 43.5)).map((e) => e.className));
  assert.deepEqual(small, []); ok('Touch-Ziele >= 44pt');
  // Geschwindigkeit 2x
  await q('.pm-seg[aria-label="Geschwindigkeit"] .pm-seg-btn >> nth=3').click();
  assert.deepEqual(await page.evaluate(() => mod.calls.filter((c) => c[0] === 'setSpeed')), [['setSpeed', 200]]); ok('Geschwindigkeit 2x -> setSpeed(200)');
  assert.equal(await q('.pm-seg[aria-label="Geschwindigkeit"] .pm-seg-btn >> nth=3').getAttribute('aria-checked'), 'true'); ok('Segmented aktualisiert aria-checked');
  assert.equal(await q('.pm-seg[aria-label="Geschwindigkeit"] .pm-seg-btn >> nth=0').textContent(), '0,5×'); ok('Deutsche Dezimalformatierung');
  await q('.pm-seg[aria-label="Auflösung"] .pm-seg-btn >> nth=2').click();
  await q('.pm-seg[aria-label="Seitenverhältnis"] .pm-seg-btn >> nth=1').click();
  await q('[role=switch]:has-text("Ton")').click();
  const calls = await page.evaluate(() => mod.calls.map((c) => c.join(':')));
  for (const e of ['setResolutionFactor:3', 'setAspectMode:1', 'setMuted:true']) assert.ok(calls.includes(e), e); ok('Aufloesung/Seitenverhaeltnis/Ton -> Core');
  // Tastatur im Segmented
  await q('.pm-seg[aria-label="Auflösung"] .pm-seg-btn >> nth=2').focus(); await page.keyboard.press('ArrowRight');
  assert.ok((await page.evaluate(() => mod.calls.map((c) => c.join(':')))).includes('setResolutionFactor:4')); ok('Pfeiltasten im Segmented');
  // Touch/Opacity/Haptik
  await q('.pm-range >> nth=0').evaluate((e) => { e.value = 50; e.dispatchEvent(new Event('input', { bubbles: true })); });
  await q('[role=switch]:has-text("Haptisches")').click();
  const ic = await page.evaluate(() => input.calls.map((c) => c.join(':')));
  assert.ok(ic.includes('setOpacity:0.5') && ic.includes('setHaptics:false')); ok('Deckkraft/Haptik -> Input');
  await q('[role=switch]:has-text("Touch-Steuerung")').click();
  assert.equal(await q('.pm-range >> nth=0').isDisabled(), true); assert.equal(await q('.pm-row-btn:has-text("Layout bearbeiten")').isDisabled(), true); ok('Touch aus deaktiviert Folge-Optionen');
  await q('[role=switch]:has-text("Touch-Steuerung")').click();
  // Global persistiert
  const ls = await page.evaluate(() => JSON.parse(localStorage.getItem('ps2emu.menu.v1')));
  assert.equal(ls.speed, 200); assert.equal(ls.resolution, 4); assert.equal(ls.muted, true); ok('Globale Einstellungen in localStorage');
  assert.deepEqual(await page.evaluate(() => library.gs.g1.menu), { perGame: false, values: {} }); ok('perGame aus: keine Spiel-Werte');
  // per-Spiel einschalten, Wert aendern -> global bleibt
  await q('[role=switch]:has-text("Nur für dieses Spiel")').click();
  await q('.pm-seg[aria-label="Geschwindigkeit"] .pm-seg-btn >> nth=4').click();
  await page.waitForTimeout(50);
  const gm = await page.evaluate(() => library.gs.g1.menu); assert.equal(gm.perGame, true); assert.equal(gm.values.speed, 300); assert.equal(gm.values.resolution, 4);
  assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('ps2emu.menu.v1')))).speed, 200); ok('Spiel-Override gespeichert, global unveraendert');
  assert.ok((await page.evaluate(() => events)).some((e) => e[0] === 'setting' && e[1].key === 'speed' && e[1].value === 300)); ok("Event 'setting' {key,value}");
  // Schliessen -> Resume
  await q('.pm-done').click(); await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => mod.paused), false); assert.equal(await q('.pm-overlay').count(), 0); ok('Fertig schliesst, entfernt DOM, setzt Core fort');
  assert.ok((await page.evaluate(() => events)).some((e) => e[0] === 'resume')); ok("Event 'resume'");
  // anderes Spiel nutzt global, nicht Override von g1
  await page.evaluate(() => { mod.calls.length = 0; return menu.applySettings('g2'); });
  const ap = await page.evaluate(() => mod.calls.filter((c) => c[0] === 'setSpeed').map((c) => c[1])); assert.deepEqual(ap, [200]); ok('applySettings: Spiel ohne Override = global');
  await page.evaluate(() => { mod.calls.length = 0; return menu.applySettings('g1'); });
  assert.deepEqual(await page.evaluate(() => mod.calls.filter((c) => c[0] === 'setSpeed').map((c) => c[1])), [300]); ok('applySettings: Spiel mit Override');
  // Neue Instanz liest gespeicherte Werte beim Oeffnen
  await page.evaluate(() => { window.menu2 = new M.PauseMenu({ root: document.getElementById('menu-root'), mod, states, library, input }); return menu2.open('g1'); });
  await q('.pm-sheet').waitFor();
  assert.equal(await q('.pm-seg[aria-label="Geschwindigkeit"] .pm-seg-btn >> nth=4').getAttribute('aria-checked'), 'true'); ok('Oeffnen laedt Per-Spiel-Werte in die UI');
  assert.equal(await q('[role=switch]:has-text("Nur für dieses Spiel")').getAttribute('aria-checked'), 'true'); ok('perGame-Schalter spiegelt Zustand');
  // perGame aus -> zurueck auf global
  await page.evaluate(() => (window.mod.calls.length = 0));
  await q('[role=switch]:has-text("Nur für dieses Spiel")').click();
  assert.equal(await q('.pm-seg[aria-label="Geschwindigkeit"] .pm-seg-btn >> nth=3').getAttribute('aria-checked'), 'true');
  assert.ok((await page.evaluate(() => mod.calls.map((c) => c.join(':')))).includes('setSpeed:200')); ok('perGame aus -> globale Werte wieder aktiv');
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);
  assert.equal(await q('.pm-overlay').count(), 0); ok('Esc schliesst');
  assert.deepEqual(errs, []); await ctx.close();
}

{
  // Zustaende ueber die UI, Reset/Quit-Bestaetigung, Fokusfalle, Backdrop, bereits pausiert
  const { page, ctx, errs } = await fresh({ width: 1024, height: 768 });
  const q = (s) => page.locator(s);
  await page.evaluate(() => { window.events = []; for (const e of ['resume', 'quit']) menu.addEventListener(e, () => events.push(e)); return menu.open('g1'); });
  await q('.pm-sheet').waitFor();
  await q('.pm-row-btn:has-text("Zustand speichern")').click();
  await q('.pm-slot').first().waitFor();
  assert.equal(await q('.pm-slot').count(), 8); assert.equal(await q('.nav-x, .pm-nav-title').first().textContent(), 'Zustand speichern'); ok('Speicher-Seite: 8 Slots, Titel');
  assert.equal(await q('.pm-back').isVisible(), true); ok('Zurueck-Button sichtbar');
  await q('.pm-slot >> nth=1').click();            // Slot 2 leer: kein Overwrite-Dialog
  await page.waitForFunction(() => document.querySelectorAll('.pm-thumb img').length === 1);
  assert.equal(await q('.pm-toast').textContent(), 'Zustand gespeichert'); ok('Speichern in leeren Slot + Toast + Thumbnail');
  await shot(page, 'menu-states');
  await q('.pm-slot >> nth=1').click();            // belegt -> Bestaetigung
  await q('.pm-alert').waitFor();
  assert.ok((await q('.pm-alert-title').textContent()).includes('Slot 2')); ok('Ueberschreiben fragt nach');
  await shot(page, 'menu-alert');
  await page.waitForTimeout(120);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Abbrechen'); ok('Fokus im Alert auf Abbrechen');
  await page.keyboard.press('Escape'); await page.waitForTimeout(250);
  assert.equal(await q('.pm-alert').count(), 0); assert.equal(await q('.pm-sheet').count(), 1); ok('Esc bricht nur den Alert ab');
  assert.equal(await page.evaluate(() => mod.calls.filter((c) => c[0] === 'saveState').length), 1); ok('Abbrechen speichert nicht');
  await q('.pm-slot >> nth=1').click(); await q('.pm-alert').waitFor(); await q('.pm-alert .pm-act >> nth=0').click(); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => mod.calls.filter((c) => c[0] === 'saveState').length), 2); ok('Bestaetigen ueberschreibt');
  // Laden-Seite
  await page.keyboard.press('Escape'); await page.waitForTimeout(100);          // Esc = zurueck (Seite pop)
  assert.equal(await q('.pm-large').count(), 1); ok('Esc auf Unterseite geht zurueck');
  await q('.pm-row-btn:has-text("Zustand laden")').click(); await q('.pm-slot').first().waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.pm-thumb img').length === 1);
  assert.equal(await q('.pm-slot >> nth=0').isDisabled(), true); assert.equal(await q('.pm-slot >> nth=1').isDisabled(), false); ok('Laden: leere Slots deaktiviert');
  await q('.pm-slot >> nth=1').click(); await page.waitForTimeout(400);
  assert.equal(await page.evaluate(() => mod.loaded), 'STATE2'); assert.equal(await q('.pm-overlay').count(), 0); assert.equal(await page.evaluate(() => mod.paused), false); ok('Laden: laedt Bytes, schliesst, setzt fort');
  // Loeschen
  await page.evaluate(() => menu.open('g1')); await q('.pm-sheet').waitFor();
  await q('.pm-row-btn:has-text("Zustand laden")').click(); await page.waitForSelector('.pm-slot-del');
  await q('.pm-slot-del').click(); await q('.pm-alert').waitFor(); await q('.pm-alert .pm-act >> nth=0').click(); await page.waitForTimeout(150);
  assert.equal(await page.evaluate(async () => (await states.list('g1')).length), 0); assert.equal(await q('.pm-slot-del').count(), 0); ok('Loeschen mit Bestaetigung');
  // Reset
  await q('.pm-back').click(); await page.waitForTimeout(60);
  await q('.pm-row-btn:has-text("Zurücksetzen")').click(); await q('.pm-alert').waitFor();
  await q('.pm-alert .pm-act >> nth=1').click(); await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => mod.calls.some((c) => c[0] === 'reset')), false); ok('Reset abbrechen');
  await q('.pm-row-btn:has-text("Zurücksetzen")').click(); await q('.pm-alert').waitFor(); await q('.pm-alert .pm-act >> nth=0').click(); await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => mod.calls.some((c) => c[0] === 'reset')), true); assert.equal(await page.evaluate(() => mod.paused), false); ok('Reset bestaetigt: mod.reset + Fortsetzen');
  // Quit
  await page.evaluate(() => menu.open('g1')); await q('.pm-sheet').waitFor();
  await q('.pm-row-btn:has-text("Beenden")').click(); await q('.pm-alert').waitFor(); await q('.pm-alert .pm-act >> nth=0').click(); await page.waitForTimeout(350);
  assert.deepEqual(await page.evaluate(() => events.slice(-1)), ['quit']); assert.equal(await page.evaluate(() => mod.paused), true); ok("Beenden: Event 'quit', Core bleibt pausiert");
  // Fokusfalle
  await page.evaluate(() => { mod.paused = false; return menu.open('g1'); }); await q('.pm-sheet').waitFor(); await page.waitForTimeout(100);
  let escaped = false;
  for (let i = 0; i < 40; i++) { await page.keyboard.press('Tab'); if (!(await page.evaluate(() => !!document.activeElement.closest('.pm-sheet')))) { escaped = true; break; } }
  assert.equal(escaped, false); ok('Fokusfalle (Tab bleibt im Dialog)');
  for (let i = 0; i < 40; i++) { await page.keyboard.press('Shift+Tab'); if (!(await page.evaluate(() => !!document.activeElement.closest('.pm-sheet')))) { escaped = true; break; } }
  assert.equal(escaped, false); ok('Fokusfalle rueckwaerts');
  // Backdrop
  await page.mouse.click(5, 5); await page.waitForTimeout(350); assert.equal(await q('.pm-overlay').count(), 0); ok('Tippen ausserhalb schliesst');
  // war schon pausiert -> bleibt pausiert
  await page.evaluate(() => { mod.paused = true; return menu.open('g1'); }); await q('.pm-sheet').waitFor(); await q('.pm-done').click(); await page.waitForTimeout(350);
  assert.equal(await page.evaluate(() => mod.paused), true); ok('Vorher pausiert: bleibt nach Schliessen pausiert');
  // toggle
  await page.evaluate(() => { mod.paused = false; return menu.toggle('g1'); }); await q('.pm-sheet').waitFor();
  await page.evaluate(() => menu.toggle()); await page.waitForTimeout(350); assert.equal(await q('.pm-overlay').count(), 0); ok('toggle() oeffnet/schliesst');
  assert.deepEqual(errs, []); await ctx.close();
}

{
  // Controller-Seite, Layout-Editor, Screenshot
  const { page, ctx, errs } = await fresh({ width: 1024, height: 768 });
  const q = (s) => page.locator(s);
  await page.evaluate(() => menu.open('g1')); await q('.pm-sheet').waitFor();
  assert.equal(await q('.pm-row-btn:has-text("Controller") .pm-row-value').textContent(), '1'); ok('Controller-Zeile zeigt Anzahl');
  await q('.pm-row-btn:has-text("Controller")').click(); await page.waitForSelector('.pm-wrap');
  assert.ok((await q('.pm-wrap').first().textContent()).includes('Xbox')); ok('Controller-Liste');
  await shot(page, 'menu-controller');
  await page.evaluate(() => { input.pads = []; input.dispatchEvent(new CustomEvent('padchange', { detail: { pads: [] } })); });
  assert.ok((await q('.pm-dim').first().textContent()).includes('Kein Controller')); ok('padchange aktualisiert Liste live');
  // Remap: Cross -> Taste 5
  await page.evaluate(() => { input.next = 5; });
  await q('.pm-row-btn:has-text("Kreuz") ').click(); await page.waitForTimeout(100);
  const b = await page.evaluate(() => input.getBindings().gamepad); assert.equal(b[5], 'Cross'); assert.equal(b[0], undefined); ok('Remap Gamepad (alte Belegung entfernt)');
  assert.ok((await q('.pm-row-btn:has-text("Kreuz") .pm-row-value').textContent()).includes('RB')); ok('Remap-Anzeige aktualisiert');
  await page.evaluate(() => { input.next = null; });
  await q('.pm-row-btn:has-text("Kreis")').click(); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => input.getBindings().gamepad[1]), 'Circle'); ok('Remap abgebrochen (null) laesst Belegung');
  await q('.pm-seg-btn:has-text("Tastatur")').click(); await page.waitForTimeout(50);
  assert.ok(await q('.pm-row-btn:has-text("Linker Stick hoch")').count() === 1); ok('Tastatur-Modus zeigt Stick-Tasten');
  await page.evaluate(() => { input.next = 'KeyM'; }); await q('.pm-row-btn:has-text("Start")').first().click(); await page.waitForTimeout(100);
  assert.equal(await page.evaluate(() => input.getBindings().keyboard.KeyM), 'Start'); ok('Remap Tastatur');
  await q('.pm-range').evaluate((e) => { e.value = 30; e.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.ok((await page.evaluate(() => input.calls)).some((c) => c[0] === 'setDeadzone' && Math.abs(c[1] - 0.3) < 1e-9)); ok('Totzone');
  await q('.pm-row-btn:has-text("Auf Standard")').click(); assert.ok((await page.evaluate(() => input.calls)).some((c) => c[0] === 'resetBindings')); ok('Bindings zuruecksetzen');
  // Esc waehrend Capture bricht das Menue nicht ab
  await page.evaluate(() => { input.captureNext = () => new Promise(() => {}); });
  await q('.pm-row-btn:has-text("Start")').first().click(); await page.keyboard.press('Escape');
  assert.equal(await q('.pm-sheet').count(), 1); ok('Esc waehrend Tasten-Belegung schliesst Menue nicht');
  await page.evaluate(() => menu.close()); await page.waitForTimeout(300);

  // Layout-Editor
  await page.evaluate(() => menu.open('g1')); await q('.pm-sheet').waitFor();
  await q('.pm-row-btn:has-text("Layout bearbeiten")').click();
  assert.ok((await page.evaluate(() => input.calls)).some((c) => c[0] === 'enterLayoutEditor')); assert.equal(await q('.pm-overlay').evaluate((e) => getComputedStyle(e).visibility), 'hidden'); ok('Layout-Editor: Menue ausgeblendet');
  await page.evaluate(() => { input.calls.length = 0; input.dispatchEvent(new Event('editorexit')); });
  assert.equal(await q('.pm-overlay').evaluate((e) => getComputedStyle(e).visibility), 'visible'); assert.ok((await page.evaluate(() => input.calls)).some((c) => c[0] === 'setPaused' && c[1] === true)); ok('editorexit zeigt Menue wieder');
  assert.equal(await page.evaluate(() => mod.paused), true); ok('Core bleibt waehrend Editor pausiert');

  // Screenshot (Download-Fallback)
  const [dl] = await Promise.all([page.waitForEvent('download'), q('.pm-row-btn:has-text("Screenshot")').click()]);
  assert.match(dl.suggestedFilename(), /^Gran-Turismo-4-\d{4}-\d\d-\d\d-\d\d-\d\d-\d\d\.png$/);
  const f = await dl.path(); const head = fs.readFileSync(f).subarray(0, 4); assert.deepEqual([...head], [0x89, 0x50, 0x4e, 0x47]); ok('Screenshot: PNG-Download');
  // Screenshot via Share Sheet
  await page.evaluate(() => { window.shared = null; navigator.canShare = (d) => !!d.files; navigator.share = async (d) => { window.shared = d.files.map((x) => [x.name, x.type]); }; });
  await q('.pm-row-btn:has-text("Screenshot")').click(); await page.waitForTimeout(150);
  const sh = await page.evaluate(() => window.shared); assert.equal(sh[0][1], 'image/png'); ok('Screenshot: navigator.share mit Datei');
  await page.evaluate(() => { navigator.share = async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; }; });
  await q('.pm-row-btn:has-text("Screenshot")').click(); await page.waitForTimeout(150); ok('Share abgebrochen: kein Fehler');
  await page.evaluate(() => menu.close()); await page.waitForTimeout(300);
  assert.deepEqual(errs, []); await ctx.close();
}

{
  // Schmales Bottom-Sheet, Drag-to-dismiss, Englisch, Hell/Dunkel, Reduced Motion
  const { page, ctx, errs } = await fresh({ width: 390, height: 780 }, { hasTouch: true, locale: 'en-US', colorScheme: 'light' });
  const q = (s) => page.locator(s);
  await page.evaluate(() => menu.open('g1')); await q('.pm-sheet').waitFor(); await page.waitForTimeout(500);
  const box = await q('.pm-sheet').boundingBox();
  assert.ok(box.width >= 389 && Math.abs(box.y + box.height - 780) < 2); ok('Schmal: Bottom-Sheet buendig unten, volle Breite');
  assert.equal(await q('.pm-handle').isVisible(), true); ok('Drag-Handle sichtbar');
  await shot(page, 'menu-phone-light');
  // Drag unter Schwelle: federt zurueck
  const hb = await q('.pm-handle').boundingBox();
  await page.mouse.move(hb.x + hb.width / 2, hb.y + 2); await page.mouse.down(); await page.mouse.move(hb.x + hb.width / 2, hb.y + 40, { steps: 4 }); await page.mouse.up(); await page.waitForTimeout(500);
  assert.equal(await q('.pm-sheet').count(), 1); ok('Kurzes Ziehen schliesst nicht');
  await page.mouse.move(hb.x + hb.width / 2, hb.y + 2); await page.mouse.down(); await page.mouse.move(hb.x + hb.width / 2, hb.y + 220, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(450);
  assert.equal(await q('.pm-overlay').count(), 0); assert.equal(await page.evaluate(() => mod.paused), false); ok('Weites Ziehen schliesst + setzt fort');
  // Gleiche Seite im Dunkelmodus (Screenshot) + Englisch (kein i18n.js: navigator.language)
  await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' });
  await page.evaluate(() => menu.open('g1')); await q('.pm-sheet').waitFor(); await page.waitForTimeout(100);
  assert.equal(await q('.pm-done').textContent(), 'Done'); assert.equal(await q('.pm-resume .pm-row-label').textContent(), 'Resume'); ok('Englische Texte');
  assert.equal(await q('.pm-sheet').evaluate((e) => getComputedStyle(e).transitionDuration), '0s'); ok('Reduced Motion: keine Uebergaenge');
  const bg = await q('.pm-group').first().evaluate((e) => getComputedStyle(e).backgroundColor); assert.equal(bg, 'rgb(28, 28, 30)'); ok('Dunkelmodus-Farben');
  await shot(page, 'menu-phone-dark');
  await page.evaluate(() => menu.close()); await page.waitForTimeout(100);
  // Querformat iPad kurz: Sheet passt in die Hoehe und scrollt
  await page.setViewportSize({ width: 1180, height: 500 }); await page.evaluate(() => menu.open('g1')); await q('.pm-sheet').waitFor(); await page.waitForTimeout(450);
  const b2 = await q('.pm-sheet').boundingBox(); assert.ok(b2.y >= 0 && b2.y + b2.height <= 500.5); assert.ok(await q('.pm-scroll').evaluate((e) => e.scrollHeight > e.clientHeight)); ok('Niedrige Viewporthoehe: Sheet passt, Inhalt scrollt');
  await page.evaluate(() => menu.close());
  assert.deepEqual(errs, []); await ctx.close();
}

await browser.close(); srv.close();
console.log(`\nAlle ${n} Pruefungen bestanden.`);
