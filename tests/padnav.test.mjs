import assert from "node:assert"; import { createRequire } from "module";
import { pickNext } from "../web/padnav.js";
// Raster 2x3 plus ein breites Element darunter
const R = (x, y, w = 100, h = 40) => ({ x, y, w, h });
const g = [R(0, 0), R(120, 0), R(0, 60), R(120, 60), R(0, 120, 220), R(300, 0)];
assert.equal(pickNext(g, 0, "right"), 1); assert.equal(pickNext(g, 0, "down"), 2); assert.equal(pickNext(g, 3, "down"), 4);
assert.equal(pickNext(g, 4, "up"), 2, "von breitem Element nach oben: nächstliegendes"); assert.equal(pickNext(g, 0, "left"), -1); assert.equal(pickNext(g, 1, "right"), 5);
assert.equal(pickNext([], 0, "down"), -1); assert.equal(pickNext(g, -1, "down"), 0);
// Browser: Fokus, Auslösen, Escape, Range, Wiederholung
const require = createRequire(import.meta.url); const { chromium } = require("playwright"); const b = await chromium.launch(); const p = await b.newPage();
await p.setContent(`<style>.pm-sheet{position:fixed;inset:0}button{position:absolute;width:100px;height:40px}</style><div class=pm-sheet>
<button id=a style="left:10px;top:10px">A</button><button id=b style="left:130px;top:10px">B</button><button id=c style="left:10px;top:70px">C</button><input id=r type=range min=0 max=10 value=5 style="position:absolute;left:10px;top:130px;width:200px"></div>`);
await p.addScriptTag({ type: "module", content: `import { PadNav } from "/padnav.js"; window.PadNav = PadNav;` }).catch(() => {});
const src = (await import("fs")).readFileSync(new URL("../web/padnav.js", import.meta.url), "utf8").replace(/export /g, "");
await p.evaluate(s => { (0, eval)(s + ";window.PadNav=PadNav"); window.log = []; document.addEventListener("keydown", e => log.push(e.key)); window.clicks = []; document.querySelectorAll("button").forEach(x => x.onclick = () => clicks.push(x.id));
  window.nav = new PadNav(); }, src);
const r = await p.evaluate(() => { const n = nav; const out = []; const f = () => document.activeElement.id;
  n.move("down"); out.push(f());            // nichts fokussiert -> erstes: a
  n.move("right"); out.push(f());           // b
  n.move("left"); n.move("down"); out.push(f()); // c
  n.press("a"); out.push(clicks.join());    // c geklickt
  n.move("down"); out.push(f());            // range
  n.move("right"); out.push(document.getElementById("r").value); // 6
  n.press("b"); out.push(log.join());       // Escape
  return out; });
assert.deepEqual(r, ["a", "b", "c", "c", "r", "6", "Escape"], JSON.stringify(r));
const idle = await p.evaluate(() => { document.querySelector(".pm-sheet").remove(); window.log.length = 0; nav.press("b"); nav.move("down"); return log.length; });
assert.equal(idle, 0, "ohne Overlay keine Aktion"); await b.close(); console.log("padnav OK");
