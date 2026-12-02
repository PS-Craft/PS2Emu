// Core (Play! WASM) smoke test in headless Chromium.
// Run: NODE_PATH=$(npm root -g) node tests/core.test.mjs
import http from "http"; import fs from "fs"; import path from "path"; import { fileURLToPath } from "url";
import { createRequire } from "module";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "web");
const types = { ".html":"text/html", ".js":"text/javascript", ".wasm":"application/wasm" };
const PAGE = `<!doctype html><meta charset=utf-8><canvas id=outputCanvas width=640 height=480></canvas>`;
const server = http.createServer((q, s) => {
  const hdr = { "Cross-Origin-Opener-Policy":"same-origin", "Cross-Origin-Embedder-Policy":"require-corp", "Cross-Origin-Resource-Policy":"same-origin" };
  const u = q.url.split("?")[0];
  if (u === "/test.html") { s.writeHead(200, { ...hdr, "Content-Type":"text/html" }); return s.end(PAGE); }
  const p = path.join(root, u);
  if (!p.startsWith(root) || !fs.existsSync(p)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { ...hdr, "Content-Type": types[path.extname(p)] || "application/octet-stream" }); fs.createReadStream(p).pipe(s);
});
await new Promise(r => server.listen(0, r));
const url = `http://localhost:${server.address().port}/test.html`;

// Minimal MIPS32 LE ELF: one PT_LOAD at 0x100000, code = "j 0x100000; nop" (endless loop)
function makeElf() {
  const b = Buffer.alloc(0x54 + 8);
  b.write("\x7fELF", 0, "latin1"); b[4] = 1; b[5] = 1; b[6] = 1;
  b.writeUInt16LE(2, 16); b.writeUInt16LE(8, 18); b.writeUInt32LE(1, 20);
  b.writeUInt32LE(0x100000, 24); b.writeUInt32LE(52, 28); b.writeUInt32LE(0, 32);
  b.writeUInt32LE(0, 36); b.writeUInt16LE(52, 40); b.writeUInt16LE(32, 42); b.writeUInt16LE(1, 44);
  b.writeUInt16LE(40, 46); b.writeUInt16LE(0, 48); b.writeUInt16LE(0, 50);
  const o = 52; b.writeUInt32LE(1, o); b.writeUInt32LE(0x54, o + 4); b.writeUInt32LE(0x100000, o + 8); b.writeUInt32LE(0x100000, o + 12);
  b.writeUInt32LE(8, o + 16); b.writeUInt32LE(8, o + 20); b.writeUInt32LE(5, o + 24); b.writeUInt32LE(4, o + 28);
  b.writeUInt32LE(0x08040000, 0x54); b.writeUInt32LE(0, 0x58);
  return [...b];
}

