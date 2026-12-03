// Asynchrone Savestates: der Main-Thread darf waehrend saveState/loadState nie blockieren (Deadlock mit Disc-Reads), getDebugInfo liefert PCs.
// Lauf: node tests/make-test-iso.cjs /tmp/ps2-test.iso && NODE_PATH=$(npm root -g) node tests/stateasync.test.mjs
import http from "http"; import fs from "fs"; import path from "path"; import assert from "node:assert"; import { createRequire } from "module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const root = new URL("../web", import.meta.url).pathname, types = { ".html":"text/html", ".js":"text/javascript", ".wasm":"application/wasm" };
const srv = http.createServer((q, s) => { const h = { "Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp","Cross-Origin-Resource-Policy":"same-origin" }; const u = q.url.split("?")[0];
  if(u === "/t.html"){ s.writeHead(200,{...h,"Content-Type":"text/html"}); return s.end("<canvas id=outputCanvas width=640 height=480></canvas>"); }
  if(u === "/test.iso"){ s.writeHead(200,h); return fs.createReadStream("/tmp/ps2-test.iso").pipe(s); }
  const p = path.join(root,u); if(!fs.existsSync(p)){ s.writeHead(404); return s.end(); } s.writeHead(200,{...h,"Content-Type":types[path.extname(p)]||"application/octet-stream"}); fs.createReadStream(p).pipe(s); });
await new Promise(r => srv.listen(0, r));
const br = await chromium.launch({ args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] });
const pg = await (await br.newContext()).newPage(); const errs = []; pg.on("pageerror", e => errs.push(e.message));
await pg.goto(`http://localhost:${srv.address().port}/t.html`);
const r = await pg.evaluate(async () => {
  const { default: Play } = await import("/Play.js"); const { default: DD } = await import("/DiscImageDevice.js");
  const mod = await Play({ locateFile: p => "/" + p, mainScriptUrlOrBlob: location.origin + "/Play.js", print() {}, printErr() {} });
  mod.FS.mkdir("/work"); mod.discImageDevice = new DD(mod); mod.ccall("initVm", "", [], []);
  mod.discImageDevice.setFile(new File([await (await fetch("/test.iso")).arrayBuffer()], "t.iso")); mod.bootDiscImage("t.iso");
  await new Promise(r => setTimeout(r, 2500)); const out = {};
  const dbg = []; for(let i = 0; i < 5; i++){ dbg.push(JSON.parse(mod.getDebugInfo())); await new Promise(r => setTimeout(r, 100)); }
  out.dbg = dbg[0]; out.pcInLoop = dbg.every(d => d.eePc >= 0x100000 && d.eePc < 0x100030);
  // Save: Ticks des Main-Threads zaehlen, waehrend der Core speichert
  let ticks = 0; const iv = setInterval(() => ticks++, 5);
  out.beginSave = mod.stateOpBegin(true, "/states/a.p2s"); out.beginWhilePending = mod.stateOpBegin(true, "/states/b.p2s");
  let r0, n = 0; while((r0 = mod.stateOpPoll()) === -1){ await new Promise(r => setTimeout(r, 8)); n++; if(n > 2000) break; }
  out.saveResult = r0; out.saveSize = mod.FS.stat("/states/a.p2s").size; out.pollAfter = mod.stateOpPoll();
  out.beginLoad = mod.stateOpBegin(false, "/states/a.p2s"); while((r0 = mod.stateOpPoll()) === -1) await new Promise(r => setTimeout(r, 8)); out.loadResult = r0;
  out.badLoad = (mod.stateOpBegin(false, "/states/nope.p2s"), await (async () => { let x; while((x = mod.stateOpPoll()) === -1) await new Promise(r => setTimeout(r, 8)); return x; })());
  mod.pause(); await new Promise(r => setTimeout(r, 300)); out.hang = JSON.parse(mod.getHangInfo()); mod.resume();
  clearInterval(iv); out.ticks = ticks; out.running = !mod.isPaused(); return out; });
console.log(JSON.stringify(r));
assert(r.pcInLoop, "EE-PC liegt in der Schleife"); assert(r.beginSave === true && r.beginWhilePending === false, "zweite Op wird abgelehnt");
assert.equal(r.saveResult, 1); assert(r.saveSize > 1000); assert.equal(r.pollAfter, -2); assert.equal(r.loadResult, 1); assert.equal(r.badLoad, 0);
assert(r.hang.ee.threads.length > 0 && Array.isArray(r.hang.ee.semWait) && r.hang.iop && r.hang.iop.cdvd && typeof r.hang.iop.cdvd.cmd === "number" && r.hang.ee.regs.length === 32 && Array.isArray(r.hang.ee.stack) && Array.isArray(r.hang.ee.sys), "getHangInfo: " + JSON.stringify(r.hang).slice(0, 300));
assert(r.ticks >= 3, "Main-Thread tickt waehrend der Op: " + r.ticks); assert(r.running); assert.deepEqual(errs, []);
await br.close(); srv.close(); console.log("stateasync OK");
