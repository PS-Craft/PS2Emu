// Erzeugt web/precache-manifest.js: Liste aller auslieferbaren Dateien mit SHA-256-Hash + Gesamtversion.
// Der Service Worker (coi-sw.js) laedt die Datei per importScripts; aendert sich ein Byte, aendert sich die
// Version, der Browser installiert einen neuen Worker und die App zeigt "Update verfuegbar".
// Aufruf: node tools/gen-precache.mjs [webDir]     (Pages-Workflow ruft es vor dem Upload auf)
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const webDir = path.resolve(process.argv[2] || path.join(here, '..', 'web'));
const OUT = 'precache-manifest.js';
const SKIP_NAMES = new Set([OUT, 'coi-sw.js', '.DS_Store', 'Thumbs.db']);
const SKIP_EXT = /\.(map|md|txt|log|psd|sketch)$/i;
// Dateien, deren Fehlen die Installation nicht verhindern soll (Bilder, Screenshots)
const OPTIONAL = /\.(png|jpe?g|webp|gif|svg|ico)$/i;

function walk(dir, rel = '') {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (e.name.startsWith('.')) continue;
    const r = rel ? rel + '/' + e.name : e.name;
    if (e.isDirectory()) { out.push(...walk(path.join(dir, e.name), r)); continue; }
    if (!e.isFile() || SKIP_NAMES.has(e.name) || SKIP_EXT.test(e.name)) continue;
    out.push(r);
  }
  return out;
}

const files = walk(webDir).map(u => {
  const buf = fs.readFileSync(path.join(webDir, u));
  const f = { u, h: crypto.createHash('sha256').update(buf).digest('hex').slice(0, 16), s: buf.length };
  if (OPTIONAL.test(u)) f.o = 1;
  return f;
});
const version = crypto.createHash('sha256').update(files.map(f => f.u + ':' + f.h).join('\n')).digest('hex').slice(0, 12);
const manifest = { version, files };
fs.writeFileSync(path.join(webDir, OUT),
  '// GENERIERT von tools/gen-precache.mjs - nicht bearbeiten.\nself.__PRECACHE__ = ' + JSON.stringify(manifest) + ';\n');
const total = files.reduce((a, f) => a + f.s, 0);
console.log(`precache: ${files.length} Dateien, ${(total / 1048576).toFixed(1)} MB, Version ${version}`);
