// Registriert den Service Worker (coi-sw.js), steuert den Update-Ablauf und bittet um dauerhaften Speicher.
// Klassisches Skript (im <head>, vor den Modulen). Schnittstelle fuer die App: window.PS2SW + window-Events.
//
// Events (alle auf window, detail wie angegeben):
//   'ps2:sw-update'    {version}  neue Version bereit. preventDefault() = App zeigt eigenes UI, sonst Standard-Toast.
//   'ps2:sw-progress'  {done,total}  Offline-Vorbereitung laeuft
//   'ps2:sw-offline-ready' {version}  alles gecacht
//   'ps2:storage'      {persisted, usage, quota}
// window.PS2SW: applyUpdate(), checkForUpdate()->Promise<bool>, getVersion()->Promise<string|null>,
//               storageInfo()->Promise<{persisted,usage,quota}>, clearCaches()->Promise, updateReady (bool), supported (bool)
(function () {
  'use strict';
  var api = window.PS2SW = {
    supported: 'serviceWorker' in navigator && window.isSecureContext,
    updateReady: false, offlineReady: false, persisted: null,
    applyUpdate: function () {}, checkForUpdate: function () { return Promise.resolve(false); },
    getVersion: function () { return Promise.resolve(null); }, clearCaches: function () { return Promise.resolve(); },
    storageInfo: storageInfo
  };

  function emit(name, detail, cancelable) {
    try { return window.dispatchEvent(new CustomEvent('ps2:' + name, { detail: detail, cancelable: !!cancelable })); } catch (e) { return true; }
  }
  function ss(k, v) { try { if (v === undefined) return sessionStorage.getItem(k); sessionStorage.setItem(k, v); } catch (e) { return null; } }

  // ---- dauerhafter Speicher (OPFS/IndexedDB vor Eviction schuetzen; Safari: nur installierte Home-Bildschirm-App) ----
  function storageInfo() {
    var s = navigator.storage;
    var out = { persisted: null, usage: null, quota: null };
    if (!s) return Promise.resolve(out);
    return Promise.all([
      s.persisted ? s.persisted().catch(function () { return null; }) : null,
      s.estimate ? s.estimate().catch(function () { return null; }) : null
    ]).then(function (r) {
      out.persisted = r[0]; if (r[1]) { out.usage = r[1].usage; out.quota = r[1].quota; }
      return out;
    });
  }
  function requestPersist() {
    var s = navigator.storage;
    if (!s || !s.persist) return;
    (s.persisted ? s.persisted() : Promise.resolve(false)).then(function (already) {
      return already || s.persist();
    }).catch(function () { return false; }).then(function () {
      return storageInfo();
    }).then(function (info) { api.persisted = info.persisted; emit('storage', info); });
  }

  if (!api.supported) {
    window.addEventListener('load', requestPersist);
    return;
  }

  // ---- Standard-Toast (nur wenn die App 'ps2:sw-update' nicht uebernimmt) ----
  var de = /^de/i.test(navigator.language || 'de') || !/^(en)/i.test(navigator.language || '');
  var TXT = de ? { t: 'Update verfügbar', a: 'Aktualisieren', l: 'Später' } : { t: 'Update available', a: 'Update', l: 'Later' };
  function toast() {
    if (document.getElementById('ps2-update-toast')) return;
    var st = document.createElement('style');
    st.textContent = '#ps2-update-toast{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 16px);transform:translateX(-50%);z-index:99999;display:flex;align-items:center;gap:12px;padding:10px 12px 10px 18px;border-radius:22px;font:500 15px -apple-system,BlinkMacSystemFont,"SF Pro Text",system-ui,sans-serif;color:#fff;background:rgba(40,40,44,.72);-webkit-backdrop-filter:saturate(180%) blur(24px);backdrop-filter:saturate(180%) blur(24px);box-shadow:0 8px 30px rgba(0,0,0,.35)}' +
      '#ps2-update-toast button{min-height:44px;min-width:44px;padding:0 14px;border:0;border-radius:16px;font:inherit;font-weight:600;color:#fff;background:#0a84ff;cursor:pointer}' +
      '#ps2-update-toast button.l{background:transparent;color:#0a84ff}#ps2-update-toast button:focus-visible{outline:3px solid #64d2ff;outline-offset:2px}' +
      '@media (prefers-color-scheme:light){#ps2-update-toast{color:#000;background:rgba(250,250,252,.8)}}';
    var d = document.createElement('div');
    d.id = 'ps2-update-toast'; d.setAttribute('role', 'status'); d.setAttribute('aria-live', 'polite');
    d.innerHTML = '<span></span><button class="a" type="button"></button><button class="l" type="button"></button>';
    d.firstChild.textContent = TXT.t; d.children[1].textContent = TXT.a; d.children[2].textContent = TXT.l;
    d.children[1].onclick = function () { api.applyUpdate(); };
    d.children[2].onclick = function () { d.remove(); st.remove(); };
    document.head.appendChild(st); document.body.appendChild(d);
  }

  // ---- Registrierung ----
  var reg = null, refreshing = false, wantUpdate = false;

  function notifyUpdate(version) {
    if (api.updateReady) return;
    api.updateReady = true;
    if (emit('sw-update', { version: version || null }, true)) {
      if (document.body) toast(); else document.addEventListener('DOMContentLoaded', toast);
    }
  }
  function watch(sw) {
    if (!sw) return;
    sw.addEventListener('statechange', function () {
      if (sw.state === 'installed' && navigator.serviceWorker.controller) notifyUpdate();
    });
  }

  api.applyUpdate = function () {
    wantUpdate = true;
    var w = reg && reg.waiting;
    if (w) w.postMessage({ type: 'skip-waiting' }); else location.reload();
  };
  api.checkForUpdate = function () {
    if (!reg) return Promise.resolve(false);
    return reg.update().then(function () {
      return !!(reg.waiting || reg.installing);
    }).catch(function () { return false; });
  };
  function ask(msg) {
    return new Promise(function (resolve) {
      var sw = navigator.serviceWorker.controller || (reg && (reg.active || reg.waiting));
      if (!sw) return resolve(null);
      var ch = new MessageChannel();
      var timer = setTimeout(function () { resolve(null); }, 2000);
      ch.port1.onmessage = function (e) { clearTimeout(timer); resolve(e.data); };
      sw.postMessage(msg, [ch.port2]);
    });
  }
  api.getVersion = function () { return ask({ type: 'get-version' }).then(function (r) { return r && r.version || null; }); };
  api.clearCaches = function () { return ask({ type: 'clear-caches' }); };

  navigator.serviceWorker.addEventListener('message', function (e) {
    var d = e.data || {};
    if (d.type === 'precache-progress') emit('sw-progress', { done: d.done, total: d.total });
    else if (d.type === 'precache-done') { api.offlineReady = true; emit('sw-offline-ready', { version: d.version }); }
  });

  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (refreshing) return;
    // Erstinstallation (nicht isoliert) oder vom Nutzer bestaetigtes Update: neu laden. Sonst nie mitten im Spiel.
    if (!window.crossOriginIsolated || wantUpdate) { refreshing = true; location.reload(); }
  });

  navigator.serviceWorker.register('coi-sw.js', { updateViaCache: 'none' }).then(function (r) {
    reg = r;
    if (r.waiting && navigator.serviceWorker.controller) notifyUpdate();
    watch(r.installing);
    r.addEventListener('updatefound', function () { watch(r.installing); });
    // Worker aktiv, aber Seite nicht kontrolliert (Shift-Reload): einmal neu laden, damit COOP/COEP greifen.
    if (!window.crossOriginIsolated && r.active && !navigator.serviceWorker.controller) {
      var n = +ss('ps2.coiReload') || 0;
      if (n < 2) { ss('ps2.coiReload', String(n + 1)); location.reload(); }
    } else if (window.crossOriginIsolated) { ss('ps2.coiReload', '0'); }
    // Installierte App bleibt oft tagelang im Speicher: beim Zurueckkehren und stuendlich nach Updates suchen.
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') api.checkForUpdate(); });
    setInterval(api.checkForUpdate, 60 * 60 * 1000);
    if (r.active && navigator.serviceWorker.controller) { api.offlineReady = true; }
  }).catch(function (err) { console.warn('Service Worker:', err); });

  window.addEventListener('load', requestPersist);
})();
