// Runde 5 (13.12.2026): Drosselung, Statistik-Nachladen, lange Graph-Zeiträume, Zeiträume in der Zukunft.
// node card_test3.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i ? " – " + i : ""}`); };
const ERWARTET = 10;
const unbehandelt = [];   // ein Fehler im asynchronen Laden darf den Testlauf nicht beenden, sondern zählt als Befund
process.on("unhandledRejection", (e) => unbehandelt.push(String((e && e.message) || e)));
process.on("uncaughtException", (e) => unbehandelt.push(String((e && e.message) || e)));
// mittags: Uhr des Fensters auf heute 14:00 stellen (läuft von dort normal weiter). Ohne das lagen die Testdaten
// „vor zwei Stunden“ zwischen 00:00 und 02:00 im Vortag – die Card zeigte für „heute“ zu Recht „–“ und die
// Prüfungen 4 und 5 schlugen nachts fehl (1.3.3).
function fenster(mittags) {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
  if (mittags) {
    const D = w.Date; const ziel = new D(); ziel.setHours(14, 0, 0, 0); const versatz = ziel.getTime() - D.now();
    w.Date = class Uhr extends D { constructor(...a) { if (a.length) super(...a); else super(D.now() + versatz); } static now() { return D.now() + versatz; } };
  }
  w.eval(src); return w;
}
async function karte(w, cfg, h) {
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig(cfg); el.hass = h; for (let i = 0; i < 8; i++) await tick(); return el;
}
const modRoot = (el) => { const m = el.shadowRoot.querySelector(".mod"); return m.shadowRoot || m; };
const text = (el, sel) => { const x = modRoot(el).querySelector(sel); return x ? x.textContent.replace(/\s+/g, " ").trim() : ""; };
const hassMit = (wert, extra = {}) => ({ states: { "sensor.a": { state: String(wert), attributes: { unit_of_measurement: "W", ...extra } } }, callWS: async () => ({}), connection: {} });

