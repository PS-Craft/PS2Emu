// End-to-End im Browser: Bibliothek, Import, Spielstart (Test-ISO mit Endlos-ELF), Pausenmenü, Autosave/Fortsetzen, Diagnose.
// Lauf: NODE_PATH=$(npm root -g) node tests/app.e2e.test.mjs   (SHOTS=/verzeichnis speichert Screenshots)
import http from "http"; import fs from "fs"; import os from "os"; import path from "path"; import { execFileSync } from "child_process"; import { createRequire } from "module";
const require = createRequire(import.meta.url); const { chromium } = require("playwright");
const root = new URL("../web", import.meta.url).pathname, here = new URL(".", import.meta.url).pathname;
const SHOTS = process.env.SHOTS || ""; if(SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const types = { ".html":"text/html", ".js":"text/javascript", ".css":"text/css", ".wasm":"application/wasm", ".svg":"image/svg+xml", ".webmanifest":"application/manifest+json", ".png":"image/png" };
const srv = http.createServer((q, s) => {
  const h = { "Cross-Origin-Opener-Policy":"same-origin", "Cross-Origin-Embedder-Policy":"require-corp", "Cross-Origin-Resource-Policy":"same-origin" };
  let p = path.join(root, decodeURIComponent(q.url.split("?")[0])); if(p.endsWith("/")) p += "index.html";
  if(!p.startsWith(root) || !fs.existsSync(p)){ s.writeHead(404); return s.end(); }
  s.writeHead(200, { ...h, "Content-Type": types[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(s);
});
await new Promise(r => srv.listen(0, r)); const url = `http://localhost:${srv.address().port}/`;
const iso = path.join(os.tmpdir(), "ps2-e2e-test.iso"); execFileSync("node", [path.join(here, "make-test-iso.cjs"), iso]);
fs.copyFileSync(iso, path.join(os.tmpdir(), "Test Game (Europe).iso"));
const isoFile = path.join(os.tmpdir(), "Test Game (Europe).iso");

let failed = 0; const check = (n, ok, x = "") => { console.log((ok ? "PASS " : "FAIL ") + n + (x ? " " + x : "")); if(!ok) failed++; };
const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true, locale: "de-DE" });
let page = await ctx.newPage(); const errors = [];
page.on("pageerror", e => errors.push("pageerror: " + e.message)); page.on("console", m => { if(m.type() === "error" && !/favicon|Failed to load resource/.test(m.text())) errors.push("console: " + m.text().slice(0, 200)); });
const shot = async n => { if(SHOTS) await page.screenshot({ path: path.join(SHOTS, n + ".png") }); };
const wait = ms => new Promise(r => setTimeout(r, ms));

await page.goto(url);
await page.waitForFunction(() => crossOriginIsolated && window.__ps2);
await page.waitForSelector("#empty-add"); await shot("library-empty");
check("empty state shown", await page.locator(".lib-empty h2").innerText() === "Noch keine Spiele" || /No Games/.test(await page.locator(".lib-empty h2").innerText()));
check("add button enabled", !(await page.locator("#btn-add").isDisabled()));
await page.waitForFunction(() => window.__ps2.mod, null, { timeout: 60000 }); check("core ready", true);

await page.setInputFiles("#file-add", isoFile);
await page.waitForSelector(".lib-card"); await shot("library");
check("title derived from filename", /Test Game/.test(await page.locator(".lib-card .lib-title").innerText()));
check("serial badge", (await page.locator(".lib-badge").innerText()) === "SLUS_000.01");
check("toolbar visible", await page.locator("#toolbar").isVisible());
await page.fill("#search", "zzz"); check("search no match", await page.locator(".lib-card").count() === 0); await page.fill("#search", "");
await page.click("#view-list"); await shot("library-list"); check("list view", await page.locator(".lib-row").count() === 1); await page.click("#view-grid");

// Kontextmenü (Rechtsklick), Umbenennen
await page.locator(".lib-card").click({ button: "right" }); await page.waitForSelector(".lib-menu"); await wait(350); await shot("context-menu");
check("context menu entries", (await page.locator(".lib-menu-item").allInnerTexts()).join("|").match(/Umbenennen.*Cover.*Löschen/) !== null);
await page.locator(".lib-menu-item", { hasText: "Umbenennen" }).click(); await page.waitForSelector(".dlg input");
await page.fill(".dlg input", "Mein Testspiel"); await page.click(".dlg .primary"); await page.waitForFunction(() => document.querySelector(".lib-title")?.textContent === "Mein Testspiel");
check("rename", true);

// Nicht unterstütztes Format
fs.writeFileSync(path.join(os.tmpdir(), "x.zip"), "PK"); await page.setInputFiles("#file-add", path.join(os.tmpdir(), "x.zip"));
await page.waitForSelector(".dlg"); check("unsupported format dialog", /nicht unterstützt|not supported/.test(await page.locator(".dlg h2").innerText())); await shot("dialog-unsupported"); await page.click(".dlg .primary");

// Einstellungen
await page.click("#btn-settings"); await page.waitForSelector("#settings:not([hidden])"); await shot("settings");
check("settings has diagnostics", (await page.locator("#settings-body").innerText()).match(/Problem melden|Report a Problem/) !== null);
await page.locator("#settings-body button", { hasText: /Problem melden|Report/ }).first().click(); await page.waitForSelector(".rp-sheet"); await shot("report-sheet");
const rep = await page.locator(".rp-pre").innerText(); check("report contains system info + log", /userAgent|ua/.test(rep) && /app:/.test(rep));
check("report hides game by default", !/SLUS_000/.test(rep));
await page.click(".rp-btns .rp-btn:last-child"); await page.click("#settings-close");

// Spiel starten
await page.locator(".lib-card").click(); await page.waitForSelector("#stage:not([hidden])");
await page.waitForFunction(() => window.__ps2.menu && !document.getElementById("busy").offsetParent, null, { timeout: 30000 });
await wait(2500); await shot("game");
check("core running", await page.evaluate(() => !window.__ps2.mod.isPaused()));
check("vblanks advance", await page.evaluate(async () => { const a = window.__ps2.mod.getVblankCount(); await new Promise(r => setTimeout(r, 1000)); return window.__ps2.mod.getVblankCount() > a; }));
check("pad rendered", await page.locator("#pad [data-ctl]").count() >= 10);
check("canvas buffer follows stage", await page.evaluate(() => { const c = document.getElementById("outputCanvas"); return c.width >= 1100; }));

// Pausenmenü
await page.mouse.click(600, 300); await page.click("#btn-menu"); await page.waitForSelector(".pm-resume"); await wait(400); await shot("pause-menu");
check("paused while menu open", await page.evaluate(() => window.__ps2.mod.isPaused()));
check("menu has report row", /Problem melden/.test(await page.locator(".pm-sheet, .pm-pop, [role=dialog]").first().innerText()));
await page.locator("button, [role=radio]", { hasText: /^2×$/ }).first().click().catch(() => {});
await wait(200);
await page.evaluate(() => document.querySelector(".pm-resume").click()); await wait(500);
check("resumed after menu", await page.evaluate(() => !window.__ps2.mod.isPaused()));
check("menu setting persisted", await page.evaluate(() => !!localStorage.getItem("ps2emu.menu.v1")));

// Layout-Editor
await page.evaluate(() => window.__ps2.input.enterLayoutEditor()); await wait(400); await shot("layout-editor"); await page.evaluate(() => window.__ps2.input.exitLayoutEditor());

// Hochformat
await page.setViewportSize({ width: 820, height: 1180 }); await wait(700); await shot("game-portrait");
check("portrait pad inside viewport", await page.evaluate(() => [...document.querySelectorAll("#pad [data-ctl]")].every(e => { const r = e.getBoundingClientRect(); return r.width === 0 || (r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.top >= -1); })));
await page.setViewportSize({ width: 1180, height: 820 });

// Spielzeit + Absturz-Breadcrumb
await wait(1500);
check("crash breadcrumb written while playing", await page.evaluate(() => JSON.parse(localStorage.getItem("ps2emu.session") || "{}").state === "playing"));

// Beenden -> Autosave -> Neustart -> Fortsetzen-Angebot
await page.evaluate(() => { window.__ps2.menu.close({ resume: false }); });
await Promise.all([page.waitForNavigation({ timeout: 30000 }).catch(() => {}), page.evaluate(() => window.__ps2.menu.dispatchEvent(new CustomEvent("quit")))]);
await page.waitForFunction(() => window.__ps2 && window.__ps2.mod, null, { timeout: 60000 });
await page.waitForSelector(".lib-card");
check("breadcrumb idle after quit", await page.evaluate(() => JSON.parse(localStorage.getItem("ps2emu.session") || "{}").state === "idle"));
check("play time recorded", await page.evaluate(async () => (await window.__ps2.lib.list())[0].playTimeMs >= 1000));
await shot("library-after");
await page.locator(".lib-card").click(); await page.waitForSelector(".dlg"); await shot("resume-offer");
check("resume offer", /Fortsetzen|Resume/.test(await page.locator(".dlg h2").innerText()));
await page.locator(".dlg .d-btns button", { hasText: /Fortsetzen|Resume/ }).click();
await page.waitForFunction(() => document.getElementById("busy").hidden, null, { timeout: 40000 });
await wait(600);
check("running after resume", await page.evaluate(() => !window.__ps2.mod.isPaused()), await page.evaluate(() => window.__ps2.diag.lines.slice(-6).join(" // ")));

// Absturz-Erkennung beim nächsten Start
await page.close(); page = await ctx.newPage();
page.on("pageerror", e => errors.push("pageerror: " + e.message));
await page.addInitScript(() => { if(!sessionStorage.seeded){ sessionStorage.seeded = "1"; localStorage.setItem("ps2emu.session", JSON.stringify({ t: Date.now(), state: "playing", game: "SLUS_000.01", lines: ["  3s core: test", "  4s app: x"], fps: [60] })); } });
await page.goto(url); await page.waitForSelector(".banner[data-id=crash]"); await shot("crash-banner");
await page.locator(".banner[data-id=crash] .btn.primary").click(); await page.waitForSelector(".rp-sheet");
check("crash report includes previous log", /core: test/.test(await page.locator(".rp-pre").innerText()));
await page.click(".rp-btns .rp-btn:last-child");

// Löschen
await page.waitForSelector(".lib-card"); await page.locator(".lib-card").click({ button: "right" });
await page.locator(".lib-menu-item.destructive").click(); await page.waitForSelector(".dlg"); await page.locator(".dlg .danger").click();
await page.waitForSelector("#empty-add"); check("delete -> empty state", true);

check("no JS errors", errors.length === 0, errors.slice(0, 5).join(" || "));
await browser.close(); srv.close(); console.log(failed ? `${failed} FEHLER` : "ALLE TESTS BESTANDEN"); process.exit(failed ? 1 : 0);
