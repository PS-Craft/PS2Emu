// Problembericht: erzeugt aus den Diagnosedaten einen vorausgefüllten GitHub-Issue.
// Es gibt keinen Server und keine heimliche Übertragung: Die Person sieht den genauen Inhalt, entscheidet selbst
// und sendet über github.com. Der Spielname ist standardmäßig ausgeblendet.
export const REPO_FALLBACK = "PS-Craft/PS2Emu";
const MAX_URL = 7000;            // sichere Obergrenze für die Issue-URL
const TITLE_PREFIX = "[Bericht]";

export function repoSlug(loc = globalThis.location){
  try {
    const m = /^([a-z0-9-]+)\.github\.io$/i.exec(loc.hostname), seg = loc.pathname.split("/").filter(Boolean)[0];
    if(m && seg) return `${m[1]}/${seg}`;
  } catch {}
  return REPO_FALLBACK;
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
  if(p.note) head.push("", "**Beschreibung:**", p.note.slice(0, 500));
  const sys = "```json\n" + JSON.stringify({ ...p.info, disc: x.disc || null, settings: x.settings || null }, null, 1) + "\n```";
  return { head: head.join("\n"), sys, lines };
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
  send: "Auf GitHub melden", copy: "Bericht kopieren", cancel: "Abbrechen", copied: "Kopiert", truncated: "Das Log wurde gekürzt. Über „Bericht kopieren“ erhältst du den vollständigen Text.",
  autoTitle: "Das Spiel scheint zu hängen", autoText: "Seit 15 Sekunden werden keine Bilder angezeigt.", autoYes: "Problem melden", autoNo: "Schließen",
};
const EN = {
  title: "Report a problem", intro: "This helps fix the bug. You see exactly what is sent below. Nothing leaves your device until you confirm on GitHub.",
  note: "What happened? (optional)", game: "Include game", gameHint: "Title and serial help with game-specific bugs.",
  send: "Report on GitHub", copy: "Copy report", cancel: "Cancel", copied: "Copied", truncated: "The log was shortened. Use “Copy report” for the full text.",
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
  let current;
  const refresh = () => {
    const parts = buildReport({ info: o.diag.systemInfo(), lines: o.diag.lines, extra: ctx, includeGame: cb.checked, note: note.value, kind: o.kind });
    current = buildIssueUrl(parts); current.full = `${parts.head}\n\n${parts.sys}\n\n\`\`\`\n${parts.lines.join("\n")}\n\`\`\``;
    pre.textContent = current.body; warn.textContent = tr("truncated", o.t); warn.hidden = !current.truncated;
  };
  note.addEventListener("input", refresh); cb.addEventListener("change", refresh);
  send.onclick = () => { window.open(current.url, "_blank", "noopener"); close(); };
  copy.onclick = async () => { try { await navigator.clipboard.writeText(current.full); copy.textContent = tr("copied", o.t); } catch { pre.focus(); } };
  const close = () => { back.remove(); doc.removeEventListener("keydown", onKey); o.onClose && o.onClose(); };
  const onKey = e => { if(e.key === "Escape") close(); };
  cancel.onclick = close; back.addEventListener("pointerdown", e => { if(e.target === back) close(); }); doc.addEventListener("keydown", onKey);
  const btns = el("div", "rp-btns"); btns.append(send, copy, cancel);
  sheet.append(el("h2", "rp-h", tr("title", o.t)), el("p", "rp-p", tr("intro", o.t)), note, gameRow, pre, warn, btns);
  back.append(sheet); root.append(back); refresh(); send.focus();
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
