// Problembericht: erzeugt aus den Diagnosedaten einen vorausgefüllten GitHub-Issue.
// Es gibt keinen Server und keine heimliche Übertragung: Die Person sieht den genauen Inhalt, entscheidet selbst
// und sendet über github.com. Der Spielname ist standardmäßig ausgeblendet.
export const REPO_FALLBACK = "PS-Craft/PS2Emu";
const MAX_URL = 7600;            // sichere Obergrenze für die Issue-URL
const TITLE_PREFIX = "[Bericht]";

export function repoSlug(loc = globalThis.location){
  try {
    const m = /^([a-z0-9-]+)\.github\.io$/i.exec(loc.hostname), seg = loc.pathname.split("/").filter(Boolean)[0];
    if(m && seg) return `${m[1]}/${seg}`;
  } catch {}
  return REPO_FALLBACK;
}

const EE_SYS = {"2":"GsSetCrt","4":"Exit","6":"LoadExecPS2","7":"ExecPS2","13":"SetVTLBRefillHandler","14":"SetVCommonHandler","16":"AddIntcHandler","17":"RemoveIntcHandler","18":"AddDmacHandler","19":"RemoveDmacHandler","20":"EnableIntc","21":"DisableIntc","22":"EnableDmac","23":"DisableDmac","24":"SetAlarm","26":"EnableIntc","27":"DisableIntc","28":"EnableDmac","29":"DisableDmac","30":"SetAlarm","31":"ReleaseAlarm","32":"CreateThread","33":"DeleteThread","34":"StartThread","35":"ExitThread","36":"ExitDeleteThread","37":"TerminateThread","41":"ChangeThreadPriority","42":"ChangeThreadPriority","43":"RotateThreadReadyQueue","45":"ReleaseWaitThread","46":"ReleaseWaitThread","47":"GetThreadId","48":"ReferThreadStatus","49":"ReferThreadStatus","50":"SleepThread","51":"WakeupThread","52":"WakeupThread","53":"CancelWakeupThread","54":"CancelWakeupThread","55":"SuspendThread","56":"SuspendThread","57":"ResumeThread","58":"ResumeThread","60":"SetupThread","61":"SetupHeap","62":"EndOfHeap","64":"CreateSema","65":"DeleteSema","66":"SignalSema","67":"SignalSema","68":"WaitSema","69":"PollSema","70":"PollSema","71":"ReferSemaStatus","72":"ReferSemaStatus","75":"GetOsdConfigParam","99":"GetCop0","100":"FlushCache","104":"FlushCache","112":"GsGetIMR","113":"GsPutIMR","115":"SetVSyncFlag","116":"SetSyscall","118":"SifDmaStat","119":"SifSetDma","120":"SifSetDChain","121":"SifSetReg","122":"SifGetReg","124":"Deci2Call","126":"MachineType","127":"GetMemorySize"}; // Systemaufruf-Nummer -> Name (aus Play!s Syscall-Tabelle)
const EE_ST = { 1: "läuft", 2: "schläft", 3: "wartet Sema", 4: "suspendiert", 5: "susp+wartet", 6: "susp+schläft", 7: "zombie" };
const IOP_ST = { 1: "dormant", 2: "läuft", 3: "schläft", 4: "wartet Sema", 5: "wartet Event", 6: "wartet Msgbox", 7: "wartet Fpl", 8: "wartet VBlank-Start", 9: "wartet VBlank-Ende", 10: "wartet CdSync" };
/** Threads im gleichen Zustand und am gleichen PC (z. B. schlafende IOP-Threads) werden zu einer Zeile zusammengefasst. */
function collapse(threads, names){
  const hex = n => "0x" + (n >>> 0).toString(16), groups = new Map();
  for(const t of threads){ const k = [t[1], t[3], t[4], t[5]].join(); (groups.get(k) || groups.set(k, []).get(k)).push(t); }
  return [...groups.values()].map(g => { const t = g[0]; const id = g.length > 1 ? `t${g.map(x => x[0]).join(",t")}` : `t${t[0]}`; return `  ${id} ${names[t[1]] || t[1]}${t[5] && t[5] !== 4294967295 ? " #" + t[5] : ""} prio ${g.map(x => x[2]).join("/")} pc ${hex(t[3])} ra ${hex(t[4])}`; });
}
/** Fasst den Kern-Dump (getHangInfo) kompakt zusammen: nur Threads, die nicht dormant/zombie sind. */
export function summarizeHang(h){
  if(!h) return null;
  const hex = n => "0x" + (n >>> 0).toString(16);
  const fmt = (side, d, names, dormant) => !d ? [] : [
    `${side} (aktiv: Thread ${d.cur}):`,
    ...collapse(d.threads.filter(t => !dormant.includes(t[1])), names).map(t => t),
    ...(d.semWait.length ? ["  Semaphoren mit Wartenden (id, count, wartend): " + d.semWait.map(x => `(${x.join(",")})`).join(" ")] : []),
  ];
  const hex8 = n => (n >>> 0).toString(16);
  const sys = h.ee && h.ee.sys && h.ee.sys.length ? ["EE letzte Systemaufrufe (alt → neu; Name a0 Thread @epc):", ...h.ee.sys.slice(-24).map(e => `  ${EE_SYS[e[0]] || "sys 0x" + hex8(e[0])} a0=${hex8(e[1])} t${e[2]} @${hex8(e[3])}`)] : [];
  const regs = h.ee && h.ee.regs && h.ee.regs.length === 32 ? ["EE Register (aktueller Thread):", "  " + ["zr","at","v0","v1","a0","a1","a2","a3","t0","t1","t2","t3","t4","t5","t6","t7","s0","s1","s2","s3","s4","s5","s6","s7","t8","t9","k0","k1","gp","sp","fp","ra"].map((n, i) => `${n}=${hex8(h.ee.regs[i])}`).join(" ")] : [];
  const stack = h.ee && h.ee.stack && h.ee.stack.length ? ["EE Stack ab sp: " + h.ee.stack.map(hex8).join(" ")] : [];
  const cd = h.iop && h.iop.cdvd ? [`CDVD: Befehl ${h.iop.cdvd.cmd} (0 keiner, 1 Lesen, 2 Suchen), Rest ${h.iop.cdvd.delay}, Status ${h.iop.cdvd.status}, Stream-Pos ${h.iop.cdvd.streamPos}`] : [];
  const c = h.ee && h.ee.crash, rn = ["zr","at","v0","v1","a0","a1","a2","a3","t0","t1","t2","t3","t4","t5","t6","t7","s0","s1","s2","s3","s4","s5","s6","s7","t8","t9","k0","k1","gp","sp","fp","ra"];
  const crash = c ? [`ABSTURZ-Momentaufnahme: Rücksprung nach 0x${hex8(c.pc)} (Thread ${c.tid})`,
    ...(c.regs && c.regs.length === 32 ? ["  " + rn.map((n, i) => `${n}=${hex8(c.regs[i])}`).join(" ")] : []),
    ...(c.stack && c.stack.length ? ["  Stack: " + c.stack.map(hex8).join(" ")] : []),
    ...(c.code && c.code.length ? ["  Code: " + c.code.map(hex8).join(" ")] : []),
    ...(c.sys && c.sys.length ? ["  Letzte Systemaufrufe davor: " + c.sys.slice(-16).map(e => `${EE_SYS[e[0]] || (e[0] >>> 31 && EE_SYS[(-e[0]) >>> 0] ? "i:" + EE_SYS[(-e[0]) >>> 0] : "0x" + hex8(e[0]))}(${hex8(e[1])})t${e[2]}@${hex8(e[3])}${e[4] != null ? " sp" + hex8(e[4]) : ""}`).join(" ")] : []),
    ...(c.ev && c.ev.length ? ["  Kern-Ereignisse (1=Stack-Nullung sp,tid,sema; 2=Kontext-Schreiben ptr,tid,sema; 3=Warten sp,tid,flags; 4=Überwachung wurde null: syscall,tid,epc): " + c.ev.slice(-40).map(e => `${e[0]}:${hex8(e[1])},${e[2]},${hex8(e[3])}`).join(" ")] : [])] : [];
  const w = h.ee && h.ee.watch && h.ee.watch.length ? h.ee.watch[h.ee.watch.length - 1] : null;
  const watch = w ? [`ÜBERWACHUNG: Frame wurde genullt (Thread ${w.tid}), ${h.ee.watch.length} Treffer; letzte Block-Starts: ${w.pcs.map(hex8).join(" ")}`,
    "  alt: " + w.old.map(hex8).join(" "),
    "  Regs: " + w.regs.map((v, i) => `${rn[i]}=${hex8(v)}`).join(" "),
    ...(w.sys && w.sys.length ? ["  Syscalls: " + w.sys.map(e => `${EE_SYS[e[0]] || "0x" + hex8(e[0])}(${hex8(e[1])})t${e[2]}@${hex8(e[3])} sp${hex8(e[4])}`).join(" ")] : []),
    ...(w.code || []).slice(-4).map((c2, i) => `  Code @${hex8(w.pcs[w.pcs.length - 4 + i])}: ${c2.map(hex8).join(" ")}`)] : [];
  const lo = h.ee && h.ee.low;
  const low = lo ? [`SPRUNG AUS SPIELCODE nach 0x${hex8(lo.npc)} (Thread ${lo.tid}); letzte Ticks (pc ra sp):`,
    "  " + lo.ticks.slice(-14).map(t => `${hex8(t[0])}/${hex8(t[1])}/${hex8(t[2])}`).join(" "),
    "  Regs: " + lo.regs.map((v, i) => `${rn[i]}=${hex8(v)}`).join(" "),
    ...lo.code.slice(0, 5).map(c2 => `  Code @${hex8(c2[0])}: ${c2.slice(1).map(hex8).join(" ")}`),
    ...(lo.stack && lo.stack.length ? [`  Stack @${hex8(lo.stack[0])}: ${lo.stack.slice(1, 49).map(hex8).join(" ")}`] : [])] : [];
  const sifs = h.ee && h.ee.sif && h.ee.sif.length ? ["SIF-Pakete (1=EE→IOP Befehl, 2=IOP→EE; Adresse Größe Wörter):", ...h.ee.sif.slice(-10).map(e => `  ${e[0]} ${hex8(e[1])} ${hex8(e[2])}: ${e.slice(3, 13).map(hex8).join(" ")}`)] : [];
  return [...low, ...sifs, ...crash, ...watch, ...fmt("EE", h.ee, EE_ST, [7]), ...regs, ...stack, ...sys, ...fmt("IOP", h.iop, IOP_ST, [1]), ...cd].join("\n");
}

