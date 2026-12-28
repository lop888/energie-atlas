// Vorher/nachher messen: Laden, Aufbau, Dauerlast, Speicher, Abfragen, Timer, Beobachter
//   node messen.js <alt: Datei|Ordner> <neu: Datei|Ordner> <aus.json>    Umgebung: RUNDEN=5 DROSSEL=4 KARTEN=karten.json ZUSTAENDE=zustaende.json
// Der Rechner sollte sonst nichts tun. Zwei Läufe derselben Fassung schwanken um rund 5 %; kleinere Unterschiede bedeuten nichts.
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), zlib = require("zlib");
const [ALT, NEU, AUS] = process.argv.slice(2), E = process.env, RUNDEN = +(E.RUNDEN || 5), DROSSEL = +(E.DROSSEL || 4);
const BSP = JSON.parse(fs.readFileSync(path.join(__dirname, "beispiele.json"))); let zust = BSP.zustaende, gruppen;
if (E.KARTEN) { const Z = JSON.parse(fs.readFileSync(E.ZUSTAENDE)); zust = {}; for (const [k, v] of Object.entries(Z)) zust[k] = { state: v.state, attributes: v.attributes };
  gruppen = {}; for (const k of JSON.parse(fs.readFileSync(E.KARTEN))) (gruppen[k.board] = gruppen[k.board] || []).push(k.cfg); }
