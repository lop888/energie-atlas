// v1.5.3: Vertragskarten – was tests/vertrag.cjs (Zusatztest des Prüfberichts vom 30.12.2026) offenlässt.
//   TZ=Europe/Berlin node card_test20.js <energie-atlas.js>
// vertrag.cjs prüft den Vorjahresvergleich nur in der Monatstabelle und nur beim Bezug. Baut man die Korrektur an den übrigen Stellen (Prognose, Saldo, Jahre,
// Einspeisung, 29. Februar) wieder aus, besteht er trotzdem. Hier stehen diese Stellen, dazu quartalsweise Abschläge und unmögliche Daten bei Preiswechsel und
// Stichtag. Gelesen wird der Text der fertigen Karten, die Sollwerte sind von Hand gerechnet.
// Zähler: jeden Tag 1 kWh, nur einzelne Tage mehr. Zählt ein Vergleich einen Tag zu viel oder zu wenig, steht dieser Ausreißer in der Zahl.
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"), { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8"), warte = (ms) => new Promise((r) => setTimeout(r, ms)), T = (s) => new Date(s.length > 10 ? s : `${s}T00:00`).getTime();
let n = 0, gut = 0; const ERW = 44;
const ok = (name, b, info = "") => { n++; if (b) gut++; else console.log("FEHL " + name, info); };

const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" }), w = dom.window, D = w.Date; let jetzt = T("2024-01-01");
w.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } };
w.ResizeObserver = class { observe() {} disconnect() {} }; const fehler = []; w.addEventListener("error", (e) => fehler.push(String(e.message))); w.eval(src);

const FELDER = ["b_start", "p_start", "stichtag", "b_ap", "b_ap_alt", "b_gp", "b_gp_alt", "b_wechsel", "b_ab", "b_ab_tag", "b_ab_int", "p_v", "p_v_alt", "p_wechsel", "p_ab", "p_ab_tag", "p_ab_int", "s_b_kwh", "s_b_kosten", "s_p_kwh", "s_p_verg"];
const HELFER = Object.fromEntries(FELDER.map((k) => [k, `x.${k}`]));
/* zeichnet eine Karte zum Zeitpunkt t; o = Vertrag; mehr = { "2023-03-01": 101 } Tage mit anderem Verbrauch; bis = Ende der Statistik */
async function karte(typ, t, o, mehr = {}, bis = "2099-01-01") {
  jetzt = T(t); const rows = []; let s = 1000;
  for (let d = new Date(2021, 0, 1); d < jetzt;) { const e = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    s += (mehr[k] ?? 1) * Math.min(1, (jetzt - d) / (e - d)); rows.push({ start: +d, end: +e, sum: s, state: s }); d = e; }
  const wert = { b_ap: 30, b_gp: 0, b_ab: 0, b_ab_tag: 1, b_ab_int: "monatlich", p_v: 10, p_ab: 0, p_ab_tag: 1, p_ab_int: "monatlich", ...o }; wert.p_start ??= wert.b_start; wert.b_ap_alt ??= wert.b_ap; wert.b_gp_alt ??= wert.b_gp; wert.p_v_alt ??= wert.p_v;
  const states = { "sensor.b": { state: String(s), attributes: { unit_of_measurement: "kWh" } } }; states["sensor.e"] = states["sensor.b"];
  for (const k of FELDER) if (wert[k] != null) states[`x.${k}`] = { state: String(wert[k]), attributes: /kwh$/.test(k) ? { unit_of_measurement: "kWh" } : {} };
  const el = w.document.createElement("energie-atlas"); el.setConfig({ modules: [{ type: typ, bezug: "sensor.b", einspeisung: "sensor.e", jahre: 1, helfer: HELFER }] });
  el.hass = { states, config: { time_zone: "Europe/Berlin" }, connection: {}, callWS: async (m) => (m.type === "recorder/statistics_during_period" ? Object.fromEntries(m.statistic_ids.map((id) => [id, rows.filter((r) => r.start >= Date.parse(m.start_time) && r.end <= T(bis))])) : {}) };
  w.document.body.appendChild(el); await warte(25); const m = el.shadowRoot.querySelector(".mod"), r = m.shadowRoot || m;
  const lies = (x) => (x.nodeType === 3 ? x.nodeValue : x.nodeName === "STYLE" ? "" : [...x.childNodes].map(lies).join(" ")), eng = (x) => lies(x).replace(/\s+/g, " ").trim();
  const aus = { text: eng(r), kacheln: [...r.querySelectorAll(".tile")].map(eng), zeilen: [...r.querySelectorAll("tr")].map((z) => [...z.children].map(eng)), hinweise: [...r.querySelectorAll(".ea-stale")].map(eng) }; el.remove(); return aus;
}
const zeile = (k, re) => k.zeilen.find((z) => re.test(z[0])) || [], nach = (t, re) => (re.exec(t) || [])[1];

