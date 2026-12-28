// v1.4.2: Befunde EA01–EA05 aus dem Prüfbericht zu 1.4.1 (27.12.2026) und ihre Randfälle.
//   EA01 Ø im Graphkopf nach der Zeit mit Daten · EA02 Speicherpark mit fehlender Kapazität · EA03 Laufstrich nach der Rückkehr ins Bild
//   EA04 ruhende Kacheln · EA05 Zeitraum genau an seiner Grenze
// Sollwerte sind von Hand bzw. unabhängig von der Card gerechnet. Bild und Animation im echten Browser: tests/browser/review.cjs.
//   TZ=Europe/Berlin node card_test17.js <energie-atlas.js>
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"), { JSDOM } = require("jsdom"), { recSim, leistung, zaehler, M5, H } = require("./rec_sim.js");
const src = fs.readFileSync(process.argv[2], "utf8"), warte = (ms) => new Promise((r) => setTimeout(r, ms)), L = (...a) => new Date(...a).getTime();
let n = 0, gut = 0; const ERW = 71;
const ok = (name, b, info = "") => { n++; if (b) gut++; else console.log("FEHL " + name, info); };
const nah = (a, b, e = 0.006) => a != null && Math.abs(a - b) < e;

function fenster(start) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true }), w = dom.window, D = w.Date; let jetzt = start;
  w.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } };
  w.uhr = (t) => { jetzt = t; }; w.jetzt = () => jetzt; w.ResizeObserver = class { observe() {} disconnect() {} };
  w.BEO = []; w.IntersectionObserver = class { constructor(f) { this.f = f; w.BEO.push(this); } observe() {} disconnect() { this.aus = true; } };
  /* offene Bild-Aufträge zählen: eine Zeichenschleife hält genau einen */
  w.offen = 0; w.hoch = 0; w.bilder = 0; const rAF = w.requestAnimationFrame.bind(w);
  w.requestAnimationFrame = (f) => { w.offen++; w.hoch = Math.max(w.hoch, w.offen); return rAF((t) => { w.offen--; w.bilder++; f(t); }); };
  w.eval(src); return w;
}
const zust = (o) => Object.fromEntries(Object.entries(o).map(([id, [s, u, sc]]) => [id, { entity_id: id, state: String(s), attributes: { unit_of_measurement: u, state_class: sc || "measurement" } }]));
const hass = (states, callWS) => ({ states, callWS: callWS || (async () => ({})), config: { time_zone: "Europe/Berlin" }, connection: {} });
/* zeichnet und wartet, bis kein Graph mehr lädt; ms = zusätzliche Wartezeit */
async function karte(w, modul, h, ms = 40, kopf = {}) {
  await w.customElements.whenDefined("energie-atlas"); const el = w.document.createElement("energie-atlas"); el.setConfig({ ...kopf, modules: [].concat(modul) }); el.hass = h; w.document.body.appendChild(el);
  for (let i = 0; i < 150 && el._mods.some((x) => x.t === "graph" && (x.m.loading || !(x.m.data || x.m.errMsg))); i++) await warte(20);
  await warte(ms); return el;
}
const wurzel = (el, i = 0) => { const m = el.shadowRoot.querySelectorAll(".mod")[i]; return m.shadowRoot || m; };
const text = (el, sel) => { const x = sel ? wurzel(el).querySelector(sel) : wurzel(el), lies = (k) => (k.nodeType === 3 ? k.nodeValue : k.nodeName === "STYLE" ? "" : [...k.childNodes].map(lies).join("")); return x ? lies(x).replace(/\s+/g, " ").trim() : ""; };
const zahl = (t) => { const m = /-?[\d.]+(,\d+)?/.exec(t || ""); return m ? Number(m[0].replace(/\./g, "").replace(",", ".")) : null; };
const W = "sensor.w", ohneHA = (rows) => async (m) => { if (m.type === "recorder/statistic_during_period") throw new Error("Unknown command."); return m.type === "recorder/statistics_during_period" ? { [W]: rows.filter((r) => r.end > Date.parse(m.start_time) && r.start < Date.parse(m.end_time)) } : {}; };
const graph = (range, period, mehr = {}, s = {}) => ({ type: "graph", range, period, decimals: 2, ...mehr, series: [{ entity: W, ...s }] });

