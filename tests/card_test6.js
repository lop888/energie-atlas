// 1.1.7 (15.12.2026): Nachprüfung 14.12. (Astra/Luna) – gemeinsame Zeitraumauswertung für Graph, Kachel, Matrix, Gauge,
// Statistik-Cache bei rollenden Fenstern, Neuzeichnen nach dem Abruf, live -> abgeschlossen, Zeitmittel, Alterswarnung.
// Recorder-Verhalten aus rec_sim.js (Kalenderausrichtung day/month, Zeilenbeginn als Kriterium).
// TZ=Europe/Berlin node card_test6.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"); const { JSDOM } = require("jsdom");
const { recSim, zaehler, leistung, M5, H } = require("./rec_sim.js");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i ? " – " + i : ""}`); };
const ERWARTET = 17;
function fenster(start) {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
  let jetzt = start; const D = w.Date;
  class Uhr extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } }
  w.Date = Uhr; w.uhr = (t) => { jetzt = t; }; w.jetzt = () => jetzt;
  w.eval(src); return w;
}
async function karte(w, cfg, h) {
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig(cfg); el.hass = h; for (let i = 0; i < 8; i++) await tick(); return el;
}
const modRoot = (el) => { const m = el.shadowRoot.querySelector(".mod"); return m.shadowRoot || m; };
const text = (el, sel) => { const x = modRoot(el).querySelector(sel); return x ? x.textContent.replace(/\s+/g, " ").trim() : ""; };
const zahl = (t) => { const m = /-?[\d.]+(,\d+)?/.exec(t || ""); return m ? Number(m[0].replace(/\./g, "").replace(",", ".")) : NaN; };
const L = (...a) => new Date(...a).getTime();
const hass = (rec, id, state, unit, extra) => ({ states: { [id]: { state: String(state), attributes: { unit_of_measurement: unit } } }, callWS: extra || rec.callWS, connection: {} });
const graph = (range, period, entity, change, more) => ({ modules: [{ type: "graph", name: "G", range, period, series: [{ entity, change }], ...(more || {}) }] });

(async () => {
  // 1) 15. Juni im Monatsraster: 24 kWh, nicht der ganze Juni (720)
  {
    const now = L(2026, 6, 10, 12), w = fenster(now);
    const rec = recSim({ slots: zaehler(L(2026, 5, 1), L(2026, 6, 2), () => 1 / 12), jetzt: () => w.jetzt() });
    const el = await karte(w, graph("d:2026-06-15", "month", "sensor.z", true), hass(rec, "sensor.z", 0, "kWh"));
    await warte(300);
    ok("Graph: 15. Juni im Monatsraster = 24 kWh", zahl(text(el, ".gv")) === 24, `„${text(el, ".gv")}“`);
  }
  // 2) letzte 24 h im Tagesraster um 19:30, Stunden bis 19:00 fertig, 5 min bis 19:30: 24 kWh (vorher 43)
  {
    const now = L(2026, 11, 14, 19, 30), w = fenster(now);
    const rec = recSim({ slots: zaehler(L(2026, 11, 12), now, () => 1 / 12), jetzt: () => w.jetzt() });
    const el = await karte(w, graph("last:24h", "day", "sensor.z", true), hass(rec, "sensor.z", 0, "kWh"));
    await warte(300);
    ok("Graph: letzte 24 h im Tagesraster = 24 kWh", zahl(text(el, ".gv")) === 24, `„${text(el, ".gv")}“`);
  }
  // 3+4) 8-kWh-Spitze in 5 min an der 19:30-Grenze: außen 0, innen 8 – im Tages- und im Stundenraster
  for (const [min, soll] of [[25, 0], [30, 8]]) {
    const now = L(2026, 11, 14, 19, 30), spitze = L(2026, 11, 13, 19, min), r = [];
    for (const per of ["day", "hour"]) {
      const w = fenster(now);
      const rec = recSim({ slots: zaehler(L(2026, 11, 12, 23), now, (t) => (t === spitze ? 8 : 0)), jetzt: () => w.jetzt() });
      const el = await karte(w, graph("last:24h", per, "sensor.z", true), hass(rec, "sensor.z", 0, "kWh"));
      await warte(300); r.push(zahl(text(el, ".gv")));
    }
    ok(`Graph: Spitze ${min === 25 ? "außerhalb" : "innerhalb"} (19:${min}) = ${soll} kWh in Tag/Stunde`, r.every((x) => x === soll), JSON.stringify(r));
  }
  // 5) Kachel Juni: Verbrauch erst am 1. Juli darf den Juni nicht ändern (vorher 2.400 kWh)
  {
    const now = L(2026, 6, 10, 12), w = fenster(now);
    const rec = recSim({ slots: zaehler(L(2026, 4, 31), L(2026, 6, 3), (t) => (t >= L(2026, 6, 1) && t < L(2026, 6, 2) ? 100 / 12 : 0)), jetzt: () => w.jetzt() });
    const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.z", name: "Juni", range: "m:2026-06" }] }] }, hass(rec, "sensor.z", 0, "kWh"));
    await warte(300); w.uhr(now + 3000); el.hass = hass(rec, "sensor.z", 0, "kWh"); await warte(300);   /* Kacheln zeichnen hoechstens alle 2 s */
    ok("Kachel Juni: Messung am 1. Juli ändert nichts (0 kWh)", zahl(text(el, ".tv")) === 0, `„${text(el, ".tv")}“`);
  }
  // 6) Gauge Juni-Maximum: Spitze am 1. Juli zählt nicht
  {
    const now = L(2026, 6, 10, 12), w = fenster(now);
    const rec = recSim({ slots: leistung(L(2026, 5, 1), L(2026, 6, 3), (t) => (t >= L(2026, 6, 1) && t < L(2026, 6, 2) ? 5000 : 100)), jetzt: () => w.jetzt() });
    const el = await karte(w, { modules: [{ type: "gauges", gauges: [{ entity: "sensor.p", style: "value", range: "m:2026-06", agg: "max", max: 6000 }] }] }, hass(rec, "sensor.p", 100, "W"));
    await warte(1500);
    ok("Gauge Juni-Maximum ohne 1. Juli (100 W)", zahl(text(el, ".ngv")) === 100, `„${text(el, ".ngv")}“`);
  }
  // 7) laufender Monat um 12:30: 8 kWh aus 12:20–12:25 sind schon in "dieser Monat" (vorher 0 bis zur Stundenverdichtung)
  {
    const now = L(2026, 11, 14, 12, 30), w = fenster(now);
    const rec = recSim({ slots: zaehler(L(2026, 10, 30), now, (t) => (t === L(2026, 11, 14, 12, 20) ? 8 : 0)), jetzt: () => w.jetzt() });
    const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.z", name: "M", range: "month" }, { entity: "sensor.z", name: "H", range: "today" }] }] }, hass(rec, "sensor.z", 0, "kWh"));
    await warte(300); w.uhr(now + 3000); el.hass = hass(rec, "sensor.z", 0, "kWh"); await warte(300);
    const t = [...modRoot(el).querySelectorAll(".tv")].map((x) => zahl(x.textContent));
    ok("Kachel: dieser Monat = heute = 8 kWh um 12:30", t[0] === 8 && t[1] === 8, JSON.stringify(t));
  }
  // 8) Ø über eine Woche mit 23-h-Sonntag (Sommerzeit 29.03.2026): 137,7 W (vorher 142,9 – jeder Tag gleich gewichtet)
  {
    const now = L(2026, 3, 1, 12), w = fenster(now);
    const rec = recSim({ slots: leistung(L(2026, 2, 16), L(2026, 3, 1), (t) => (t >= L(2026, 2, 29) && t < L(2026, 2, 30) ? 1000 : 0)), jetzt: () => w.jetzt() });
    const el = await karte(w, { modules: [{ type: "gauges", gauges: [{ entity: "sensor.p", style: "value", range: "m:2026-03", agg: "mean", decimals: 2, max: 2000 }] }] }, hass(rec, "sensor.p", 0, "W"));
    await warte(1500);
    // März 2026: 31 Tage, davon ein 23-h-Tag -> 743 h; 23 h mit 1.000 W -> 30,96 W; nur 16.–31. März hat Daten: 383 h -> 60,05 W
    const soll = (23 * 1000) / (16 * 24 - 1);
    ok("Gauge Ø nach Dauer gewichtet (Sommerzeit-Tag 23 h)", Math.abs(zahl(text(el, ".ngv")) - soll) < 0.01, `„${text(el, ".ngv")}“ soll ${soll.toFixed(2)}`);
  }
  // 9) Statistik-Cache rollend: Start + 20 HA-Updates in 20 s -> keine weiteren Abrufe (1.1.6: 21)
  for (const fehler of [false, true]) {
    const now = L(2026, 11, 14, 19, 30), w = fenster(now);
    const rec = recSim({ slots: leistung(L(2026, 11, 13), now, () => 50), jetzt: () => w.jetzt() });
    let n = 0; const ws = async (m) => { n++; if (fehler) throw new Error("abgewiesen"); return rec.callWS(m); };
    const cfg = { modules: [{ type: "gauges", gauges: [{ entity: "sensor.p", style: "value", range: "last:24h", agg: "mean" }] }] };
    const el = await karte(w, cfg, hass(rec, "sensor.p", 50, "W", ws));
    await warte(300); const n0 = n;
    for (let i = 1; i <= 20; i++) { w.uhr(now + i * 1000); el.hass = hass(rec, "sensor.p", 50 + i, "W", ws); await tick(); }
    await warte(300);
    ok(`Statistik-Cache „letzte 24 h“${fehler ? " bei Abruffehler" : ""}: 20 Updates ohne neue Abrufe`, n0 > 0 && n === n0, `${n0} -> ${n}`);
  }
  // 10) Neuzeichnen nach dem Abruf ohne weiteres HA-Update: 10 -> 20
  {
    const now = L(2026, 11, 14, 12), w = fenster(now); let wert = 10;
    const slots = leistung(L(2026, 11, 13), L(2026, 11, 15), () => wert), rec = recSim({ slots, jetzt: () => w.jetzt() });
    const el = await karte(w, { modules: [{ type: "gauges", gauges: [{ entity: "sensor.p", style: "value", range: "today", agg: "mean", max: 100 }] }] }, hass(rec, "sensor.p", 10, "W"));
    await warte(400); const a = text(el, ".ngv");
    wert = 20; for (const v of slots.values()) v.mean = v.min = v.max = 20; w.uhr(now + 6 * 60e3); el.hass = hass(rec, "sensor.p", 10, "W"); await warte(600);
    ok("Gauge zeichnet nach neuem Abruf ohne weiteres HA-Update neu", zahl(a) === 10 && zahl(text(el, ".ngv")) === 20, `„${a}“ -> „${text(el, ".ngv")}“`);
  }
  // 11) "gestern" um 00:00:30: Ø der Daten, nicht der aktuelle Wert 999 W
  {
    const now = L(2026, 11, 15, 0, 0, 30), w = fenster(now);
    const rec = recSim({ slots: leistung(L(2026, 11, 13), L(2026, 11, 15), () => 5), jetzt: () => w.jetzt() });
    const el = await karte(w, graph("yesterday", "hour", "sensor.p", false), hass(rec, "sensor.p", 999, "W"));
    await warte(400);
    ok("Graph „gestern“ um 00:00:30 zeigt Ø 5 W statt 999 W", /Ø/.test(text(el, ".gv")) && zahl(text(el, ".gv")) === 5, `„${text(el, ".gv")}“`);
  }
  // 12) fester Tag, der beim letzten Abruf noch lief: nach Mitternacht einmal bis zum echten Ende laden
  {
    const now = L(2026, 11, 14, 23, 58), w = fenster(now);
    const rec = recSim({ slots: leistung(L(2026, 11, 13), L(2026, 11, 15, 1), () => 5), jetzt: () => w.jetzt() });
    const el = await karte(w, graph("d:2026-12-14", "hour", "sensor.p", false), hass(rec, "sensor.p", 5, "W"));
    await warte(300); const vor = rec.anfragen.length;
    w.uhr(L(2026, 11, 15, 0, 1, 10)); el.hass = hass(rec, "sensor.p", 5, "W"); await warte(300);   // v1.4.0: 1 min nach dem Ende, dann stehen die letzten 5 Minuten in der Statistik
    const neu = rec.anfragen.slice(vor);
    ok("Fester Tag nach Mitternacht: Abschlussabfrage bis 00:00", neu.some((m) => Date.parse(m.end_time) >= L(2026, 11, 15)), `${neu.length} neue Abfragen`);
  }
  // 13) History-Ersatzpfad: 23:59 h 0 W + 1 min 1.440 W = Ø 1 W (vorher 720 W)
  {
    const now = L(2026, 11, 15, 12), w = fenster(now);
    const ws = async (m) => {
      if (m.type === "history/history_during_period") return { "sensor.p": [{ s: "0", lu: L(2026, 11, 14) / 1000 }, { s: "1440", lu: L(2026, 11, 14, 23, 59) / 1000 }] };
      return {};
    };
    const el = await karte(w, graph("yesterday", "day", "sensor.p", false), { states: { "sensor.p": { state: "3", attributes: { unit_of_measurement: "W" } } }, callWS: ws, connection: {} });
    await warte(400);
    ok("History-Pfad: Zeitmittel 1 W statt Mittel der Meldungen", Math.abs(zahl(text(el, ".gv")) - 1) < 0.05, `„${text(el, ".gv")}“`);
  }
  // 14) Live-Graph beim ersten Statistikfehler: gültiger Live-Wert 42 W bleibt sichtbar
  {
    const w = fenster(L(2026, 11, 14, 12));
    const el = await karte(w, { modules: [{ type: "graph", name: "G", series: [{ entity: "sensor.p" }] }] },
      { states: { "sensor.p": { state: "42", attributes: { unit_of_measurement: "W" } } }, callWS: async () => { throw new Error("x"); }, connection: {} });
    await warte(300);
    ok("Live-Graph: Fehler verdeckt den gültigen Live-Wert nicht", zahl(text(el, ".gv")) === 42, `„${text(el, ".gv")}“`);
  }
  // 15) Zähler: Alterswarnung bleibt, wenn nur der Live-Zählerstand steigt
  {
    const start = L(2026, 11, 14, 12), w = fenster(start);
    const rows = []; for (let d = 500; d >= 4; d--) { const t0 = start - d * 864e5; rows.push({ start: t0, end: t0 + 864e5, sum: (500 - d) * 0.3, state: 100 + (500 - d) * 0.3 }); }
    const ws = async (m) => (m.type === "recorder/statistics_during_period" ? { "sensor.wasser": rows } : {});
    const st = 100 + 496 * 0.3;
    const h = (v) => ({ states: { "sensor.wasser": { state: String(v), attributes: { unit_of_measurement: "m³" } } }, callWS: ws, connection: {} });
    const el = await karte(w, { modules: [{ type: "zaehler-kpi", medium: "wasser", entity: "sensor.wasser" }] }, h(st));
    await warte(200); const a = modRoot(el).querySelectorAll(".ea-stale").length;
    w.uhr(start + 20e3); el.hass = h(st + 1); await warte(200);
    const b = modRoot(el).querySelectorAll(".ea-stale").length;
    ok("Zähler: Datenstand-Warnung bleibt bei steigendem Live-Stand", a === 1 && b === 1, `${a} -> ${b}`);
  }
  // 16) v1.1.8: fehlende Stunde mitten im Zeitraum -> sichtbarer Hinweis (vorher still der nächsten Stunde zugeschlagen)
  {
    const now = L(2026, 11, 14, 19, 30), w = fenster(now);
    const slots = zaehler(L(2026, 11, 12), now, () => 1 / 12);
    for (let t = L(2026, 11, 14, 10); t < L(2026, 11, 14, 11); t += M5) slots.delete(t);
    const rec = recSim({ slots, jetzt: () => w.jetzt() });
    const el = await karte(w, graph("last:24h", "hour", "sensor.z", true), hass(rec, "sensor.z", 0, "kWh"));
    await warte(300);
    const qh = modRoot(el).querySelector(".qh"), tip = qh ? qh.innerHTML : "";
    ok("Graph: Lücke mitten im Zeitraum wird angezeigt", /Lücke im Zeitraum/.test(tip), tip.slice(0, 120));
  }
  const n = ergebnisse.filter(Boolean).length;
  console.log(`\n${n}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(n === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1);
})();
