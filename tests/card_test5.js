// 1.1.6 (14.12.2026): Prüfrunde 7 (GPT 6.2 Astra, 6 Luna) – Graph-Abfragegrenzen, Matrix-Einheitenwechsel,
// "gestern" nach Mitternacht, Datenstand-Hinweis nicht anhäufen, Ampel ohne geerbte Schlüssel.
// TZ=Europe/Berlin node card_test5.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i ? " – " + i : ""}`); };
const ERWARTET = 8;
// Fenster mit eigener Uhr (w.uhr(t) stellt sie)
function fenster(start) {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
  if (start != null) {
    let jetzt = start; const D = w.Date;
    class Uhr extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } }
    w.Date = Uhr; w.uhr = (t) => { jetzt = t; };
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

(async () => {
  // 1) Graph: einzelner Tag im Monatsraster fragt nur diesen Tag ab (vorher ab Monatsanfang -> 30 kWh statt 1 kWh)
  {
    const w = fenster(new Date(2026, 6, 10, 12).getTime()); const fr = [];
    const ws = async (m) => { if (m.type === "recorder/statistics_during_period") fr.push(m); return {}; };
    await karte(w, { modules: [{ type: "graph", name: "G", range: "d:2026-06-15", period: "month", series: [{ entity: "sensor.z", change: true }] }] },
      { states: { "sensor.z": { state: "1", attributes: {} } }, callWS: ws, connection: {} });
    await warte(200);
    const a = fr[0] || {}, soll0 = new Date(2026, 5, 15).toISOString(), soll1 = new Date(2026, 5, 16).toISOString();
    ok("Graph: 15. Juni im Monatsraster fragt genau den 15. Juni ab", a.start_time === soll0 && a.end_time === soll1, `${a.start_time} – ${a.end_time}`);
  }
  // 2) Graph: letzte 24 h im Tagesraster fragt nicht über 24 h ab (vorher über 43 h)
  {
    const t = new Date(2026, 11, 14, 19, 30).getTime(); const w = fenster(t); const fr = [];
    const ws = async (m) => { if (m.type === "recorder/statistics_during_period") fr.push(m); return {}; };
    await karte(w, { modules: [{ type: "graph", name: "G", range: "last:24h", period: "day", series: [{ entity: "sensor.z", change: true }] }] },
      { states: { "sensor.z": { state: "1", attributes: {} } }, callWS: ws, connection: {} });
    await warte(200);
    const a = fr[0] || {}, h = (Date.parse(a.end_time) - Date.parse(a.start_time)) / 3600e3;
    ok("Graph: letzte 24 h im Tagesraster = 24 h Abfrage", h >= 23.99 && h <= 24.2, `${h.toFixed(2)} h`);
  }
  // 3) Graph "gestern": nach Mitternacht neuer Zeitraum (vorher blieb der alte Tag stehen)
  {
    const w = fenster(new Date(2026, 10, 13, 23, 58).getTime()); const fr = [];
    const ws = async (m) => { if (m.type === "recorder/statistics_during_period") fr.push(m); return {}; };
    const h = () => ({ states: { "sensor.z": { state: "1", attributes: {} } }, callWS: ws, connection: {} });
    const el = await karte(w, { modules: [{ type: "graph", name: "G", range: "yesterday", series: [{ entity: "sensor.z", change: true }] }] }, h());
    await warte(100);
    w.uhr(new Date(2026, 10, 14, 0, 6).getTime()); el.hass = h(); await warte(100);
    const letzte = fr[fr.length - 1] || {};
    ok("Graph „gestern“ nach Mitternacht: 13. November", letzte.start_time === new Date(2026, 10, 13).toISOString(), `${fr.length} Abfragen, zuletzt ab ${letzte.start_time}`);
  }
  // 4) Kachel mit Zeitraum "gestern" (Statistik-Cache): nach Mitternacht neu laden
  {
    const w = fenster(new Date(2026, 10, 13, 23, 58).getTime()); const fr = [];
    const ws = async (m) => { if (m.type === "recorder/statistics_during_period") fr.push(m.start_time); return {}; };
    const h = () => ({ states: { "sensor.y": { state: "5", attributes: { unit_of_measurement: "kWh" } } }, callWS: ws, connection: {} });
    const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.y", name: "Y", range: "yesterday" }] }] }, h());
    await warte(100);
    w.uhr(new Date(2026, 10, 14, 0, 6).getTime()); el.hass = h(); await warte(2300); el.hass = h(); await warte(200);
    ok("Kachel „gestern“ nach Mitternacht: neuer Tag abgefragt", fr.includes(new Date(2026, 10, 13).toISOString()), `Abfragen ab: ${fr.join(", ")}`);
  }
  // 5+6) Matrix: 2 Wh -> 2.000 Wh -> 3.000 Wh muss 2 Wh, 2 kWh, 3 kWh zeigen (vorher blieb "2 Wh" stehen)
  {
    const w = fenster();
    const h = (v) => ({ states: { "sensor.e": { state: String(v), attributes: { unit_of_measurement: "Wh" } } }, callWS: async () => ({}), connection: {} });
    const cfg = { modules: [{ type: "matrix", columns: [{ name: "X" }], rows: [{ label: "r", cells: [{ entity: "sensor.e", unit: "auto", decimals: 0 }] }] }] };
    const el = await karte(w, cfg, h(2));
    const a = text(el, "td.v");
    el.hass = h(2000); await warte(1700);
    const b = text(el, "td.v");
    el.hass = h(3000); await warte(1700);
    const c = text(el, "td.v");
    ok("Matrix: 2 Wh -> 2.000 Wh zeigt kWh", /^2\s*Wh$/.test(a) && /^2\s*kWh$/.test(b), `„${a}“ -> „${b}“`);
    ok("Matrix: 3.000 Wh zeigt 3 kWh", /^3\s*kWh$/.test(c), `„${c}“`);
  }
  // 7) Zähler-Kennzahlen: Datenstand-Hinweis bleibt einer, auch nach vielen Darstellungen (vorher 2 -> 22)
  {
    const start = new Date(2026, 11, 14, 12).getTime(); const w = fenster(start);
    const rows = []; for (let d = 500; d >= 5; d--) { const t0 = start - d * 864e5; rows.push({ start: t0, end: t0 + 864e5, sum: (500 - d) * 0.3, state: 100 + (500 - d) * 0.3 }); }
    const ws = async (m) => (m.type === "recorder/statistics_during_period" ? { "sensor.wasser": rows } : {});
    const h = () => ({ states: { "sensor.wasser": { state: String(100 + 495 * 0.3), attributes: { unit_of_measurement: "m³" } } }, callWS: ws, connection: {} });
    const el = await karte(w, { modules: [{ type: "zaehler-kpi", medium: "wasser", entity: "sensor.wasser" }] }, h());
    await warte(200);
    for (let i = 1; i <= 20; i++) { w.uhr(start + i * 11e3); el.hass = h(); await tick(); }
    const n = modRoot(el).querySelectorAll(".ea-stale").length;
    ok("Zähler: Datenstand-Hinweis nach 20 Darstellungen genau einmal", n === 1, `${n} Hinweise`);
  }
  // 8) Ampel: geerbte Schlüssel ("constructor", "toString") sind kein gültiger Zustand
  {
    const w = fenster(); const r = [];
    for (const z of ["constructor", "toString", "__proto__"]) {
      const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.t", name: "T", format: "ampel", color: "state3" }] }] },
        { states: { "sensor.t": { state: z, attributes: {} } }, callWS: async () => ({}), connection: {} });
      const ic = modRoot(el).querySelector("ha-icon"); r.push([z, text(el, ".tv"), ic ? ic.getAttribute("style") : ""]);
    }
    ok("Ampel: geerbte Schlüssel bleiben Text in Grau", r.every(([z, t, f]) => t === z && /#9e9e9e/.test(f)), JSON.stringify(r));
  }
  const n = ergebnisse.filter(Boolean).length;
  console.log(`\n${n}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(n === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1);
})();
