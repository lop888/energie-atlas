// Speicherleck-Probe: Card mit einem Modul N-mal anlegen, mit Daten füllen und wieder entfernen (wie ein Wechsel zwischen
// Dashboard-Ansichten). Danach Speicherbereinigung erzwingen und zählen, wie viele Card-Elemente noch leben.
//   node leck.js <bundle> <ausgabe.json> [n=60] [nur=modul1,modul2]
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const [BUNDLE, AUS, N = "60", NUR = "", WARTEN = "12"] = process.argv.slice(2); const WARTEN_S = +WARTEN;
(async () => {
  const browser = await chromium.launch({ args: ["--js-flags=--expose-gc"] });
  const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 900, height: 900 } });
  const bundle = fs.readFileSync(BUNDLE);
  await ctx.route("http://atlas.test/**", (r) => new URL(r.request().url()).pathname === "/energie-atlas.js"
    ? r.fulfill({ body: bundle, contentType: "text/javascript; charset=utf-8" })
    : r.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html><body><div id="buehne" style="width:480px"></div><script type="module" src="/energie-atlas.js"></script></body></html>` }));
  const page = await ctx.newPage();
  await page.addInitScript({ path: path.join(__dirname, "seite.js") });
  await page.goto("http://atlas.test/");
  await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
  const cdp = await ctx.newCDPSession(page);
  const zaehlen = async () => {
    await cdp.send("HeapProfiler.collectGarbage"); await page.evaluate(() => { if (window.gc) { window.gc(); window.gc(); } }); await cdp.send("HeapProfiler.collectGarbage");
    const { result } = await cdp.send("Runtime.evaluate", { expression: "customElements.get('energie-atlas').prototype" });
    const q = await cdp.send("Runtime.queryObjects", { prototypeObjectId: result.objectId });
    const n = await cdp.send("Runtime.callFunctionOn", { objectId: q.objects.objectId, functionDeclaration: "function(){ return this.length; }", returnByValue: true });
    await cdp.send("Runtime.releaseObject", { objectId: q.objects.objectId });
    const heap = await cdp.send("Runtime.getHeapUsage");
    return { lebend: n.result.value, heapMB: Math.round(heap.usedSize / 1048576 * 10) / 10 };
  };
  const typen = await page.evaluate(() => Object.entries(window.energieAtlas.editors).map(([t, e]) => ({ t, blank: e.blank ? e.blank() : { type: t },
    felder: e.fields.map((f) => ({ n: f.name, s: Object.keys(f.selector || {})[0], viele: !!((f.selector || {}).entity || {}).multiple })) })));
  let faelle = typen.map(({ t, blank, felder }) => { const c = { ...blank, type: t }; felder.forEach((f, i) => { if (f.s === "entity") c[f.n] = f.viele ? [`sensor.p${i % 50}`] : (/sun|sonne/.test(f.n) ? "sun.sun" : /weather|wetter/.test(f.n) ? "weather.home" : `sensor.p${(i * 3) % 50}`); }); return [t, c]; });
  faelle.push(["tiles", { type: "tiles", tiles: [{ entity: "sensor.p1", range: "today" }, { entity: "sensor.p0" }, { entity: "sensor.p2", format: "attr", attribute: "wert" }] }],
    ["gauges", { type: "gauges", style: "dot", gauges: [{ entity: "sensor.p0" }, { entity: "sensor.p3", range: "today" }] }],
    ["graph", { type: "graph", range_picker: true, series: [{ entity: "sensor.p0" }, { entity: "sensor.p1", change: true }] }],
    ["matrix", { type: "matrix", columns: [{ name: "h", range: "today" }], rows: [{ label: "a", cells: [{ entity: "sensor.p1" }] }] }], ["batteries", { type: "batteries" }]);
  if (NUR) faelle = faelle.filter(([t]) => NUR.split(",").includes(t));
  const basis = await zaehlen(); const befunde = []; const alle = [];
  for (const [t, cfg] of faelle) {
    const vor = await zaehlen();
    await page.evaluate(async ({ cfg, n }) => {
      const b = document.getElementById("buehne");
      for (let i = 0; i < n; i++) {
        const el = document.createElement("energie-atlas"); el.setConfig({ modules: [cfg] }); el.hass = window.__mk({}); b.appendChild(el); el.hass = window.__mk({});
        await new Promise((r) => setTimeout(r, 12)); el.hass = window.__mk({}); await new Promise((r) => setTimeout(r, 8));
        el.remove();
      }
      b.innerHTML = ""; await new Promise((r) => setTimeout(r, 60));
    }, { cfg, n: +N });
    let nach = await zaehlen();
    // manche Module halten sich über eine Drossel-Uhr noch kurz fest: bis zu WARTEN_S warten, ob sie loslassen
    for (let w = 0; w < WARTEN_S && nach.lebend - vor.lebend > 2; w++) { await page.waitForTimeout(1000); nach = await zaehlen(); nach.gewartet_s = w + 1; }
    const d = nach.lebend - vor.lebend; alle.push({ modul: t, gewartet_s: nach.gewartet_s || 0, lebend_mehr: d, heap_mehr_MB: Math.round((nach.heapMB - vor.heapMB) * 10) / 10 });
    if (d > 2) befunde.push({ modul: t, was: `${d} von ${N} entfernten Cards leben noch`, heap_mehr_MB: Math.round((nach.heapMB - vor.heapMB) * 10) / 10 });
  }
  const ende = await zaehlen();
  fs.writeFileSync(AUS, JSON.stringify({ n: +N, basis, ende, befunde, alle }, null, 1));
  console.log(JSON.stringify({ module: faelle.length, n: +N, basis, ende, befunde: befunde.length })); for (const b of befunde.slice(0, 40)) console.log("  ", JSON.stringify(b));
  await browser.close();
})().catch((e) => { console.error("Abbruch", e); process.exit(2); });
