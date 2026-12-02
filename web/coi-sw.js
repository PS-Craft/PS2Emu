// Ein Service Worker fuer alles:
//  1. COOP/COEP/CORP-Header ergaenzen (SharedArrayBuffer/Threads auf statischem Hosting wie GitHub Pages)
//  2. App-Hülle + Play.js/Play.wasm vorab cachen (Offline-Start vom Home-Bildschirm)
//  3. Update-Ablauf: neuer Worker wartet, Seite zeigt "Update verfügbar", Nutzer bestaetigt per postMessage
//
// Die Dateiliste kommt aus precache-manifest.js (tools/gen-precache.mjs). Fehlt sie (lokale Entwicklung),
// laeuft der Worker ohne Precache nur als Header-Proxy mit Netzwerk-Vorrang.
//
// Nachrichten Seite -> Worker:  {type:'skip-waiting'} | {type:'get-version'} | {type:'clear-caches'}
// Nachrichten Worker -> Seiten: {type:'version',version,cache} | {type:'precache-progress',done,total}
//                               {type:'precache-done',version} | {type:'sw-activated',version}

const SW_REV = '1';                       // bei Aenderungen an der Cache-Logik erhoehen
const PREFIX = 'ps2emu-';
const HASH_HEADER = 'x-precache-hash';

let manifest = { version: 'dev', files: [] };
try {
  importScripts('precache-manifest.js');
  if (self.__PRECACHE__ && Array.isArray(self.__PRECACHE__.files)) manifest = self.__PRECACHE__;
} catch (e) { /* kein Manifest: Entwicklungsmodus */ }

const CACHE = PREFIX + SW_REV + '-' + manifest.version;
const BASE = new URL('./', self.location.href);          // Scope-Verzeichnis (relativ: funktioniert unter /<repo>/)
const abs = rel => new URL(rel, BASE).href;
const SHELL_KEY = abs('index.html');
const entries = new Map(manifest.files.map(f => [abs(f.u), f]));
// Schwere, unveraenderliche Kern-Dateien: Cache-Vorrang. Alles andere: Stale-While-Revalidate.
const isCore = url => /\/Play\.(wasm|js|worker\.js|data)$/.test(new URL(url).pathname);

// ------------------------------------------------------------------ Header

function withIsolationHeaders(res) {
  if (!res || res.status === 0 || res.type === 'opaque' || res.type === 'opaqueredirect') return res;
  const h = new Headers(res.headers);
  h.set('Cross-Origin-Embedder-Policy', 'require-corp');
  h.set('Cross-Origin-Opener-Policy', 'same-origin');
  h.set('Cross-Origin-Resource-Policy', 'cross-origin');
  // Body ist bereits dekodiert; diese Header wuerden sonst nicht mehr stimmen.
  h.delete('content-encoding'); h.delete('content-length');
  h.delete(HASH_HEADER);
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers: h });
}

/** Antwort fuer den Cache aufbereiten (Blob, mit Hash-Markierung). */
async function forCache(res, hash) {
  const h = new Headers(res.headers);
  h.delete('content-encoding'); h.delete('content-length');
  h.set(HASH_HEADER, hash || '');
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers: h });
}

// ------------------------------------------------------------------ Hilfen

async function broadcast(msg) {
  try {
    const all = await self.clients.matchAll({ includeUncontrolled: true, type: 'window' });
    for (const c of all) c.postMessage(msg);
  } catch { /* ignore */ }
}

async function sha(blob) {
  const d = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
}

async function oldCaches() {
  return (await caches.keys()).filter(k => k.startsWith(PREFIX) && k !== CACHE);
}

/** Eine Datei in den Cache holen: erst aus aelteren Caches (gleicher Hash), sonst Netz mit Hash-Pruefung. */
async function precacheOne(cache, olds, url, f) {
  for (const name of olds) {
    try {
      const c = await caches.open(name);
      const hit = await c.match(url);
      if (hit && hit.headers.get(HASH_HEADER) === f.h) { await cache.put(url, hit); return; }
    } catch { /* weiter mit Netz */ }
  }
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      // 'reload' umgeht den HTTP-Cache (GitHub Pages: max-age=600), Retry mit Query gegen haengende CDN-Kopien.
      const req = new Request(attempt ? url + (url.includes('?') ? '&' : '?') + '__pc=' + f.h : url, { cache: 'reload', credentials: 'same-origin' });
      const res = await fetch(req);
      if (!res.ok) throw new Error(res.status + ' ' + url);
      const blob = await res.clone().blob();
      const got = await sha(blob);
      if (got !== f.h && attempt === 0) { lastErr = new Error('hash ' + url); continue; }
      if (got !== f.h) console.warn('[sw] Hash weicht ab (veraltete CDN-Kopie?):', url);
      await cache.put(url, await forCache(res, got));
      return;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}

