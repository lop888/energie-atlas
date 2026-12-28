// v1.5.0: gleiche Kennzahl = gleicher Wert. Dieselben Zählerstände bzw. Speicherwerte gehen durch alle Module, die sie zeigen; jedes muss auf den
//   unabhängig gerechneten Sollwert kommen: Monat, Jahr, Quartal und gestern (mit Zeitumstellung und Schaltjahr), gespeicherte Energie und Restzeit.
//   Dazu die neuen Bausteine des Kerns (Einheiten, Zählerstand zwischen Ablesungen, Zeit, runde Achse, Speicher) und die Anmeldung eigener Module.
//   TZ=Europe/Berlin node card_test18.js <energie-atlas.js>
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"), { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8"), warte = (ms) => new Promise((r) => setTimeout(r, ms)), L = (...a) => new Date(...a).getTime(), H = 3600e3, M5 = 300e3, DBG = !!process.env.DBG;
let n = 0, gut = 0; const ERW = 105;
const ok = (name, b, info = "") => { n++; if (b) gut++; else console.log("FEHL " + name, info); };
const nah = (a, b, e) => a != null && Math.abs(a - b) <= e;
const JETZT = L(2026, 11, 23, 15, 47);

/* Recorder: Stundenwerte je Zähler, daraus Tage und Monate in Ortszeit; Nachbildung von recorder/statistics_during_period */
function recorder(Z, ab) {
  const D = {};
  for (const [id, { f, basis = 5000 }] of Object.entries(Z)) {
    const std = []; let s = basis; for (let t = ab; t + H <= JETZT; t += H) { const c = f(t); s += c; std.push({ start: t, end: t + H, change: c, sum: s, state: s }); }
    const fuenf = []; let q = std[0].sum - std[0].change; for (const r of std) { if (r.start < JETZT - 10 * 864e5) { q = r.sum; continue; } for (let i = 0; i < 12; i++) { q += r.change / 12; fuenf.push({ start: r.start + i * M5, end: r.start + (i + 1) * M5, change: r.change / 12, sum: q, state: q }); } }
    const gruppe = (k0, k1) => { const G = new Map(); for (const r of std) { const k = k0(r.start); if (!G.has(k)) G.set(k, { start: k, end: k1(k), change: 0 }); const g = G.get(k); g.change += r.change; g.sum = g.state = r.sum; } return [...G.values()]; };
    const T = (t) => { const d = new Date(t); return L(d.getFullYear(), d.getMonth(), d.getDate()); }, M = (t) => { const d = new Date(t); return L(d.getFullYear(), d.getMonth(), 1); };
    D[id] = { "5minute": fuenf, hour: std, day: gruppe(T, (k) => { const d = new Date(k); return L(d.getFullYear(), d.getMonth(), d.getDate() + 1); }), month: gruppe(M, (k) => { const d = new Date(k); return L(d.getFullYear(), d.getMonth() + 1, 1); }) };
  }
  return async (m) => {
    if (m.type !== "recorder/statistics_during_period") return {};
    let s = Date.parse(m.start_time), e = Date.parse(m.end_time); const d = new Date(s), g = new Date(e);
    if (m.period === "day") { s = L(d.getFullYear(), d.getMonth(), d.getDate()); e = L(g.getFullYear(), g.getMonth(), g.getDate() + 1); } else if (m.period === "month") { s = L(d.getFullYear(), d.getMonth(), 1); e = L(g.getFullYear(), g.getMonth() + 1, 1); }
    return Object.fromEntries(m.statistic_ids.filter((id) => D[id]).map((id) => [id, D[id][m.period].filter((r) => r.start >= s && r.start < e).map((r) => ({ ...r }))]));
  };
}
function fenster() {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true }), w = dom.window, D = w.Date; let jetzt = JETZT;
  w.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } }; w.weiter = (ms) => { jetzt += ms; };
  w.ResizeObserver = class { observe() {} disconnect() {} }; w.fehler = []; w.addEventListener("error", (e) => w.fehler.push(String(e.message))); w.eval(src); return w;
}
const lies = (k) => (k.nodeType === 3 ? k.nodeValue : k.nodeName === "STYLE" ? "" : [...k.childNodes].map(lies).join(" "));
const zahl = (t) => { const m = /-?[\d.]+(,\d+)?/.exec(t || ""); return m ? Number(m[0].replace(/\./g, "").replace(",", ".")) : null; };
async function karte(w, modul, h) {
  await w.customElements.whenDefined("energie-atlas"); await warte(5); const el = w.document.createElement("energie-atlas"); el.setConfig({ modules: [].concat(modul) }); el.hass = h; w.document.body.appendChild(el);
  for (let i = 0; i < 5; i++) { await warte(30); w.weiter(3e3); el.hass = { ...h }; } await warte(40); return el;
}
const wurzel = (el, i = 0) => { const m = el.shadowRoot.querySelectorAll(".mod")[i]; return m.shadowRoot || m; };
const titel = (el, re) => { for (const t of wurzel(el).querySelectorAll("title, [title]")) { const s = t.nodeName.toLowerCase() === "title" ? t.textContent : t.getAttribute("title"), m = re.exec(s); if (m) return zahl(m[1]); } return null; };
const text = (el, re) => { const m = re.exec(lies(wurzel(el)).replace(/\s+/g, " ")); return m ? zahl(m[1]) : null; };