/** Entfernt Dateinamen aus Logzeilen, außer die Person erlaubt es. */
export function redact(lines, gameName){
  if(!gameName) return lines;
  const base = gameName.replace(/\.[^.]+$/, "");
  const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(esc(gameName) + "|" + esc(base), "gi");
  return lines.map(l => l.replace(re, "<spiel>"));
}

/**
 * Baut den Berichtstext.
 * @param {object} p {info, lines, extra:{fps:number[], disc, settings, build, game:{serial,title}|null}, includeGame, note, kind}
 */
export function buildReport(p){
  const x = p.extra || {}, fps = x.fps || [];
  const avg = fps.length ? (fps.reduce((a, b) => a + b, 0) / fps.length).toFixed(1) : "–";
  const game = p.includeGame && x.game ? `${x.game.serial || "?"} – ${x.game.title || "?"}` : "(nicht angegeben)";
  const lines = redact(p.lines || [], p.includeGame ? null : (x.game && x.game.fileName));
  const head = [
    `**Art:** ${p.kind || "Manuell"}`, `**Version:** ${x.build || "dev"}`, `**Spiel:** ${game}`,
    `**fps (letzte ${fps.length} s):** Ø ${avg}, min ${fps.length ? Math.min(...fps) : "–"}, max ${fps.length ? Math.max(...fps) : "–"}`,
  ];
  const dbg = x.debug || [];
  if(dbg.length >= 6){
    const hex = n => "0x" + (n >>> 0).toString(16), eeSet = new Set(dbg.map(d => d.eePc)), iopSet = new Set(dbg.map(d => d.iopPc)), vb = dbg[dbg.length - 1].vblank - dbg[0].vblank;
    head.push(`**EE-PC (letzte ${dbg.length} s):** ${eeSet.size} verschiedene${eeSet.size <= 2 ? " – möglicher Hänger bei " + [...eeSet].map(hex).join(", ") : ""}`, `**IOP-PC:** ${iopSet.size} verschiedene${iopSet.size <= 2 ? " – " + [...iopSet].map(hex).join(", ") : ""}, Vblanks +${vb}`);
  }
  const hang = summarizeHang(x.hang);
  if(hang) head.push("", "**Kern-Zustand beim Melden:**", "```", hang.slice(0, 4200), "```");
  if(p.note) head.push("", "**Beschreibung:**", p.note.slice(0, 500));
  const sys = "```json\n" + JSON.stringify({ ...p.info, disc: x.disc || null, settings: x.settings || null, debug: dbg.length ? dbg : null }) + "\n```";
  const raw = x.hang ? "\n**Roh-Daten (Kern):**\n```json\n" + JSON.stringify(x.hang) + "\n```" : "";
  return { head: head.join("\n"), sys, lines, raw };
}

