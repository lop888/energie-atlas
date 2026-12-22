// Gezielte Leck-Probe mit gestellter Uhr: n Cards anlegen/entfernen, dann Zeit vorspulen und zählen.
//   node leck2.js <bundle> '<modul-json>' [n=20]
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const [BUNDLE, CFG, N = "20"] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
  const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const bundle = fs.readFileSync(BUNDLE);
  await ctx.route("http://atlas.test/**", (r) => new URL(r.request().url()).pathname === "/energie-atlas.js"
    ? r.fulfill({ body: bundle, contentType: "text/javascript; charset=utf-8" })
    : r.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html><body><div id="buehne" style="width:480px"></div><script type="module" src="/energie-atlas.js"></script></body></html>` }));
  const page = await ctx.newPage();
  await page.addInitScript({ path: path.join(__dirname, "seite.js") });
  await page.clock.install({ time: new Date() });
  await page.goto("http://atlas.test/"); await page.clock.runFor(300);
  await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
  const cdp = await ctx.newCDPSession(page);
  const zaehlen = async () => {
    await cdp.send("HeapProfiler.collectGarbage"); await page.evaluate(() => { if (window.gc) { window.gc(); window.gc(); } }); await cdp.send("HeapProfiler.collectGarbage");
    const { result } = await cdp.send("Runtime.evaluate", { expression: "customElements.get('energie-atlas').prototype" });
    const q = await cdp.send("Runtime.queryObjects", { prototypeObjectId: result.objectId });
    const n = await cdp.send("Runtime.callFunctionOn", { objectId: q.objects.objectId, functionDeclaration: "function(){ return this.length; }", returnByValue: true });
    await cdp.send("Runtime.releaseObject", { objectId: q.objects.objectId }); return n.result.value;
  };
  const cfg = JSON.parse(CFG);
  for (let i = 0; i < +N; i++) {
    await page.evaluate(({ cfg }) => { const b = document.getElementById("buehne"); const el = document.createElement("energie-atlas"); el.setConfig({ modules: [cfg] }); el.hass = window.__mk({}); b.appendChild(el); el.hass = window.__mk({}); window.__el = el; }, { cfg });
    await page.clock.runFor(3000);
    await page.evaluate(() => { window.__el.hass = window.__mk({}); }); await page.clock.runFor(500);
    await page.evaluate(() => { window.__el.remove(); window.__el = null; document.getElementById("buehne").innerHTML = ""; });
  }
  const a = await zaehlen(); await page.clock.runFor(60e3); const b = await zaehlen(); await page.clock.runFor(40 * 60e3); const c = await zaehlen();
  console.log(JSON.stringify({ n: +N, sofort: a, nach_1min: b, nach_41min: c }));
  await browser.close();
})().catch((e) => { console.error("Abbruch", e); process.exit(2); });