(async () => {
  const laeufe = [];
  // 1) Kacheln: zweites Update im 2-s-Fenster, danach Ruhe -> neuer Wert muss erscheinen
  laeufe.push((async () => {
    const w = fenster();
    const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.a", name: "A" }] }] }, hassMit(1));
    el.hass = hassMit(7); await warte(2600);
    ok("Kacheln: Update im Drosselfenster wird nachgeholt", /7/.test(text(el, ".tv")), `Anzeige „${text(el, ".tv")}“`);
  })());
  // 2) Matrix: dasselbe mit 1,5 s
  laeufe.push((async () => {
    const w = fenster();
    const cfg = { modules: [{ type: "matrix", columns: [{ name: "X" }], rows: [{ label: "r", cells: [{ entity: "sensor.a" }] }] }] };
    const el = await karte(w, cfg, hassMit(1));
    el.hass = hassMit(7); await warte(2100);
    ok("Matrix: Update im Drosselfenster wird nachgeholt", /7/.test(text(el, "td.v")), `Anzeige „${text(el, "td.v")}“`);
  })());
  // 3) Batterien: dasselbe mit 5 s
  laeufe.push((async () => {
    const w = fenster();
    const h = (v) => ({ states: { "sensor.b": { state: String(v), attributes: { device_class: "battery", friendly_name: "Fühler" } } }, callWS: async () => ({}), connection: {} });
    const el = await karte(w, { modules: [{ type: "batteries" }] }, h(80));
    el.hass = h(15); await warte(5600);
    ok("Batterien: Update im Drosselfenster wird nachgeholt", /15 %/.test(text(el, ".bs")), `Anzeige „${text(el, ".bs")}“`);
  })());
  // 4) Statistik-Kachel: Antwort kommt nach dem Zeichnen, danach kein HA-Update mehr
  laeufe.push((async () => {
    const w = fenster(true);
    const ws = async () => { await warte(300); const t = w.Date.now(); return { "sensor.z": [{ start: t - 7200e3, end: t - 3600e3, change: 4.5 }] }; };
    const h = { states: { "sensor.z": { state: "100", attributes: { unit_of_measurement: "kWh" } } }, callWS: ws, connection: {} };
    const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.z", name: "Z", range: "today" }] }] }, h);
    const vor = text(el, ".tv"); await warte(2500);
    ok("Statistik-Kachel: Wert erscheint ohne weiteres HA-Update", vor === "…" && /\d,\d+ kWh/.test(text(el, ".tv")), `vorher „${vor}“, nachher „${text(el, ".tv")}“`);
  })());
  // 5) Gauge (eingebaut, Stil ring) mit Statistik: „–“ darf nicht stehen bleiben
  laeufe.push((async () => {
    const w = fenster(true);
    const ws = async () => { await warte(300); const t = w.Date.now(); return { "sensor.z": [{ start: t - 7200e3, end: t - 3600e3, mean: 42, min: 40, max: 44 }] }; };
    const h = { states: { "sensor.z": { state: "10", attributes: { unit_of_measurement: "W" } } }, callWS: ws, connection: {} };
    const el = await karte(w, { modules: [{ type: "gauges", style: "ring", gauges: [{ entity: "sensor.z", name: "Z", range: "today", agg: "mean" }] }] }, h);
    await warte(2500);
    const t = modRoot(el).textContent.replace(/\s+/g, " ");
    ok("Statistik-Gauge: Wert erscheint ohne weiteres HA-Update", /42/.test(t), `Text „${t.trim().slice(0, 80)}“`);
  })());
  await Promise.all(laeufe);

  // 6) Graph: 5-min-Raster über ein ganzes Jahr, zwei Linien -> kein Abbruch
  {
    const w = fenster(); const fehler = unbehandelt; const vorher = fehler.length;
    const ws = async (m) => {
      if (m.type !== "recorder/statistics_during_period") return {};
      const out = {}, t0 = Date.parse(m.start_time), t1 = Date.parse(m.end_time);
      for (const id of m.statistic_ids) { const r = []; for (let t = t0; t < t1; t += 300e3) r.push({ start: t, end: t + 300e3, mean: (t / 3e5) % 97 }); out[id] = r; }
      return out;
    };
    const h = { states: { "sensor.a": { state: "1", attributes: {} }, "sensor.b": { state: "2", attributes: {} } }, callWS: ws, connection: {} };
    const t = Date.now();
    const el = await karte(w, { modules: [{ type: "graph", name: "G", range: "lastyear", period: "5minute", points_per_hour: 12, series: [{ entity: "sensor.a" }, { entity: "sensor.b" }] }] }, h);
    for (let i = 0; i < 40 && !modRoot(el).querySelector(".sv svg") && !/Fehler/.test(text(el, ".sv")); i++) await warte(100);
    const sv = text(el, ".sv"), dauer = Date.now() - t;
    ok("Graph: langer Zeitraum mit feinem Raster wird gezeichnet", !!modRoot(el).querySelector(".sv svg") && !/Fehler|RangeError|stack/i.test(sv) && fehler.length === vorher,
      `${dauer} ms, ${sv ? "„" + sv.slice(0, 70) + "“" : "SVG"}${fehler.length > vorher ? ", Fehler: " + fehler[vorher] : ""}`);
  }
  // 7) Zeitraum in der Zukunft: keine Abfrage mit Start nach Ende, sichtbarer Hinweis
  {
    const w = fenster(); const anfragen = [];
    const ws = async (m) => { anfragen.push(m); return {}; };
    const el = await karte(w, { modules: [{ type: "graph", name: "G", range: "y:2099", series: [{ entity: "sensor.a" }] }] }, { states: { "sensor.a": { state: "1", attributes: {} } }, callWS: ws, connection: {} });
    await warte(200);
    const falsch = anfragen.filter((m) => m.start_time && m.end_time && Date.parse(m.start_time) > Date.parse(m.end_time));
    ok("Zeitraum y:2099: keine Abfrage Start > Ende, Hinweis sichtbar", !falsch.length && /Zeitraum/.test(text(el, ".sv")),
      `${anfragen.length} Abfragen, ${falsch.length} mit Start > Ende, Anzeige „${text(el, ".sv").slice(0, 70)}“`);
  }
  // 8) Unbekannter Zeitraum: kein stiller Rückfall auf die letzten Stunden
  {
    const w = fenster(); const anfragen = [];
    const ws = async (m) => { anfragen.push(m); return {}; };
    const el = await karte(w, { modules: [{ type: "graph", name: "G", range: "quatsch", series: [{ entity: "sensor.a" }] }] }, { states: { "sensor.a": { state: "1", attributes: {} } }, callWS: ws, connection: {} });
    await warte(200);
    ok("Unbekannter Zeitraum: sichtbarer Konfigurationsfehler", /Zeitraum/.test(text(el, ".sv")) && !anfragen.length,
      `${anfragen.length} Abfragen, Anzeige „${text(el, ".sv").slice(0, 70)}“`);
  }
  // 9) Grenze genau: 10.000 h Stundenraster ergeben wegen der Ausrichtung 10.001 Raster -> gröberes Raster
  {
    const w = fenster(); const per = [];
    const ws = async (m) => { if (m.period) per.push(m.period); return {}; };
    await karte(w, { modules: [{ type: "graph", name: "G", hours: 10000, period: "hour", series: [{ entity: "sensor.a" }] }] }, { states: { "sensor.a": { state: "1", attributes: {} } }, callWS: ws, connection: {} });
    await warte(300);
    /* 1.1.7: Abfrage- und Zeichenraster sind getrennt – Raender werden feiner nachgefragt; das Zeichenraster ist die erste Abfrage */
    ok("Graph: 10.000 h im Stundenraster bleiben unter 10.000 Punkten", per.length && per[0] === "day", `Raster der Abfragen: ${per.join(", ") || "keine"}`);
  }
  // 10) Monatsraster ist auch begrenzt: last:10001mo -> sichtbarer Fehler statt 10.002 Punkte
  {
    const w = fenster(); const anfragen = [];
    const ws = async (m) => { anfragen.push(m); return {}; };
    const el = await karte(w, { modules: [{ type: "graph", name: "G", range: "last:10001mo", period: "month", series: [{ entity: "sensor.a" }] }] }, { states: { "sensor.a": { state: "1", attributes: {} } }, callWS: ws, connection: {} });
    await warte(500);
    ok("Graph: Monatsraster über 10.000 Monate abgelehnt", /zu lang/.test(text(el, ".sv")) && !anfragen.length, `${anfragen.length} Abfragen, Anzeige „${text(el, ".sv").slice(0, 70)}“`);
  }
  const fehl = ergebnisse.filter((b) => !b).length;
  console.log(`\n${ergebnisse.length - fehl}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  const code = fehl > 0 || ergebnisse.length !== ERWARTET ? 1 : 0;
  setTimeout(() => process.exit(code), 30);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
