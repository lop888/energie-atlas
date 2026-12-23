// Reproduktion der drei gemeldeten Punkte. node card_test2.js <bundle.js>
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i ? " – " + i : ""}`); };
const ERWARTET = 3;   // so viele Prüfungen muss der Lauf erreichen
function fenster() {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} }; w.eval(src); return w;
}
async function karte(w, cfg, h) {
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig(cfg); el.hass = h; for (let i = 0; i < 8; i++) await tick(); return el;
}
const modRoot = (el) => { const m = el.shadowRoot.querySelector(".mod"); return m.shadowRoot || m; };
(async () => {
  // 1) change:true, keine Statistik, History 100 -> 103 kWh
  {
    const w = fenster(); const now = Date.now();
    const st = { "sensor.zaehler": { state: "103", attributes: { unit_of_measurement: "kWh" } } };
    const ws = async (m) => m.type === "recorder/statistics_during_period" ? {} :
      { "sensor.zaehler": [{ s: "100", lu: (now - 20 * 3600e3) / 1000 }, { s: "103", lu: (now - 2 * 3600e3) / 1000 }] };
    const el = await karte(w, { modules: [{ type: "graph", name: "G", hours: 24, period: "hour", series: [{ entity: "sensor.zaehler", change: true }] }] },
      { states: st, callWS: ws, connection: {} });
    const gv = modRoot(el).querySelector(".gv").textContent.replace(/\s+/g, " ").trim();
    const n = parseFloat(gv.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", "."));
    ok("change ohne Statistik: kein erfundener Verbrauch", !(n > 3.0001), `Anzeige „${gv}“`);
  }
  // 2) erst Σ 3, dann leere Antwort -> Σ darf nicht stehen bleiben
  {
    const w = fenster(); let jetzt = Date.now(); w.Date.now = () => jetzt; let leer = false;
    const st = { "sensor.zaehler": { state: "103", attributes: { unit_of_measurement: "kWh" } } };
    const ws = async (m) => {
      if (m.type !== "recorder/statistics_during_period") return {};
      return leer ? {} : { "sensor.zaehler": [{ start: jetzt - 3 * 3600e3, end: jetzt - 2 * 3600e3, change: 1 }, { start: jetzt - 2 * 3600e3, end: jetzt - 3600e3, change: 2 }] };
    };
    const el = await karte(w, { modules: [{ type: "graph", name: "G", hours: 24, period: "hour", series: [{ entity: "sensor.zaehler", change: true }] }] },
      { states: st, callWS: ws, connection: {} });
    const vor = modRoot(el).querySelector(".gv").textContent.replace(/\s+/g, " ").trim();
    leer = true; jetzt += 6 * 60e3; el.hass = { states: st, callWS: ws, connection: {} }; for (let i = 0; i < 8; i++) await tick();
    const r = modRoot(el), nach = r.querySelector(".gv").textContent.replace(/\s+/g, " ").trim(), sv = r.querySelector(".sv").textContent;
    ok("leere Antwort: Σ nicht stehen lassen", !/3,0/.test(nach) || !/keine Daten/.test(sv), `vorher „${vor}“, nachher „${nach}“ / „${sv.trim()}“`);
  }
  // 3) Zaehler-Jahr: Fehler nach Zaehleraenderung -> nach 60 s neuer Versuch ohne weitere Aenderung
  {
    const w = fenster(); let jetzt = Date.now(); w.Date.now = () => jetzt; let kaputt = false, aufrufe = 0;
    const tag = 864e5, rows = []; for (let i = 1200; i >= 1; i--) rows.push({ start: jetzt - i * tag, end: jetzt - (i - 1) * tag, sum: 5000 - i, state: 5000 - i });
    const ws = async () => { aufrufe++; if (kaputt) throw new Error("weg"); return { "sensor.gas": rows }; };
    let st = { "sensor.gas": { state: "4999", attributes: { unit_of_measurement: "m³" } } };
    const typ = "zaehler-kpi";
    const el = await karte(w, { modules: [{ type: typ, entity: "sensor.gas", medium: "gas" }] }, { states: st, callWS: ws, connection: {} });
    const a0 = aufrufe;
    kaputt = true; st = { "sensor.gas": { state: "5000", attributes: { unit_of_measurement: "m³" } } };
    el.hass = { states: st, callWS: ws, connection: {} }; for (let i = 0; i < 6; i++) await tick();
    const a1 = aufrufe; kaputt = false; jetzt += 61e3;
    el.hass = { states: st, callWS: ws, connection: {} }; for (let i = 0; i < 6; i++) await tick();
    ok("Zähler-Jahr: Neuversuch nach Fehlerpause", aufrufe > a1, `Abrufe: Start ${a0}, nach Fehler ${a1}, nach 61 s ${aufrufe}`);
  }
  const fehl = ergebnisse.filter((b) => !b).length;
  console.log(`\n${ergebnisse.length - fehl}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  const code = fehl > 0 || ergebnisse.length !== ERWARTET ? 1 : 0;
  setTimeout(() => process.exit(code), 30);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