/** Fügt die Teile zusammen und kürzt die Logzeilen von vorn, bis die URL passt. */
export function buildIssueUrl(parts, slug = repoSlug(), title = `${TITLE_PREFIX} Problem`){
  const make = n => {
    const log = "```\n" + parts.lines.slice(-n).join("\n") + "\n```";
    const body = `${parts.head}\n\n<details><summary>System</summary>\n\n${parts.sys}\n</details>\n\n<details open><summary>Log (letzte ${Math.min(n, parts.lines.length)} Zeilen)</summary>\n\n${log}\n</details>`;
    return { body, url: `https://github.com/${slug}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}` };
  };
  let n = parts.lines.length, r = make(n);
  while(r.url.length > MAX_URL && n > 5){ n = Math.max(5, Math.floor(n * 0.7)); r = make(n); }
  return { ...r, truncated: n < parts.lines.length, lines: n };
}

// ---------- UI ----------
const DE = {
  title: "Problem melden", intro: "Das hilft, den Fehler zu beheben. Du siehst unten genau, was gesendet wird. Es geht erst raus, wenn du auf GitHub bestätigst.",
  note: "Was ist passiert? (optional)", game: "Spiel angeben", gameHint: "Titel und Seriennummer helfen bei spielspezifischen Fehlern.",
  send: "Auf GitHub melden", copy: "Bericht kopieren", cancel: "Abbrechen", copied: "Kopiert", copyFail: "Kopieren nicht möglich – Text markieren und kopieren", truncated: "Das Log wurde gekürzt. Über „Bericht kopieren“ erhältst du den vollständigen Text.",
  autoTitle: "Das Spiel scheint zu hängen", autoText: "Seit 15 Sekunden werden keine Bilder angezeigt.", autoYes: "Problem melden", autoNo: "Schließen",
};
const EN = {
  title: "Report a problem", intro: "This helps fix the bug. You see exactly what is sent below. Nothing leaves your device until you confirm on GitHub.",
  note: "What happened? (optional)", game: "Include game", gameHint: "Title and serial help with game-specific bugs.",
  send: "Report on GitHub", copy: "Copy report", cancel: "Cancel", copied: "Copied", copyFail: "Copy failed – select the text and copy it", truncated: "The log was shortened. Use “Copy report” for the full text.",
  autoTitle: "The game seems stuck", autoText: "No frames for 15 seconds.", autoYes: "Report problem", autoNo: "Dismiss",
};
const tr = (k, t) => (t && t("report." + k) !== "report." + k && t("report." + k)) || ((navigator.language || "de").startsWith("de") ? DE : EN)[k];