(async () => {
  await w.customElements.whenDefined("energie-atlas"); await warte(5);
  let k;

  /* ---------------- Schaltjahr: Vertrag 01.02.2024, heute 15.03.2024, 12 Uhr. Vorjahr: 01.02. bis 15.03.2023, 12 Uhr = 28 + 14,5 = 42,5 Tage ---------------- */
  const V24 = { b_start: "2024-02-01", s_b_kwh: 43.5, s_b_kosten: 13.05, s_p_kwh: 43.5, s_p_verg: 4.35 }, AUS = { "2023-03-16": 101 };   /* minus 365 Tage endete erst am 16.03.2023, 12 Uhr */
  k = await karte("vertrag-saldo", "2024-03-15T12:00", V24, AUS);
  ok("Saldo: Bezug im Vorjahr bis zum gleichen Tag", nach(k.kacheln[0], /zum Vorjahr .*?\(([\d.,]+)\)/) === "42,5", k.kacheln[0]);
  ok("Saldo: Einspeisung im Vorjahr bis zum gleichen Tag", nach(k.kacheln[1], /zum Vorjahr .*?\(([\d.,]+)\)/) === "42,5", k.kacheln[1]);
  k = await karte("vertrag-jahre", "2024-03-15T12:00", V24, AUS);
  ok("Jahre: laufendes Jahr zum gleichen Tag, Bezug und Einspeisung", zeile(k, /^24\/25/)[2] === "+2 %" && zeile(k, /^24\/25/)[4] === "+2 %", JSON.stringify(k.zeilen));   /* 43,5 gegen 42,5 */
  k = await karte("vertrag-monate", "2024-03-15T12:00", V24, AUS);
  ok("Monate: Februar 29 gegen 28 Tage, Bezug und Einspeisung", zeile(k, /^Feb 24/)[2] === "+4 %" && zeile(k, /^Feb 24/)[5] === "+4 %", JSON.stringify(k.zeilen));
  ok("Monate: laufender März bis zum gleichen Tag, Bezug und Einspeisung", zeile(k, /^Mär 24 bis heute/)[2] === "±0 %" && zeile(k, /^Mär 24 bis heute/)[5] === "±0 %", JSON.stringify(k.zeilen));

  /* ---------------- Hochrechnung über den 29. Februar: Vertrag ab 01.05.2023, 12 × 50 € Abschlag, Preis und Vergütung 20 ct, ohne Grundpreis ---------------- */
  const P = { b_start: "2023-05-01", b_ab: 50, b_ab_tag: 1, b_ap: 20, p_v: 20 };
  /* heute 01.11.2023, 0 Uhr: 184 kWh seit Beginn; im Vorjahr 184 bis dahin, 365 im ganzen Jahr. Zum Vertragsende 184 × 365 / 184 = 365 kWh = 73 € */
  k = await karte("vertrag-saldo", "2023-11-01", { ...P, s_b_kwh: 184, s_b_kosten: 36.8, s_p_kwh: 184, s_p_verg: 36.8 }, { "2023-05-01": 201 });   /* minus 365 Tage nahm den 01.05.2023 mit in das Vorjahr */
  ok("Hochrechnung: das Vorjahr endet am Tag vor dem neuen Vertrag (Bezug)", nach(k.kacheln[0], /zum 30\.04\. \(Jahr\) (\S+) €/) === "+527", k.kacheln[0]);   /* 600 − 73 */
  ok("Hochrechnung: … und bei der Einspeisung", nach(k.kacheln[1], /zum 30\.04\. \(Jahr\) (\S+) €/) === "+73", k.kacheln[1]);
  /* heute 15.03.2024, 12 Uhr: 319,5 kWh seit Beginn, im Vorjahr bis 15.03.2023, 12 Uhr 318,5, dort im ganzen Jahr 465 (mit dem Ausreißer am 16.03.).
     319,5 × 465 / 318,5 = 466,46 kWh = 93,29 €; 600 − 93,29 = 506,71 */
  k = await karte("vertrag-saldo", "2024-03-15T12:00", { ...P, s_b_kwh: 319.5, s_b_kosten: 63.9, s_p_kwh: 319.5, s_p_verg: 63.9 }, AUS);
  ok("Hochrechnung nach dem Schalttag: gleicher Tag im Vorjahr", nach(k.kacheln[0], /zum 30\.04\. \(Jahr\) (\S+) €/) === "+507" && nach(k.kacheln[1], /zum 30\.04\. \(Jahr\) (\S+) €/) === "+93", k.text);
  ok("Hochrechnung rechnet nach dem Verlauf des Vorjahres", /nach Vorjahresverlauf/.test(k.kacheln[0]), k.kacheln[0]);

  /* ---------------- Am 29. Februar selbst: Vorjahr bis zum 28., gleiche Uhrzeit; der 01.03.2023 gehört nicht zum Februar ---------------- */
  const MAERZ = { "2023-03-01": 101 };
  k = await karte("vertrag-monate", "2024-02-29T12:00", V24, MAERZ);
  ok("29. Februar, Monate: gegen den 28. des Vorjahrs", zeile(k, /^Feb 24 bis heute/)[2] === "+4 %" && zeile(k, /^Feb 24 bis heute/)[5] === "+4 %", JSON.stringify(k.zeilen));   /* 28,5 gegen 27,5 */
  k = await karte("vertrag-saldo", "2024-02-29T12:00", V24, MAERZ); ok("29. Februar, Saldo", nach(k.kacheln[0], /zum Vorjahr .*?\(([\d.,]+)\)/) === "27,5", k.kacheln[0]);
  k = await karte("vertrag-jahre", "2024-02-29T12:00", V24, MAERZ); ok("29. Februar, Jahre", zeile(k, /^24\/25/)[2] === "+4 %", JSON.stringify(k.zeilen));
  k = await karte("strom-jahr-kpi", "2024-02-29T12:00", V24, MAERZ);
  ok("29. Februar, Strom Jahr: „Feb bis heute“ bleibt im Februar", /28,5 ?kWh ▲ 4 % vs\. Feb 2023 \(27,5\)/.test(k.kacheln[2]), k.kacheln[2]);
  ok("29. Februar, Strom Jahr: seit 1. Januar", nach(k.kacheln[1], /vs\. 2023 \(([\d.,]+)\)/) === "58,5", k.kacheln[1]);   /* 31 + 27,5 */
  k = await karte("strom-jahr-jahre", "2024-02-29T12:00", V24, MAERZ); ok("29. Februar, Jahressummen", zeile(k, /^2024/)[2] === "+2 %", JSON.stringify(k.zeilen));   /* 59,5 gegen 58,5 */
  /* an jedem anderen Tag rechnet „Strom Jahr“ wie bisher */
  k = await karte("strom-jahr-kpi", "2024-03-01T12:00", V24); ok("1. März, Strom Jahr: 0,5 Tage gegen 0,5 Tage", /0,5 ?kWh ±0 % vs\. Mär 2023 \(0,5\)/.test(k.kacheln[2]), k.kacheln[2]);
  k = await karte("strom-jahr-kpi", "2023-11-15T12:00", V24); ok("15. November: 14,5 gegen 14,5", /\(14,5\)/.test(k.kacheln[2]), k.kacheln[2]);

  /* ---------------- Abschläge: Summe bis zum Stichtag, ohne Verbrauch und Kosten steht sie allein da ---------------- */
  const summe = async (start, ziel, tag, int, seite = "b") => { const o = { b_start: start, stichtag: ziel, s_b_kwh: 0, s_b_kosten: 0, s_p_kwh: 0, s_p_verg: 0, [`${seite}_ab`]: 50, [`${seite}_ab_tag`]: tag, [`${seite}_ab_int`]: int };
    const q = await karte("vertrag-saldo", start, o), t = nach(q.kacheln[seite === "b" ? 0 : 1], new RegExp(`zum ${ziel.slice(8)}\\.${ziel.slice(5, 7)}\\. (\\S+) €`)); return t == null ? q.text : t.replace("−", "-"); };
  for (const [start, ziel, tag, int, soll, seite] of [
    ["2025-01-01", "2025-02-28", 29, "monatlich", "+100"], ["2025-01-01", "2025-02-27", 29, "monatlich", "+50"], ["2024-01-01", "2024-02-29", 30, "monatlich", "+100"], ["2024-01-01", "2024-02-28", 30, "monatlich", "+50"],
    ["2026-01-01", "2026-04-30", 31, "monatlich", "+200"], ["2026-01-01", "2026-12-30", 31, "monatlich", "+550"],                                              /* am 31.12. gilt wieder der 31. */
    ["2026-01-01", "2026-06-30", 31, "quartalsweise", "+100"], ["2026-01-01", "2026-06-29", 31, "quartalsweise", "+50"], ["2026-01-01", "2026-09-30", 31, "vierteljährlich", "+150"],
    ["2026-01-31", "2026-02-28", 31, "monatlich", "+100"], ["2026-01-01", "2026-03-15", 15, "monatlich", "+150"],
    ["2026-01-01", "2026-02-28", 31, "monatlich", "-100", "p"], ["2026-01-01", "2026-06-30", 31, "quartalsweise", "-100", "p"],
  ]) { const ist = await summe(start, ziel, tag, int, seite); ok(`Abschlag am ${tag}. ${int}${seite ? ", Einspeisung" : ""}: ${start} bis ${ziel}`, ist === soll, `${ist} statt ${soll}`); }

  /* ---------------- Abgelaufenes Vertragsjahr: genau zwölf Monate, die Summe hört am Vertragsende auf ---------------- */
  for (const [t, start, soll, letzte, kwh] of [["2026-01-01T09:00", "2025-01-01", 12, "Dez 25", "365"], ["2027-10-12T09:00", "2026-10-12", 13, "Okt 27", "365"], ["2029-03-01T09:00", "2028-02-29", 13, "Feb 29", "366"]]) {
    k = await karte("vertrag-monate", t, { b_start: start }); const z = k.zeilen.slice(2, -1), s = k.zeilen[k.zeilen.length - 1];
    ok(`abgelaufen seit heute, Beginn ${start}: ${soll} Zeilen`, z.length === soll && z[z.length - 1][0] === letzte && s[1] === kwh, `${z.length} ${z[z.length - 1][0]} ${s[1]}`);
  }

  /* ---------------- Unmögliche Daten: gesagt statt verschoben oder still übergangen ---------------- */
  k = await karte("vertrag-monate", "2026-06-15T12:00", { b_start: "2026-02-31" }); ok("Beginn 31.02.: Hinweis statt 3. März", /Abrechnungsbeginn \(x\.b_start\) fehlt oder ist kein gültiges Datum/.test(k.text) && !k.zeilen.length, k.text);
  k = await karte("vertrag-monate", "2026-06-15T12:00", { b_start: "2026-01-01", b_ap_alt: 60, b_wechsel: "2026-02-31", p_wechsel: "2026-13-01", stichtag: "2026-06-31" });
  ok("Preiswechsel 31.02. und Monat 13: Die Karte sagt es", k.hinweise.length === 2 && /^Preiswechsel Bezug: „2026-02-31“ ist kein gültiges Datum/.test(k.hinweise[0]) && /^Preiswechsel Einspeisung: „2026-13-01“/.test(k.hinweise[1]), k.hinweise.join(" | "));
  k = await karte("vertrag-saldo", "2026-06-15T12:00", { b_start: "2026-01-01", stichtag: "2026-06-31", b_wechsel: "2026-02-31" }); ok("Stichtag 31.06.: die Karte mit der Hochrechnung sagt es", k.hinweise.length === 1 && /^Stichtag: „2026-06-31“/.test(k.hinweise[0]), k.hinweise.join(" | "));
  k = await karte("vertrag-monate", "2026-06-15T12:00", { b_start: "2026-01-01", b_ap_alt: 60, b_wechsel: "2026-03-01", p_wechsel: "2026-01-01 00:00:00" });
  ok("gültiger Preiswechsel: alter Preis bis Februar, kein Hinweis", !k.hinweise.length && zeile(k, /^Feb 26/)[3] === "16,80 €" && zeile(k, /^Mär 26/)[3] === "9,30 €", `${k.hinweise} ${JSON.stringify(k.zeilen)}`);
  for (const leer of ["unknown", "unavailable", "", "-", "keiner"]) { k = await karte("vertrag-monate", "2026-06-15T12:00", { b_start: "2026-01-01", b_wechsel: leer }); ok(`kein Preiswechsel („${leer}“): kein Hinweis`, !k.hinweise.length && zeile(k, /^Feb 26/)[3] === "8,40 €", k.hinweise.join(" | ")); }

  k = await karte("vertrag-monate", "2026-06-16T12:00", { b_start: "2026-01-01", b_wechsel: "2026-02-31" }, {}, "2026-06-10");   /* anderer Tag: der Kern merkt sich eine Abfrage 5 min lang */
  ok("der Hinweis zur stehenden Statistik bleibt daneben stehen", k.hinweise.length === 2 && /^Datenstand Bezug 10\.06\.2026/.test(k.hinweise[0]) && /^Preiswechsel Bezug/.test(k.hinweise[1]), k.hinweise.join(" | "));

  ok("keine ungefangenen Fehler", !fehler.length, fehler.slice(0, 3).join(" | "));
  console.log(`${gut}/${n} bestanden (erwartet ${ERW} Prüfungen)`); process.exit(gut === n && n === ERW ? 0 : 1);
})().catch((e) => { console.error("Testabbruch:", e && (e.stack || e)); process.exit(1); });
