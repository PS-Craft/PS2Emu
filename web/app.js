// App-Integration: Bibliothek, Start eines Spiels, Autosave, Pausenmenü, Einstellungen, Diagnose.
// Schwere Module (Kern, Eingabe, Menü, Zustände) werden erst nach dem ersten Paint geladen.
import { createAutoRes } from "./autores.js";
import * as i18n from "./i18n.js";
import { Diagnostics } from "./diag.js";
import { openReportSheet, attachAutoPrompt } from "./report.js";
import { Library, makeCover } from "./library.js";
import DiscImageDevice from "./DiscImageDevice.js";
import { PadNav } from "./padnav.js";

const { t, register, setLang, applyDom, fmtBytes, fmtDuration, fmtRelative } = i18n;
const $ = id => document.getElementById(id);
const el = (tag, cls, txt) => { const e = document.createElement(tag); if(cls) e.className = cls; if(txt != null) e.textContent = txt; return e; };
const store = {
  get(k, d){ try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};

// ---------- Diagnose zuerst, damit auch Startfehler erfasst werden ----------
const diag = new Diagnostics();
for(const k of ["error", "warn"]){
  const orig = console[k].bind(console);
  console[k] = (...a) => {
    try { diag.log("console-" + k, a.map(x => x instanceof Error ? (x.stack || x.message) : typeof x === "object" ? JSON.stringify(x) : String(x)).join(" ")); } catch {}
    orig(...a);
  };
}
const fatal = msg => diag.dispatchEvent(new CustomEvent("fatal", { detail: String(msg) }));

// ---------- Texte ----------
register({
  "app2.add": "Spiel hinzufügen", "app2.search": "Suchen", "app2.sort": "Sortierung", "app2.view": "Ansicht", "app2.viewGrid": "Raster", "app2.viewList": "Liste",
  "app2.sortRecent": "Zuletzt gespielt", "app2.sortTitle": "Titel", "app2.sortAdded": "Hinzugefügt", "app2.sortTime": "Spielzeit",
  "app2.menu": "Menü", "app2.close": "Schließen", "app2.done": "Fertig", "app2.ok": "OK", "app2.cancel": "Abbrechen",
  "app2.emptyTitle": "Noch keine Spiele", "app2.emptyText": "Füge ein Disc-Image aus „Dateien“ hinzu. Es wird kein BIOS benötigt. Die Datei wird einmal auf dein Gerät kopiert und bleibt dort.",
  "app2.emptyAction": "Spiel hinzufügen", "app2.noMatch": "Keine Treffer für „{q}“.",
  "app2.play": "Spielen", "app2.rename": "Umbenennen", "app2.changeCover": "Cover ändern", "app2.resetCover": "Cover zurücksetzen", "app2.delete": "Löschen",
  "app2.renameTitle": "Spiel umbenennen", "app2.deleteTitle": "„{title}“ löschen?", "app2.deleteText": "Das Spiel und alle gespeicherten Zustände werden von diesem Gerät entfernt.",
  "app2.missing": "Datei fehlt", "app2.missingText": "Die Datei wurde vom System entfernt. Lösche den Eintrag und füge das Spiel erneut hinzu.",
  "app2.importing": "Wird kopiert … {name}", "app2.imported": "{n} hinzugefügt", "app2.importedOne": "„{name}“ hinzugefügt", "app2.duplicate": "Bereits in der Bibliothek",
  "app2.unsupportedTitle": "Dieses Format wird nicht unterstützt", "app2.unsupportedText": "„{name}“ ({ext}) kann nicht gestartet werden. Unterstützt sind ISO, BIN, IMG, CSO, CHD, ISZ und ELF. Archive wie ZIP oder 7z müssen vorher entpackt werden. Bei CUE/BIN die BIN-Datei wählen.",
  "app2.importFailed": "Importieren fehlgeschlagen", "app2.quota": "Auf dem Gerät ist nicht genug Speicher frei. Lösche Spiele oder Dateien und versuche es erneut.",
  "app2.coreLoading": "Emulator wird gestartet …", "app2.starting": "Spiel wird gestartet …", "app2.restoring": "Zustand wird wiederhergestellt …",
  "app2.resumeTitle": "Fortsetzen?", "app2.resumeText": "Es gibt einen Autosave von {when}.", "app2.resumeYes": "Fortsetzen", "app2.resumeNo": "Neu starten",
  "app2.startFailed": "Das Spiel konnte nicht gestartet werden", "app2.coreFailed": "Der Emulator konnte nicht gestartet werden",
  "app2.coreFailedText": "Lade die App neu. Wenn das Problem bleibt, melde es – die Diagnosedaten helfen bei der Behebung.",
  "app2.report": "Problem melden", "app2.reload": "Neu laden",
  "app2.isoTitle": "Multithreading nicht verfügbar", "app2.isoText": "Der Emulator braucht Cross-Origin-Isolation. Das hat nicht geklappt:",
  "app2.iso1": "Öffne die Seite über https (nicht über eine lokale Datei).", "app2.iso2": "Beende den privaten Modus in Safari.",
  "app2.iso3": "Lade die Seite einmal neu. Beim ersten Besuch richtet sich ein Service Worker ein.", "app2.iso4": "Erlaube in den Safari-Einstellungen Website-Daten und lösche ggf. die Daten dieser Seite.",
  "app2.noGl": "WebGL 2 ist auf diesem Gerät nicht verfügbar. Aktualisiere iPadOS/Safari auf die neueste Version.",
  "app2.noOpfs": "Spiele können auf diesem Gerät nicht dauerhaft gespeichert werden und sind nur bis zum Schließen der App verfügbar.",
  "app2.crashTitle": "Die App wurde beim letzten Spielen unerwartet beendet", "app2.crashText": "Das passiert oft bei Speichermangel. Ein Bericht hilft, die Ursache zu finden. Es wird nichts automatisch gesendet.",
  "app2.crashDismiss": "Ignorieren", "app2.installTitle": "Als App installieren", "app2.updateAvailable": "Update verfügbar",
  "app2.sec.lang": "Sprache", "app2.sec.play": "Spielen", "app2.sec.storage": "Speicher", "app2.sec.app": "App", "app2.sec.diag": "Diagnose",
  "app2.defaults": "Standardwerte für alle Spiele. Im Pausenmenü kann jedes Spiel eigene Werte bekommen.",
  "app2.autosave": "Automatisch sichern", "app2.autosaveOff": "Aus", "app2.autosaveMin": "alle {n} Min.",
  "app2.resolution": "Auflösung", "app2.aspect": "Seitenverhältnis", "app2.fit": "Einpassen", "app2.fill": "Füllen", "app2.stretch": "Strecken",
  "app2.storageGames": "Spiele und Daten", "app2.storagePersist": "Dauerhaft sichern", "app2.storagePersistOk": "Gesichert", "app2.storagePersistNo": "Nicht gesichert",
  "app2.storageHint": "Installiere die App auf dem Home-Bildschirm, damit iPadOS Spiele und Spielstände nicht automatisch entfernt.",
  "app2.checkUpdate": "Nach Updates suchen", "app2.version": "Version", "app2.offline": "Offline-Modus", "app2.offlineOk": "Bereit", "app2.offlineNo": "Nicht bereit",
  "app2.diagHint": "Bei Problemen erzeugt die App einen Bericht mit Systemdaten und Protokoll. Du siehst den Inhalt vorher und sendest ihn selbst ab. Es werden keine Daten automatisch übertragen.",
  "app2.diagShare": "Diagnose teilen oder kopieren", "app2.diagCopied": "In die Zwischenablage kopiert",
  "app2.about": "Kern: Play! (BSD-2-Clause). Es sind keine Spiele oder BIOS-Dateien enthalten.",
  "app2.installHint": "Tippe auf „Teilen“ und dann „Zum Home-Bildschirm“, um die App zu installieren.",
  "app2.wakeFail": "", "app2.autoSaved": "Autosave", "app2.fatal": "Im Spiel ist ein Fehler aufgetreten.",
  "app2.coverFail": "Cover konnte nicht gesetzt werden", "app2.restoreFail": "Autosave konnte nicht geladen werden, Spiel wurde neu gestartet", "app2.volatile": "Dieses Spiel wird nicht gespeichert und ist nach dem Schließen der App weg.", "app2.quitMem": "Zu wenig Speicher: Der Spielstand konnte nicht dauerhaft gesichert werden und geht beim Beenden verloren. Trotzdem beenden?", "app2.quitAnyway": "Beenden", "app2.quitStay": "Weiterspielen",
  "report.title": "Problem melden", "report.intro": "Das hilft, den Fehler zu beheben. Du siehst unten genau, was gesendet wird. Es geht erst raus, wenn du auf GitHub bestätigst.",
  "report.note": "Was ist passiert? (optional)", "report.game": "Spiel angeben", "report.gameHint": "Titel und Seriennummer helfen bei spielspezifischen Fehlern.",
  "report.send": "Auf GitHub melden", "report.copy": "Bericht kopieren", "report.cancel": "Abbrechen", "report.copied": "Kopiert",
  "report.truncated": "Das Log wurde gekürzt. Über „Bericht kopieren“ erhältst du den vollständigen Text.",
  "report.autoTitle": "Das Spiel scheint zu hängen", "report.autoText": "Seit 15 Sekunden werden keine Bilder angezeigt.", "report.autoYes": "Problem melden", "report.autoNo": "Schließen",
}, {
  "app2.add": "Add Game", "app2.search": "Search", "app2.sort": "Sort order", "app2.view": "View", "app2.viewGrid": "Grid", "app2.viewList": "List",
  "app2.sortRecent": "Recently Played", "app2.sortTitle": "Title", "app2.sortAdded": "Date Added", "app2.sortTime": "Play Time",
  "app2.menu": "Menu", "app2.close": "Close", "app2.done": "Done", "app2.ok": "OK", "app2.cancel": "Cancel",
  "app2.emptyTitle": "No Games Yet", "app2.emptyText": "Add a disc image from Files. No BIOS is needed. The file is copied to your device once and stays there.",
  "app2.emptyAction": "Add Game", "app2.noMatch": "No results for “{q}”.",
  "app2.play": "Play", "app2.rename": "Rename", "app2.changeCover": "Change Cover", "app2.resetCover": "Reset Cover", "app2.delete": "Delete",
  "app2.renameTitle": "Rename Game", "app2.deleteTitle": "Delete “{title}”?", "app2.deleteText": "The game and all of its saved states are removed from this device.",
  "app2.missing": "File missing", "app2.missingText": "The file was removed by the system. Delete the entry and add the game again.",
  "app2.importing": "Copying … {name}", "app2.imported": "{n} added", "app2.importedOne": "“{name}” added", "app2.duplicate": "Already in the library",
  "app2.unsupportedTitle": "This format is not supported", "app2.unsupportedText": "“{name}” ({ext}) cannot be started. Supported: ISO, BIN, IMG, CSO, CHD, ISZ and ELF. Archives such as ZIP or 7z must be extracted first. For CUE/BIN choose the BIN file.",
  "app2.importFailed": "Import failed", "app2.quota": "There is not enough free storage on the device. Delete games or files and try again.",
  "app2.coreLoading": "Starting emulator …", "app2.starting": "Starting game …", "app2.restoring": "Restoring state …",
  "app2.resumeTitle": "Resume?", "app2.resumeText": "There is an autosave from {when}.", "app2.resumeYes": "Resume", "app2.resumeNo": "Start Over",
  "app2.startFailed": "The game could not be started", "app2.coreFailed": "The emulator could not be started",
  "app2.coreFailedText": "Reload the app. If the problem persists, report it – the diagnostic data helps to fix it.",
  "app2.report": "Report a Problem", "app2.reload": "Reload",
  "app2.isoTitle": "Multithreading unavailable", "app2.isoText": "The emulator needs cross-origin isolation. That did not work:",
  "app2.iso1": "Open the page over https (not from a local file).", "app2.iso2": "Leave private browsing in Safari.",
  "app2.iso3": "Reload the page once. On the first visit a service worker sets itself up.", "app2.iso4": "Allow website data in Safari settings and clear this site's data if necessary.",
  "app2.noGl": "WebGL 2 is not available on this device. Update iPadOS/Safari to the latest version.",
  "app2.noOpfs": "Games cannot be stored permanently on this device and are only available until the app is closed.",
  "app2.crashTitle": "The app quit unexpectedly during the last session", "app2.crashText": "This often happens when memory runs out. A report helps to find the cause. Nothing is sent automatically.",
  "app2.crashDismiss": "Ignore", "app2.installTitle": "Install as App", "app2.updateAvailable": "Update available",
  "app2.sec.lang": "Language", "app2.sec.play": "Playing", "app2.sec.storage": "Storage", "app2.sec.app": "App", "app2.sec.diag": "Diagnostics",
  "app2.defaults": "Defaults for all games. In the pause menu each game can get its own values.",
  "app2.autosave": "Save automatically", "app2.autosaveOff": "Off", "app2.autosaveMin": "every {n} min",
  "app2.resolution": "Resolution", "app2.aspect": "Aspect Ratio", "app2.fit": "Fit", "app2.fill": "Fill", "app2.stretch": "Stretch",
  "app2.storageGames": "Games and data", "app2.storagePersist": "Persistent storage", "app2.storagePersistOk": "Protected", "app2.storagePersistNo": "Not protected",
  "app2.storageHint": "Install the app on the Home Screen so iPadOS does not remove games and saves automatically.",
  "app2.checkUpdate": "Check for Updates", "app2.version": "Version", "app2.offline": "Offline mode", "app2.offlineOk": "Ready", "app2.offlineNo": "Not ready",
  "app2.diagHint": "When something goes wrong the app builds a report with system data and a log. You see the content first and send it yourself. Nothing is transmitted automatically.",
  "app2.diagShare": "Share or Copy Diagnostics", "app2.diagCopied": "Copied to clipboard",
  "app2.about": "Core: Play! (BSD-2-Clause). No games or BIOS files are included.",
  "app2.installHint": "Tap Share, then Add to Home Screen, to install the app.",
  "app2.wakeFail": "", "app2.autoSaved": "Autosave", "app2.fatal": "An error occurred in the game.",
  "app2.coverFail": "Could not set the cover", "app2.restoreFail": "Could not load the autosave, the game was restarted", "app2.volatile": "This game is not stored and will be gone after the app is closed.", "app2.quitMem": "Not enough storage: the progress could not be saved permanently and will be lost on quit. Quit anyway?", "app2.quitAnyway": "Quit", "app2.quitStay": "Keep playing",
  "report.title": "Report a problem", "report.intro": "This helps fix the bug. You see exactly what is sent below. Nothing leaves your device until you confirm on GitHub.",
  "report.note": "What happened? (optional)", "report.game": "Include game", "report.gameHint": "Title and serial help with game-specific bugs.",
  "report.send": "Report on GitHub", "report.copy": "Copy report", "report.cancel": "Cancel", "report.copied": "Copied",
  "report.truncated": "The log was shortened. Use “Copy report” for the full text.",
  "report.autoTitle": "The game seems stuck", "report.autoText": "No frames for 15 seconds.", "report.autoYes": "Report problem", "report.autoNo": "Dismiss",
});

// ---------- Zustand ----------
const SUPPORTED = new Set(["iso", "bin", "img", "cso", "chd", "isz", "elf"]);
const app = { autosaveMin: 2, showFps: true, view: "grid", sort: "recent", ...store.get("ps2emu.app", {}) };
const saveApp = () => store.set("ps2emu.app", app);
const msGet = () => store.get("ps2emu.menu.v1", {});
const msSet = (k, v) => store.set("ps2emu.menu.v1", { ...msGet(), [k]: v });

const lib = new Library();
let entries = [], query = "";
let mod = null, coreError = null, swVersion = null;
let states = null, input = null, menu = null, ui = null;
let current = null, playing = false, pendingUpdate = false;
const fpsHist = [];
const autoRes = createAutoRes();
let autoStep = false;
const isIosSafari = /iP(ad|hone|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = !!navigator.standalone || matchMedia("(display-mode: standalone)").matches;

// ---------- Audio entsperren (Core erzeugt den AudioContext selbst) ----------
const audioCtxs = [];
{
  const Native = window.AudioContext || window.webkitAudioContext;
  if(Native){
    const Wrapped = function(...a){ const c = new Native(...a); audioCtxs.push(c); return c; };
    Wrapped.prototype = Native.prototype;
    window.AudioContext = Wrapped; if(window.webkitAudioContext) window.webkitAudioContext = Wrapped;
  }
}
function unlockAudio(){ for(const c of audioCtxs){ try { if(c.state !== "running") c.resume(); } catch {} } }
for(const ev of ["pointerdown", "touchend", "keydown", "click"]) addEventListener(ev, unlockAudio, { capture: true, passive: true });

// ---------- Kleine UI-Helfer ----------
function toast(msg, o = {}){
  const b = el("div", "toast"); b.setAttribute("role", "status"); b.append(el("span", "", msg));
  const rm = () => b.remove();
  if(o.action){ const a = el("button", "", o.action); a.type = "button"; a.onclick = () => { rm(); o.onAction && o.onAction(); }; b.append(a); }
  if(o.dismiss){ const a = el("button", "", o.dismiss); a.type = "button"; a.onclick = rm; b.append(a); }
  $("toast-root").append(b);
  if(o.ms !== 0) setTimeout(rm, o.ms || 3200);
  return rm;
}
function busy(text){ const b = $("busy"); b.hidden = !text; $("busy-text").textContent = text || ""; }

/** Setzt alles außer `keep` inert (Hintergrund unerreichbar für Tab/VoiceOver). Liefert die Freigabe-Funktion. */
function inertOthers(keep){
  const set = [];
  for(const n of document.body.children){
    if(n === keep || n.contains(keep) || n.tagName === "SCRIPT" || n.id === "toast-root" || n.inert) continue;
    n.inert = true; set.push(n);
  }
  return () => { for(const n of set) n.inert = false; };
}
/** Tab bleibt innerhalb von `box`. */
function trapTab(e, box){
  if(e.key !== "Tab") return;
  const f = [...box.querySelectorAll("button,input,select,textarea,a[href],[tabindex]:not([tabindex='-1'])")].filter(x => !x.disabled && !x.closest("[hidden]") && x.offsetParent !== null);
  if(!f.length){ e.preventDefault(); return; }
  const a = f[0], z = f[f.length - 1], c = document.activeElement;
  if(!box.contains(c) || (e.shiftKey && c === a)){ e.preventDefault(); z.focus(); }
  else if(!e.shiftKey && c === z){ e.preventDefault(); a.focus(); }
}

/** Apple-artiger Alert. buttons: [{label,value,kind:'primary'|'danger'}]. Löst mit value oder null (Esc/Abbrechen). */
function dialog({ title, message, input: inp, buttons }){
  return new Promise(resolve => {
    const back = el("div", "dlg-back"), box = el("div", "dlg"); box.setAttribute("role", "alertdialog"); box.setAttribute("aria-modal", "true");
    box.append(el("h2", "", title)); if(message) box.append(el("p", "", message));
    let field = null; if(inp){ field = el("input"); field.type = "text"; field.value = inp.value || ""; field.setAttribute("aria-label", title); field.autocapitalize = "words"; box.append(field); }
    const row = el("div", "d-btns"), prev = document.activeElement;
    let releaseInert = () => {};
    const done = v => { document.removeEventListener("keydown", onKey, true); releaseInert(); back.remove(); try { prev && prev.focus && prev.focus(); } catch {} resolve(v); };
    for(const b of buttons){
      const x = el("button", b.kind || "", b.label); x.type = "button";
      x.onclick = () => done(field && b.value !== null ? { value: b.value, text: field.value } : b.value); row.append(x);
    }
    const onKey = e => { trapTab(e, box); if(e.key === "Escape"){ e.preventDefault(); e.stopPropagation(); done(null); } else if(e.key === "Enter" && field){ e.preventDefault(); const p = buttons.find(b => b.kind === "primary"); if(p) row.querySelector(".primary").click(); } };
    document.addEventListener("keydown", onKey, true);
    box.append(row); back.append(box); $("dlg-root").append(back); releaseInert = inertOthers(back);
    (field || row.querySelector(".primary") || row.firstChild).focus();
    if(field) field.select();
  });
}
const alertBox = (title, message) => dialog({ title, message, buttons: [{ label: t("app2.ok"), value: true, kind: "primary" }] });

const ICONS = {
  warn: '<svg viewBox="0 0 24 24"><path d="M12 8v5M12 16.5v.01M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/></svg>',
  info: '<svg viewBox="0 0 24 24"><path d="M12 11v6M12 7.5v.01"/><circle cx="12" cy="12" r="9"/></svg>',
  share: '<svg viewBox="0 0 24 24"><path d="M12 15V4M8 8l4-4 4 4M6 12v7a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-7"/></svg>',
};
/** Banner oben in der Bibliothek. o: {kind:'err'|'info', title, text|html node, actions:[{label,primary,onClick}], dismissible, id} */
function banner(o){
  if(o.id){ const old = document.querySelector(`.banner[data-id="${o.id}"]`); if(old) old.remove(); }
  const b = el("div", "banner " + (o.kind || "info")); if(o.id) b.dataset.id = o.id; b.setAttribute("role", o.kind === "err" ? "alert" : "status");
  const ic = el("div", "b-ic"); ic.innerHTML = o.kind === "err" ? ICONS.warn : (o.icon || ICONS.info);
  const body = el("div"); body.append(el("div", "b-t", o.title));
  if(o.text){ const s = el("div", "b-s"); if(o.text instanceof Node) s.append(o.text); else s.textContent = o.text; body.append(s); }
  if(o.actions && o.actions.length){
    const a = el("div", "b-act");
    for(const x of o.actions){ const k = el("button", "btn" + (x.primary ? " primary" : ""), x.label); k.type = "button"; k.onclick = () => { x.onClick && x.onClick(); if(x.close !== false) b.remove(); }; a.append(k); }
    body.append(a);
  }
  b.append(ic, body);
  if(o.dismissible){ const x = el("button", "b-x", "✕"); x.type = "button"; x.setAttribute("aria-label", t("app2.close")); x.onclick = () => { b.remove(); o.onDismiss && o.onDismiss(); }; b.append(x); }
  $("banners").append(b); return b;
}

// ---------- Berichte ----------
const hangNow = () => { try { return mod && mod.getHangInfo ? JSON.parse(mod.getHangInfo()) : null; } catch { return null; } };
// Leerlauf-Erkennung: EE steht >= 10 s nur im Kernel-Leerlaufbereich (< 0x20000), IOP im Leerlauf, Vblanks laufen weiter -> Spiel wartet auf etwas, das nie kommt.
let idleFlagged = false;
function idleWatch(){
  const w = dbgHist.slice(-10);
  const idle = w.length === 10 && w.every(d => !d.paused && d.eePc < 0x20000 && d.iopPc === 528) && w[9].vblank - w[0].vblank > 300;
  if(idle && !idleFlagged){ idleFlagged = true; diag.log("app", "idle-hang: EE/IOP im Leerlauf seit 10 s, Vblanks laufen"); diag.dispatchEvent(new CustomEvent("stall")); }
  if(!idle) idleFlagged = false;
}
const dbgHist = []; // EE/IOP-Programmzähler pro Sekunde (Hang-Analyse)
function reportContext(){
  const g = current ? { serial: current.serial, title: current.title, fileName: current.fileName } : null;
  return {
    fps: fpsHist.slice(-60), debug: dbgHist.slice(-12), hang: hangNow(), build: swVersion || "dev", game: g,
    disc: mod && mod.discImageDevice ? { ...mod.discImageDevice.stats, size: current ? current.size : null } : null,
    settings: { menu: msGet(), app: { ...app }, lang: i18n.lang, persistentStorage: lib.persistent, pads: input ? input.getConnectedPads() : [], canvas: [$("outputCanvas").width, $("outputCanvas").height, devicePixelRatio] },
  };
}
function openReport(kind, diagSrc){ return openReportSheet({ diag: diagSrc || diag, getContext: reportContext, t, kind, root: document.body }); }
attachAutoPrompt(diag, kind => openReport(kind), t);
addEventListener("error", e => { if(playing && !/ResizeObserver/i.test(e.message || "")) fatal(e.message || "Skriptfehler"); });
addEventListener("unhandledrejection", e => { if(playing) fatal("Promise: " + (e.reason && e.reason.message || e.reason)); });

// Absturz-Erkennung: Wird die App während des Spielens ohne Abmeldung beendet (z. B. Speichermangel), bieten wir beim nächsten Start einen Bericht an.
const CRUMB = "ps2emu.session";
function crumb(state){
  store.set(CRUMB, { t: Date.now(), state, game: current ? current.serial || null : null, lines: state === "idle" ? [] : diag.lines.slice(-60), fps: fpsHist.slice(-20) });
}
function checkPreviousCrash(){
  const p = store.get(CRUMB, null);
  if(!p || p.state !== "playing" || Date.now() - p.t > 864e5 || !p.lines || !p.lines.length) return;
  const fake = {
    lines: [...p.lines, "---- App neu gestartet, Absturz im vorherigen Lauf" + (p.game ? " (" + p.game + ")" : "") + " ----"],
    systemInfo: () => ({ ...diag.systemInfo(), previousSession: { at: new Date(p.t).toISOString(), fps: p.fps } }),
  };
  banner({ kind: "err", id: "crash", title: t("app2.crashTitle"), text: t("app2.crashText"), dismissible: true, onDismiss: () => store.set(CRUMB, null),
    actions: [{ label: t("app2.report"), primary: true, onClick: () => { store.set(CRUMB, null); openReport("Abgestürzt (App beendet)", fake); } }, { label: t("app2.crashDismiss"), onClick: () => store.set(CRUMB, null) }] });
}

// ---------- Persistentes Dateisystem (Memory Cards, Konfiguration) ----------
let syncing = null;
function persistFS(){
  if(!mod || !mod.FS || !mod.FS.syncfs) return Promise.resolve();
  if(syncing) return syncing;
  syncing = new Promise(res => { try { mod.FS.syncfs(false, err => { if(err) diag.log("app", "syncfs: " + err); res(); }); } catch(e){ diag.log("app", "syncfs: " + e); res(); } }).finally(() => { syncing = null; });
  return syncing;
}

// ---------- Emulator-Kern ----------
let coreReady = null;
function startCore(){
  if(coreReady) return coreReady;
  coreReady = (async () => {
    if(!crossOriginIsolated){
      await new Promise(r => setTimeout(r, 6000));      // coi-sw lädt die Seite normalerweise neu
      if(!crossOriginIsolated) throw Object.assign(new Error("not crossOriginIsolated"), { iso: true });
    }
    const gl = diag.systemInfo().gl;
    if(gl && gl.error) throw Object.assign(new Error(gl.error), { gl: true });
    const [{ default: Play }] = await Promise.all([import("./Play.js")]);
    const base = new URL(".", location.href).href;
    const hooks = diag.hooks;
    mod = await Play({
      locateFile: p => base + p, mainScriptUrlOrBlob: base + "Play.js",
      print: s => { if(!/Registered function/.test(s)) hooks.print(s); }, printErr: s => hooks.printErr(s),
      onAbort: r => { diag.log("core-err", "abort: " + r); fatal("abort: " + r); },
    });
    mod.FS.mkdir("/work");
    try { mod.FS.mkdir("/persist"); mod.FS.mount(mod.IDBFS, {}, "/persist"); await new Promise((res, rej) => mod.FS.syncfs(true, e => e ? rej(e) : res())); }
    catch(e){ diag.log("app", "IDBFS: " + e); }
    mod.discImageDevice = new DiscImageDevice(mod);
    mod.ccall("initVm", "", [], []);
    diag.log("app", "core ready");
    return mod;
  })();
  coreReady.then(() => { setStatus(""); }, e => showCoreError(e));
  coreReady.catch(() => {});
  return coreReady;
}
function showCoreError(e){
  coreError = e; diag.log("app", "core error: " + (e && e.message));
  setStatus("");
  if(e && e.iso){
    const ol = el("ol"); for(const k of ["iso1", "iso2", "iso3", "iso4"]) ol.append(el("li", "", t("app2." + k)));
    const box = el("div"); box.append(el("div", "", t("app2.isoText")), ol);
    banner({ kind: "err", id: "core", title: t("app2.isoTitle"), text: box, actions: [{ label: t("app2.reload"), primary: true, onClick: () => location.reload() }, { label: t("app2.report"), onClick: () => openReport("Isolation fehlgeschlagen"), close: false }] });
  } else if(e && e.gl){
    banner({ kind: "err", id: "core", title: t("app2.coreFailed"), text: t("app2.noGl"), actions: [{ label: t("app2.report"), onClick: () => openReport("Kein WebGL2"), close: false }] });
  } else {
    banner({ kind: "err", id: "core", title: t("app2.coreFailed"), text: t("app2.coreFailedText"), actions: [{ label: t("app2.reload"), primary: true, onClick: () => location.reload() }, { label: t("app2.report"), onClick: () => openReport("Kern-Start fehlgeschlagen"), close: false }] });
  }
}
function setStatus(txt){ const s = $("status"); s.textContent = txt; s.hidden = !txt; }

// Schwere UI-Module nachladen, sobald der Kern startet
let lazy = null;
new PadNav().start(); // Gamepad-Navigation in Menüs und Dialogen
const loadLazy = () => lazy || (lazy = Promise.all([import("./input.js"), import("./menu.js"), import("./states.js")]).then(([i, m, s]) => ({ i, m, s })));

// ---------- Bibliothek ----------
async function refresh(){ try { entries = await lib.list(); } catch(e){ diag.log("app", "list: " + e); entries = []; } render(); }
const coverOf = e => e.coverDataUrl || makeCover(e.title, e.serial);
function sorted(list){
  const by = {
    recent: (a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || b.addedAt - a.addedAt,
    title: (a, b) => a.title.localeCompare(b.title, i18n.lang, { numeric: true, sensitivity: "base" }),
    added: (a, b) => b.addedAt - a.addedAt,
    time: (a, b) => (b.playTimeMs || 0) - (a.playTimeMs || 0),
  };
  return list.slice().sort(by[app.sort] || by.recent);
}
function metaOf(e){
  if(e.missing) return t("app2.missing");
  const p = [fmtBytes(e.size)]; if((e.playTimeMs || 0) > 60000) p.push(fmtDuration(e.playTimeMs)); return p.join(" · ");
}
function render(){
  const box = $("lib-content"); box.textContent = "";
  $("toolbar").hidden = !entries.length;
  $("view-grid").setAttribute("aria-pressed", String(app.view === "grid")); $("view-list").setAttribute("aria-pressed", String(app.view === "list"));
  $("sort").value = app.sort;
  if(!entries.length){
    const d = el("div", "lib-empty");
    d.innerHTML = '<div class="e-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3a9 9 0 0 1 9 9"/></svg></div>';
    d.append(el("h2", "", t("app2.emptyTitle")), el("p", "", t("app2.emptyText")));
    const b = el("button", "btn primary", t("app2.emptyAction")); b.type = "button"; b.onclick = () => $("file-add").click(); b.id = "empty-add"; d.append(b);
    box.append(d); return;
  }
  const q = query.trim().toLowerCase();
  const items = sorted(entries.filter(e => !q || e.title.toLowerCase().includes(q) || (e.serial || "").toLowerCase().includes(q)));
  if(!items.length){ const d = el("div", "lib-empty"); d.append(el("p", "", t("app2.noMatch", { q: query.trim() }))); box.append(d); return; }
  const ul = el("ul", app.view === "grid" ? "lib-grid" : "lib-list");
  for(const e of items){
    const li = el("li"), b = el("button", app.view === "grid" ? "lib-card" : "lib-row"); b.type = "button"; b.dataset.id = e.id;
    if(e.missing) b.classList.add("is-missing");
    const cover = el("div", "lib-cover"), img = el("img"); img.alt = ""; img.src = coverOf(e); img.draggable = false; cover.append(img);
    if(app.view === "grid" && e.serial) cover.append(el("span", "lib-badge", e.serial));
    if(app.view === "grid"){ b.append(cover, el("span", "lib-title", e.title), el("span", "lib-meta", metaOf(e))); }
    else {
      const tx = el("div", "lib-text"); tx.append(el("div", "lib-title", e.title), el("div", "lib-meta", [e.serial, metaOf(e)].filter(Boolean).join(" · ")));
      b.append(cover, tx, el("span", "lib-chevron", "›"));
    }
    b.setAttribute("aria-label", e.title); li.append(b); ul.append(li);
  }
  box.append(ul);
}

// Tippen = starten, Lange drücken / Rechtsklick = Menü
{
  const box = $("lib-content"); let timer = null, sx = 0, sy = 0, fired = false;
  const idOf = ev => { const b = ev.target.closest("[data-id]"); return b ? b.dataset.id : null; };
  box.addEventListener("pointerdown", ev => {
    const id = idOf(ev); fired = false; if(!id || ev.pointerType === "mouse") return;
    sx = ev.clientX; sy = ev.clientY;
    timer = setTimeout(() => { fired = true; try { navigator.vibrate && navigator.vibrate(10); } catch {} openCtx(id, sx, sy); }, 480);
  });
  box.addEventListener("pointermove", ev => { if(timer && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 10){ clearTimeout(timer); timer = null; } });
  for(const n of ["pointerup", "pointercancel", "pointerleave"]) box.addEventListener(n, () => { clearTimeout(timer); timer = null; });
  box.addEventListener("click", ev => { const id = idOf(ev); if(!id) return; if(fired){ fired = false; ev.preventDefault(); return; } launch(id); });
  box.addEventListener("contextmenu", ev => { const id = idOf(ev); if(!id) return; ev.preventDefault(); if(!fired) openCtx(id, ev.clientX, ev.clientY); });
}

let closeCtx = null;
function openCtx(id, x, y){
  const e = entries.find(v => v.id === id); if(!e) return;
  if(closeCtx) closeCtx();
  const root = $("ctx-root"), back = el("div", "ctx-back"), ul = el("ul", "lib-menu"); ul.setAttribute("role", "menu"); ul.setAttribute("aria-label", e.title);
  const add = (label, fn, cls) => { const li = el("li"); li.setAttribute("role", "none"); const b = el("button", "lib-menu-item" + (cls ? " " + cls : ""), label); b.type = "button"; b.setAttribute("role", "menuitem"); b.onclick = () => { close(); fn(); }; li.append(b); ul.append(li); };
  const sep = () => { const li = el("li", "lib-menu-sep"); li.setAttribute("role", "separator"); ul.append(li); };
  if(!e.missing) add(t("app2.play"), () => launch(id));
  add(t("app2.rename"), () => renameGame(e));
  add(t("app2.changeCover"), () => { pendingCoverId = id; $("file-cover").click(); });
  if(e.coverDataUrl) add(t("app2.resetCover"), async () => { await lib.setCover(id, null); refresh(); });
  sep(); add(t("app2.delete"), () => deleteGame(e), "destructive");
  const close = () => { back.remove(); ul.remove(); document.removeEventListener("keydown", onKey, true); closeCtx = null; };
  const onKey = ev => { if(ev.key === "Escape"){ ev.stopPropagation(); close(); } };
  document.addEventListener("keydown", onKey, true); closeCtx = close;
  back.addEventListener("pointerdown", ev => { ev.preventDefault(); close(); }); back.addEventListener("contextmenu", ev => { ev.preventDefault(); close(); });
  root.append(back, ul);
  const r = ul.getBoundingClientRect(), m = 12;
  ul.style.left = Math.max(m, Math.min(x, innerWidth - r.width - m)) + "px"; ul.style.top = Math.max(m, Math.min(y, innerHeight - r.height - m)) + "px";
  const f = ul.querySelector("button"); if(f) f.focus({ preventScroll: true });
}
let pendingCoverId = null;
async function renameGame(e){
  const r = await dialog({ title: t("app2.renameTitle"), input: { value: e.title }, buttons: [{ label: t("app2.cancel"), value: null }, { label: t("app2.ok"), value: "ok", kind: "primary" }] });
  if(r && r.text && r.text.trim()){ await lib.rename(e.id, r.text.trim().slice(0, 120)); refresh(); }
}
async function deleteGame(e){
  const r = await dialog({ title: t("app2.deleteTitle", { title: e.title }), message: t("app2.deleteText"), buttons: [{ label: t("app2.delete"), value: "del", kind: "danger" }, { label: t("app2.cancel"), value: null, kind: "primary" }] });
  if(r !== "del") return;
  try { await loadLazy().then(async ({ s }) => { const sm = states || new s.StateManager({ FS: null }, lib); for(const x of await sm.list(e.id)) await sm.delete(e.id, x.slot); }); } catch(err){ diag.log("app", "delete states: " + err); }
  await lib.remove(e.id); refresh();
}
$("file-cover").addEventListener("change", async ev => {
  const f = ev.target.files[0]; ev.target.value = "";
  if(!f || !pendingCoverId) return;
  try { await lib.setCover(pendingCoverId, f); refresh(); } catch(err){ diag.log("app", "cover: " + err); toast(t("app2.coverFail")); }
  pendingCoverId = null;
});

// ---------- Import ----------
const extOf = n => { const m = /\.([^.]+)$/.exec(n || ""); return m ? m[1].toLowerCase() : ""; };
async function importFiles(files){
  const bar = $("progress"), fill = bar.firstElementChild; let added = 0, last = null;
  wakeLock(true);   // Display-Sperre würde den Import (mehrere Minuten) sonst unterbrechen
  for(const f of files){
    const ext = extOf(f.name);
    if(!SUPPORTED.has(ext)){ diag.log("app", `import: Format .${ext} nicht unterstützt`); await alertBox(t("app2.unsupportedTitle"), t("app2.unsupportedText", { name: f.name, ext: ext ? "." + ext : "?" })); continue; }
    bar.hidden = false; bar.classList.remove("busy-bar"); fill.style.width = "0"; setStatus(t("app2.importing", { name: f.name }));
    try {
      const before = entries.length;
      last = await lib.add(f, { onProgress: (d, tot) => { fill.style.width = (tot ? Math.round(d / tot * 100) : 0) + "%"; } });
      if(await lib.list().then(l => l.length) > before) added++; else toast(t("app2.duplicate"));
      diag.log("app", `import ok serial=${last && last.serial ? "ja" : "nein"} size=${f.size}`);
    } catch(err){
      diag.log("app", "import failed: " + (err && err.name) + " " + (err && err.message));
      const quota = err && (err.name === "QuotaExceededError" || /quota/i.test(err.message || ""));
      await alertBox(t("app2.importFailed"), quota ? t("app2.quota") : String(err && err.message || err));
    }
  }
  bar.hidden = true; setStatus(mod || coreError ? "" : t("app.loading"));
  wakeLock(!!playing);
  await refresh();
  if(last && last.volatile) toast(t("app2.volatile"), { ms: 6000 });
  if(added === 1 && last) toast(t("app2.importedOne", { name: last.title })); else if(added > 1) toast(t("app2.imported", { n: added }));
}
$("btn-add").addEventListener("click", () => $("file-add").click());
$("file-add").addEventListener("change", ev => { const fs = [...ev.target.files]; ev.target.value = ""; if(fs.length) importFiles(fs); });
$("search").addEventListener("input", ev => { query = ev.target.value; render(); });
$("sort").addEventListener("change", ev => { app.sort = ev.target.value; saveApp(); render(); });
$("view-grid").addEventListener("click", () => { app.view = "grid"; saveApp(); render(); });
$("view-list").addEventListener("click", () => { app.view = "list"; saveApp(); render(); });

// ---------- Spiel starten ----------
const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const canvas = $("outputCanvas");
function fitCanvas(){
  const r = $("stage").getBoundingClientRect(); if(!r.width || !r.height) return;
  const dpr = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(r.width * dpr), h = Math.round(r.height * dpr);
  if(canvas.width === w && canvas.height === h) return;
  try { canvas.width = w; canvas.height = h; mod && mod.setPresentationSize && mod.setPresentationSize(w, h); } catch(e){ diag.log("app", "fitCanvas: " + e); }
}
new ResizeObserver(fitCanvas).observe($("stage"));

function show(stage){
  playing = stage;
  $("library").hidden = stage; $("stage").hidden = !stage; document.body.classList.toggle("playing", stage);
  if(stage) fitCanvas();
}

async function ensureStates(){
  const { s } = await loadLazy();
  if(!states) states = new s.StateManager(mod, lib, { canvas });
  return states;
}
async function ensureInputMenu(){
  const { i, m } = await loadLazy();
  if(!input) input = new i.InputManager({ mod, canvas, root: $("pad"), onMenu: () => menu && menu.toggle(current && current.id) });
  if(!menu){
    menu = new m.PauseMenu({ root: $("menu-root"), mod, states, library: lib, input, i18n, onReport: () => openReport("Manuell (Pausenmenü)") });
    { const orig = menu._set.bind(menu); menu._set = (k, v) => { if(k === "resolution" && !autoStep) autoRes.disable(); return orig(k, v); }; }
    menu.addEventListener("quit", quitGame);
  }
}

let launching = false;
async function launch(id){
  if(launching || playing) return; launching = true;
  try {
    const e = entries.find(v => v.id === id); if(!e) return;
    if(e.missing){ await alertBox(t("app2.missing"), t("app2.missingText")); return; }
    unlockAudio();
    if(!mod){
      if(coreError){ showCoreError(coreError); return; }
      toast(t("app2.coreLoading"), { ms: 2500 });
      try { await startCore(); } catch { return; }
    }
    let file; try { file = await lib.getFile(id); } catch(err){ diag.log("app", "getFile: " + err); await alertBox(t("app2.missing"), t("app2.missingText")); await refresh(); return; }
    await ensureStates();
    let resume = false;
    try {
      const auto = (await states.list(id)).find(x => x.slot === "auto");
      if(auto){
        const r = await dialog({ title: t("app2.resumeTitle"), message: t("app2.resumeText", { when: fmtRelative(auto.time) }),
          buttons: [{ label: t("app2.resumeYes"), value: "yes", kind: "primary" }, { label: t("app2.resumeNo"), value: "no" }, { label: t("app2.cancel"), value: null }] });
        if(r === null) return; resume = r === "yes";
      }
    } catch(err){ diag.log("app", "autosave list: " + err); }

    current = e; show(true); await nextFrame(); fitCanvas();
    busy(t("app2.starting"));
    await ensureInputMenu();
    wakeLock(true);
    const elf = extOf(e.fileName) === "elf";
    diag.markBoot(e.serial || (elf ? "elf" : "disc")); autoRes.reset();
    diag.log("app", `start ${elf ? "elf" : "disc"} size=${e.size} canvas=${canvas.width}x${canvas.height} dpr=${devicePixelRatio}`);
    if(elf){ mod.FS.writeFile("/work/game.elf", new Uint8Array(await file.arrayBuffer())); mod.bootElf("/work/game.elf"); }
    else { mod.discImageDevice.setFile(file); mod.bootDiscImage("/work/" + e.fileName.replace(/[^\w.\-]/g, "_")); }
    lib.touch(id).catch(() => {});
    await menu.applySettings(id);
    canvas.focus();
    if(resume){
      busy(t("app2.restoring"));
      const v0 = mod.getVblankCount ? mod.getVblankCount() : 0;
      for(let i = 0; i < 40; i++){ await sleep(250); if(!mod.getVblankCount || mod.getVblankCount() - v0 > 60) break; }
      const ok = await states.loadSlot(id, "auto").catch(() => false);
      diag.log("app", "autosave restore " + (ok ? "ok" : "failed"));
      if(!ok){
        toast(t("app2.restoreFail"));
        // Bei Core-Fehler hat states.js bereits neu gestartet; fehlt nur der Slot, läuft das frisch gebootete Spiel einfach weiter
      }
      try { mod.resume(); } catch {}   // idempotent; isPaused() kann nach halb geladenem Zustand lügen
    }
    busy(false);
    const mins = +app.autosaveMin || 0; if(mins > 0) states.startAutosave(id, mins * 60000);
    clock.start(); crumb("playing");
  } catch(err){
    diag.log("app", "launch failed: " + (err && err.stack || err)); busy(false);
    if(playing){ show(false); current = null; }
    const r = await dialog({ title: t("app2.startFailed"), message: String(err && err.message || err), buttons: [{ label: t("app2.report"), value: "r", kind: "primary" }, { label: t("app2.ok"), value: null }] });
    if(r === "r") openReport("Spielstart fehlgeschlagen");
  } finally { launching = false; }
}

let quitting = false;
async function quitGame(){
  quitting = true; busy("…");
  let degraded = false;
  try { if(states && current){ await states.saveSlot(current.id, "auto", canvas); degraded = !!states.lastDegraded; } } catch(e){ diag.log("app", "quit autosave: " + e); }
  if(degraded){
    busy(false);
    const r = await dialog({ title: t("app2.quitAnyway"), message: t("app2.quitMem"), buttons: [{ label: t("app2.quitStay"), value: "stay", kind: "primary" }, { label: t("app2.quitAnyway"), value: "quit" }] });
    if(r !== "quit"){ quitting = false; try { states.release(); mod.resume(); } catch {} return; }
    busy("…");
  }
  try { states && states.stopAutosave(); } catch {}
  clock.stop(); await persistFS(); crumb("idle"); wakeLock(false);
  location.reload();      // sauberster Reset der VM
}

// ---------- Spielzeit, FPS, Wachbleiben ----------
const clock = {
  ms: 0, tick: null, sent: 0,
  start(){ this.stop(); this.tick = setInterval(() => {
    if(!current || document.hidden || !mod || mod.isPaused()) return;
    this.ms += 1000; if(this.ms - this.sent >= 30000) this.flush();
  }, 1000); },
  stop(){ clearInterval(this.tick); this.tick = null; this.flush(); },
  flush(){ const d = this.ms - this.sent; if(d > 0 && current){ this.sent = this.ms; lib.addPlayTime(current.id, d).catch(() => {}); } },
};
let perfAcc = { cms: 0, cn: 0, gms: 0, gn: 0, max: 0, s: 0 };
setInterval(() => {
  if(!mod || !playing) return;
  const paused = mod.isPaused(); const f = mod.getFrames(); mod.clearStats();
  if(paused){ diag.zeroSince = 0; return; }
  $("fps").textContent = t("app.fps", { n: f }); fpsHist.push(f); if(fpsHist.length > 120) fpsHist.shift();
  diag.tick(f, mod.discImageDevice && mod.discImageDevice.stats);
  try {
    if(mod.getPerfStats){
      const s = JSON.parse(mod.getPerfStats());
      perfAcc.cms += s.cms; perfAcc.cn += s.cn; perfAcc.gms += s.gms; perfAcc.gn += s.gn; perfAcc.max = Math.max(perfAcc.max, s.cms); perfAcc.s++; for(const k of ["mms","kb","re","vu"]) perfAcc[k] = (perfAcc[k] || 0) + (s[k] || 0);
      if(perfAcc.s >= 10){
        diag.log("perf", `10s: JIT ${perfAcc.cms}ms/${perfAcc.cn} Bloecke (max ${perfAcc.max}ms/s), EE wartet auf GS ${perfAcc.gms}ms/${perfAcc.gn}x, davon Modul-Erzeugung ${perfAcc.mms}ms, ${perfAcc.kb}KB Wasm, ${perfAcc.re} Neu-Kompilierungen gleicher Adresse, ${perfAcc.vu} VU-Bloecke, fps ${f}`);
        perfAcc = { cms: 0, cn: 0, gms: 0, gn: 0, max: 0, s: 0, mms: 0, kb: 0, re: 0, vu: 0 };
      }
    }
  } catch {}
  try {
    const cur = menu && menu.cur ? menu.cur.resolution || 1 : 1, nr = autoRes.tick(f, cur);
    if(nr && menu){ autoStep = true; try { menu._set("resolution", nr); } finally { autoStep = false; } diag.log("app", `auto-res ${cur}→${nr} (fps ${f})`); toast(t("app.autoRes", { n: nr })); }
  } catch {}
  try { if(mod.getDebugInfo){ dbgHist.push(JSON.parse(mod.getDebugInfo())); if(dbgHist.length > 30) dbgHist.shift(); idleWatch(); } } catch {}
}, 1000);
setInterval(() => { if(playing && !document.hidden) crumb("playing"); }, 5000);
setInterval(() => { if(playing && !document.hidden) persistFS(); }, 60000);

let lock = null;
async function wakeLock(on){
  try {
    if(!on){ if(lock){ await lock.release(); lock = null; } return; }
    if(navigator.wakeLock && !lock){ lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); }
  } catch(e){ diag.log("app", "wakeLock: " + (e && e.name)); wantLock = on; }
}
// Display-Sperre braucht eine Nutzergeste: bei Ablehnung mit der nächsten Berührung erneut versuchen.
let wantLock = false;
addEventListener("pointerdown", () => { if(wantLock){ wantLock = false; wakeLock(true); } }, { capture: true });
let autoPaused = false;
document.addEventListener("visibilitychange", () => {
  if(document.hidden){
    if(playing){ clock.flush(); if(!quitting) crumb("background"); if(mod && !mod.isPaused()){ mod.pause(); autoPaused = true; } }
    persistFS();
  } else {
    unlockAudio();
    if(playing){ crumb("playing"); wakeLock(true); if(autoPaused && !(menu && menu.isOpen)){ mod.resume(); } }
    autoPaused = false;
    if(pendingUpdate && !playing) showUpdateToast();
  }
});
addEventListener("pagehide", () => { clock.flush(); persistFS(); if(playing && !quitting) crumb("background"); });

// Oberleiste blendet sich aus
{
  let idleT; const bar = document.querySelector(".top-bar");
  const wake = () => { bar.classList.remove("idle"); clearTimeout(idleT); idleT = setTimeout(() => bar.classList.add("idle"), 3500); };
  $("stage").addEventListener("pointerdown", wake); wake();
  $("btn-menu").addEventListener("click", () => menu && menu.toggle(current && current.id));
  $("btn-fs").addEventListener("click", () => {
    const d = document.documentElement;
    if(document.fullscreenElement) document.exitFullscreen(); else if(d.requestFullscreen) d.requestFullscreen().catch(() => {});
  });
  if(!document.documentElement.requestFullscreen || isIosSafari && standalone) $("btn-fs").hidden = true;
}
function applyFps(){ $("fps").hidden = !app.showFps; }
applyFps();

// iOS: Zoom / Auswahl / Kontextmenü im Spiel unterbinden
// (nur im Spiel, damit Pinch-Zoom in Bibliothek und Einstellungen für Sehbehinderte erhalten bleibt)
document.addEventListener("gesturestart", e => { if(playing) e.preventDefault(); });
document.addEventListener("gesturechange", e => { if(playing) e.preventDefault(); });
$("stage").addEventListener("contextmenu", e => e.preventDefault());
$("stage").addEventListener("touchmove", e => e.preventDefault(), { passive: false });
let lastTouchEnd = 0;
document.addEventListener("touchend", e => { const n = Date.now(); if(n - lastTouchEnd < 300 && playing) e.preventDefault(); lastTouchEnd = n; }, { passive: false });

// ---------- Einstellungen ----------
function row(title, ctrl, o = {}){
  const r = el(o.tag || "div", "row" + (o.cls ? " " + o.cls : "")); if(o.tag === "button") r.type = "button";
  r.append(el("span", "r-t", title)); if(ctrl) r.append(ctrl); return r;
}
function selectCtrl(options, value, onChange, label){
  const s = el("select"); s.setAttribute("aria-label", label);
  for(const [v, l] of options){ const o = el("option", "", l); o.value = String(v); s.append(o); }
  s.value = String(value);
  // Ganze Zeile ist das Bedienelement: unsichtbares Select über der Zeile, sichtbarer Wert + Chevron daneben
  const w = el("span", "sel-wrap"), v = el("span", "r-v"), cv = el("span", "r-chev", "⌃⌄"); cv.setAttribute("aria-hidden", "true");
  const sync = () => { v.textContent = s.options[s.selectedIndex] ? s.options[s.selectedIndex].textContent : ""; };
  sync(); s.addEventListener("change", () => { sync(); onChange(s.value); });
  w.append(v, cv, s); return w;
}
function switchCtrl(checked, onChange, label){
  const w = el("span", "switch"), i = el("input"); i.type = "checkbox"; i.checked = checked; i.setAttribute("aria-label", label);
  i.addEventListener("change", () => onChange(i.checked)); w.append(i, el("i")); return w;
}
function group(header, rows, note){
  const f = document.createDocumentFragment(); if(header) f.append(el("h2", "group-header", header));
  const g = el("div", "group"); g.append(...rows); f.append(g); if(note) f.append(el("p", "group-note", note)); return f;
}
async function renderSettings(){
  const body = $("settings-body"), ms = msGet(); body.textContent = "";
  const langVal = (() => { try { return localStorage.getItem("ps2emu.lang") ? i18n.lang : "auto"; } catch { return "auto"; } })();
  body.append(group(t("app2.sec.lang"), [
    row(t("app.language"), selectCtrl([["auto", t("app.langAuto")], ["de", t("app.langDe")], ["en", t("app.langEn")]], langVal, v => setLang(v === "auto" ? null : v), t("app.language"))),
  ]));
  const resRow = row(t("app2.resolution"), selectCtrl([1, 2, 3, 4].map(n => [n, n + "×"]), ms.resolution || 1, v => msSet("resolution", +v), t("app2.resolution")));
  const aspRow = row(t("app2.aspect"), selectCtrl([[0, t("app2.fit")], [1, t("app2.fill")], [2, t("app2.stretch")]], ms.aspect ?? 0, v => msSet("aspect", +v), t("app2.aspect")));
  body.append(group(t("app2.sec.play"), [
    row(t("app.touch"), switchCtrl(ms.touch !== false, v => msSet("touch", v), t("app.touch")), { tag: "label" }),
    row(t("app.showFps"), switchCtrl(app.showFps, v => { app.showFps = v; saveApp(); applyFps(); }, t("app.showFps")), { tag: "label" }),
    row(t("app2.autosave"), selectCtrl([[0, t("app2.autosaveOff")], ...[1, 2, 5, 10].map(n => [n, t("app2.autosaveMin", { n })])], app.autosaveMin, v => { app.autosaveMin = +v; saveApp(); }, t("app2.autosave"))),
    resRow, aspRow,
  ], t("app2.defaults")));

  const usage = el("span", "r-v", "…"), pers = el("span", "r-v", "…");
  const stRows = [row(t("app2.storageGames"), usage), row(t("app2.storagePersist"), pers)];
  body.append(group(t("app2.sec.storage"), stRows, lib.persistent ? t("app2.storageHint") : t("app2.noOpfs")));
  (window.PS2SW ? window.PS2SW.storageInfo() : Promise.resolve({})).then(s => {
    usage.textContent = s.usage != null ? `${fmtBytes(s.usage)}${s.quota ? " / " + fmtBytes(s.quota) : ""}` : "–";
    pers.textContent = s.persisted ? t("app2.storagePersistOk") : t("app2.storagePersistNo");
  }).catch(() => { usage.textContent = "–"; pers.textContent = "–"; });

  const upd = row(t("app2.checkUpdate"), null, { tag: "button", cls: "link" });
  const updState = el("span", "r-v", ""); upd.append(updState);
  upd.onclick = async () => {
    updState.textContent = "…";
    try { const has = await window.PS2SW.checkForUpdate(); updState.textContent = has ? t("app2.updateAvailable") : t("pwa.upToDate"); } catch { updState.textContent = "–"; }
  };
  body.append(group(t("app2.sec.app"), [
    row(t("app2.version"), el("span", "r-v", swVersion || "dev")),
    row(t("app2.offline"), el("span", "r-v", window.PS2SW && window.PS2SW.offlineReady ? t("app2.offlineOk") : t("app2.offlineNo"))),
    upd,
  ], t("app2.about")));

  const rep = row(t("app2.report"), null, { tag: "button", cls: "link" });
  rep.onclick = () => openReport("Manuell (Einstellungen)");
  const share = row(t("app2.diagShare"), null, { tag: "button", cls: "link" });
  share.onclick = async () => { const r = await diag.share(); if(r === "copied") toast(t("app2.diagCopied")); else if(r) { await alertBox(t("app2.sec.diag"), String(r).slice(0, 600)); } };
  body.append(group(t("app2.sec.diag"), [rep, share], t("app2.diagHint")));
}
let settingsOpener = null;
function openSettings(){
  settingsOpener = document.activeElement; renderSettings(); $("settings").hidden = false; $("settings").scrollTop = 0;
  releaseSettingsInert && releaseSettingsInert(); releaseSettingsInert = inertOthers($("settings"));
  document.body.style.overflow = "hidden"; $("settings-close").focus();
}
let releaseSettingsInert = null;
function closeSettings(){ if(releaseSettingsInert){ releaseSettingsInert(); releaseSettingsInert = null; } $("settings").hidden = true; document.body.style.overflow = ""; try { settingsOpener && settingsOpener.focus(); } catch {} }
$("btn-settings").addEventListener("click", openSettings);
$("settings-close").addEventListener("click", closeSettings);
document.addEventListener("keydown", e => { if(!$("settings").hidden && !$("dlg-root").firstChild && !document.querySelector(".rp-back")) trapTab(e, $("settings")); });
document.addEventListener("keydown", e => { if(e.key === "Escape" && !$("settings").hidden && !$("dlg-root").firstChild && !document.querySelector(".rp-back")) closeSettings(); });
i18n.events.addEventListener("change", () => { applyDom(); render(); if(!$("settings").hidden) renderSettings(); updateVersion(); });

// ---------- Update / Offline / Installation ----------
function showUpdateToast(){
  if(!window.PS2SW) return; pendingUpdate = false;
  toast(t("pwa.updateAvailable"), { ms: 0, action: t("pwa.updateAction"), onAction: () => window.PS2SW.applyUpdate(), dismiss: t("pwa.updateLater") });
}
addEventListener("ps2:sw-update", e => { e.preventDefault(); if(playing || document.hidden) pendingUpdate = true; else showUpdateToast(); });
addEventListener("ps2:sw-offline-ready", () => { if(!store.get("ps2emu.offlineToast", false)){ store.set("ps2emu.offlineToast", true); toast(t("pwa.offlineReady")); } });
function updateVersion(){ $("version").textContent = `PS2 Emulator${swVersion ? " · " + swVersion : ""} · ${t("app2.about")}`; }

function showInstallHint(){
  if(!isIosSafari || standalone || store.get("ps2emu.installDismissed", false)) return;
  banner({ id: "install", icon: ICONS.share, title: t("app2.installTitle"), text: t("app2.installHint"), dismissible: true, onDismiss: () => store.set("ps2emu.installDismissed", true) });
}

// ---------- Start ----------
async function main(){
  applyDom(); updateVersion();
  $("library").hidden = false;
  diag.log("app", `start ua-ios=${isIosSafari} standalone=${standalone} isolated=${crossOriginIsolated} lang=${i18n.lang}`);
  if(!crossOriginIsolated) setStatus(t("app.preparing")); else setStatus(t("app2.coreLoading"));
  try { await lib.init(); } catch(e){ diag.log("app", "library init: " + e); }
  $("btn-add").disabled = false;
  if(!lib.persistent) banner({ kind: "err", id: "opfs", title: t("app2.sec.storage"), text: t("app2.noOpfs"), dismissible: true });
  await refresh();
  checkPreviousCrash(); showInstallHint();
  if(window.PS2SW) window.PS2SW.getVersion().then(v => { swVersion = v; updateVersion(); }).catch(() => {});
  // Kern starten, danach die schweren UI-Module vorladen
  startCore().then(() => loadLazy()).catch(() => {});
  // Test-/Support-Zugriff
  window.__ps2 = { diag, lib, get mod(){ return mod; }, get menu(){ return menu; }, get input(){ return input; }, launch, refresh, openReport, get states(){ return states; } };
}
main();