(async () => {
  /* ---------------- EA01: Ø nach der Zeit mit Daten ---------------- */
  const monate = (j, f) => Array.from({ length: 12 }, (_, i) => ({ start: L(j, i, 1), end: L(j, i + 1, 1), mean: f(i) })), tageIn = (j, mo, f) => Array.from({ length: new Date(j, mo + 1, 0).getDate() }, (_, i) => ({ start: L(j, mo, i + 1), end: L(j, mo, i + 2), mean: f(i + 1) }));
  for (const [name, range, period, rows, soll] of [
    ["Jahr 2025: Februar zählt 28 von 365 Tagen", "y:2025", "month", monate(2025, (i) => (i === 1 ? 1200 : 0)), 1200 * 28 / 365],
    ["Schaltjahr 2024: Februar zählt 29 von 366 Tagen", "y:2024", "month", monate(2024, (i) => (i === 1 ? 1200 : 0)), 1200 * 29 / 366],
    ["März 2026: der Umstellungstag zählt 23 von 743 h", "m:2026-03", "day", tageIn(2026, 2, (d) => (d === 29 ? 3100 : 0)), 3100 * 23 / 743],
    ["Oktober 2026: der Umstellungstag zählt 25 von 745 h", "m:2026-10", "day", tageIn(2026, 9, (d) => (d === 25 ? 3100 : 0)), 3100 * 25 / 745],
    ["Monate ohne Zeile zählen nicht, echte Nullen schon", "y:2025", "month", monate(2025, (i) => (i === 1 ? 1200 : 0)).slice(0, 3), 1200 * 672 / 2159],
    ["Zeile ohne Wert (null) zählt nicht", "y:2025", "month", monate(2025, (i) => (i === 1 ? 1200 : i > 2 ? null : 0)), 1200 * 672 / 2159],   // Januar bis März 2025: 2.159 h
    ["halber Tag mit Daten zählt halb", "m:2026-03", "day", [{ start: L(2026, 2, 1), end: L(2026, 2, 1, 12), mean: 900 }, { start: L(2026, 2, 2), end: L(2026, 2, 3), mean: 300 }], (900 * 12 + 300 * 24) / 36],
  ]) {
    const w = fenster(L(2026, 11, 1, 12)), el = await karte(w, graph(range, period), hass(zust({ [W]: [12, "W"] }), ohneHA(rows))), t = text(el, ".gv");
    ok(`EA01 ${name}`, /^Ø/.test(t) && nah(zahl(t), soll), `„${t}“ soll ${soll.toFixed(2)}`); w.close();
  }
  { /* Faktor, Kappung (cap), Anteil darüber (over): je Punkt angewandt, danach nach Dauer gewichtet; Σ bleibt eine Summe. HA nennt hier den Mittelwert der
       ungekappten Werte – der gilt nur ohne cap und over */
    const mitHA = (r) => async (m) => (m.type === "recorder/statistic_during_period" ? { mean: 1200 * 28 / 365 } : ohneHA(r)(m));
    const rows = monate(2025, (i) => (i === 1 ? 1200 : 0)), sm = monate(2025, (i) => null).map((r, i) => ({ ...r, change: i + 1, sum: (i + 1) * (i + 2) / 2 }));
    for (const [name, s, r, soll, zeichen] of [["Faktor 0,001", { factor: 0.001 }, rows, 1.2 * 28 / 365, "Ø"], ["höchstens 600", { cap: 600 }, rows, 600 * 28 / 365, "Ø"], ["nur Anteil über 200", { over: 200 }, rows, 1000 * 28 / 365, "Ø"], ["Verbrauch bleibt Σ", { change: true }, sm, 78, "Σ"]]) {
      const w = fenster(L(2026, 11, 1, 12)), el = await karte(w, graph("y:2025", "month", {}, s), hass(zust({ [W]: [12, "W"] }), mitHA(r))), t = text(el, ".gv");
      ok(`EA01 ${name}`, t[0] === zeichen && nah(zahl(t), soll), `„${t}“ soll ${soll.toFixed(2)}`); w.close();
    }
  }
  { /* externe Quelle: Der Dienst nennt keine Dauer – jeder Wert zählt mit der Länge seines Abschnitts, fehlende nicht */
    const DS = { datenquelle: { dienst: "pyscript.x" } };
    for (const [name, range, period, data, soll] of [
      ["Monate", "y:2025", "month", Array.from({ length: 12 }, (_, i) => [L(2025, i, 1), i === 1 ? 1200 : 0]), 1200 * 28 / 365],
      ["nur Februar und März", "y:2025", "month", [[L(2025, 1, 1), 1200], [L(2025, 2, 1), 0]], 1200 * 672 / 1415],
      ["Tage mit Zeitumstellung", "m:2026-03", "day", Array.from({ length: 31 }, (_, i) => [L(2026, 2, i + 1), i === 28 ? 3100 : 0]), 3100 * 23 / 743]]) {
      const w = fenster(L(2026, 11, 1, 12)), el = await karte(w, graph(range, period, {}, { quelle: "extern" }), hass(zust({ [W]: [12, "W"] }), async (m) => (m.type === "call_service" ? { response: { data } } : {})), 0, DS), t = text(el, ".gv"); ok(`EA01 extern: ${name}`, /^Ø/.test(t) && nah(zahl(t), soll), `„${t}“ soll ${soll.toFixed(2)}`); w.close();
    }
  }
  { /* ohne Statistik, aus dem Verlauf: ab 18 Uhr 100 W, am nächsten Tag 0 W, 6 h Ausfall -> 100 W × 6 h / 24 h; je Tag gemittelt käme 50 W heraus */
    const w = fenster(L(2026, 11, 15, 12)), s = (t, v) => ({ s: String(v), lu: t / 1000 });
    const el = await karte(w, graph("lastweek", "day"), hass(zust({ [W]: [3, "W"] }), async (m) => (m.type === "history/history_during_period" ? { [W]: [s(L(2026, 11, 12, 18), 100), s(L(2026, 11, 13), 0), s(L(2026, 11, 13, 12), "unavailable"), s(L(2026, 11, 13, 18), 0)] } : {})));
    ok("EA01 Verlauf: nur die Zeit mit Werten zählt", nah(zahl(text(el, ".gv")), 100 * 6 / 24), text(el, ".gv")); w.close();
  }
  { /* dieselben Daten, jedes Raster, Graph und Gauge: Sensor gibt es ab 15.02. 09:00, 9 Tage Lücke, ein halber Tag, beide Umstellungen, Tagesgang */
    const jetzt = L(2027, 0, 10, 12), von = L(2026, 1, 15, 9), fehlt = (t) => (t >= L(2026, 5, 3) && t < L(2026, 5, 12)) || (t >= L(2026, 6, 20) && t < L(2026, 6, 20, 13));
    const slots = leistung(von, L(2026, 10, 5), (t) => { const d = new Date(t); return Math.max(0, 13 - Math.abs(d.getHours() - 13)) * (80 - 9 * Math.abs(d.getMonth() - 5)); }); for (const t of [...slots.keys()]) if (fehlt(t)) slots.delete(t);
    const std = new Map(); for (const [t, x] of slots) { const k = Math.floor(t / H); const a = std.get(k) || [0, 0]; a[0] += x.mean; a[1]++; std.set(k, a); }
    const soll = [...std.values()].reduce((s, [v, z]) => s + v / z, 0) / std.size, w = fenster(jetzt), rec = recSim({ slots, jetzt: () => w.jetzt() }), z = [], h = hass(zust({ [W]: [12, "W"] }), rec.callWS);
    for (const per of ["hour", "day", "month"]) { const el = await karte(w, graph("y:2026", per), h, 250); z.push(zahl(text(el, ".gv"))); el.remove(); }
    { const el = await karte(w, { type: "gauges", gauges: [{ entity: W, style: "value", range: "y:2026", agg: "mean", decimals: 2 }] }, h, 250); z.push(zahl(text(el, ".ngv"))); el.remove(); }
    ok("EA01 dieselben Daten im Stunden-, Tages-, Monatsraster und im Gauge: ein Ø", z.every((x) => nah(x, soll)), `${JSON.stringify(z)} soll ${soll.toFixed(2)}`);
    const mw = w.energieAtlas.util.mittelwert; ok("EA01 util.mittelwert liefert ihn auch eigenen Paketen", !!mw && nah(await mw(h, W, L(2026, 0, 1), L(2027, 0, 1)), soll));
    const E = rec.anfragen.filter((m) => m.type === "recorder/statistic_during_period"); ok("EA01 dafür genügt eine kleine Abfrage, die sich alle teilen", E.length === 1, E.length);
    rec.anfragen.length = 0; const el = await karte(w, graph("last:90d", "day"), h, 200); ok("EA01 läuft der Zeitraum noch (Live-Wert im Kopf), wird sie nicht gestellt", zahl(text(el, ".gv")) === 12 && !rec.anfragen.some((m) => m.type === "recorder/statistic_during_period"), text(el, ".gv")); w.close();
  }
  { /* Klick auf die Legende: Ø der zweiten Linie, ebenfalls nach Dauer */
    const w = fenster(L(2026, 11, 1, 12)), A = monate(2025, (i) => (i === 1 ? 1200 : 0)), B = monate(2025, (i) => (i === 0 ? 1200 : 0));
    const el = await karte(w, { type: "graph", range: "y:2025", period: "month", decimals: 2, series: [{ entity: W, name: "A" }, { entity: "sensor.b", name: "B" }] }, hass(zust({ [W]: [1, "W"], "sensor.b": [1, "W"] }), async (m) => { if (m.type === "recorder/statistic_during_period") throw new Error("x"); return { [W]: A, "sensor.b": B }; }));
    wurzel(el).querySelector('[data-li="0"]').click(); await warte(30); ok("EA01 erste Linie ausgeblendet: Ø der zweiten (Januar 31 von 365 Tagen)", nah(zahl(text(el, ".gv")), 1200 * 31 / 365), text(el, ".gv")); w.close();
  }

  /* ---------------- EA02: Speicherpark ---------------- */
  {
    const w = fenster(L(2026, 11, 14, 12)), S = { "sensor.a": [4, "kWh"], "sensor.b": [4, "kWh"], "sensor.pa": [500, "W"], "sensor.pb": [300, "W"], "sensor.ea": [-500, "W"], "sensor.eb": [-300, "W"], "sensor.kap": [5, "kWh"], "sensor.kap0": [0, "kWh"], "sensor.weg": ["unavailable", "kWh"], "sensor.wegw": ["unavailable", "W"], "sensor.voll": [6, "kWh"] };
    const park = async (a, b) => { const el = await karte(w, { type: "mst-fleet", units: [{ name: "Ada", energy: "sensor.a", ...a }, { name: "Bob", energy: "sensor.b", ...b }] }, hass(zust(S)), 220), t = text(el), q = wurzel(el), r = { t, unb: q.querySelector(".stack").classList.contains("unb"), seg: [...q.querySelectorAll(".stack > i")].map((x) => parseFloat(x.style.width)) }; el.remove(); return r; };
    const unbekannt = (r, wer) => /8,00 von – kWh/.test(r.t) && /– % Gesamt-SoC/.test(r.t) && r.t.includes(`Kapazität fehlt: ${wer}`) && r.unb && r.seg.every((x) => x === 0) && !/\d % Gesamt-SoC|voll in/.test(r.t);
    const K = { capacity_kwh: 5 };
    { const r = await park(K, K); ok("EA02 alles bekannt: 8 von 10 kWh, 80 %, Balken 40 + 40 %, kein Hinweis", /8,00 von 10,0 kWh/.test(r.t) && /80 % Gesamt-SoC/.test(r.t) && !/fehlt|ohne/.test(r.t) && !r.unb && r.seg.join() === "40,40", JSON.stringify(r)); }
    { const r = await park({ ...K, power: "sensor.pa" }, { power: "sensor.pb" }); ok("EA02 Kapazität nicht eingetragen: Summe 8 kWh, Gesamt „–“, Hinweis nennt den Speicher, keine Ladeprognose", unbekannt(r, "Bob") && /4,00 \/ – kWh/.test(r.t), r.t); }
    { const r = await park({}, {}); ok("EA02 Kapazität fehlt bei allen: „–“ statt 0,00", unbekannt(r, "Ada, Bob"), r.t); }
    { const r = await park(K, { capacity: "sensor.weg", power: "sensor.pa" }); ok("EA02 Kapazitätssensor nicht erreichbar", unbekannt(r, "Bob"), r.t); }
    { const r = await park(K, { capacity_kwh: 0 }); ok("EA02 Kapazität 0 eingetragen", unbekannt(r, "Bob"), r.t); }
    { const r = await park(K, { capacity: "sensor.kap0" }); ok("EA02 Kapazitätssensor meldet 0", unbekannt(r, "Bob"), r.t); }
    { const r = await park(K, { capacity: "sensor.kap" }); ok("EA02 fest eingetragen und Sensor gemischt", /8,00 von 10,0 kWh/.test(r.t) && /80 % Gesamt-SoC/.test(r.t), r.t); }
    { const r = await park({ capacity_kwh: "5" }, { capacity_kwh: "5" }); ok("EA02 Zahl als Text im YAML: 10 kWh, nicht 55", /8,00 von 10,0 kWh/.test(r.t) && /80 % Gesamt-SoC/.test(r.t), r.t); }
    { const r = await park(K, { ...K, energy: "sensor.weg" }); ok("EA02 Energie fehlt bei einem: Text, Balken und SoC aus demselben Speicher (4 von 5 kWh, 80 %)", /4,00 von 5,00 kWh/.test(r.t) && /80 % Gesamt-SoC/.test(r.t) && /ohne 1 Einheit/.test(r.t) && r.seg.join() === "80,0", JSON.stringify(r)); }
    { const r = await park({ ...K, energy: "sensor.weg" }, { ...K, energy: "sensor.weg" }); ok("EA02 keine Energie bekannt: „– von 10,0 kWh“, SoC „–“", /– von 10,0 kWh/.test(r.t) && /– % Gesamt-SoC/.test(r.t) && r.unb, r.t); }
    { const r = await park({ ...K, energy: "sensor.voll" }, { ...K, energy: "sensor.voll" }); ok("EA02 echte Messwerte über 100 % werden nicht gekappt (120 %)", /12,0 von 10,0 kWh/.test(r.t) && /120 % Gesamt-SoC/.test(r.t), r.t); }
    { const r = await park({ ...K, power: "sensor.pa" }, { ...K, power: "sensor.pb" }); ok("EA02 Laden: 2 kWh fehlen bei 800 W = 2:30 h", /voll in ≈ 2:30 h/.test(r.t), r.t); }
    { const r = await park({ ...K, power: "sensor.ea" }, { ...K, power: "sensor.eb" }); ok("EA02 Entladen: 8 kWh bei 800 W = 10:00 h", /reicht bei 800 W noch ≈ 10:00 h/.test(r.t), r.t); }
    { const r = await park({ ...K, power: "sensor.ea" }, { ...K, power: "sensor.wegw" }); ok("EA02 Leistung nur von einem bekannt: Restzeit aus seinem Inhalt (4 kWh bei 500 W = 8:00 h)", /reicht bei 500 W noch ≈ 8:00 h/.test(r.t) && /ohne 1/.test(r.t), r.t); }
    { const r = await park({ ...K, power: "sensor.ea" }, { ...K, energy: "sensor.weg", power: "sensor.eb" }); ok("EA02 Energie eines entladenden Speichers unbekannt: keine Restzeit", !/reicht/.test(r.t) && /entlädt/.test(r.t), r.t); }
    { const r = await park({ power: "sensor.ea" }, { power: "sensor.eb" }); ok("EA02 Restzeit beim Entladen braucht keine Kapazität", /reicht bei 800 W noch ≈ 10:00 h/.test(r.t), r.t); }
    w.close();
  }

  /* ---------------- EA03: Laufstrich ---------------- */
  {
    const w = fenster(L(2026, 11, 14, 12)), m = { type: "energie-wr", inverters: [], trend: false, trend_pct: false, meters: [{ name: "Z", entity: "sensor.z", power: "sensor.p", flow_dir: "beide" }] }, S = (p) => hass(zust({ "sensor.z": [100, "kWh", "total_increasing"], "sensor.p": [p, "W"] }));
    const el = await karte(w, m, S(1500), 260), x = el._mods[0], io = w.BEO[w.BEO.length - 1], sicht = (b) => io.f([{ target: x.el, isIntersecting: b }]), ort = () => wurzel(el).querySelector(".fl b").style.transform;
    ok("EA03 läuft mit genau einer Schleife", w.offen === 1 && w.hoch === 1 && /translateX/.test(ort()), `${w.offen}/${w.hoch}`);
    sicht(false); await warte(60); const a = ort(); w.bilder = 0; await warte(120); ok("EA03 außerhalb: steht, kein Bild-Auftrag offen", w.offen === 0 && w.bilder === 0 && ort() === a, `${w.offen}/${w.bilder}`);
    sicht(true); await warte(120); ok("EA03 zurück im Bild: läuft ohne neuen Messwert weiter, eine Schleife", ort() !== a && w.offen === 1 && w.hoch === 1, `${w.offen}/${w.hoch}`);
    for (let i = 0; i < 12; i++) { sicht(false); if (i % 3) await warte(5 * i); sicht(true); } sicht(true); el.hass = S(1501); await warte(150); ok("EA03 zwölfmal hin und her: weiter genau eine Schleife", w.offen === 1 && w.hoch === 1, `${w.offen}/${w.hoch}`);
    sicht(false); await warte(60); w.uhr(w.jetzt() + 4000); el.hass = S(0); await warte(60); sicht(true); await warte(60); w.bilder = 0; await warte(120); ok("EA03 ohne Leistung: keine Schleife", w.offen === 0 && w.bilder === 0, `${w.offen}/${w.bilder}`);
    w.uhr(w.jetzt() + 4000); el.hass = S(-900); await warte(120); ok("EA03 Leistung wieder da: läuft", w.offen === 1);
    sicht(false); await warte(60); el.remove(); sicht(true); await warte(60); ok("EA03 Card entfernt: späte Meldung des Browsers startet nichts mehr", w.offen === 0 && io.aus, w.offen);
    w.document.body.appendChild(el); await warte(260); ok("EA03 wieder eingesetzt: läuft mit einer Schleife", w.offen === 1, w.offen); w.close();
  }

  /* ---------------- EA04: Module ohne eigenen Schattenbaum ruhen auch ---------------- */
  {
    const w = fenster(L(2026, 11, 14, 12)), T = { type: "tiles", tiles: [{ entity: "binary_sensor.x", color: "onoff", format: "onoff" }] }, st = zust({ "binary_sensor.x": ["off", ""] });
    const el = await karte(w, [T, T], hass(st)), [a, b] = el.shadowRoot.querySelectorAll(".tile.blink"), io = w.BEO[w.BEO.length - 1];
    const ruht = (x) => [...el.shadowRoot.querySelector("style").sheet.cssRules].some((r) => r.selectorText && r.style.getPropertyValue("animation-play-state") === "paused" && r.style.getPropertyPriority("animation-play-state") === "important" && x.matches(r.selectorText.replace(/::(before|after)/g, "")));
    io.f([{ target: el._mods[0].el, isIntersecting: false }]); ok("EA04 Kachel außerhalb ruht, die sichtbare nicht", a && b && ruht(a) && !ruht(b)); io.f([{ target: el._mods[0].el, isIntersecting: true }]); ok("EA04 zurück im Bild blinkt sie wieder", !ruht(a)); w.close();
  }

  /* ---------------- EA05: genau an der Grenze ---------------- */
  {
    const w = fenster(0); await w.customElements.whenDefined("energie-atlas"); const R = w.energieAtlas.resolveRange, bei = (t, s) => { w.uhr(t); return R(s); };
    /* [Zeitraum, Ende (exklusiv)]: 1 ms vorher läuft er noch, genau am Ende und danach nicht mehr */
    for (const [s, ende] of [["d:2026-12-31", L(2027, 0, 1)], ["m:2026-12", L(2027, 0, 1)], ["y:2026", L(2027, 0, 1)], ["m:2026-03", L(2026, 3, 1)], ["d:2026-03-29", L(2026, 2, 30)], ["d:2026-10-25", L(2026, 9, 26)], ["m:2028-02", L(2028, 2, 1)]]) {
      const x = [-1, 0, 1].map((d) => bei(ende + d, s)); ok(`EA05 ${s} endet genau um Mitternacht`, x.map((r) => r.live).join() === "true,false,false" && x[1].t1 === ende && x[2].t1 === ende, JSON.stringify(x));
    }
    /* wandernde Zeiträume: um 00:00:00,000 ist der vorige schon der abgeschlossene */
    for (const [s, t, von] of [["yesterday", L(2027, 0, 1), L(2026, 11, 31)], ["lastweek", L(2026, 11, 28), L(2026, 11, 21)], ["lastmonth", L(2027, 0, 1), L(2026, 11, 1)], ["lastyear", L(2027, 0, 1), L(2026, 0, 1)], ["yesterday", L(2026, 2, 30), L(2026, 2, 29)]]) {
      const x = bei(t, s); ok(`EA05 ${s} um 00:00:00,000 ist abgeschlossen`, x.live === false && x.t0 === von && x.t1 === t, JSON.stringify(x));
    }
    for (const s of ["today", "week", "month", "year", "last:24h", "last:7d", "last:3mo"]) { const x = [L(2027, 0, 1), L(2026, 11, 28), L(2026, 11, 14, 12)].map((t) => [bei(t, s), t]); ok(`EA05 ${s} bleibt immer live`, x.every(([r, t]) => r.live === true && r.t1 === t && r.t0 <= t), JSON.stringify(x)); }
    ok("EA05 Zeiträume in der Zukunft bleiben ungültig", bei(L(2026, 11, 31, 23, 59, 59), "y:2027") === null && bei(L(2027, 0, 1), "y:2027").live === true); w.close();
  }
  { /* Graph „gestern“, geöffnet genau um Mitternacht */
    const mn = L(2027, 0, 1), w = fenster(mn), rec = recSim({ slots: leistung(L(2026, 11, 30), L(2027, 0, 2), () => 5), jetzt: () => w.jetzt() }), h = (v) => hass(zust({ [W]: [v, "W"] }), rec.callWS);
    const el = await karte(w, graph("yesterday", "hour"), h(999), 150); ok("EA05 Graph „gestern“ um 00:00:00,000: Ø statt Live-Wert", text(el, ".gv") === "Ø5,00W", text(el, ".gv"));
    w.uhr(mn + 1000); el.hass = h(998); await warte(60); ok("EA05 … und eine Sekunde später auch", text(el, ".gv") === "Ø5,00W", text(el, ".gv")); w.close();
  }
  { /* fester Tag läuft auf der Anzeige zu Ende: Kopf wechselt sofort, 1 min später kommt der endgültige Wert (die letzten 5 min schreibt HA erst nach Mitternacht) */
    const mn = L(2026, 11, 15), w = fenster(mn - 20e3), slots = leistung(L(2026, 11, 14), L(2026, 11, 15, 1), (t) => (t === mn - M5 ? 288 : 0)), rec = recSim({ slots, jetzt: () => w.jetzt() - 15e3 }), h = (v) => hass(zust({ [W]: [v, "W"] }), rec.callWS);
    const el = await karte(w, graph("d:2026-12-14", "hour"), h(999), 150), t0 = text(el, ".gv"); w.uhr(mn); el.hass = h(777); await warte(60); const t1 = text(el, ".gv");
    w.uhr(mn + 30e3); el.hass = h(776); await warte(60); const t2 = text(el, ".gv"); w.uhr(mn + 61e3); el.hass = h(775); await warte(120); const t3 = text(el, ".gv");
    ok("EA05 fester Tag geht zu Ende: Live-Wert, ab Mitternacht Ø, nach 1 min mit den letzten Minuten", t0 === "999,00W" && t1 === "Ø0,00W" && t2 === "Ø0,00W" && t3 === "Ø1,00W", [t0, t1, t2, t3].join(" | ")); w.close();
  }
  { /* Kachel und Gauge „gestern“, offen über Mitternacht: die letzten 5 Minuten fehlten bis 1 Uhr */
    const mn = L(2026, 11, 15), w = fenster(mn - 30e3), slots = zaehler(L(2026, 11, 12), L(2026, 11, 16), (t) => (t === mn - M5 ? 3 : t < mn - 864e5 ? 0 : 0.01)), rec = recSim({ slots, jetzt: () => w.jetzt() - 15e3 }), h = () => hass(zust({ [W]: [1, "kWh", "total_increasing"] }), rec.callWS);
    const el = await karte(w, { type: "tiles", tiles: [{ entity: W, range: "yesterday" }] }, h(), 150), lies = async (t) => { w.uhr(t); el.hass = h(); await warte(200); w.uhr(t + 2100); el.hass = h(); await warte(120); return zahl(text(el, ".tv")); };
    const a = await lies(mn + 2000), b = await lies(mn + 62e3); ok("EA05 Kachel „gestern“: 1 min nach Mitternacht vollständig (5,87 kWh), nicht erst nach einer Stunde", nah(a, 2.87) && nah(b, 5.87), `${a} -> ${b}`);
    rec.anfragen.length = 0; for (let i = 1; i <= 20; i++) { w.uhr(mn + 70e3 + i * 60e3); el.hass = h(); await warte(5); } await warte(60); ok("EA05 … danach 20 min lang keine weitere Abfrage", rec.anfragen.length === 0, rec.anfragen.length); w.close();
  }
  console.log(`${gut}/${n} bestanden (erwartet ${ERW} Prüfungen)`); process.exit(gut === ERW && n === ERW ? 0 : 2);
})().catch((e) => { console.error("Testabbruch:", e && (e.stack || `${e.name}: ${e.message}`)); process.exit(2); });
