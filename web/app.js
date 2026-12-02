import Play from "./Play.js";
import DiscImageDevice from "./DiscImageDevice.js";

const $ = id => document.getElementById(id);
const canvas = $("outputCanvas");
let mod = null;
const store = {
  get(k, d){ try { const v = localStorage.getItem(k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
};

// ---------- Emulator laden ----------
async function init(){
  if(!crossOriginIsolated){
    $("status").textContent = "Wird für Multithreading vorbereitet …";
    return; // coi-sw lädt die Seite neu
  }
  try {
    const base = new URL(".", location.href).href;
    mod = await Play({ locateFile: p => base + p, mainScriptUrlOrBlob: base + "Play.js" });
    mod.FS.mkdir("/work");
    mod.discImageDevice = new DiscImageDevice(mod);
    mod.ccall("initVm", "", [], []);
    $("status").textContent = "Bereit";
    $("file").disabled = false;
  } catch(e){
    console.error(e);
    $("status").textContent = "Der Emulator konnte nicht gestartet werden. Aktualisiere die Seite.";
  }
}

// ---------- Spiel starten ----------
async function boot(file){
  const ext = file.name.slice(file.name.lastIndexOf(".")).toLowerCase();
  show(true);
  if(ext === ".elf"){
    const data = new Uint8Array(await file.arrayBuffer());
    const s = mod.FS.open(file.name, "w+");
    mod.FS.write(s, data, 0, data.length, 0);
    mod.FS.close(s);
    mod.bootElf(file.name);
  } else {
    mod.discImageDevice.setFile(file);
    mod.bootDiscImage(file.name);
  }
  addRecent(file.name);
  canvas.focus();
}
$("file").addEventListener("change", e => { const f = e.target.files[0]; if(f) boot(f); e.target.value = ""; });

function addRecent(name){
  const list = [name, ...store.get("recent", []).filter(n => n !== name)].slice(0, 8);
  store.set("recent", list); renderRecent();
}
function renderRecent(){
  const list = store.get("recent", []);
  $("recent-group").hidden = !list.length;
  const box = $("recent"); box.textContent = "";
  for(const n of list){
    const r = document.createElement("label"); r.className = "row";
    r.innerHTML = '<span class="row-text"><span class="row-title"></span><span class="row-sub">Datei erneut auswählen</span></span>';
    r.firstChild.firstChild.textContent = n.replace(/\.[^.]+$/, "");
    const inp = document.createElement("input"); inp.type = "file"; inp.id = ""; inp.style.cssText = "position:absolute;inset:0;opacity:0";
    inp.addEventListener("change", e => { const f = e.target.files[0]; if(f) boot(f); });
    r.append(inp); box.append(r);
  }
}

// ---------- Ansicht ----------
function show(stage){
  $("library").hidden = stage; $("stage").hidden = !stage;
  document.body.style.background = stage ? "#000" : "";
  if(stage) tryLandscape();
}
$("btn-exit").onclick = () => location.reload(); // sauberster Reset der VM
$("btn-fs").onclick = () => {
  const el = document.documentElement;
  if(document.fullscreenElement) document.exitFullscreen(); else if(el.requestFullscreen) el.requestFullscreen().catch(()=>{});
};
if(!document.documentElement.requestFullscreen) $("btn-fs").hidden = true;
function tryLandscape(){ try { screen.orientation.lock("landscape").catch(()=>{}); } catch {} }

// FPS
setInterval(() => {
  if(!mod || $("stage").hidden) return;
  const f = mod.getFrames(); mod.clearStats();
  $("fps").textContent = f + " fps";
}, 1000);

// Einstellungen
for(const [id, apply] of [["opt-touch", v => $("pad").classList.toggle("off", !v)], ["opt-fps", v => $("fps").hidden = !v]]){
  const el = $(id); el.checked = store.get(id, true); apply(el.checked);
  el.addEventListener("change", () => { store.set(id, el.checked); apply(el.checked); });
}

// Obere Leiste blendet sich aus
let idleT; const bar = document.querySelector(".top-bar");
function wake(){ bar.classList.remove("idle"); clearTimeout(idleT); idleT = setTimeout(() => bar.classList.add("idle"), 3000); }
$("stage").addEventListener("pointerdown", wake); wake();

// ---------- Touch-Steuerung (sendet Tastatur-Events an den Emulator) ----------
const down = new Map(); // key -> count
function key(code, isDown){
  const n = (down.get(code) || 0) + (isDown ? 1 : -1);
  if(isDown && n === 1 || !isDown && n === 0) canvas.dispatchEvent(new KeyboardEvent(isDown ? "keydown" : "keyup", { code, bubbles: true }));
  if(n <= 0) down.delete(code); else down.set(code, n);
}
const buzz = () => { try { navigator.vibrate && navigator.vibrate(8); } catch {} };

// Einzeltasten
document.querySelectorAll("#pad [data-key]").forEach(b => {
  const code = b.dataset.key;
  b.addEventListener("pointerdown", e => { b.setPointerCapture(e.pointerId); b.classList.add("on"); key(code, true); buzz(); e.preventDefault(); });
  const up = e => { if(b.classList.contains("on")){ b.classList.remove("on"); key(code, false); } };
  b.addEventListener("pointerup", up); b.addEventListener("pointercancel", up);
});

// Analogsticks und Steuerkreuz als virtuelle Joysticks
function joystick(el, map, dead){
  const knob = el.querySelector("i"); let id = null, active = new Set();
  const set = (codes) => {
    for(const c of active) if(!codes.has(c)) key(c, false);
    for(const c of codes) if(!active.has(c)) key(c, true);
    active = codes;
  };
  const move = e => {
    const r = el.getBoundingClientRect(), R = r.width / 2;
    let dx = e.clientX - (r.left + R), dy = e.clientY - (r.top + R);
    const len = Math.hypot(dx, dy) || 1, cl = Math.min(len, R);
    const kx = dx / len * cl, ky = dy / len * cl;
    knob.style.transform = `translate(${kx}px,${ky}px)`;
    const codes = new Set(), t = R * dead;
    if(dx > t) codes.add(map.right); if(dx < -t) codes.add(map.left);
    if(dy > t) codes.add(map.down); if(dy < -t) codes.add(map.up);
    set(codes);
  };
  el.addEventListener("pointerdown", e => { if(id !== null) return; id = e.pointerId; el.setPointerCapture(id); buzz(); move(e); e.preventDefault(); });
  el.addEventListener("pointermove", e => { if(e.pointerId === id) move(e); });
  const end = e => { if(e.pointerId !== id) return; id = null; knob.style.transform = ""; set(new Set()); };
  el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
}
for(const id of ["stick-l", "stick-r"]){ const d = $(id).dataset; joystick($(id), { up: d.up, down: d.down, left: d.left, right: d.right }, .3); }
joystick($("dpad"), { up: "ArrowUp", down: "ArrowDown", left: "ArrowLeft", right: "ArrowRight" }, .3);

// iOS: Zoom / Auswahl / Kontextmenü im Spiel unterbinden
document.addEventListener("gesturestart", e => e.preventDefault());
$("stage").addEventListener("contextmenu", e => e.preventDefault());
$("stage").addEventListener("touchmove", e => e.preventDefault(), { passive: false });

$("version").textContent = "PS2 Emulator · Kern: Play! (BSD-2-Clause)";
renderRecent();
init();