(async () => {
  const MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
  /* Verbrauch je Stunde: Tagesgang, Jahresgang, Wochenende – glatt genug zum Rechnen, ungleich genug, dass Verwechslungen auffallen */
  const fE = (t) => { const d = new Date(t), h = d.getHours(), m = d.getMonth(); return 0.2 + 0.15 * Math.sin((h / 24) * 2 * Math.PI) + 0.1 * Math.cos((m / 12) * 2 * Math.PI) + (d.getDay() % 6 ? 0 : 0.12) + 0.01 * (d.getFullYear() - 2023); };
  const fG = (t) => 0.05 + fE(t) / 3, fP = (t) => { const h = new Date(t).getHours(); return h > 6 && h < 19 ? 0.9 * Math.sin(((h - 6) / 13) * Math.PI) : 0; };
  const soll = (f, a, b) => { let s = 0; for (let t = a; t < Math.min(b, Math.floor(JETZT / H) * H); t += H) s += f(t); return s; };
  const AB = L(2022, 0, 1), ws = recorder({ "sensor.bezug": { f: fE }, "sensor.pv": { f: fP, basis: 100 }, "sensor.gas": { f: fG, basis: 900 } }, AB);
  const stand = (f, basis) => basis + soll(f, AB, JETZT);
  const z = (state, unit, mehr = {}) => ({ state: String(state), attributes: { unit_of_measurement: unit, ...mehr } });
  const states = { "sensor.bezug": z(stand(fE, 5000), "kWh", { state_class: "total_increasing", device_class: "energy" }), "sensor.pv": z(stand(fP, 100), "kWh", { state_class: "total_increasing", device_class: "energy" }), "sensor.gas": z(stand(fG, 900), "m³", { state_class: "total_increasing", device_class: "gas" }),
    "input_datetime.start": z("2026-02-01", ""), "input_number.preis": z("30", "ct"), "input_number.grund": z("120", "€"), "input_number.verg": z("8", "ct"),
    "sensor.soc": z("60", "%"), "sensor.kap": z("10", "kWh"), "sensor.ladung": z("2000", "W"), "sensor.ladung_kw": z("2", "kW"), "sensor.gespeichert": z("6", "kWh") };
  for (const [id, s] of Object.entries(states)) s.entity_id = id;
  const h = { states, callWS: ws, config: { time_zone: "Europe/Berlin" }, connection: {}, user: { is_admin: true }, language: "de" };
  const w = fenster();

  const tag = (y, m) => `m:${y}-${String(m + 1).padStart(2, "0")}`, feld = (el, sel) => zahl(lies(wurzel(el).querySelector(sel) || { nodeType: 3, nodeValue: "" }));
  const kachel = (id, range) => karte(w, { type: "tiles", tiles: [{ name: "x", entity: id, range, decimals: 2 }] }, h).then((el) => feld(el, ".tv"));
  const graph = (id, range) => karte(w, { type: "graph", range, decimals: 2, series: [{ entity: id, change: true }] }, h).then((el) => feld(el, ".gv"));
  const tabelle = (id, range) => karte(w, { type: "matrix", columns: [{ name: "a", range, decimals: 2 }], rows: [{ label: "z", cells: [{ entity: id }] }] }, h).then((el) => feld(el, "td.v"));
  const pruefe = (wo, S, W, genau) => { if (DBG) console.log(wo, S.toFixed(3), JSON.stringify(W)); for (const [q, v] of Object.entries(W)) { const [wert, e] = Array.isArray(v) ? v : [v, genau]; ok(`${wo}: ${q}`, nah(wert, S, e), `${wert} soll ${S.toFixed(2)}`); } };
  const E = "sensor.bezug", G = "sensor.gas", PV = "sensor.pv";

  /* ---------------- Monat ---------------- */
  const helfer = { b_start: "input_datetime.start", b_ap: "input_number.preis", b_gp: "input_number.grund", p_v: "input_number.verg" };
  const heat = await karte(w, { type: "verbrauch-heatmap", entity: E, jahre: 4, decimals: 2 }, h), kosten = await karte(w, { type: "kosten-ueberblick", entity: E, monate: 14, decimals: 2 }, h);
  const eMon = await karte(w, { type: "energie-monate", bezug: E, einspeisung: PV, months: 14 }, h), sMon = await karte(w, { type: "strom-jahr-monate", bezug: E, einspeisung: PV }, h), vMon = await karte(w, { type: "vertrag-monate", bezug: E, einspeisung: PV, helfer }, h);
  if (DBG) console.log(lies(wurzel(vMon)).replace(/\s+/g, " ").slice(0, 300));
  for (const [y, m, was] of [[2026, 9, "Umstellung im Herbst, 745 h"], [2026, 2, "Umstellung im Frühjahr, 743 h"], [2026, 1, "Februar"], [2026, 11, "laufender Monat"], [2025, 11, "Dezember im Vorjahr"], [2024, 1, "Februar im Schaltjahr"]]) {
    const S = soll(fE, L(y, m, 1), L(y, m + 1, 1)), k = `${MON[m]} ${y}`, j2 = String(y).slice(2);
    /* e = Rundung der Anzeige; Vertrag zeigt ganze kWh */
    pruefe(`Monat ${k} (${was})`, S, { Heatmap: titel(heat, new RegExp(`${k}[^:]*: ([\\d.,]+)`)), "Strom Jahr": [titel(sMon, new RegExp(`${k}[^:]*: ([\\d.,]+)`)), 0.051], Kachel: await kachel(E, tag(y, m)), Tabelle: await tabelle(E, tag(y, m)), "Graph Σ": await graph(E, tag(y, m)),
      ...(y > 2024 ? { Kostenüberblick: text(kosten, new RegExp(`(?:Kostenüberblick|kWh) ${MON[m]}\\. ${j2} .*?([\\d.]+,\\d\\d) kWh`)), "12 Monate": [titel(eMon, new RegExp(`${k} Bezug: ([\\d.,]+)`)), 0.051] } : {}),
      ...(y === 2026 ? { Vertrag: [text(vMon, new RegExp(`${MON[m]} ${j2}(?: bis heute)? ([\\d.]+)`)), 0.51] } : {}) }, 0.0061);
  }
  /* ---------------- Jahr ---------------- */
  const sJahr = await karte(w, { type: "strom-jahr-jahre", bezug: E, einspeisung: PV }, h), sKpi = await karte(w, { type: "strom-jahr-kpi", bezug: E, einspeisung: PV }, h), heatPV = await karte(w, { type: "verbrauch-heatmap", entity: PV, jahre: 4, decimals: 2 }, h);
  if (DBG) console.log(lies(wurzel(sKpi)).replace(/\s+/g, " ").slice(0, 700), "\n", lies(wurzel(sJahr)).replace(/\s+/g, " ").slice(0, 300));
  const summeHeat = (el, y) => MON.reduce((a, mn) => a + (titel(el, new RegExp(`${mn} ${y}[^:]*: ([\\d.,]+)`)) || 0), 0);
  for (const y of [2025, 2026]) {
    const S = soll(fE, L(y, 0, 1), L(y + 1, 0, 1));
    pruefe(`Jahr ${y}`, S, { "Heatmap (Monate)": [summeHeat(heat, y), 0.07], "Strom Jahr: Tabelle": [text(sJahr, new RegExp(`${y}(?: bis heute)? ([\\d.]+)`)), 0.51], Kachel: await kachel(E, `y:${y}`), "Graph Σ": await graph(E, `y:${y}`), ...(y === 2026 ? { "Strom Jahr: seit 1. Januar": [text(sKpi, /Seit 1\. Januar 2026.*?Bezug ([\d.]+)/), 0.51] } : {}) }, 0.0061);
  }
  pruefe("Einspeisung 2025", soll(fP, L(2025, 0, 1), L(2026, 0, 1)), { "Heatmap (Monate)": [summeHeat(heatPV, 2025), 0.07], Kachel: await kachel(PV, "y:2025") }, 0.0061);
  /* ---------------- Quartal (Gas) ---------------- */
  const zQ = await karte(w, { type: "zaehler-quartale", medium: "gas", entity: G, jahre: 1 }, h), zK = await karte(w, { type: "zaehler-kpi", medium: "gas", entity: G }, h), heatG = await karte(w, { type: "verbrauch-heatmap", entity: G, jahre: 3, decimals: 3 }, h);
  if (DBG) console.log(lies(wurzel(zQ)).replace(/\s+/g, " ").slice(0, 600), "\n", lies(wurzel(zK)).replace(/\s+/g, " ").slice(0, 400));
  const jahrG = soll(fG, L(2025, 0, 1), L(2026, 0, 1)), qZeile = (q) => { const m = new RegExp(`Q${q} .*?([\\d.,]+)`).exec(lies(wurzel(zQ)).replace(/\s+/g, " ")); return m ? zahl(m[1]) : null; };
  for (const q of [1, 2, 3, 4]) pruefe(`Quartal ${q}/2025 (Gas)`, soll(fG, L(2025, q * 3 - 3, 1), L(2025, q * 3, 1)), { Zähler: [qZeile(q), 0.051], "Heatmap (Monate)": [MON.slice(q * 3 - 3, q * 3).reduce((a, mn) => a + (titel(heatG, new RegExp(`${mn} 2025[^:]*: ([\\d.,]+)`)) || 0), 0), 0.01] });
  pruefe("Jahr 2025 (Gas)", jahrG, { "Zähler: Vergleich der Hochrechnung": [text(zK, /vs\. 2025 \(([\d.,]+)\)/), 0.51], Kachel: await kachel(G, "y:2025") }, 0.0061);
  pruefe("Gas seit 1. Januar", soll(fG, L(2026, 0, 1), JETZT), { "Zähler: Kennzahlen": [text(zK, /Seit 1\. Januar 2026 ?([\d.,]+)/), 0.051], Kachel: await kachel(G, "year") }, 0.0061);
  /* ---------------- Gestern ---------------- */
  const g0 = L(2026, 11, 22), g1 = L(2026, 11, 23), aq = await karte(w, { type: "aq-week", filter_e: E, tage: 7, heizer: {} }, h), sig = await karte(w, { type: "sig-history", days: 7, series: [{ name: "PV", total: E, today: E }] }, h);
  pruefe("Gestern", soll(fE, g0, g1), { Kachel: await kachel(E, "yesterday"), Tabelle: await tabelle(E, "yesterday"), "Graph Σ": await graph(E, "yesterday"), "Energie je Tag": [titel(aq, /22\.12\.2026[^:]*\s*Filter: ([\d.,]+)/), 0.0051], "Letzte Tage": [titel(sig, /Di 22\.12\. PV: ([\d.,]+)/), 0.051] }, 0.0061);

  /* ---------------- Speicher: gespeicherte Energie und Restzeit aus denselben Sensoren ---------------- */
  for (const lad of ["sensor.ladung", "sensor.ladung_kw"]) {
    const bat = await karte(w, { type: "sig-battery", soc: "sensor.soc", power: lad, capacity: "sensor.kap" }, h), ven = await karte(w, { type: "mst-venus", soc: "sensor.soc", power: lad, capacity: "sensor.kap", stored: "sensor.gespeichert" }, h), flotte = await karte(w, { type: "mst-fleet", units: [{ name: "A", soc: "sensor.soc", capacity: "sensor.kap", power: lad }] }, h);
    if (DBG) console.log(lies(wurzel(bat)).replace(/\s+/g, " ").slice(0, 260), "\n", lies(wurzel(ven)).replace(/\s+/g, " ").slice(0, 260), "\n", lies(wurzel(flotte)).replace(/\s+/g, " ").slice(0, 260));
    const T = (el) => lies(wurzel(el)).replace(/\s+/g, " ");
    ok(`Speicher (${lad}): 6 kWh gespeichert in allen drei Modulen`, /6,00 von 10,0/.test(T(bat)) && /6,00/.test(T(ven)) && /6,00/.test(T(flotte)), [T(bat).slice(0, 90), T(ven).slice(0, 90), T(flotte).slice(0, 90)].join(" | "));
    ok(`Speicher (${lad}): voll in 2:00 h in allen drei Modulen`, /2:00 h/.test(T(bat)) && /2:00 h/.test(T(ven)) && /2:00 h/.test(T(flotte)), [T(bat).slice(0, 90), T(ven).slice(0, 90), T(flotte).slice(0, 120)].join(" | "));
  }

  /* ---------------- Bausteine des Kerns ---------------- */
  const U = w.energieAtlas.util, S = (v, u) => ({ states: { x: { entity_id: "x", state: String(v), attributes: { unit_of_measurement: u } } } });
  for (const [f, v, u, s] of [["pw", 1.5, "kW", 1500], ["pw", 250, "mW", 0.25], ["pw", 2, "MW", 2e6], ["kwh", 1500, "Wh", 1.5], ["kwh", 3.6, "MJ", 1], ["m3", 1500, "L", 1.5], ["kmh", 10, "m/s", 36], ["kmh", 10, "kn", 18.52], ["hpa", 101325, "Pa", 1013.25], ["hpa", 29.92, "inHg", 1013.208], ["mbit", 1, "MB/s", 8], ["gb", 500, "MB", 0.5]])
    ok(`Einheit ${v} ${u}`, nah(U[f](S(v, u), "x"), s, Math.abs(s) * 1e-5), U[f](S(v, u), "x"));
  ok("Einheit: Ausfall ist kein Wert", U.pw(S("unavailable", "W"), "x") === null && U.mbit(S("unknown", "MB/s"), "x") === null);
  ok("Umrechnen: kW → W, von Hand klein geschrieben", U.umrechnen(2, "kw", "W") === 2000 && U.umrechnen(1, "MW", "kW") === 1000);
  ok("Umrechnen: mW ist nicht MW", nah(U.umrechnen(500, "mW", "W"), 0.5, 1e-9), U.umrechnen(500, "mW", "W"));
  ok("Umrechnen: Leistung in Energie geht nicht", U.umrechnen(1, "W", "kWh") === null && U.umrechnen(1, "%", "W") === null && U.umrechnen(5, "%", "%") === 5);
  const P = [{ t: 0, s: 100 }, { t: 10 * 864e5, s: 200 }, { t: 20 * 864e5, s: 250 }], T1 = 864e5;
  ok("Zählerstand zwischen zwei Ablesungen", U.standBei(P, 5 * T1) === 150 && U.standBei(P, 15 * T1) === 225 && U.zuwachs(P, 5 * T1, 15 * T1) === 75);
  ok("Zählerstand ohne Rand: davor nichts, danach der letzte Stand", U.standBei(P, -T1) === null && U.standBei(P, 30 * T1) === 250 && U.zuwachs(P, -T1, T1) === null);
  ok("Zählerstand mit Rand: mit dem mittleren Verbrauch weiter, aber höchstens so weit", nah(U.standBei(P, 22 * T1, 45 * T1), 265, 1e-6) && U.standBei(P, 70 * T1, 45 * T1) === null && U.standBei([P[0]], 0, T1) === null, U.standBei(P, 22 * T1, 45 * T1));
  ok("Dauer und Uhrzeit", U.dauer(204) === "3:24" && U.hm(3.4) === "3:24 h" && U.uhr(425) === "07:05" && U.uhr(1440) === "00:00" && U.dauer(-5) === "0:00");
  ok("Datum: kein Datum ist „–“", U.tagKurz(L(2026, 0, 5)) === "05.01." && U.tagKurz(L(2026, 0, 5), true) === "05.01.2026" && U.tagKurz(null) === "–" && U.tagZeit("quatsch") === "–");
  const sk = [[100, 4, 1.05], [0.3, 4, 1.05], [7300, 5, 1.04]].map((x) => U.dia.skala(...x));
  ok("runde Achse", sk[0].schritt === 20 && sk[0].max === 120 && sk[0].stellen === 0 && nah(sk[1].schritt, 0.1, 1e-9) && sk[1].stellen === 1 && sk[2].schritt === 1000 && sk[2].max === 8000, JSON.stringify(sk));
  ok("Speicher: Text und Richtung", U.speicher.text(16) === "lädt" && U.speicher.text(-16) === "entlädt" && U.speicher.text(15) === "Ruhe" && U.speicher.text(null) === "–" && U.speicher.klasse(20) === "chg" && U.speicher.rest(4, -2000) === "2:00 h");
  ok("Reihe: Lücke bleibt leer", JSON.stringify(U.dia.reihe([{ start: 0, mean: 5 }, { start: 600e3, mean: null }, { start: 900e3, mean: 7 }], 0, 300e3, 4)) === "[5,null,null,7]" && U.dia.linie([5, null, null, 7], (i) => i, (v) => v).split("M").length === 3);

  /* ---------------- eigene Pakete: neue und alte Anmeldung ---------------- */
  const R = w.energieAtlas; class Eig extends U.GlassBase { static get baseCss() { return U.stil("grund"); } static get defaults() { return { entity: "", stufe: 3, an: true, liste: [] }; } update() { this.box.innerHTML = `<div class="title">${U.esc(this._config.stufe)}</div>`; } }
  R.melde("eigen-neu", Eig, { label: "Eigen: Neu", listen: { liste: "Liste (YAML-Liste)" } }, { req: ["entity"], ent: ["entity"] });
  R.modules["eigen-alt"] = class { constructor(c, el) { this.el = el; el.innerHTML = "<b>alt</b>"; } set hass(h) { this.el.firstChild.textContent = Object.keys(h.states).length; } }; R.editors["eigen-alt"] = { label: "Eigen: Alt", fields: [], blank: () => ({ type: "eigen-alt" }) }; R.ver = (R.ver || 0) + 1;
  const eig = await karte(w, [{ type: "eigen-neu", stufe: 5 }, { type: "eigen-alt" }], h);
  ok("eigenes Modul über REG.melde", lies(wurzel(eig, 0)).trim() === "5" && R.editors["eigen-neu"].fields.some((f) => f.name === "stufe") && R.editors["eigen-neu"].label === "Eigen: Neu" && R.req["eigen-neu"][0] === "entity", R.editors["eigen-neu"].fields.map((f) => f.name).join());
  ok("eigenes Modul auf dem alten Weg (REG.modules, REG.editors, REG.ver)", lies(wurzel(eig, 1)).trim() === String(Object.keys(states).length));

  /* ---------------- Zusagen an fremde Pakete und vorhandene Konfigurationen: Diese Namen gab es in 1.4.2, keiner darf wegfallen ---------------- */
  const TYPEN = ("verbrauch-heatmap kosten-ueberblick energie-hero energie-trend energie-kwh energie-wr energie-monate strom-jahr-kpi strom-jahr-monate strom-jahr-jahre " +
    "vertrag-saldo vertrag-monate vertrag-jahre eingabe slc-sun slc-storage slc-day slc-generators slc-yield wr-overview wr-day wr-compare wr-unit sig-hero " +
    "sig-strings sig-battery sig-flow sig-history sig-system mst-fleet mst-venus mst-b2500 mst-day mst-control zaehler-kpi zaehler-kurve zaehler-quartale " +
    "zaehler-eingabe heiz-kurve heiz-schema klima-house klima-floors klima-air wx-now wx-forecast wx-wind wx-baro wx-rain wx-light wx-tide wx-climate " +
    "aq-hero aq-heat aq-pump aq-power aq-week net-wan net-topology net-switch net-fritz backup-drives fin-kpi fin-due fin-plan fin-cats fin-journal " +
    "fin-form allround-kacheln sankey flow-grid stacked-area hydronic-flow tree-flow lzs-filter lzs-luecken lzs-attribute lzs-pruefen lzs-logbuch " +
    "lzs-ausfaelle lzs-ausnahmen lzs-profile ").trim().split(" ");
  const UTIL = ("achse anySet attrFenster breiteAbwarten dbHinweis dbVerbrauch dbWerte decOf DEFC entFeld esc eur F_KWH F_W farbe fehlt feld fKwh fmt fmtKwh fmtN fmtW " +
    "formen fW GlassBase grenzen GSTYLES GTYPES guardHTML guardText has hhmm hinw hinweise hinwZeile historie hm isSet kalender kwh leg lueckText midnight " +
    "mittelwert MON monatswerte mond nf num ohne parseSeg pct pw qIcon rangeOpts resolveRange rgbOf rueckText sauber socColor spannen st staende statistik " +
    "steigt stufe tage tagKurz tagRaster ts unit verbrauch vergiss vz ZAHL zahl zeitachse zeitTip ztext ").trim().split(" ");
  ok("alle Modul-Typen aus 1.4.2 sind da, samt Editor-Eintrag", !TYPEN.some((x) => !R.modules[x] || !R.editors[x] || !Array.isArray(R.editors[x].fields)), TYPEN.filter((x) => !R.modules[x] || !R.editors[x]).join());
  ok("alle Kern-Funktionen aus 1.4.2 sind da", !UTIL.some((x) => U[x] === undefined) && ["resolveRange", "extCall", "modules", "editors", "req", "ent", "labels"].every((x) => R[x]), UTIL.filter((x) => U[x] === undefined).join());

  ok("keine ungefangenen Fehler", !w.fehler.length, w.fehler.slice(0, 3).join(" | "));
  console.log(`${gut}/${n} bestanden (erwartet ${ERW} Prüfungen)`); process.exit(gut === n && n === ERW ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
