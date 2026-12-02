// Diagnose: sammelt Emulator-Ausgabe, Fehler und Systeminfos, damit ein Fehlschlag (schwarzes Bild, 0 fps)
// auf dem iPad nachvollziehbar wird. Kein Zugriff auf Spiel-Inhalte; nichts verlässt das Gerät.
const MAX = 400;
export class Diagnostics extends EventTarget {
  constructor(){
    super(); this.lines = []; this.bootAt = 0; this.lastFps = 0; this.zeroSince = 0;
    addEventListener("error", e => this.log("error", `${e.message} (${(e.filename || "").split("/").pop()}:${e.lineno})`));
    addEventListener("unhandledrejection", e => this.log("error", "Promise: " + (e.reason && (e.reason.stack || e.reason.message) || e.reason)));
  }
  /** Für Play({print, printErr}) */
  get hooks(){ return { print: s => this.log("core", s), printErr: s => this.log("core-err", s) }; }
  log(kind, msg){
    const line = `${((performance.now() / 1000) | 0).toString().padStart(4)}s ${kind}: ${String(msg).slice(0, 400)}`;
    this.lines.push(line); if(this.lines.length > MAX) this.lines.shift();
    this.dispatchEvent(new CustomEvent("line", { detail: line }));
    if(kind === "core" && /Failed to start|exception|abort/i.test(msg)) this.dispatchEvent(new CustomEvent("fatal", { detail: String(msg) }));
  }
  markBoot(name){ this.bootAt = performance.now(); this.zeroSince = 0; this.log("app", "boot " + name); }
  /** Jede Sekunde mit den aktuellen fps aufrufen. Meldet 'stall', wenn nach dem Start dauerhaft 0 fps anliegen. */
  tick(fps, discStats){
    this.lastFps = fps;
    if(!this.bootAt) return;
    if(fps === 0){ if(!this.zeroSince) this.zeroSince = performance.now(); }
    else this.zeroSince = 0;
    if(this.zeroSince && performance.now() - this.zeroSince > 15000 && !this._stalled){
      this._stalled = true;
      this.log("app", `stall: 0 fps seit 15 s, disc reads=${discStats && discStats.reads} bytes=${discStats && discStats.bytes}`);
      this.dispatchEvent(new CustomEvent("stall"));
    }
    if(fps > 0) this._stalled = false;
  }
  _probeGl(){
    let gl = {};
    try {
      const c = document.createElement("canvas"), g = c.getContext("webgl2");
      if(g){
        const d = g.getExtension("WEBGL_debug_renderer_info");
        gl = { version: g.getParameter(g.VERSION), renderer: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER), maxTex: g.getParameter(g.MAX_TEXTURE_SIZE) };
        try { const l = g.getExtension("WEBGL_lose_context"); if(l) l.loseContext(); } catch {}
      } else gl = { error: "WebGL2 nicht verfügbar" };
      c.width = c.height = 0;
    } catch(e){ gl = { error: String(e) }; }
    return gl;
  }
  /** Systeminfos; die WebGL-Sonde läuft nur einmal (Kontexte sind auf iOS knapp). */
  systemInfo(){
    const gl = this._gl || (this._gl = this._probeGl());
    return {
      ua: navigator.userAgent, isolated: self.crossOriginIsolated, sab: typeof SharedArrayBuffer !== "undefined",
      offscreenCanvas: typeof OffscreenCanvas !== "undefined", cores: navigator.hardwareConcurrency, memGB: navigator.deviceMemory || null,
      standalone: !!navigator.standalone || matchMedia("(display-mode: standalone)").matches, gl,
    };
  }
  report(){ return "PS2 Emulator Diagnose\n" + JSON.stringify(this.systemInfo(), null, 1) + "\n\n" + this.lines.join("\n"); }
  async share(){
    const text = this.report();
    try { if(navigator.share) return void await navigator.share({ title: "PS2 Diagnose", text }); } catch(e){ if(e && e.name === "AbortError") return; }
    try { await navigator.clipboard.writeText(text); return "copied"; } catch {}
    return text;
  }
}