const results = []; let failed = 0;
const check = (name, ok, extra = "") => { results.push(`${ok ? "PASS" : "FAIL"} ${name} ${extra}`); if (!ok) failed++; };

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-webgl", "--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext();
const logs = []; const errors = [];
async function openPage() {
  const page = await ctx.newPage();
  page.on("console", m => logs.push(m.text())); page.on("pageerror", e => errors.push(String(e)));
  await page.goto(url);
  return page;
}
const initJs = async () => {
  const Play = (await import("/Play.js")).default;
  const mod = await Play({ locateFile: p => "/" + p, mainScriptUrlOrBlob: "/Play.js" });
  window.mod = mod;
  mod.FS.mkdir("/persist"); mod.FS.mount(mod.IDBFS, {}, "/persist");
  await new Promise((res, rej) => mod.FS.syncfs(true, e => e ? rej(e) : res()));
  mod.ccall("initVm", null, [], []);
  return true;
};
let page = await openPage();
try {
  check("module+initVm", await page.evaluate(initJs));
  check("exports present", await page.evaluate(() => ["bootElf","bootDiscImage","getFrames","clearStats","pause","resume","isPaused","reset","saveState","loadState","setSpeed","setResolutionFactor","setAspectMode","setMuted","setAnalog","setButton","setPresentationSize"].every(n => typeof mod[n] === "function") && !!mod.FS && !!mod.IDBFS && !!mod.ccall && !!mod.HEAPU8));
  check("isPaused before boot", await page.evaluate(() => mod.isPaused()) === true);
  await page.evaluate((elf) => { mod.FS.mkdir("/work"); mod.FS.writeFile("/work/loop.elf", new Uint8Array(elf)); mod.bootElf("/work/loop.elf"); }, makeElf());
  await page.waitForTimeout(2000);
  check("running after bootElf", await page.evaluate(() => mod.isPaused()) === false);
  check("pause()", await page.evaluate(() => { mod.pause(); return mod.isPaused(); }) === true);
  check("resume()", await page.evaluate(() => { mod.resume(); return mod.isPaused(); }) === false);
  const save = await page.evaluate(() => { const t = performance.now(); const ok = mod.saveState("/states/TEST_1.p2s"); return { ok, ms: performance.now() - t, size: ok ? mod.FS.stat("/states/TEST_1.p2s").size : 0 }; });
  check("saveState (running)", save.ok && save.size > 1000, JSON.stringify(save));
  await page.evaluate(() => mod.pause()); await page.waitForTimeout(300);
  const save2 = await page.evaluate(() => mod.saveState("/states/TEST_2.p2s"));
  check("saveState (paused)", save2 === true);
  check("loadState round-trip", await page.evaluate(() => mod.loadState("/states/TEST_1.p2s")) === true);
  check("loadState missing file -> false", await page.evaluate(() => mod.loadState("/states/nope.p2s")) === false);
  check("loadState garbage -> false", await page.evaluate(() => { mod.FS.writeFile("/states/bad.p2s", new Uint8Array([1,2,3,4])); return mod.loadState("/states/bad.p2s"); }) === false);
  await page.evaluate(() => mod.resume()); await page.waitForTimeout(500);
  check("still running after load", await page.evaluate(() => mod.isPaused()) === false);
  // behavioural: speed scaling via vblank counter (EE loop is cheap so the limiter dominates)
  const rate = async (pct) => page.evaluate(async (pct) => { mod.setSpeed(pct); await new Promise(r => setTimeout(r, 600)); const a = mod.getVblankCount(), t = performance.now(); await new Promise(r => setTimeout(r, 2500)); return (mod.getVblankCount() - a) * 1000 / (performance.now() - t); }, pct);
  const r100 = await rate(100), r50 = await rate(50), r200 = await rate(150);
  check("speed 100% ~60 vblank/s", r100 > 50 && r100 < 70, r100.toFixed(1));
  check("speed 50% ~30 vblank/s", r50 > 24 && r50 < 36, r50.toFixed(1));
  // >100% is capped by host speed (SPU/GS cost); in the CI sandbox ~85-90 vblank/s is the ceiling, so only require a clear speed-up
  check("speed 150% faster than 100% (limiter lifted)", r200 > 72 && r200 < 100, r200.toFixed(1));
  await page.evaluate(() => mod.setSpeed(100));
  // behavioural: pad injection reaches the binding manager
  const pad = await page.evaluate(() => {
    const o = {}; o.neutral = [mod.getPadValue("LX"), mod.getPadValue("LY"), mod.getPadValue("Cross")];
    mod.setButton("Cross", true); mod.setButton("Up", true); o.cross = mod.getPadValue("Cross"); o.up = mod.getPadValue("Up");
    mod.setButton("Cross", false); o.crossUp = mod.getPadValue("Cross");
    mod.setAnalog(0, 1, -1); o.full = [mod.getPadValue("LX"), mod.getPadValue("LY")];
    mod.setAnalog(1, -1, 1); o.right = [mod.getPadValue("RX"), mod.getPadValue("RY")];
    mod.setAnalog(0, 0, 0); mod.setAnalog(1, 0, 0); mod.setButton("Up", false); o.back = [mod.getPadValue("LX"), mod.getPadValue("RY"), mod.getPadValue("Up")];
    return o;
  });
  check("axes neutral at start (0x7F)", pad.neutral[0] === 127 && pad.neutral[1] === 127 && pad.neutral[2] === 0, JSON.stringify(pad.neutral));
  check("pad buttons injected", pad.cross === 1 && pad.up === 1 && pad.crossUp === 0, JSON.stringify(pad));
  check("pad analog injected", pad.full[0] === 255 && pad.full[1] === 0 && pad.right[0] === 0 && pad.right[1] === 255 && pad.back[0] >= 126 && pad.back[0] <= 128 && pad.back[2] === 0, JSON.stringify(pad));
  const calls = await page.evaluate(() => {
    const r = {};
    const t = (n, f) => { try { f(); r[n] = true; } catch (e) { r[n] = String(e); } };
    for (const s of [50, 100, 150, 200, 400, 100]) t("setSpeed" + s, () => mod.setSpeed(s));
    t("res2", () => mod.setResolutionFactor(2)); t("res1", () => mod.setResolutionFactor(1));
    for (const m of [0, 1, 2, 0]) t("aspect" + m, () => mod.setAspectMode(m));
    t("size", () => mod.setPresentationSize(640, 480));
    t("mute", () => mod.setMuted(true)); t("unmute", () => mod.setMuted(false));
    t("analogL", () => mod.setAnalog(0, 1, -1)); t("analogR", () => mod.setAnalog(1, 0.5, 0.25)); t("analog0", () => { mod.setAnalog(0, 0, 0); mod.setAnalog(1, 0, 0); });
    for (const b of ["Up","Down","Left","Right","Cross","Circle","Square","Triangle","L1","L2","L3","R1","R2","R3","Start","Select","Bogus"]) t("btn" + b, () => { mod.setButton(b, true); mod.setButton(b, false); });
    return r;
  });
  const bad = Object.entries(calls).filter(([, v]) => v !== true);
  check("all setters callable (" + Object.keys(calls).length + ")", bad.length === 0, JSON.stringify(bad));
  await page.waitForTimeout(1000);
  check("alive after setters", await page.evaluate(() => mod.isPaused()) === false);
  check("reset()", await page.evaluate(() => { mod.reset(); return mod.isPaused(); }) === false);
  await page.waitForTimeout(1500);
  check("vblanks advance after reset", await page.evaluate(async () => { const a = mod.getVblankCount(); await new Promise(r => setTimeout(r, 500)); return mod.getVblankCount() - a; }) > 10);
  check("no vblanks while paused", await page.evaluate(async () => { mod.pause(); await new Promise(r => setTimeout(r, 300)); const a = mod.getVblankCount(); await new Promise(r => setTimeout(r, 500)); const d = mod.getVblankCount() - a; mod.resume(); return d; }) === 0);
  check("saveState after reset", await page.evaluate(() => mod.saveState("/states/TEST_3.p2s")) === true);
  const fsInfo = await page.evaluate(async () => {
    const ls = p => { try { return mod.FS.readdir(p).filter(x => x !== "." && x !== ".."); } catch { return null; } };
    await new Promise((res, rej) => mod.FS.syncfs(false, e => e ? rej(e) : res()));
    return { play: ls("/persist/play"), vfs: ls("/persist/play/vfs") };
  });
  check("/persist/play layout", !!fsInfo.play && !!fsInfo.vfs && fsInfo.vfs.includes("mc0"), JSON.stringify(fsInfo));
  // persistence across reload
  await page.close(); page = await openPage();
  await page.evaluate(initJs);
  const after = await page.evaluate(() => { try { return mod.FS.readdir("/persist/play").filter(x => x !== "." && x !== ".."); } catch (e) { return String(e); } });
  check("persisted after reload", Array.isArray(after) && after.includes("vfs"), JSON.stringify(after));
  const canvasPixels = await page.evaluate(() => document.getElementById("outputCanvas").width);
  check("canvas present", canvasPixels === 640);
} catch (e) { check("exception", false, String(e)); }
check("no page errors", errors.length === 0, errors.slice(0, 3).join(" | "));
console.log(results.join("\n"));
if (failed) console.log("--- logs ---\n" + logs.slice(-15).join("\n"));
await browser.close(); server.close();
process.exit(failed ? 1 : 0);
