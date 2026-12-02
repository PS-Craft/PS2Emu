// Lokaler Dev-Server mit COOP/COEP-Headern: node tools/serve.mjs [port]
import http from "http"; import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "web");
const types = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".wasm":"application/wasm", ".svg":"image/svg+xml", ".webmanifest":"application/manifest+json", ".png":"image/png" };
http.createServer((q, s) => {
  let p = path.join(root, decodeURIComponent(q.url.split("?")[0])); if(p.endsWith(path.sep)) p += "index.html";
  if(!p.startsWith(root) || !fs.existsSync(p)){ s.writeHead(404); return s.end(); }
  s.writeHead(200, { "Content-Type": types[path.extname(p)] || "application/octet-stream", "Cross-Origin-Opener-Policy":"same-origin", "Cross-Origin-Embedder-Policy":"require-corp" });
  fs.createReadStream(p).pipe(s);
}).listen(+process.argv[2] || 8080, () => console.log("http://localhost:" + (+process.argv[2] || 8080)));
