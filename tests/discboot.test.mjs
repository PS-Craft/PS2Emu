// Bootet eine synthetische ISO (SYSTEM.CNF + Endlos-ELF) durch den echten WASM-Kern.
// Lauf: node tests/make-test-iso.cjs /tmp/ps2-test.iso && NODE_PATH=$(npm root -g) node tests/discboot.test.mjs
import http from "http"; import fs from "fs"; import path from "path";
import { createRequire } from "module"; const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const root = new URL("../web", import.meta.url).pathname, types = { ".html":"text/html", ".js":"text/javascript", ".wasm":"application/wasm" };
const srv = http.createServer((q, s) => { const h = { "Cross-Origin-Opener-Policy":"same-origin","Cross-Origin-Embedder-Policy":"require-corp","Cross-Origin-Resource-Policy":"same-origin" };
  const u = q.url.split("?")[0];
  if(u === "/t.html"){ s.writeHead(200,{...h,"Content-Type":"text/html"}); return s.end('<canvas id=outputCanvas width=640 height=480></canvas>'); }
  if(u === "/test.iso"){ s.writeHead(200,{...h}); return fs.createReadStream(process.env.TEST_ISO || "/tmp/ps2-test.iso").pipe(s); }
  const p = path.join(root,u); if(!fs.existsSync(p)){ s.writeHead(404); return s.end(); } s.writeHead(200,{...h,"Content-Type":types[path.extname(p)]||"application/octet-stream"}); fs.createReadStream(p).pipe(s); });
await new Promise(r => srv.listen(0, r)); const port = srv.address().port;
const b = await chromium.launch({ args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--ignore-gpu-blocklist"] });
const pg = await (await b.newContext()).newPage(); const out = [];
pg.on("pageerror", e => out.push("PAGEERR " + e.message.slice(0,200)));
await pg.goto(`http://localhost:${port}/t.html`);
const res = await pg.evaluate(async () => {
  const lines = []; const { default: Play } = await import("/Play.js"); const { default: DD } = await import("/DiscImageDevice.js");
  const mod = await Play({ locateFile: p => "/" + p, mainScriptUrlOrBlob: location.origin + "/Play.js", print: s => lines.push("o:" + s), printErr: s => lines.push("e:" + s) });
  mod.FS.mkdir("/work"); mod.discImageDevice = new DD(mod); mod.ccall("initVm", "", [], []);
  const f = new File([await (await fetch("/test.iso")).arrayBuffer()], process.env.TEST_ISO || "/tmp/ps2-test.iso");
  mod.discImageDevice.setFile(f); mod.bootDiscImage(process.env.TEST_ISO || "/tmp/ps2-test.iso");
  await new Promise(r => setTimeout(r, 6000));
  return { lines: lines.filter(l => !/Registered function/.test(l)).slice(-25), frames: mod.getFrames(), stats: mod.discImageDevice.stats };
});
console.log(JSON.stringify(res, null, 1)); console.log(out.join("\n")); await b.close(); srv.close();
