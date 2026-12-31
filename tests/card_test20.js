// v1.5.3 und 1.5.4: Vertragskarten – was tests/vertrag.cjs (Zusatztest des Prüfberichts vom 30.12.2026) offenlässt.
//   TZ=Europe/Berlin node card_test20.js <energie-atlas.js>
// vertrag.cjs prüft den Vorjahresvergleich nur in der Monatstabelle und nur beim Bezug. Baut man die Korrektur an den übrigen Stellen (Prognose, Saldo, Jahre,
// Einspeisung, 29. Februar) wieder aus, besteht er trotzdem. Hier stehen diese Stellen, dazu quartalsweise Abschläge und unmögliche Daten bei Preiswechsel und
// Stichtag. Seit 1.5.4 außerdem: abgelaufenes Abrechnungsjahr ohne neuen Beginn und der Abschlag als Jahresbetrag. Gelesen wird der Text der fertigen Karten, die Sollwerte sind von Hand gerechnet.
// Zähler: jeden Tag 1 kWh, nur einzelne Tage mehr. Zählt ein Vergleich einen Tag zu viel oder zu wenig, steht dieser Ausreißer in der Zahl.
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"), { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8"), warte = (ms) => new Promise((r) => setTimeout(r, ms)), T = (s) => new Date(s.length > 10 ? s : `${s}T00:00`).getTime();
let n = 0, gut = 0; const ERW = 66;
const ok = (name, b, info = "") => { n++; if (b) gut++; else console.log("FEHL " + name, info); };

const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" }), w = dom.window, D = w.Date; let jetzt = T("2024-01-01");
w.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } };
w.ResizeObserver = class { observe() {} disconnect() {} }; const fehler = []; w.addEventListener("error", (e) => fehler.push(String(e.message))); w.eval(src);
let breite = 0; Object.defineProperty(w.HTMLElement.prototype, "clientWidth", { configurable: true, get: () => breite });   /* 0 = unbekannt, wie in jsdom üblich */

