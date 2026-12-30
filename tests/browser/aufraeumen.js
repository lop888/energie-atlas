// Aufräumen: Jedes Modul zeichnen, entfernen, dann 35 Minuten vorspulen – es darf keine Abfrage, kein Dienstaufruf
// und kein neues Abo mehr kommen; Abos müssen abgemeldet sein.   node aufraeumen.js <bundle> <ausgabe.json>
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const [BUNDLE, AUS] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch(process.env.EA_CHROME ? { channel: "chrome" } : {});
  const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 900, height: 900 } });
  const bundle = fs.readFileSync(BUNDLE);
  await ctx.route("http://atlas.test/**", (r) => new URL(r.request().url()).pathname === "/energie-atlas.js"
    ? r.fulfill({ body: bundle, contentType: "text/javascript; charset=utf-8" })
    : r.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html><body><div id="buehne" style="width:480px"></div><script type="module" src="/energie-atlas.js"></script></body></html>` }));
  const page = await ctx.newPage(); const fehler = [];
  page.on("pageerror", (e) => fehler.push(e.message));
  await page.addInitScript({ path: path.join(__dirname, "seite.js") });
  await page.clock.install({ time: new Date() });
  await page.goto("http://atlas.test/");
  await page.clock.runFor(200);
  await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
  const typen = await page.evaluate(() => Object.entries(window.energieAtlas.editors).map(([t, e]) => ({ t, blank: e.blank ? e.blank() : { type: t },
    felder: e.fields.map((f) => ({ n: f.name, s: Object.keys(f.selector || {})[0], viele: !!((f.selector || {}).entity || {}).multiple })) })));
  const faelle = typen.map(({ t, blank, felder }) => { const c = { ...blank, type: t }; felder.forEach((f, i) => { if (f.s === "entity") c[f.n] = f.viele ? [`sensor.p${i % 50}`] : (/sun|sonne/.test(f.n) ? "sun.sun" : /weather|wetter/.test(f.n) ? "weather.home" : `sensor.p${(i * 3) % 50}`); }); return [t, c]; });
  faelle.push(["tiles", { type: "tiles", tiles: [{ entity: "sensor.p1", range: "today" }, { entity: "sensor.p0" }] }], ["gauges", { type: "gauges", style: "dot", gauges: [{ entity: "sensor.p0" }, { entity: "sensor.p3", range: "today" }] }],
    ["graph", { type: "graph", range_picker: true, series: [{ entity: "sensor.p0" }, { entity: "sensor.p1", change: true }] }], ["matrix", { type: "matrix", columns: [{ name: "h", range: "today" }], rows: [{ label: "a", cells: [{ entity: "sensor.p1" }] }] }],
    ["batteries", { type: "batteries" }]);
  const befunde = []; let n = 0;
  for (const [t, cfg] of faelle) {
    await page.evaluate(({ cfg }) => {
      const b = document.getElementById("buehne"); b.innerHTML = ""; Object.assign(window.__ws, { offen: 0, nachEntfernen: 0, entfernt: false, abos: 0, abgemeldet: 0 });
      const el = document.createElement("energie-atlas"); el.setConfig({ modules: [cfg] }); el.hass = window.__mk({}); b.appendChild(el); el.hass = window.__mk({}); window.__el = el;
    }, { cfg });
    await page.clock.runFor(3000);                       // laden, zeichnen, erste Abfragen
    await page.evaluate(() => { window.__el.hass = window.__mk({}); });
    await page.clock.runFor(70000);                      // gut eine Minute Betrieb (Drosselung, Minutentakt)
    const vor = await page.evaluate(() => { const w = window.__ws; const r = { abos: w.abos, gesamt: w.gesamt }; window.__el.remove(); w.entfernt = true; w.nachEntfernen = 0; return r; });
    await page.clock.runFor(35 * 60 * 1000);             // 35 Minuten ohne die Card
    const nach = await page.evaluate(() => ({ nach: window.__ws.nachEntfernen, abos: window.__ws.abos, ab: window.__ws.abgemeldet, typen: window.__ws.typen }));
    n++;
    if (nach.nach) befunde.push({ modul: t, was: `${nach.nach} Abfragen/Abos nach dem Entfernen` });
    if (nach.abos > nach.ab) befunde.push({ modul: t, was: `Abo nicht abgemeldet (${nach.abos} angemeldet, ${nach.ab} abgemeldet)` });
  }
  fs.writeFileSync(AUS, JSON.stringify({ module: n, befunde, seitenfehler: fehler.slice(0, 20) }, null, 1));
  console.log(JSON.stringify({ module: n, befunde: befunde.length, seitenfehler: fehler.length }), befunde.slice(0, 8));
  await browser.close();
})().catch((e) => { console.error("Abbruch", e); process.exit(2); });