else gruppen = { beispiele: Object.values(BSP.module).map((c) => (c.modules ? c : { title: "", datenquelle: { dienst: "pyscript.demo" }, modules: [c] })) };
const lade = (z) => { const D = fs.statSync(z).isDirectory(), f = D ? fs.readdirSync(z).filter((x) => x.endsWith(".js")).sort((a, b) => (a === "energie-atlas.js" ? -1 : b === "energie-atlas.js" ? 1 : a.localeCompare(b))) : ["energie-atlas.js"]; return { f, lies: (n) => fs.readFileSync(D ? path.join(z, n) : z) }; };
const median = (a) => { const s = [...a].sort((x, y) => x - y), n = s.length; return n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2; };
(async () => {
  const br = await chromium.launch({ args: ["--js-flags=--expose-gc"] }), M = { alt: [], neu: [] };
  const eine = async (z) => {
    const P = lade(z), ctx = await br.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1200, height: 2000 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>html,body{margin:0;font-family:Arial,sans-serif} #buehne{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;padding:8px} ha-icon{display:inline-block;width:20px;height:20px}</style></head><body><div id="buehne"></div></body></html>`;
    await ctx.route("http://atlas.test/**", (r) => { const n = new URL(r.request().url()).pathname.slice(1); return n.endsWith(".js") ? r.fulfill({ body: P.lies(n), contentType: "text/javascript; charset=utf-8" }) : r.fulfill({ body: html, contentType: "text/html; charset=utf-8" }); });
    await page.addInitScript(() => { const Z = (window.__z = { intervall: 0, uhr: 0, ro: 0, roAktiv: 0, io: 0, hoerer: 0, ws: 0, wsArt: {} }); const si = window.setInterval, ci = window.clearInterval, offen = new Set();
      window.setInterval = (...a) => { const i = si(...a); offen.add(i); Z.intervall = offen.size; return i; }; window.clearInterval = (i) => { offen.delete(i); Z.intervall = offen.size; return ci(i); };
      const R = window.ResizeObserver; window.ResizeObserver = class extends R { constructor(f) { super(f); Z.ro++; Z.roAktiv++; } disconnect() { if (!this.__aus) { this.__aus = 1; Z.roAktiv--; } super.disconnect(); } }; const I = window.IntersectionObserver; window.IntersectionObserver = class extends I { constructor(...a) { super(...a); Z.io++; } };
      const ae = EventTarget.prototype.addEventListener; EventTarget.prototype.addEventListener = function (...a) { Z.hoerer++; return ae.apply(this, a); }; });
    await page.addInitScript({ path: path.join(__dirname, "seite.js") }); await page.addInitScript({ path: path.join(__dirname, "regeln_seite.js") }); await page.goto("http://atlas.test/"); await cdp.send("Performance.enable"); await cdp.send("Emulation.setCPUThrottlingRate", { rate: DROSSEL });
    const werte = async () => Object.fromEntries((await cdp.send("Performance.getMetrics")).metrics.map((x) => [x.name, x.value])), aus = {};
    const heap = async () => { for (let i = 0; i < 3; i++) await cdp.send("HeapProfiler.collectGarbage"); return (await cdp.send("Runtime.getHeapUsage")).usedSize / 1048576; };
    let a = await werte(); aus.laden_ms = await page.evaluate(async (F) => { const t = performance.now(); await Promise.all(F.map((f) => import("/" + f))); while (!(window.energieAtlas && Object.keys(window.energieAtlas.modules || {}).length > 60)) await new Promise((r) => setTimeout(r, 1)); return performance.now() - t; }, P.f); let b = await werte();
    aus.laden_skript_ms = (b.ScriptDuration - a.ScriptDuration) * 1000; aus.heap_geladen = await heap();
    await page.evaluate((z) => { window.__zust = z; }, zust); Object.assign(aus, { aufbau_ms: 0, aufbau_cpu_ms: 0, layouts: 0, stil: 0, skript_ms: 0, layout_ms: 0, stil_ms: 0, last_cpu_ms: 0, heap_gebaut: 0, heap_weg: 0, knoten: 0, hoerer: 0, abfragen: 0, intervalle: 0, beobachter: 0 });
    for (const [g, karten] of Object.entries(gruppen)) {
      await page.evaluate(() => { const Z = window.__z; Z.ws = 0; Z.hoerer = 0; Z.ro = 0; window.__mach = (dreh) => { const h = window.__lage("normal"), c = h.callWS; h.callWS = (m) => { if (m && /^(recorder|history)\/|call_service/.test(m.type)) Z.ws++; return c(m); }; if (dreh) for (const [id, s] of Object.entries(h.states)) { const n = Number(s.state); if (/^sensor\./.test(id) && s.state !== "" && Number.isFinite(n) && n) h.states[id] = { ...s, state: String(+(n * dreh).toPrecision(6)) }; } return h; }; if (window.energieAtlas.util.vergiss) window.energieAtlas.util.vergiss(); });
      a = await werte(); const t0 = Date.now();
      aus.aufbau_ms += await page.evaluate(async (K) => { const b = document.getElementById("buehne"), t = performance.now(), h = window.__mach(); window.__karten = K.map((c) => { const el = document.createElement("energie-atlas"); el.setConfig(c); el.hass = h; b.appendChild(el); return el; }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); return performance.now() - t; }, karten);
      await page.waitForTimeout(2500); b = await werte(); const d = (k) => b[k] - a[k]; aus.aufbau_cpu_ms += d("TaskDuration") * 1000; aus.layouts += d("LayoutCount"); aus.stil += d("RecalcStyleCount"); aus.skript_ms += d("ScriptDuration") * 1000; aus.layout_ms += d("LayoutDuration") * 1000; aus.stil_ms += d("RecalcStyleDuration") * 1000;
      a = await werte(); await page.evaluate(async () => { for (let i = 0; i < 20; i++) { const h = window.__mach(1 + (i % 7) / 100); for (const k of window.__karten) k.hass = h; await new Promise((r) => setTimeout(r, 250)); } }); b = await werte(); aus.last_cpu_ms += d("TaskDuration") * 1000;
      const Z = await page.evaluate(() => ({ ...window.__z })); aus.abfragen += Z.ws; aus.intervalle += Z.intervall; aus.beobachter += Z.ro; aus.hoerer += Z.hoerer; aus.knoten += (await werte()).Nodes; const hg = await heap(); aus.heap_gebaut = Math.max(aus.heap_gebaut, hg);
      await page.evaluate(() => { document.getElementById("buehne").innerHTML = ""; window.__karten = null; }); await page.waitForTimeout(300);
    }
    aus.heap_weg = await heap(); await ctx.close(); return aus;
  };
  for (let r = 0; r <= RUNDEN; r++) for (const [n, z] of r % 2 ? [["neu", NEU], ["alt", ALT]] : [["alt", ALT], ["neu", NEU]]) { const x = await eine(z); if (r) M[n].push(x); fs.writeFileSync(AUS + ".stand", `Runde ${r}/${RUNDEN} ${n}`); }
  const gr = (z) => { const P = lade(z), B = P.f.map((f) => P.lies(f)); return { dateien: B.length, bytes: B.reduce((s, x) => s + x.length, 0), gzip: B.reduce((s, x) => s + zlib.gzipSync(x, { level: 9 }).length, 0), zeilen: B.reduce((s, x) => s + x.toString().split("\n").length, 0) }; };
  const T = { groesse: { alt: gr(ALT), neu: gr(NEU) }, runden: RUNDEN, drossel: DROSSEL, karten: Object.values(gruppen).flat().length, werte: {} };
  for (const k of Object.keys(M.alt[0])) { const x = median(M.alt.map((o) => o[k])), y = median(M.neu.map((o) => o[k])); T.werte[k] = { alt: +x.toFixed(1), neu: +y.toFixed(1), prozent: x ? +(((y - x) / x) * 100).toFixed(1) : 0, spanne_alt: [Math.min(...M.alt.map((o) => o[k])), Math.max(...M.alt.map((o) => o[k]))].map((v) => +v.toFixed(1)), spanne_neu: [Math.min(...M.neu.map((o) => o[k])), Math.max(...M.neu.map((o) => o[k]))].map((v) => +v.toFixed(1)) }; }
  fs.writeFileSync(AUS, JSON.stringify({ T, M }, null, 1)); console.log(JSON.stringify(T.groesse)); for (const [k, v] of Object.entries(T.werte)) console.log(k.padEnd(18), String(v.alt).padStart(10), String(v.neu).padStart(10), (v.prozent > 0 ? "+" : "") + v.prozent + " %", JSON.stringify(v.spanne_alt), JSON.stringify(v.spanne_neu));
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