const FELDER = ["b_start", "p_start", "stichtag", "b_ap", "b_ap_alt", "b_gp", "b_gp_alt", "b_wechsel", "b_ab", "b_ab_tag", "b_ab_int", "p_v", "p_v_alt", "p_wechsel", "p_ab", "p_ab_tag", "p_ab_int", "s_b_kwh", "s_b_kosten", "s_p_kwh", "s_p_verg"];
const HELFER = Object.fromEntries(FELDER.map((k) => [k, `x.${k}`]));
/* zeichnet eine Karte zum Zeitpunkt t; o = Vertrag; mehr = { "2023-03-01": 101 } Tage mit anderem Verbrauch; bis = Ende der Statistik */
async function karte(typ, t, o, mehr = {}, bis = "2099-01-01") {
  if (w.energieAtlas.util.vergiss) await w.energieAtlas.util.vergiss();   /* v1.6.0: jede Karte hat hier eine andere Vergangenheit; ohne gemeldete Breite wird nach 150 ms gezeichnet */
  jetzt = T(t); const rows = []; let s = 1000;
  for (let d = new Date(2021, 0, 1); d < jetzt;) { const e = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1), k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    s += (mehr[k] ?? 1) * Math.min(1, (jetzt - d) / (e - d)); rows.push({ start: +d, end: +e, sum: s, state: s }); d = e; }
  const wert = { b_ap: 30, b_gp: 0, b_ab: 0, b_ab_tag: 1, b_ab_int: "monatlich", p_v: 10, p_ab: 0, p_ab_tag: 1, p_ab_int: "monatlich", ...o }; wert.p_start ??= wert.b_start; wert.b_ap_alt ??= wert.b_ap; wert.b_gp_alt ??= wert.b_gp; wert.p_v_alt ??= wert.p_v;
  const states = { "sensor.b": { state: String(s), attributes: { unit_of_measurement: "kWh" } } }; states["sensor.e"] = states["sensor.b"];
  for (const k of FELDER) if (wert[k] != null) states[`x.${k}`] = { state: String(wert[k]), attributes: /kwh$/.test(k) ? { unit_of_measurement: "kWh" } : (k === "s_b_kosten" && o.anteile) || {} };
  const el = w.document.createElement("energie-atlas"); el.setConfig({ modules: [{ type: typ, bezug: "sensor.b", einspeisung: "sensor.e", jahre: 1, helfer: HELFER }] });
  el.hass = { states, config: { time_zone: "Europe/Berlin" }, connection: {}, callWS: async (m) => (m.type === "recorder/statistics_during_period" ? Object.fromEntries(m.statistic_ids.map((id) => [id, rows.filter((r) => r.start >= Date.parse(m.start_time) && r.end <= T(bis))])) : {}) };
  w.document.body.appendChild(el); await warte(180); const m = el.shadowRoot.querySelector(".mod"), r = m.shadowRoot || m;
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

  /* ---------------- 1.5.4: Abrechnungsjahr vorbei, neuer Beginn noch nicht eingetragen ----------------
     Vertrag 01.01. bis 31.12.2026: 365 kWh × 20 ct = 73 €, Grundpreis 365 €, 12 × 50 € Abschlag: 600 − 438 = +162 €. Einspeisung 73 − 12 × 5 = +13 €.
     Die Helfer zählen danach weiter: h(kWh, volle Tage) ist ihr Stand seit dem 01.01.2026. */
  const V26 = { b_start: "2026-01-01", b_ap: 20, b_gp: 365, b_ab: 50, p_v: 20, p_ab: 5, p_ab_tag: 15 }, JAHR = /zum 31\.12\. \(Jahr\) (\S+) €/;
  const h = (kwh, tage, geteilt) => ({ s_b_kwh: kwh, s_b_kosten: kwh * 0.2 + tage, s_p_kwh: kwh, s_p_verg: kwh * 0.2, ...(geteilt ? { anteile: { arbeitspreis_anteil: kwh * 0.2, grundpreis_anteil: tage } } : {}) });
  for (const [name, t, kwh, tage, mehr] of [["am letzten Abend", "2026-12-31T18:00", 364.75, 364], ["um Mitternacht", "2027-01-01T00:00", 365, 365], ["nach drei Wochen", "2027-01-24T12:00", 388.5, 388],
    ["nach drei Wochen mit einem teuren Tag danach", "2027-01-25T12:00", 489.5, 389, { "2027-01-10": 101 }], ["nach vier Monaten", "2027-05-01T12:00", 485.5, 485]]) for (const geteilt of [false, true]) {
    k = await karte("vertrag-saldo", t, { ...V26, ...h(kwh, tage, geteilt) }, mehr); const ist = k.kacheln.map((x) => nach(x, JAHR)).join(" ");
    ok(`Hochrechnung zum Vertragsende ${name}${geteilt ? ", Kosten geteilt" : ""}`, ist === "+162 +13 +175", ist);
  }
  k = await karte("vertrag-saldo", "2026-12-31T18:00", { ...V26, ...h(364.75, 364) }); ok("letzter Tag: Tag 365 von 365", /Tag 365 von 365 noch 0 Tage/.test(k.kacheln[2]) && !/vorbei/.test(k.text), k.kacheln[2]);
  k = await karte("vertrag-saldo", "2027-01-24T12:00", { ...V26, ...h(388.5, 388) });
  ok("danach: seit wann es vorbei ist und was zu tun ist", /vorbei seit 01\.01\. neuen Beginn eintragen/.test(k.kacheln[2]) && !/Tag \d/.test(k.kacheln[2]) && /Hochrechnung bis zum Vertragsende/.test(k.kacheln[0]), k.text);
  k = await karte("vertrag-saldo", "2027-01-24T12:00", { ...V26, ...h(388.5, 388), p_start: "2027-01-10", s_p_kwh: 14.5, s_p_verg: 2.9 }); ok("Einspeisevertrag, der erst danach beginnt, zählt nicht hinein", nach(k.kacheln[1], JAHR) === "±0", k.kacheln[1]);
  k = await karte("vertrag-saldo", "2027-01-26T12:00", { ...V26, ...h(390.5, 390) }, {}, "2000-01-01"); ok("ohne Statistik: nicht berechenbar statt falscher Zahl", (k.kacheln[0] + k.kacheln[1]).match(/nicht berechenbar/g)?.length === 2, k.text);
  k = await karte("vertrag-jahre", "2027-01-24T12:00", { ...V26, ...h(388.5, 388) });
  ok("Jahre: die Zeile endet mit dem Vertragsjahr", JSON.stringify(zeile(k, /^26\/27/).slice(1)) === '["365","±0 %","365","±0 %","20,00","438 €","600 €","+162 € vorl."]', JSON.stringify(zeile(k, /^26\/27/)));
  k = await karte("vertrag-jahre", "2026-12-31T18:00", { ...V26, ...h(364.75, 364) });
  ok("Jahre: am letzten Tag noch „bisher“ und „Prognose“", /437 € bisher/.test(zeile(k, /^26\/27/)[6]) && zeile(k, /^26\/27/)[8] === "+162 € Prognose", JSON.stringify(zeile(k, /^26\/27/)));
  breite = 360; for (const [t, kwh, tage, soll] of [["2026-12-31T18:00", 364.75, 364, "26/27 bis heute"], ["2027-01-24T12:00", 388.5, 388, "26/27"]]) { k = await karte("vertrag-jahre", t, { ...V26, ...h(kwh, tage) }); const z = zeile(k, /^26\/27/);
    ok(`Jahre auf dem Handy: „${soll}“`, z.length === 4 && z[0] === soll, JSON.stringify(z)); } breite = 0;

  /* ---------------- 1.5.4: Abschlag als Jahresbetrag ---------------- */
  const betrag = async (start, stichtag, seite = "b") => { const q = await karte("vertrag-saldo", start, { b_start: start, stichtag, s_b_kwh: 0, s_b_kosten: 0, s_p_kwh: 0, s_p_verg: 0, [`${seite}_ab`]: 600, [`${seite}_ab_int`]: "gesamte Vertragslaufzeit" });
    return q.kacheln[seite === "b" ? 0 : 1].match(/zum \d\d\.\d\d\.(?: \(Jahr\))? \S+ €/g).map((x) => x.split(" ").at(-2)).join(" "); };
  for (const [start, stichtag, seite, soll] of [["2026-01-01", "2026-06-30", "b", "+298 +600"], ["2027-10-12", "2028-04-11", "b", "+300 +600"], ["2026-01-01", "2026-06-30", "p", "−298 −600"]]) {   /* 181 von 365 Tagen, 183 von 366 */
    const ist = await betrag(start, stichtag, seite); ok(`600 € im Jahr ab ${start}${seite === "p" ? ", Einspeisung" : ""}: am ${stichtag} und am Vertragsende`, ist === soll, `${ist} statt ${soll}`); }

  /* ---------------- 1.5.4: Zeitzone, in der die Umstellung um Mitternacht liegt ----------------
     In Chile beginnt der 06.09.2026 erst um 1 Uhr, der 06.09.2025 um 0 Uhr. Dieser Tag hatte 240 kWh, eine fehlende Stunde wären 10. */
  const zone = process.env.TZ; process.env.TZ = "America/Santiago";
  k = await karte("vertrag-saldo", "2026-09-17T00:00", { b_start: "2026-09-06", s_b_kwh: 11, s_b_kosten: 3.3, s_p_kwh: 11, s_p_verg: 1.1 }, { "2025-09-06": 240 });
  ok("Vertragsbeginn an einem Tag ohne Mitternacht: das Vorjahr beginnt um 0 Uhr", nach(k.kacheln[0], /zum Vorjahr .*?\(([\d.,]+)\)/) === "250", k.kacheln[0]); process.env.TZ = zone;

  ok("keine ungefangenen Fehler", !fehler.length, fehler.slice(0, 3).join(" | "));
  console.log(`${gut}/${n} bestanden (erwartet ${ERW} Prüfungen)`); process.exit(gut === n && n === ERW ? 0 : 1);
})().catch((e) => { console.error("Testabbruch:", e && (e.stack || e)); process.exit(1); });
