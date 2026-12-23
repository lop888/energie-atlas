// 1.3.2 (17.12.2026): Kostenüberblick – laufender Monat gegen einen kürzeren Vergleichsmonat.
//   TZ=Europe/Berlin node card_test10.js <bundle.js>
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i != null ? " – " + i : ""}`); };
const ERWARTET = 5;
function fenster(start) {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
  const D = w.Date;
  class Uhr extends D { constructor(...a) { if (a.length) super(...a); else super(start); } static now() { return start; } }
  w.Date = Uhr; w.eval(src); return w;
}
async function karte(w, cfg, h) {
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig(cfg); el.hass = h; for (let i = 0; i < 8; i++) await tick(); await warte(150); return el;
}
const modRoot = (el, i = 0) => { const m = el.shadowRoot.querySelectorAll(".mod")[i]; return m.shadowRoot || m; };
const txt = (x) => (x ? x.textContent.replace(/\s+/g, " ").trim() : "");
/* jeden Tag genau `je` Einheiten, von `von` bis vor `bis` (lokale Mitternacht) */
const tage = (von, bis, je) => { const z = []; for (let d = new Date(von); d < bis; d.setDate(d.getDate() + 1)) { const e = new Date(d); e.setDate(e.getDate() + 1); z.push({ start: d.getTime(), end: e.getTime(), change: je }); } return z; };
const hass = (rows) => ({ states: { "sensor.z": { state: "1", attributes: { unit_of_measurement: "kWh" } } }, callWS: async () => ({ "sensor.z": rows }), connection: {}, config: { time_zone: "Europe/Berlin" } });
const erste = (el) => txt(modRoot(el).querySelector(".kr .kp"));
(async () => {
  /* 1) 31. März, Vergleich Vormonat: Februar hat 28 Tage. Gleicher Tagesverbrauch darf keine Veränderung zeigen
        (vorher: 30 Tage März gegen 28 Tage Februar = "↑ 7 %") */
  {
    const w = fenster(new Date(2026, 2, 31, 12).getTime());
    const el = await karte(w, { modules: [{ type: "kosten-ueberblick", entity: "sensor.z", monate: 2, vergleich: "vormonat" }] }, hass(tage(new Date(2026, 0, 1), new Date(2026, 2, 31), 1)));
    const t = erste(el);
    ok("Vormonat am 31.03.: gleicher Tagesverbrauch = 0 %", /±0 %/.test(t), t);
    ok("Vormonat am 31.03.: Hinweis nennt die verglichenen Tage", /Tag 1–28/.test(t), t);
  }
  /* 2) Echte Veränderung bleibt sichtbar: März doppelter Tagesverbrauch -> +100 % */
  {
    const w = fenster(new Date(2026, 2, 31, 12).getTime());
    const rows = [...tage(new Date(2026, 0, 1), new Date(2026, 2, 1), 1), ...tage(new Date(2026, 2, 1), new Date(2026, 2, 31), 2)];
    const el = await karte(w, { modules: [{ type: "kosten-ueberblick", entity: "sensor.z", monate: 2, vergleich: "vormonat" }] }, hass(rows));
    ok("Vormonat am 31.03.: doppelter Tagesverbrauch = ↑ 100 %", /↑ 100 %/.test(erste(el)), erste(el));
  }
  /* 3) Unverändert, wenn der Vergleichsmonat lang genug ist: 15. März gegen 1.–14. Februar, Hinweis "bis gestern" */
  {
    const w = fenster(new Date(2026, 2, 15, 12).getTime());
    const el = await karte(w, { modules: [{ type: "kosten-ueberblick", entity: "sensor.z", monate: 2, vergleich: "vormonat" }] }, hass(tage(new Date(2026, 0, 1), new Date(2026, 2, 15), 1)));
    ok("Vormonat am 15.03.: wie bisher bis gestern, 0 %", /±0 %/.test(erste(el)) && /bis gestern/.test(erste(el)), erste(el));
  }
  /* 4) Vorjahr im Schaltjahr: 29.02.2028 gegen Februar 2027 (28 Tage) – 28 volle Tage auf beiden Seiten */
  {
    const w = fenster(new Date(2028, 1, 29, 12).getTime());
    const el = await karte(w, { modules: [{ type: "kosten-ueberblick", entity: "sensor.z", monate: 1, vergleich: "vorjahr" }] }, hass(tage(new Date(2027, 0, 1), new Date(2028, 1, 29), 1)));
    ok("Vorjahr am 29.02. im Schaltjahr: 0 %", /±0 %/.test(erste(el)), erste(el));
  }
  const gut = ergebnisse.filter(Boolean).length;
  console.log(`\n${gut}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(gut === ergebnisse.length && ergebnisse.length === ERWARTET ? 0 : 1);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
