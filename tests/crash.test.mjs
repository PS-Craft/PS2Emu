// Absturz-Momentaufnahme: ein Programm springt an Adresse 0 ("jr $zero"). Der Kern muss Register/Stack/Code einmalig festhalten.
// Lauf: NODE_PATH=$(npm root -g) node tests/crash.test.mjs
import http from "http"; import fs from "fs"; import path from "path"; import assert from "node:assert"; import { createRequire } from "module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const root = new URL("../web", import.meta.url).pathname, types = { ".html":"text/html", ".js":"text/javascript", ".wasm":"application/wasm" };
const srv = http.createServer((q, s) => { const h = { "Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp","Cross-Origin-Resource-Policy":"same-origin" }; const u = q.url.split("?")[0];
  if(u === "/t.html"){ s.writeHead(200,{...h,"Content-Type":"text/html"}); return s.end("<canvas id=outputCanvas width=640 height=480></canvas>"); }
  const p = path.join(root,u); if(!fs.existsSync(p)){ s.writeHead(404); return s.end(); } s.writeHead(200,{...h,"Content-Type":types[path.extname(p)]||"application/octet-stream"}); fs.createReadStream(p).pipe(s); });
await new Promise(r => srv.listen(0, r));
// ELF @0x100000: AddIntcHandler(vblank-start, handler @0x100040) + EnableIntc, dann s0 = 0x12345678 und "jr $zero" (Absturzmuster wie bei GTA).
const code = [0x24040002, 0x3c050010, 0x34a50040, 0x24060000, 0x24030010, 0x0000000c, 0x24040002, 0x24030014, 0x0000000c, 0x3c101234, 0x36105678, 0x00000008, 0, 0, 0, 0, 0x03e00008, 0];
const b = Buffer.alloc(0x54 + code.length * 4); b.write("\x7fELF",0,"latin1"); b[4]=1;b[5]=1;b[6]=1; b.writeUInt16LE(2,16);b.writeUInt16LE(8,18);b.writeUInt32LE(1,20);b.writeUInt32LE(0x100000,24);b.writeUInt32LE(52,28);b.writeUInt16LE(52,40);b.writeUInt16LE(32,42);b.writeUInt16LE(1,44);b.writeUInt16LE(40,46);
const sz = code.length * 4; b.writeUInt32LE(1,52);b.writeUInt32LE(0x54,56);b.writeUInt32LE(0x100000,60);b.writeUInt32LE(0x100000,64);b.writeUInt32LE(sz,68);b.writeUInt32LE(sz,72);b.writeUInt32LE(5,76);b.writeUInt32LE(4,80);
code.forEach((c, i) => b.writeUInt32LE(c, 0x54 + i * 4));
const br = await chromium.launch({ args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] });
const pg = await (await br.newContext()).newPage(); const errs = []; pg.on("pageerror", e => errs.push(e.message));
await pg.goto(`http://localhost:${srv.address().port}/t.html`);
const r = await pg.evaluate(async (elf) => {
  const { default: Play } = await import("/Play.js");
  const mod = await Play({ locateFile: p => "/" + p, mainScriptUrlOrBlob: location.origin + "/Play.js", print() {}, printErr() {} });
  mod.FS.mkdir("/work"); mod.ccall("initVm", "", [], []); mod.setWatch(0x3000, 0x20); mod.FS.writeFile("/work/c.elf", new Uint8Array(elf)); mod.bootElf("/work/c.elf");
  await new Promise(r => setTimeout(r, 2500)); const h1 = JSON.parse(mod.getHangInfo());
  await new Promise(r => setTimeout(r, 1500)); const h2 = JSON.parse(mod.getHangInfo()); return { lowOk: !!(h1.ee.low && h1.ee.low.ticks.length && h1.ee.low.code.length), watchOk: Array.isArray(h1.ee.watch), wide: h1.ee.crash && h1.ee.crash.wide.length, h1: h1.ee.crash, h2: h2.ee.crash, dbg: [mod.getDebugInfo(), JSON.stringify(h2.ee).slice(0, 600)] }; }, [...b]);
console.log(JSON.stringify(r.h1).slice(0, 400));
assert(r.h1 && r.h1.pc < 0x30000, "Absturz erkannt, PC im Kernel-Bereich: " + JSON.stringify(r.h1));
assert(r.h1.code.length === 8 && Array.isArray(r.h1.stack) && Array.isArray(r.h1.sys) && Array.isArray(r.h1.ev)); assert.deepEqual(r.h1, r.h2, "Momentaufnahme bleibt eingefroren (einmalig)"); assert.deepEqual(errs, []);
assert(r.lowOk, "Sprung-Erfassung"); assert(r.watchOk && r.wide > 100, "Watch+wide: " + r.wide); await br.close(); srv.close(); console.log("crash OK");
