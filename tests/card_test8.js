// 1.2.2 (16.12.2026): Nachprüfung 1.2.1 – HA-Zeitzone bei Heatmap/Kosten, großes Attribut-Protokoll,
// Legenden-Zustand je Entität, Tastaturbedienung.   TZ=Europe/Berlin node card_test8.js <bundle.js>
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i != null ? " – " + i : ""}`); };
const ERWARTET = 8;
function fenster(start) {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
  let jetzt = start; const D = w.Date;
  class Uhr extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } }
  w.Date = Uhr; w.eval(src); return w;
}
async function karte(w, cfg, h) {
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig(cfg); el.hass = h; for (let i = 0; i < 8; i++) await tick(); await warte(150); return el;
}
const modRoot = (el, i = 0) => { const m = el.shadowRoot.querySelectorAll(".mod")[i]; return m.shadowRoot || m; };
const txt = (x) => (x ? x.textContent.replace(/\s+/g, " ").trim() : "");
const klick = (w, x) => x.dispatchEvent(new w.MouseEvent("click", { bubbles: true, composed: true }));
(async () => {
  /* 1) HA-Zeitzone UTC+14, Browser Berlin: Zeilen beginnen um Mitternacht HA-Zeit */
  {
    const now = Date.UTC(2026, 11, 15, 11), w = fenster(now), tz = "Pacific/Kiritimati";
    const mitternacht = (y, m, d) => Date.UTC(y, m, d) - 14 * 3600e3;   // 00:00 in UTC+14
    const ws = async (q) => {
      if (q.period === "month") return { "sensor.z": [{ start: mitternacht(2026, 10, 1), end: mitternacht(2026, 11, 1), change: 30 }, { start: mitternacht(2026, 11, 1), end: mitternacht(2027, 0, 1), change: 5 }] };
      const rows = []; for (let d = 1; d <= 14; d++) rows.push({ start: mitternacht(2026, 11, d), end: mitternacht(2026, 11, d + 1), change: 1 });
      for (let d = 1; d <= 30; d++) rows.push({ start: mitternacht(2026, 10, d), end: mitternacht(2026, 10, d + 1), change: 2 });
      return { "sensor.z": rows };
    };
    const h = { states: { "sensor.z": { state: "1", attributes: { unit_of_measurement: "kWh" } } }, callWS: ws, connection: {}, config: { time_zone: tz } };
    const el = await karte(w, { modules: [{ type: "verbrauch-heatmap", entity: "sensor.z", jahre: 1 }] }, h), r = modRoot(el);
    const dez = r.querySelector('[data-k="2026-11"]'), nov = r.querySelector('[data-k="2026-10"]');
    ok("Heatmap: Dezember-Zeile (HA-Zeit) landet im Dezember", dez && /14,0 kWh/.test(dez.getAttribute("title") || "") && /60,0/.test((nov && nov.getAttribute("title")) || ""), `${dez && dez.getAttribute("title")} | ${nov && nov.getAttribute("title")}`);
    const el2 = await karte(w, { modules: [{ type: "kosten-ueberblick", entity: "sensor.z", monate: 2, vergleich: "vormonat" }] }, h);
    const z = [...modRoot(el2).querySelectorAll(".kr")].map(txt);
    ok("Kosten: Dezember 14 kWh, November 60 kWh (HA-Zeit)", /^Dez\.[^]*14,0 kWh/.test(z[0] || "") && /^Nov\.[^]*60,0 kWh/.test(z[1] || ""), z.join(" | "));
  }
  /* 2) sehr langes Attribut-Protokoll */
  {
    const now = Date.UTC(2026, 11, 16, 17), w = fenster(now);
    const n = 130000, vl = new Array(n);
    for (let i = 0; i < n; i++) vl[i] = { s: "1", lu: (now - 7 * 864e5 + i * 4600) / 1000, a: { wert: i % 977 } };
    const h = { states: { "sensor.g": { state: "1", attributes: { wert: 5 } } }, callWS: async () => ({ "sensor.g": vl }), connection: {} };
    const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.g", format: "attr", attribute: "wert", name: "Wert" }] }] }, h);
    klick(w, modRoot(el).querySelector(".tile")); await warte(300);
    const ap = el.shadowRoot.querySelector(".ap");
    ok("Attribut-Fenster: 130.000 Einträge zeichnen ohne Fehler", ap && !!ap.querySelector("svg path") && !/nicht abrufbar/.test(txt(ap)), ap ? txt(ap).slice(0, 90) : "kein Fenster");
  }
  /* 3) Legenden-Zustand nicht zwischen Graphen mit gleichem Titel/Namen, aber anderen Entitäten */
  {
    const now = Date.UTC(2026, 11, 16, 17), w = fenster(now);
    const h = { states: {}, callWS: async () => ({}), connection: {} };
    const g = (a, b) => ({ modules: [{ type: "graph", name: "Strom", hours: 24, series: [{ entity: a, name: "Import" }, { entity: b, name: "Export" }] }] });
    const el1 = await karte(w, g("sensor.a1", "sensor.b1"), h);
    klick(w, modRoot(el1).querySelectorAll(".lg [data-li]")[1]); await tick();
    const el2 = await karte(w, g("sensor.a2", "sensor.b2"), h);
    ok("Legende: anderer Graph (andere Entitäten) startet nicht ausgeblendet", !modRoot(el2).querySelectorAll(".lg [data-li]")[1].classList.contains("off"));
    const el3 = await karte(w, g("sensor.a1", "sensor.b1"), h);
    ok("Legende: derselbe Graph behält seinen Zustand", modRoot(el3).querySelectorAll(".lg [data-li]")[1].classList.contains("off"));
  }
  /* 4) Tastatur */
  {
    const now = Date.UTC(2026, 11, 16, 17), w = fenster(now);
    const h = { states: {}, callWS: async () => ({}), connection: {} };
    const el = await karte(w, { modules: [{ type: "graph", name: "Tasten", hours: 24, series: [{ entity: "sensor.x", name: "X" }, { entity: "sensor.y", name: "Y" }] }] }, h);
    const li = modRoot(el).querySelectorAll(".lg [data-li]")[1];
    ok("Legende fokussierbar (tabindex, role=button)", li.getAttribute("tabindex") === "0" && li.getAttribute("role") === "button");
    li.dispatchEvent(new w.KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true })); await tick();
    ok("Enter schaltet die Legende um", modRoot(el).querySelectorAll(".lg [data-li]")[1].classList.contains("off"));
    const hm = await karte(w, { modules: [{ type: "verbrauch-heatmap", entity: "sensor.z", jahre: 1 }] }, { states: { "sensor.z": { state: "1", attributes: {} } }, callWS: async () => ({ "sensor.z": [{ start: Date.UTC(2026, 10, 1, 0) - 3600e3, change: 3 }] }), connection: {} });
    const c = modRoot(hm).querySelector('[data-k="2026-10"]');
    c && c.dispatchEvent(new w.KeyboardEvent("keydown", { key: " ", bubbles: true, composed: true })); await tick();
    ok("Heatmap-Monat per Leertaste wählbar", c && c.getAttribute("tabindex") === "0" && /Nov 2026/.test(txt(modRoot(hm).querySelector(".tv"))), txt(modRoot(hm).querySelector(".tv")));
  }
  const n = ergebnisse.filter(Boolean).length;
  console.log(`\n${n}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(n === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
