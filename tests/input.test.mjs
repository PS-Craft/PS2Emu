// Tests fuer web/input.js: reine Logik (node) + DOM/Multitouch/Gamepad/Tastatur (Playwright, Chromium).
// Start: NODE_PATH=$(npm root -g) node tests/input.test.mjs  [Screenshots: SHOTS=/pfad]
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, '..', 'web');
const I = await import(pathToFileURL(path.join(web, 'input.js')).href);
let n = 0; const ok = (name) => console.log('ok', ++n, name);

// ---------- reine Logik ----------
{
  assert.deepEqual(I.radialDeadzone(0.1, 0.05, 0.15), [0, 0]); ok('deadzone innerhalb = 0');
  const [x, y] = I.radialDeadzone(1, 0, 0.2); assert.ok(Math.abs(x - 1) < 1e-9 && y === 0); ok('deadzone voller Ausschlag = 1');
  const [a, b] = I.radialDeadzone(0.6, 0.6, 0.2); assert.ok(Math.hypot(a, b) <= 1 && a === b && a > 0); ok('deadzone diagonal bleibt <= 1');
  const [c] = I.radialDeadzone(2, 2, 0.1); assert.ok(Math.hypot(c, c) <= 1.0001); ok('deadzone clampt Betrag');
  const mid = I.radialDeadzone(0.6, 0, 0.2)[0]; assert.ok(Math.abs(mid - 0.5) < 1e-9); ok('deadzone reskaliert linear');

  const gp = { buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0.9, 0, 0, -0.5] };
  gp.buttons[0].pressed = true; gp.buttons[7].value = 0.8; gp.buttons[12].pressed = true; gp.buttons[16].pressed = true;
  const r = I.resolveGamepad(gp, I.normalizeBindings(null));
  assert.deepEqual([...r.actions].sort(), ['Cross', 'Menu', 'R2', 'Up']); ok('gamepad Standard-Mapping');
  assert.ok(r.left[0] > 0.8 && r.right[1] < -0.3 && r.right[0] === 0); ok('gamepad Sticks mit Totzone');
  const b2 = I.normalizeBindings({ gamepad: { 0: 'Circle', 99: 'Cross', 1: 'Bogus' }, keyboard: { KeyP: 'Start' }, deadzone: 5 });
  assert.deepEqual(b2.gamepad, { 0: 'Circle' }); assert.deepEqual(b2.keyboard, { KeyP: 'Start' }); assert.equal(b2.deadzone, 0.9); ok('Bindings sanitisiert');
  assert.deepEqual(I.resolveGamepad(gp, b2).actions.has('Circle'), true); ok('Remap wirkt');

  for (const o of ['landscape', 'portrait']) {
    const l = I.normalizeLayout(null, o);
    assert.deepEqual(Object.keys(l).sort(), I.CONTROLS.map((c) => c.id).sort());
    for (const v of Object.values(l)) assert.ok(v.x >= 0 && v.x <= 1 && v.y >= 0 && v.y <= 1 && v.s >= 0.5 && v.s <= 1.8);
  } ok('Default-Layouts vollstaendig + im Bereich');
  const bad = I.normalizeLayout({ dpad: { x: 5, y: -1, s: 99, hidden: 1 }, tri: 'x' }, 'landscape');
  assert.equal(bad.dpad.x, 1); assert.equal(bad.dpad.y, 0); assert.equal(bad.dpad.s, 1.8); assert.equal(bad.dpad.hidden, false);
  assert.deepEqual(bad.tri, I.normalizeLayout(null, 'landscape').tri); ok('Layout klemmt/ersetzt Ungueltiges');
  const l1 = { landscape: { dpad: { x: 0.3, y: 0.4, s: 1.2, hidden: true } } };
  const round = I.parseLayout(I.serializeLayout(l1));
  assert.deepEqual(round.landscape.dpad, { x: 0.3, y: 0.4, s: 1.2, hidden: true }); ok('Layout Roundtrip');
  assert.deepEqual(I.parseLayout('{kaputt').portrait, I.normalizeLayout(null, 'portrait')); ok('kaputtes JSON -> Default');
}

