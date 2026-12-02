// Gamepad-Navigation für Menüs, Dialoge, Einstellungen und das Berichtsblatt.
// D-Pad/linker Stick bewegt den Fokus räumlich, A löst aus, B schließt (sendet Escape). Während kein Overlay offen ist, tut das Modul nichts.
const LAYERS = [".rp-back .rp-sheet", ".dlg", ".pm-alert-box", ".pm-sheet", "#settings:not([hidden])"];
const FOCUSABLE = 'button:not(:disabled),a[href],input:not([type=file]):not([type=hidden]):not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';
const FIRST = 380, REPEAT = 130, DEAD = 0.55;

/** Wählt das nächste Ziel in Richtung dir ('up'|'down'|'left'|'right'). rects: [{x,y,w,h}], cur: Index. Gibt Index oder -1 zurück. */
export function pickNext(rects, cur, dir){
  const c = rects[cur]; if(!c) return rects.length ? 0 : -1;
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2, v = dir === "up" || dir === "down", sign = dir === "down" || dir === "right" ? 1 : -1;
  let best = -1, score = Infinity;
  rects.forEach((r, i) => {
    if(i === cur) return;
    const dx = r.x + r.w / 2 - cx, dy = r.y + r.h / 2 - cy, along = (v ? dy : dx) * sign, across = Math.abs(v ? dx : dy);
    if(along <= 1) return;                       // nicht in dieser Richtung
    const s = along + across * 2.5;              // quer liegende Ziele werden bestraft
    if(s < score){ score = s; best = i; }
  });
  return best;
}

export class PadNav {
  constructor(doc = document){ this.d = doc; this.raf = 0; this.prev = {}; this.next = {}; this._loop = this._loop.bind(this); }
  start(){ if(!this.raf) this.raf = requestAnimationFrame(this._loop); return this; }
  stop(){ cancelAnimationFrame(this.raf); this.raf = 0; }
  layer(){ for(const s of LAYERS){ const el = this.d.querySelector(s); if(el && el.offsetParent !== null || el && getComputedStyle(el).position === "fixed") return el; } return null; }
  items(root){
    return [...root.querySelectorAll(FOCUSABLE)].filter(e => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; });
  }
  move(dir){
    const root = this.layer(); if(!root) return;
    const els = this.items(root); if(!els.length) return;
    const cur = els.indexOf(this.d.activeElement), a = this.d.activeElement;
    if((dir === "left" || dir === "right") && a && a.type === "range"){ a.stepUp ? (dir === "right" ? a.stepUp() : a.stepDown()) : 0; a.dispatchEvent(new Event("input", { bubbles: true })); a.dispatchEvent(new Event("change", { bubbles: true })); return; }
    const to = cur < 0 ? 0 : pickNext(els.map(e => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; }), cur, dir);
    if(to >= 0){ els[to].focus({ preventScroll: false }); els[to].scrollIntoView && els[to].scrollIntoView({ block: "nearest" }); }
  }
  press(btn){
    const root = this.layer(); if(!root) return;
    if(btn === "a"){ const a = this.d.activeElement; if(a && root.contains(a)) a.click(); else this.move("down"); }
    if(btn === "b") this.d.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  }
  _loop(now){
    this.raf = requestAnimationFrame(this._loop);
    if(!this.layer()){ this.prev = {}; return; }
    const pads = (navigator.getGamepads && navigator.getGamepads()) || [];
    for(const p of pads){
      if(!p || !p.connected) continue;
      const b = i => p.buttons[i] && p.buttons[i].pressed, ax = p.axes || [];
      const state = { up: b(12) || ax[1] < -DEAD, down: b(13) || ax[1] > DEAD, left: b(14) || ax[0] < -DEAD, right: b(15) || ax[0] > DEAD, a: b(0), b: b(1) };
      for(const k in state){
        const key = p.index + k;
        if(!state[k]){ this.prev[key] = false; this.next[key] = 0; continue; }
        if(!this.prev[key]){ this.prev[key] = true; this.next[key] = now + FIRST; k === "a" || k === "b" ? this.press(k) : this.move(k); }
        else if(k !== "a" && k !== "b" && now >= this.next[key]){ this.next[key] = now + REPEAT; this.move(k); }
      }
    }
  }
}