/**
 * Öffnet das Berichtsblatt.
 * @param {{diag:import('./diag.js').Diagnostics, getContext:()=>object, t?:Function, kind?:string, root?:HTMLElement}} o
 */
export function openReportSheet(o){
  const doc = document, root = o.root || doc.body, ctx = o.getContext ? o.getContext() : {};
  const el = (tag, cls, txt) => { const e = doc.createElement(tag); if(cls) e.className = cls; if(txt != null) e.textContent = txt; return e; };
  const back = el("div", "rp-back"), sheet = el("div", "rp-sheet"); sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-modal", "true"); sheet.setAttribute("aria-label", tr("title", o.t));
  const note = el("textarea", "rp-note"); note.placeholder = tr("note", o.t); note.rows = 3;
  const gameRow = el("label", "rp-row"), cb = el("input"); cb.type = "checkbox";
  const gtxt = el("span"); gtxt.append(el("span", "rp-row-t", tr("game", o.t)), el("span", "rp-row-s", tr("gameHint", o.t))); gameRow.append(gtxt, cb);
  if(!ctx.game) gameRow.hidden = true;
  const pre = el("pre", "rp-pre"), warn = el("p", "rp-warn"); warn.hidden = true;
  const send = el("button", "rp-btn primary", tr("send", o.t)), copy = el("button", "rp-btn", tr("copy", o.t)), cancel = el("button", "rp-btn", tr("cancel", o.t));
  pre.tabIndex = 0;
  let current;
  const info = o.diag.systemInfo();
  const refresh = () => {
    const parts = buildReport({ info, lines: o.diag.lines, extra: ctx, includeGame: cb.checked, note: note.value, kind: o.kind });
    current = buildIssueUrl(parts); current.full = `${parts.head}\n\n${parts.sys}\n${parts.raw || ""}\n\n\`\`\`\n${parts.lines.join("\n")}\n\`\`\``;
    pre.textContent = current.body; warn.textContent = tr("truncated", o.t); warn.hidden = !current.truncated;
  };
  note.addEventListener("input", refresh); cb.addEventListener("change", refresh);
  send.onclick = () => { window.open(current.url, "_blank", "noopener"); close(); };
  copy.setAttribute("aria-live", "polite");
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(current.full); copy.textContent = tr("copied", o.t); }
    catch {
      try { const r = doc.createRange(); r.selectNodeContents(pre); const s = getSelection(); s.removeAllRanges(); s.addRange(r); pre.focus(); } catch {}
      copy.textContent = tr("copyFail", o.t);
    }
  };
  const opener = doc.activeElement, inerted = [];
  const close = () => {
    back.remove(); doc.removeEventListener("keydown", onKey, true);
    for(const n of inerted) n.inert = false;
    try { opener && opener.focus && opener.focus(); } catch {}
    o.onClose && o.onClose();
  };
  const onKey = e => {
    if(e.key === "Escape"){ e.stopPropagation(); close(); return; }
    if(e.key === "Tab"){
      const f = [...sheet.querySelectorAll("button,textarea,input,pre[tabindex]")].filter(x => !x.hidden && !x.closest("[hidden]"));
      if(!f.length) return; const a = f[0], z = f[f.length - 1];
      if(e.shiftKey && doc.activeElement === a){ e.preventDefault(); z.focus(); }
      else if(!e.shiftKey && doc.activeElement === z){ e.preventDefault(); a.focus(); }
      else if(!sheet.contains(doc.activeElement)){ e.preventDefault(); a.focus(); }
    }
  };
  cancel.onclick = close; back.addEventListener("pointerdown", e => { if(e.target === back) close(); }); doc.addEventListener("keydown", onKey, true);
  const btns = el("div", "rp-btns"); btns.append(send, copy, cancel);
  sheet.append(el("h2", "rp-h", tr("title", o.t)), el("p", "rp-p", tr("intro", o.t)), note, gameRow, pre, warn, btns);
  back.append(sheet); root.append(back);
  for(const n of [...root.children]) if(n !== back && !n.inert && n.tagName !== "SCRIPT"){ n.inert = true; inerted.push(n); }
  refresh(); send.focus();
  return close;
}

