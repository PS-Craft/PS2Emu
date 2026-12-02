// Durchsatz-Benchmark: EE-Schleife mit Load/Add/Store/Maske/Sprung, Speed 800 %, misst Vblanks/s.
// Lauf: NODE_PATH=$(npm root -g) node tests/bench.mjs [Play-Verzeichnis, Standard: web/]
import http from "http"; import fs from "fs"; import path from "path"; import { createRequire } from "module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const root = path.resolve(process.argv[2] || new URL("../web", import.meta.url).pathname), types = { ".html":"text/html", ".js":"text/javascript", ".wasm":"application/wasm" };
const srv = http.createServer((q, s) => { const h = { "Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp","Cross-Origin-Resource-Policy":"same-origin" }; const u = q.url.split("?")[0];
  if(u === "/t.html"){ s.writeHead(200,{...h,"Content-Type":"text/html"}); return s.end("<canvas id=outputCanvas width=640 height=480></canvas>"); }
  const p = path.join(root,u); if(!fs.existsSync(p)){ s.writeHead(404); return s.end(); } s.writeHead(200,{...h,"Content-Type":types[path.extname(p)]||"application/octet-stream"}); fs.createReadStream(p).pipe(s); });
await new Promise(r => srv.listen(0, r));
const code = [0x3c080020,0x8d090000,0x25290001,0xad090000,0x25080004,0x31080fff,0x3c0b0020,0x010b4025,0x08040001,0];
const b = Buffer.alloc(0x54 + code.length * 4); b.write("\x7fELF",0,"latin1"); b[4]=1;b[5]=1;b[6]=1; b.writeUInt16LE(2,16);b.writeUInt16LE(8,18);b.writeUInt32LE(1,20);b.writeUInt32LE(0x100000,24);b.writeUInt32LE(52,28);b.writeUInt16LE(52,40);b.writeUInt16LE(32,42);b.writeUInt16LE(1,44);b.writeUInt16LE(40,46);
const sz = code.length * 4; b.writeUInt32LE(1,52);b.writeUInt32LE(0x54,56);b.writeUInt32LE(0x100000,60);b.writeUInt32LE(0x100000,64);b.writeUInt32LE(sz,68);b.writeUInt32LE(sz,72);b.writeUInt32LE(5,76);b.writeUInt32LE(4,80);
code.forEach((c, i) => b.writeUInt32LE(c, 0x54 + i * 4));
const br = await chromium.launch({ args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] });
const pg = await (await br.newContext()).newPage(); pg.on("pageerror", e => console.log("PAGEERR", e.message.slice(0, 200)));
await pg.goto(`http://localhost:${srv.address().port}/t.html`);
const res = await pg.evaluate(async (elf) => {
  const { default: Play } = await import("/Play.js"); let t0 = performance.now();
  const mod = await Play({ locateFile: p => "/" + p, mainScriptUrlOrBlob: location.origin + "/Play.js", print() {}, printErr() {} });
  mod.FS.mkdir("/work"); mod.ccall("initVm", "", [], []); const init = performance.now() - t0;
  mod.FS.writeFile("/work/b.elf", new Uint8Array(elf)); mod.bootElf("/work/b.elf"); await new Promise(r => setTimeout(r, 2000));
  const out = {}; for(const pct of [100, 800]){ mod.setSpeed(pct); await new Promise(r => setTimeout(r, 800)); const a = mod.getVblankCount(), t = performance.now(); await new Promise(r => setTimeout(r, 4000)); out["vblank/s@" + pct] = +((mod.getVblankCount() - a) / ((performance.now() - t) / 1000)).toFixed(1); }
  out.initMs = Math.round(init); out.heapMB = Math.round(mod.HEAPU8.length / 1048576); return out; }, [...b]);
console.log(JSON.stringify(res)); await br.close(); srv.close();