async function precacheAll() {
  const cache = await caches.open(CACHE);
  const olds = await oldCaches();
  const list = [...entries.entries()];
  const total = list.length;
  let done = 0;
  const failed = [];
  const queue = list.slice();
  async function worker() {
    for (let item; (item = queue.shift());) {
      const [url, f] = item;
      try { await precacheOne(cache, olds, url, f); }
      catch (e) { if (f.o) console.warn('[sw] optional uebersprungen', url); else failed.push(url + ': ' + (e && e.message)); }
      done++;
      if (total > 1 && (done === total || done % 3 === 0)) broadcast({ type: 'precache-progress', done, total });
    }
  }
  await Promise.all([worker(), worker(), worker(), worker()]);
  if (failed.length) { await caches.delete(CACHE); throw new Error('Precache fehlgeschlagen: ' + failed.join(', ')); }
}

// ------------------------------------------------------------------ Lebenszyklus

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    if (entries.size) await precacheAll();
    // Erste Installation bzw. Migration vom alten Header-Worker (ohne Cache): sofort uebernehmen, es
    // gibt keinen laufenden Zustand zu schuetzen. Spaetere Updates warten auf die Bestaetigung der Seite.
    const hadCache = (await oldCaches()).length > 0;
    if (!hadCache) self.skipWaiting();
    broadcast({ type: 'precache-done', version: manifest.version });
  })());
});

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    for (const k of await oldCaches()) await caches.delete(k);
    await self.clients.claim();
    broadcast({ type: 'sw-activated', version: manifest.version });
  })());
});

self.addEventListener('message', e => {
  const d = e.data || {};
  if (d.type === 'skip-waiting') self.skipWaiting();
  else if (d.type === 'get-version') {
    const msg = { type: 'version', version: manifest.version, cache: CACHE };
    if (e.ports && e.ports[0]) e.ports[0].postMessage(msg); else if (e.source) e.source.postMessage(msg);
  } else if (d.type === 'clear-caches') {
    e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith(PREFIX)).map(k => caches.delete(k)))).then(() => {
      if (e.ports && e.ports[0]) e.ports[0].postMessage({ type: 'cleared' });
    }));
  }
});

// ------------------------------------------------------------------ Abrufe

function cacheKey(url) {
  const u = new URL(url);
  u.search = ''; u.hash = '';
  return u.href;
}

async function networkWithHeaders(req, opts) {
  const res = await fetch(req, opts);
  return withIsolationHeaders(res);
}

async function revalidate(key, req) {
  try {
    const res = await fetch(new Request(req.url, { cache: 'no-cache', credentials: 'same-origin' }));
    if (res.ok && res.status === 200) {
      const cache = await caches.open(CACHE);
      await cache.put(key, await forCache(res, 'swr'));
    }
  } catch { /* offline */ }
}

async function handle(req, e) {
  const url = new URL(req.url);
  const isNav = req.mode === 'navigate';
  let key = cacheKey(req.url);
  if (isNav && (key === abs('./') || key === SHELL_KEY)) key = SHELL_KEY;
  const cache = await caches.open(CACHE);
  const known = entries.has(key) || key === SHELL_KEY;

  if (known) {
    const hit = await cache.match(key);
    if (hit) {
      // Kern-Dateien: Cache-Vorrang. Shell: sofort aus dem Cache, im Hintergrund auffrischen.
      if (!isCore(key) && navigator.onLine !== false) e.waitUntil(revalidate(key, req));
      return withIsolationHeaders(hit);
    }
  }
  // Nicht (mehr) im Cache oder unbekannt: Netz, bei Navigationen Offline-Fallback auf die Shell.
  try {
    return await networkWithHeaders(req);
  } catch (err) {
    const fb = await cache.match(key) || (isNav ? await cache.match(SHELL_KEY) : null);
    if (fb) return withIsolationHeaders(fb);
    return Response.error();
  }
}

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.cache === 'only-if-cached' && req.mode !== 'same-origin') return;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;                       // Fremdquellen unveraendert durchreichen
  if (url.pathname.endsWith('/coi-sw.js') || url.pathname.endsWith('/precache-manifest.js')) return;
  if (req.headers.has('range')) { e.respondWith(networkWithHeaders(req).catch(() => Response.error())); return; }
  e.respondWith(handle(req, e));
});