/** Zeigt bei Stillstand oder Kernfehler ein Angebot, das Problem zu melden. Höchstens einmal pro Sitzung und Art. */
export function attachAutoPrompt(diag, openFn, t){
  const seen = new Set();
  const toast = (kind, title, text) => {
    if(seen.has(kind)) return; seen.add(kind);
    const b = document.createElement("div"); b.className = "rp-toast"; b.setAttribute("role", "alert");
    b.innerHTML = '<div class="rp-toast-t"></div><div class="rp-toast-s"></div><div class="rp-toast-b"><button class="rp-btn primary"></button><button class="rp-btn"></button></div>';
    b.querySelector(".rp-toast-t").textContent = title; b.querySelector(".rp-toast-s").textContent = text;
    const [yes, no] = b.querySelectorAll("button"); yes.textContent = tr("autoYes", t); no.textContent = tr("autoNo", t);
    yes.onclick = () => { b.remove(); openFn(kind); }; no.onclick = () => b.remove();
    document.body.append(b); setTimeout(() => b.remove(), 30000);
  };
  diag.addEventListener("stall", () => toast("Stillstand (0 fps)", tr("autoTitle", t), tr("autoText", t)));
  diag.addEventListener("fatal", e => toast("Kernfehler", tr("autoTitle", t), String(e.detail).slice(0, 120)));
}
