// Wo hängt die Seite? Rendert ein Modul und hält nach WARTE ms den Browser an (Debugger.pause) -> Aufrufstapel.
//   node haenger.js <energie-atlas.js> '<modul-json>' <zust> <daten> [warte_ms=4000]
const { chromium } = require("playwright");
const fs = require("fs"); const path = require("path");
const [BUNDLE, CFG, ZUST = "normal", DATEN = "kaputt", WARTE = "4000"] = process.argv.slice(2);
const SEITE = `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="buehne" style="width:480px"></div><script type="module" src="/energie-atlas.js"></script></body></html>`;
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1000, height: 900 } });
  const bundle = fs.readFileSync(BUNDLE);
  await ctx.route("http://atlas.test/**", (r) => r.fulfill(new URL(r.request().url()).pathname === "/energie-atlas.js" ? { body: bundle, contentType: "text/javascript; charset=utf-8" } : { body: SEITE, contentType: "text/html; charset=utf-8" }));
  const page = await ctx.newPage();
  await page.addInitScript({ path: path.join(__dirname, "seite.js") });
  await page.goto("http://atlas.test/");
  await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Debugger.enable");
  let stapel = null;
  cdp.on("Debugger.paused", (ev) => { stapel = ev.callFrames.slice(0, 8).map((f) => `${f.functionName || "(anonym)"} @ Zeile ${f.location.lineNumber + 1}`); });
  const t0 = Date.now();
  const lauf = page.evaluate(async ({ cfg, zust, daten }) => {
    const b = document.getElementById("buehne"); const el = document.createElement("energie-atlas");
    const h = () => window.__mk({ zust, daten, tz: "Europe/Berlin" });
    el.setConfig({ title: "T", modules: [cfg] }); el.hass = h(); b.appendChild(el); el.hass = h();
    await window.__ruhe(1500); el.hass = h(); await window.__ruhe(250);
    return "fertig";
  }, { cfg: JSON.parse(CFG), zust: ZUST, daten: DATEN }).then((x) => x, (e) => "fehler: " + e.message.slice(0, 100));
  const erster = await Promise.race([lauf, new Promise((r) => setTimeout(() => r("HAENGT"), Number(WARTE)))]);
  if (erster === "HAENGT") {
    await cdp.send("Debugger.pause"); await new Promise((r) => setTimeout(r, 1500));
    console.log(JSON.stringify({ ergebnis: "HAENGT nach " + (Date.now() - t0) + " ms", stapel }, null, 1));
  } else console.log(JSON.stringify({ ergebnis: erster, ms: Date.now() - t0 }));
  try { await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 4000))]); } catch (e) { /* egal */ }
  try { require("child_process").execSync("pkill -KILL -P " + process.pid, { stdio: "ignore" }); } catch (e) { /* nichts */ }
  process.exit(0);
})();