// ---------- DOM (Playwright) ----------
const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require('playwright')); } catch { console.log('playwright fehlt: DOM-Tests uebersprungen'); process.exit(0); }
const PAGE = `<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1,viewport-fit=cover">
<link rel=stylesheet href="/css/input.css"><style>html,body{margin:0;height:100%;background:#222;overflow:hidden}#stage{position:fixed;inset:0}canvas{width:100%;height:100%;background:#345}#pad{position:absolute;inset:0}</style>
<div id=stage><canvas id=c></canvas><div id=pad></div></div>`;
const server = http.createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u === '/t.html') { res.setHeader('content-type', 'text/html'); return res.end(PAGE); }
  const f = path.join(web, u);
  if (!f.startsWith(web) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', f.endsWith('.css') ? 'text/css' : f.endsWith('.js') ? 'text/javascript' : 'application/octet-stream');
  res.end(fs.readFileSync(f));
}).listen(0);
await new Promise((r) => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
const shots = process.env.SHOTS;
try {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(String(e))); page.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && errors.push(m.text()));
  await page.addInitScript(() => { window.__pads = []; navigator.getGamepads = () => window.__pads; });
  await page.goto(base + '/t.html');
  await page.evaluate(async () => {
    const { InputManager } = await import('/input.js');
    window.calls = [];
    window.mod = { setButton: (n, d) => calls.push(['b', n, d]), setAnalog: (s, x, y) => calls.push(['a', s, x, y]) };
    window.menu = 0;
    window.im = new InputManager({ mod, canvas: document.getElementById('c'), root: document.getElementById('pad'), onMenu: () => menu++ });
  });
  const cdp = await ctx.newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([id, x, y]) => ({ id, x, y })) });
  const center = (id) => page.evaluate((id) => { const r = document.querySelector(`[data-ctl=${id}]`).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, r.width]; }, id);
  const take = () => page.evaluate(() => calls.splice(0));
  const wait = (ms) => page.waitForTimeout(ms);

  // Aufbau
  const ids = await page.$$eval('.ctl', (els) => els.map((e) => e.dataset.ctl));
  assert.equal(ids.length, 16); ok('16 Controls gebaut');
  const vis = await page.$$eval('.ctl', (els) => els.filter((e) => e.offsetParent !== null).length);
  assert.equal(vis, 14); ok('L3/R3 standardmaessig versteckt');
  if (shots) await page.screenshot({ path: path.join(shots, 'input-landscape.png') });

  // Multitouch: Kreuz + Kreis gleichzeitig
  const [cx, cy] = await center('crs'), [ox, oy] = await center('cir');
  await touch('touchStart', [[1, cx, cy], [2, ox, oy]]); await wait(50);
  let c = await take();
  assert.deepEqual(c.map((x) => x.join()).sort(), ['b,Circle,true', 'b,Cross,true']); ok('Multitouch: zwei Tasten gleichzeitig');
  await touch('touchEnd', [[1, cx, cy]]); await wait(30);
  assert.deepEqual(await take(), [['b', 'Cross', false]]); ok('Loslassen eines Fingers gibt nur diese Taste frei');
  await touch('touchEnd', [[2, ox, oy]]); await wait(30);
  assert.deepEqual(await take(), [['b', 'Circle', false]]); ok('zweite Taste frei');

  // Stick links: nach rechts-unten ziehen
  const [sx, sy, sw] = await center('stickL');
  await touch('touchStart', [[3, sx, sy]]); await touch('touchMove', [[3, sx + sw * 0.4, sy + sw * 0.2]]); await wait(30);
  c = await take(); const last = c.filter((x) => x[0] === 'a').pop();
  assert.ok(last && last[1] === 0 && last[2] > 0.5 && last[3] > 0.1 && Math.hypot(last[2], last[3]) <= 1.0001, JSON.stringify(c)); ok('Stick: analoge Werte, Betrag <= 1');
  const knob = await page.$eval('[data-ctl=stickL] i', (e) => e.style.transform); assert.ok(knob.includes('translate')); ok('Stick-Knauf bewegt sich');
  // gleichzeitig Kreuz-Taste druecken (Stick bleibt aktiv)
  await touch('touchStart', [[3, sx + sw * 0.4, sy + sw * 0.2], [4, cx, cy]]); await wait(30);
  assert.deepEqual((await take()).filter((x) => x[0] === 'b'), [['b', 'Cross', true]]); ok('Stick + Taste parallel');
  await touch('touchEnd', [[4, cx, cy]]); await touch('touchEnd', [[3, 0, 0]]); await wait(30);
  c = await take(); assert.deepEqual(c.filter((x) => x[0] === 'a').pop(), ['a', 0, 0, 0]); ok('Stick loslassen -> 0,0');

  // Steuerkreuz: oben-links
  const [dx, dy, dw] = await center('dpad');
  await touch('touchStart', [[5, dx - dw * 0.35, dy - dw * 0.35]]); await wait(30);
  assert.deepEqual((await take()).map((x) => x.join()).sort(), ['b,Left,true', 'b,Up,true']); ok('Dpad diagonal (Up+Left)');
  await touch('touchMove', [[5, dx + dw * 0.4, dy]]); await wait(30);
  assert.deepEqual((await take()).map((x) => x.join()).sort(), ['b,Left,false', 'b,Right,true', 'b,Up,false']); ok('Dpad Richtungswechsel');
  await touch('touchEnd', [[5, 0, 0]]); await wait(30);
  assert.deepEqual(await take(), [['b', 'Right', false]]); ok('Dpad loslassen');

  // Menue-Button
  const [mx, my] = await center('menu');
  await touch('touchStart', [[6, mx, my]]); await touch('touchEnd', [[6, mx, my]]); await wait(30);
  assert.equal(await page.evaluate(() => menu), 1); ok('Menue-Button ruft onMenu');

  // enableTouch(false) / setPaused
  await page.evaluate(() => im.enableTouch(false)); await wait(20);
  assert.equal(await page.$eval('[data-ctl=crs]', (e) => getComputedStyle(e).display), 'none'); ok('enableTouch(false) blendet aus');
  await page.evaluate(() => im.enableTouch(true));
  await touch('touchStart', [[7, cx, cy]]); await wait(20);
  await page.evaluate(() => im.setPaused(true)); await wait(20);
  assert.deepEqual((await take()).map((x) => x.join()), ['b,Cross,true', 'b,Cross,false']); ok('setPaused laesst gehaltene Tasten los');
  await touch('touchEnd', [[7, cx, cy]]); await page.evaluate(() => im.setPaused(false)); await take();

  // Tastatur
  await page.keyboard.down('KeyZ'); await page.keyboard.down('ArrowUp'); await page.keyboard.down('KeyH'); await wait(20);
  assert.deepEqual((await take()).map((x) => x.join()), ['b,Cross,true', 'b,Up,true', 'a,0,1,0']); ok('Tastatur: Tasten + Stick-Tasten');
  await page.keyboard.up('KeyZ'); await page.keyboard.up('ArrowUp'); await page.keyboard.up('KeyH'); await wait(20);
  assert.deepEqual((await take()).map((x) => x.join()), ['b,Cross,false', 'b,Up,false', 'a,0,0,0']); ok('Tastatur loslassen');
  await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => menu), 2); ok('Escape -> onMenu');
  // Zusammenspiel: Taste doppelt (Touch + Tastatur) -> nur ein down/up
  await touch('touchStart', [[8, cx, cy]]); await page.keyboard.down('KeyZ'); await page.keyboard.up('KeyZ'); await wait(20);
  assert.deepEqual(await take(), [['b', 'Cross', true]]); await touch('touchEnd', [[8, cx, cy]]); await wait(20);
  assert.deepEqual(await take(), [['b', 'Cross', false]]); ok('Quellen werden vereinigt');
  // Remap
  await page.evaluate(() => im.setBinding('keyboard', 'KeyP', 'Triangle')); await page.keyboard.press('KeyP'); await wait(20);
  assert.deepEqual((await take()).map((x) => x.join()), ['b,Triangle,true', 'b,Triangle,false']); ok('Tastatur-Remap');
  const cap = page.evaluate(() => im.captureNext('keyboard', 2000)); await wait(30); await page.keyboard.press('KeyM');
  assert.equal(await cap, 'KeyM'); assert.deepEqual(await take(), []); ok('captureNext(keyboard)');

  // Gamepad
  const padEvt = page.evaluate(() => new Promise((r) => im.addEventListener('padchange', (e) => r(e.detail.pads), { once: true })));
  await page.evaluate(() => { window.__pad = { id: 'Test Pad (Vendor: 054c)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; window.__pads = [window.__pad]; });
  assert.deepEqual(await padEvt, ['Test Pad (Vendor: 054c)']); ok('padchange + getConnectedPads');
  await page.evaluate(() => { __pad.buttons[0].pressed = true; __pad.axes[2] = 1; __pad.axes[3] = 0.05; __pad.buttons[6].value = 1; });
  await wait(80); c = await take();
  assert.ok(c.some((x) => x.join() === 'b,Cross,true') && c.some((x) => x.join() === 'b,L2,true'), JSON.stringify(c));
  const ra = c.filter((x) => x[0] === 'a' && x[1] === 1).pop(); assert.ok(ra && ra[2] > 0.9 && Math.abs(ra[3]) < 0.06, JSON.stringify(c)); ok('Gamepad: Tasten, Trigger, rechter Stick mit Totzone');
  await page.evaluate(() => { __pad.buttons[0].pressed = false; __pad.axes[2] = 0; __pad.buttons[6].value = 0; __pad.buttons[16].pressed = true; });
  await wait(60); c = await take();
  assert.ok(c.some((x) => x.join() === 'b,Cross,false') && c.some((x) => x.join() === 'a,1,0,0')); assert.equal(await page.evaluate(() => menu), 3); ok('Gamepad: loslassen + Menue-Taste');
  await page.evaluate(() => { __pad.buttons[16].pressed = false; __pad.buttons[8].pressed = true; __pad.buttons[9].pressed = true; });
  await wait(1000); assert.equal(await page.evaluate(() => menu), 4); ok('Select+Start halten -> Menue');
  await page.evaluate(() => { __pad.buttons[8].pressed = false; __pad.buttons[9].pressed = false; }); await wait(40); await take();
  const gcap = page.evaluate(() => im.captureNext('gamepad', 2000)); await wait(60);
  await page.evaluate(() => { __pad.buttons[3].pressed = true; }); assert.equal(await gcap, 3); await page.evaluate(() => { __pad.buttons[3].pressed = false; }); ok('captureNext(gamepad)');
  const gone = page.evaluate(() => new Promise((r) => im.addEventListener('padchange', (e) => r(e.detail.pads), { once: true })));
  await page.evaluate(() => { __pad.buttons[1].pressed = true; }); await wait(40); await take();
  await page.evaluate(() => { window.__pads = []; }); assert.deepEqual(await gone, []);
  assert.ok((await take()).some((x) => x.join() === 'b,Circle,false')); ok('Pad getrennt -> Tasten losgelassen');

  // Layout-Editor
  await page.evaluate(() => im.enterLayoutEditor()); await wait(50);
  assert.equal(await page.$eval('.pad-editbar', (e) => !e.hidden), true);
  const [ex, ey] = await center('tri'), before = await page.evaluate(() => im.getLayout().landscape.tri);
  await touch('touchStart', [[9, ex, ey]]); await touch('touchMove', [[9, ex - 100, ey + 40]]); await touch('touchEnd', [[9, ex - 100, ey + 40]]); await wait(40);
  const after = await page.evaluate(() => im.getLayout().landscape.tri);
  assert.ok(after.x < before.x - 0.05 && after.y > before.y + 0.05, JSON.stringify([before, after])); ok('Editor: Ziehen verschiebt');
  assert.deepEqual(await take(), []); ok('Editor sendet keine Eingaben');
  // Pinch (zwei Finger auf demselben Element)
  const [px, py] = await center('tri');
  await touch('touchStart', [[10, px - 10, py], [11, px + 10, py]]); await touch('touchMove', [[10, px - 30, py], [11, px + 30, py]]); await touch('touchEnd', [[10, 0, 0], [11, 0, 0]]); await wait(40);
  const sc = await page.evaluate(() => im.getLayout().landscape.tri.s); assert.ok(sc > 1.5, 'scale ' + sc); ok('Editor: Pinch skaliert');
  // Slider + Verstecken
  await page.$eval('.pad-editbar input', (i) => { i.value = '0.7'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.equal(await page.evaluate(() => im.getLayout().landscape.tri.s), 0.7); ok('Editor: Slider setzt Groesse');
  await page.click('.eb-hide'); assert.equal(await page.evaluate(() => im.getLayout().landscape.tri.hidden), true); ok('Editor: Ausblenden');
  if (shots) await page.screenshot({ path: path.join(shots, 'input-editor.png') });
  await page.click('.eb-done'); await wait(30);
  assert.equal(await page.$eval('[data-ctl=tri]', (e) => e.offsetParent === null), true); ok('Editor beendet, ausgeblendet');
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('ps2.input.layout')).landscape.tri); assert.equal(stored.hidden, true); ok('Layout in localStorage');
  // Reload: Layout bleibt
  await page.reload();
  await page.evaluate(async () => { const { InputManager } = await import('/input.js'); window.im = new InputManager({ mod: { setButton() {}, setAnalog() {} }, canvas: document.getElementById('c'), root: document.getElementById('pad'), onMenu() {} }); });
  assert.equal(await page.evaluate(() => im.getLayout().landscape.tri.s), 0.7); ok('Layout ueberlebt Reload');

  // Hochformat: eigenes Layout
  await page.setViewportSize({ width: 390, height: 844 }); await wait(150);
  assert.equal(await page.$eval('#pad', (e) => e.dataset.orient), 'portrait'); ok('Orientierung -> portrait');
  const [qx, qy] = await center('dpad'); assert.ok(qy > 844 * 0.5); ok('Portrait-Layout aktiv (Dpad unten)');
  if (shots) await page.screenshot({ path: path.join(shots, 'input-portrait.png') });
  // alle Controls im Viewport
  const out = await page.$$eval('.ctl', (els) => els.filter((e) => e.offsetParent !== null).map((e) => [e.dataset.ctl, e.getBoundingClientRect()]).filter(([, r]) => r.left < 0 || r.top < 0 || r.right > 390 || r.bottom > 844).map(([i]) => i));
  assert.deepEqual(out, []); ok('Portrait: alle Controls sichtbar');

  assert.deepEqual(errors, []); ok('keine Konsolenfehler');
} finally {
  await browser.close(); server.close();
}
console.log('ALLE TESTS BESTANDEN (' + n + ')');
