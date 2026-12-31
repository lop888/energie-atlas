// 1.4.0 (23.12.2026): Verträge des Kerns – was jede Kernfunktion zusagt, darauf verlassen sich alle Module.
//   node card_test14.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
// Ob die Module sich daran halten, prüft tests/browser/regeln.js.
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i != null ? " – " + i : ""}`); };
const gl = (n, a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); ok(n, x === y, x === y ? "" : `${x} statt ${y}`); };
const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true }), w = dom.window;
w.eval(`{ const D = Date; let off = ${Date.parse("2026-12-23T17:02:00+01:00")} - D.now(); window.__stell = (t) => { off = t - D.now(); }; const N = () => D.now() + off;
  window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N()); } static now() { return N(); } }; Date = window.Date; }`);
w.ResizeObserver = class { observe() {} disconnect() {} }; w.CSSStyleSheet.prototype.replaceSync = w.CSSStyleSheet.prototype.replaceSync || function () {};
w.eval(`customElements.define("ha-form", class extends HTMLElement {}); customElements.define("ha-entity-picker", class extends HTMLElement {}); window.loadCardHelpers = async () => ({ createCardElement: async () => ({ constructor: {} }) });`);
w.eval(src);
const TAG = 864e5, STD = 3600e3, M5 = 300e3, jetzt = () => w.Date.now(), T = (s) => Date.parse(s);
const ERWARTET = 71;
(async () => {
  await w.customElements.whenDefined("energie-atlas"); await warte(50);
  const U = w.energieAtlas.util, N = "–";
  const z = (s, u, a = {}) => ({ state: s, attributes: { ...(u ? { unit_of_measurement: u } : {}), ...a } });

  /* ---- 1 Zahl ---- */
  gl("zahl: echte Zahlen, auch mit Einheit dahinter", ["12", "-0.5", ".5", "1e3", " 7 ", "12 W", "80%", 3.5].map(U.zahl), [12, -0.5, 0.5, 1000, 7, 12, 80, 3.5]);
  gl("zahl: Fassung, Uhrzeit, Datum, Text, leer sind keine Zahl", ["0.1.22", "12:30", "2026-12-23", "10.0.0.1", "3-4", "Text", "", null, undefined, "nan", "unavailable", NaN, Infinity].map(U.zahl), Array(13).fill(null));
  gl("fmtN: keine Zahl ist ein Strich, gerundetes Minus ist 0", [U.fmtN(null), U.fmtN(undefined, 1), U.fmtN(NaN), U.fmtN("", 1), U.fmtN(-0.04, 1), U.fmtN(-0.4), U.fmtN(1234.5, 1)], [N, N, N, N, "0,0", "0", "1.234,5"]);
  gl("vz: Vorzeichen nur, wenn nach dem Runden etwas übrig ist", [U.vz(5, 0, "%"), U.vz(-5.2, 1, "%"), U.vz(0.3, 0, "%"), U.vz(-0.004, 2, "€"), U.vz(null, 0, "%"), U.vz(-3, 0, "%", ["▲ ", "▼ "])], ["+5 %", "−5,2 %", "±0 %", "±0,00 €", N, "▼ 3 %"]);
  gl("fmtW: ab 1.200 W in kW, mit Vorzeichen nur auf Wunsch", [U.fmtW(1199), U.fmtW(1200), U.fmtW(-1500), U.fmtW(-1500, true), U.fmtW(300, true), U.fmtW(0.2, true), U.fmtW(-0.2, true), U.fmtW(null)], ["1.199 W", "1,20 kW", "1,50 kW", "-1,50 kW", "+300 W", "0 W", "0 W", N]);
  gl("leerer Text ist überall ein Strich, nie 0", [U.fmtN(""), U.fmt(""), U.fmtW(""), U.fmtKwh(""), U.vz(""), U.eur("")], Array(6).fill(N));
  gl("fmtKwh: Nachkommastellen nach Größe", [U.fmtKwh(1.234), U.fmtKwh(12.34), U.fmtKwh(123.4), U.fmtKwh(null)], ["1,23", "12,3", "123", N]);

  /* ---- 2/3 Ausfall und Null ---- */
  const h = { states: { "sensor.w": z("1500", "W"), "sensor.kw": z("1.5", "kW"), "sensor.wh": z("2500", "Wh"), "sensor.mwh": z("0.5", "MWh"), "sensor.weg": z("unavailable", "W"), "sensor.unb": z("unknown", "kWh"), "sensor.leer": z("", ""), "sensor.v": z("0.1.22"), "sensor.null": z("0", "W"), "sensor.ohne": z("7"), "sensor.txt": z("Running") } };
  gl("fehlt: fehlend, unavailable, unknown und leer – aber nicht 0", ["sensor.xx", "sensor.weg", "sensor.unb", "sensor.leer", "sensor.null", "sensor.w"].map((i) => U.fehlt(U.st(h, i))), [true, true, true, true, false, false]);
  gl("num: ohne Wert null, gemessene 0 bleibt 0", ["sensor.xx", "sensor.weg", "sensor.unb", "sensor.leer", "sensor.v", "sensor.null"].map((i) => U.num(h, i)), [null, null, null, null, null, 0]);
  gl("ztext: Zustand auf Deutsch, eigene Übersetzung möglich", [U.ztext(h, "sensor.weg"), U.ztext(h, "sensor.unb"), U.ztext(h, "sensor.xx"), U.ztext(h, "sensor.leer"), U.ztext(h, "sensor.txt"), U.ztext(h, "sensor.txt", { Running: "läuft" })], ["nicht erreichbar", "unbekannt", N, N, "Running", "läuft"]);

  /* ---- 4 Einheit ---- */
  gl("pw: Leistung in W, egal ob W, kW oder ohne Einheit", ["sensor.w", "sensor.kw", "sensor.ohne", "sensor.weg"].map((i) => U.pw(h, i)), [1500, 1500, 7, null]);
  gl("kwh: Energie in kWh, egal ob Wh oder MWh", ["sensor.wh", "sensor.mwh", "sensor.unb"].map((i) => U.kwh(h, i)), [2.5, 500, null]);

  /* ---- 5 Rücksprung ---- */
  const reihe = (w0, t0 = T("2026-11-01T00:00:00+01:00"), d = TAG) => w0.map((c, i) => ({ start: t0 + i * d, end: t0 + (i + 1) * d, change: c })), sum = (r) => Math.round(r.reduce((a, x) => a + (x.change || 0), 0) * 100) / 100;
  const zehn = Array(30).fill(10), S = (a) => { const r = U.sauber(reihe(a)); return [sum(r), r.filter((x) => x.rueck != null).length, r.filter((x) => x.paar).length]; };
  gl("sauber: Rücksprung zählt nicht mit und ist markiert", S([...zehn, -990, ...zehn]), [600, 1, 0]);
  gl("sauber: Aussetzer (−490, dann +510) hebt sich auf", S([...zehn, -490, 510, ...zehn]), [620, 0, 2]);
  gl("sauber: vertippte und berichtigte Ablesung hebt sich auf", S([5, 5, 5, 105, -100, 5, 5]), [30, 0, 2]);
  gl("sauber: Zittern der letzten Stelle ist kein Rücksprung", S([...Array(100).fill(0.05), -0.01, ...Array(20).fill(0.05)]), [5.99, 0, 0]);
  gl("sauber: ein einzelner Minus-Monat ist ein Rücksprung", S([-790]), [0, 1, 0]);
  { const r = reihe([1, 2, 3]); ok("sauber: ohne Auffälligkeit kommen dieselben Zeilen zurück (kein Kopieren)", U.sauber(r) === r); }
  { const r = U.sauber(null); ok("sauber: keine Zeilen = leere Liste", Array.isArray(r) && !r.length); }
  gl("rueckText: Datum und Betrag, sonst leer", [U.rueckText(U.sauber(reihe([...zehn, -990, 10])), "kWh"), U.rueckText(reihe([1, 2]), "kWh"), U.rueckText(null)], ["Zähler-Rücksprung am 01.12. um 990 kWh – zählt nicht als Verbrauch", "", ""]);

  /* ---- 6 Lücke ---- */
  { const r = reihe([10, 10, 10, 40, 10]); r.splice(2, 1); const s = U.sauber(r); gl("sauber: Zeile nach einer Lücke weiß, dass sie mehr enthält", s.map((x) => x.auch != null), [false, false, true, false]); gl("lueckText: nennt die fehlenden Tage", U.lueckText(s), "03.11. ohne Daten, im Wert danach enthalten"); }
  { const r = reihe([10, 10, 10, 10, 50, 10]); r.splice(1, 3); gl("lueckText: von–bis über mehrere Tage", U.lueckText(U.sauber(r)), "02.11.–04.11. ohne Daten, im Wert danach enthalten"); }
  { const r = reihe([10, 10, 40, 10]).slice(2), von = T("2026-11-01T00:00:00+01:00"), neu = r.map((x, i) => ({ ...x, sum: i ? 50 : 40 })), alt = r.map((x, i) => ({ ...x, sum: 900 + i * 10 }));
    gl("sauber: Lücke ganz am Anfang wird erkannt, ein neuer Zähler nicht dafür gehalten", [U.sauber(alt, von)[0].auch === von, U.sauber(neu, von)[0].auch, U.sauber(alt)[0].auch], [true, undefined, undefined]); }
  { const r = reihe([10, 10, 10, 10, 10, 10, 10, 10, 60, 10, -45, 10]); r.splice(3, 5); gl("sauber: der Verbrauch einer Lücke ist kein Gegenstück zu einem Rücksprung", U.sauber(r).filter((x) => x.paar || x.rueck != null).map((x) => [!!x.paar, x.rueck]), [[false, -45]]); }
  { const r = reihe([500, 10, 10, 10, -400, 10]).map((x, i) => ({ ...x, sum: i ? 1 : 500 })); gl("sauber: der Anfangsstand ist kein Gegenstück zu einem Rücksprung", U.sauber(r).filter((x) => x.paar || x.rueck != null).map((x) => [!!x.paar, x.rueck]), [[false, -400]]); }
  { const S = 3600e3, u = (iso) => T(iso), z = (iso, k) => Array.from({ length: k }, (_, i) => ({ start: u(iso) + i * S, end: u(iso) + (i + 1) * S, change: 1, sum: 900 + i }));
    gl("sauber: ein Fenster, das mitten in der Stunde beginnt, ist keine Lücke", [U.sauber(z("2026-12-10T21:00:00+01:00", 4), u("2026-12-10T20:03:00+01:00"))[0].auch, U.sauber(z("2026-12-10T21:00:00+01:00", 4), u("2026-12-10T21:00:00+01:00"))[0].auch, U.sauber(z("2026-12-10T22:00:00+01:00", 4), u("2026-12-10T21:00:00+01:00"))[0].auch === u("2026-12-10T21:00:00+01:00")], [undefined, undefined, true]); }
  gl("hinweise: gleicher Text nur einmal, sonst mit Namen", [U.hinweise([["A", "x"], ["B", "x"]]), U.hinweise([["A", "x"], ["B", ""]]), U.hinweise([["A", "x"], ["B", "y"]]), U.hinweise([["A", ""], ["B", ""]])], ["x", "A: x", "A: x · B: y", ""]);
  ok("ohne: benennt, was in der Summe fehlt", /ohne Pumpe/.test(U.ohne(["Pumpe"])) && /ohne 2/.test(U.ohne(["A", "B"])) && /A, B/.test(U.ohne(["A", "B"])) && U.ohne([]) === "" && !/<img/.test(U.ohne(["<img>"])));

  /* ---- Stände (Jahres- und Vertragsmodule) ---- */
  const stand = (w0) => { let s = 0; return reihe(w0, U.midnight().getTime() - w0.length * TAG).map((r) => ({ start: r.start, end: r.end, sum: (s += r.change), state: 5000 + s })); };
  { const p = U.staende(stand([1, 2, 3]), 5010); gl("staende: aktueller Stand wird angehängt", [p.length, Math.round(p[3].s - p[0].s), p[3].live], [4, 9, true]); }
  { const p = U.staende(stand([10, 10, -500, 10]), null); gl("staende: Rücksprung verschwindet aus der Reihe und wird gemeldet", [Math.round(p[3].s - p[0].s), p.rueck.length], [20, 1]); }
  { const p = U.staende(stand([1, 2, 3]), 4000); gl("staende: kleinerer Live-Wert (Zählertausch) verlängert die Reihe nicht", p.length, 3); }
  { const p = U.staende(null, 5); ok("staende: ohne Statistik leer", !p.length && Array.isArray(p.rueck)); }

  /* ---- gemeinsame Statistikabfrage ---- */
  const ruf = []; let kaputt = false, liefere = (id, m) => { const st = { "5minute": M5, hour: STD, day: TAG }[m.period] || TAG, o = []; for (let t = Math.ceil(T(m.start_time) / st) * st, i = 0; t < T(m.end_time) && i < 5000; t += st, i++) o.push({ start: t, end: t + st, change: 1, mean: 5, sum: Math.round(t / st), state: Math.round(t / st) }); return o; };
  const hw = { ...h, callWS: async (m) => { ruf.push(m); if (kaputt) throw new Error("kaputt"); if (/history/.test(m.type)) return liefere.hist ? liefere.hist(m) : {}; const o = {}; for (const id of m.statistic_ids) { const r = liefere(id, m); if (r) o[id] = r; } return o; } };
  const von = jetzt() - 6 * STD;
  { const r = await Promise.all(["sensor.a", "sensor.b", ["sensor.c", "sensor.a"]].map((ids) => U.statistik(hw, { ids, von, raster: "hour", typen: ["mean"] }))); gl("statistik: gleicher Zeitraum im selben Moment = eine Abfrage", [ruf.length, ruf[0].statistic_ids], [1, ["sensor.a", "sensor.b", "sensor.c"]]); gl("statistik: jeder bekommt nur seine Zähler", [Object.keys(r[0]), Object.keys(r[2]).sort()], [["sensor.a"], ["sensor.a", "sensor.c"]]); ok("statistik: Zeiten sind Millisekunden, nur Zeilen im Zeitraum", r[0]["sensor.a"].every((x) => typeof x.start === "number" && x.start >= von)); }
  { const n = ruf.length; await U.statistik(hw, { ids: "sensor.a", von, raster: "hour", typen: ["mean"] }); gl("statistik: innerhalb von 5 min keine zweite Abfrage", ruf.length - n, 0); await U.statistik(hw, { ids: "sensor.a", von, raster: "hour", typen: ["mean"], frisch: true }); gl("statistik: „frisch“ fragt immer neu", ruf.length - n, 1); await U.statistik(hw, { ids: "sensor.a", von, raster: "hour", typen: ["max"] }); gl("statistik: andere Kennzahl = andere Abfrage", ruf.length - n, 2); }
  { const n = ruf.length; w.__stell(jetzt() + 6 * 60e3); await U.statistik(hw, { ids: "sensor.a", von, raster: "hour", typen: ["mean"] }); gl("statistik: nach neuen 5-min-Werten wird neu gefragt", ruf.length - n, 1); }
  { const n = ruf.length, ids = Array.from({ length: 95 }, (_, i) => "sensor.v" + i); const r = await U.statistik(hw, { ids, von, raster: "hour" }); gl("statistik: höchstens 40 Zähler je Abfrage", [ruf.length - n, Object.keys(r).length, Math.max(...ruf.slice(n).map((m) => m.statistic_ids.length))], [3, 95, 40]); }
  { kaputt = true; const n = ruf.length, f = await Promise.all([U.statistik(hw, { ids: "sensor.f", von, raster: "day" }), U.statistik(hw, { ids: "sensor.g", von, raster: "day" })].map((p) => p.then(() => "ok", (e) => e.message))); gl("statistik: Fehler erreicht jeden, der gefragt hat", [f, ruf.length - n], [["kaputt", "kaputt"], 1]); kaputt = false; const r = await U.statistik(hw, { ids: "sensor.f", von: jetzt() - 3 * TAG, raster: "day" }); ok("statistik: ein Fehler wird nicht gemerkt", r["sensor.f"].length > 0); }
  { const n = ruf.length; gl("statistik: ohne Zähler oder mit Ende vor Beginn keine Abfrage", [await U.statistik(hw, { ids: [], von }), await U.statistik(hw, { ids: ["", null], von }), await U.statistik(hw, { ids: "sensor.a", von: jetzt(), bis: jetzt() - STD }), ruf.length - n], [{}, {}, {}, 0]); }
  { liefere.hist = () => ({ "sensor.a": [{ s: "5", lu: 1000 }, { s: "unavailable", lu: 1100 }, { s: "7", lu: 1200 }] }); const r = await U.historie(hw, ["sensor.a", "sensor.x"], 0, 2e6, () => 10); gl("historie: Ausfall ist eine Lücke, Umrechnung je Sensor", r, { "sensor.a": [{ t: 1e6, v: 50 }, { t: 1.1e6, v: null }, { t: 1.2e6, v: 70 }], "sensor.x": [] }); }

  /* ---- Verbrauch eines Zeitraums ---- */
  const zaehler = { ...hw, states: { ...h.states, "sensor.z": z("1000", "kWh", { state_class: "total_increasing" }), "sensor.saldo": z("10", "€", { state_class: "total" }) } };
  const tage = (f, luecke) => (id, m) => { const st = { "5minute": M5, hour: STD, day: TAG }[m.period]; if (!st) return []; const o = [], t0 = T(m.start_time), off = st === TAG ? T("2026-01-01T00:00:00+01:00") % TAG : 0; let vor = false;
    for (let t = Math.ceil((t0 - off) / st) * st + off; t < T(m.end_time); t += st) { if (luecke && luecke(t, st)) { vor = true; continue; } let c = f(t, st); if (vor || (luecke && luecke(t - st, st))) c += luecke.menge || 0; vor = false; o.push({ start: t, end: t + st, change: c, sum: 1e5 + c, state: 0 }); } return o; };
  const A = T("2026-12-01T00:00:00+01:00"), B = T("2026-12-11T00:00:00+01:00"), gleichm = (t, st) => 10 * st / TAG;
  let nr = 0; const vb = async (id, a, b, o) => { const k = "sensor.z" + ++nr, h2 = { ...zaehler, states: { ...zaehler.states, [k]: zaehler.states[id] } }; const r = await U.verbrauch(h2, k, a, b, o); return [r.v == null ? null : Math.round(r.v * 100) / 100, r.hin]; };
  liefere = tage(gleichm); gl("verbrauch: 10 Tage zu 10 kWh, kein Hinweis", await vb("sensor.z", A, B), [100, ""]);
  liefere = tage((t, st) => (st === TAG && t === A + 5 * TAG ? -4990 : gleichm(t, st))); gl("verbrauch: Rücksprung zählt nicht mit, Hinweis dabei", await vb("sensor.z", A, B), [90, "Zähler-Rücksprung am 06.12. um 4.990 kWh – zählt nicht als Verbrauch"]);
  gl("verbrauch: frei + state_class total (Kontostand) darf fallen", await vb("sensor.saldo", A, B, { frei: true }), [-4900, ""]);
  { const l = (t) => t >= A - 2 * TAG && t < A + 2 * TAG; l.menge = 40; liefere = tage(gleichm, l); gl("verbrauch: fehlen am Anfang Tage, wird es gesagt", await vb("sensor.z", A, B), [120, "bis 02.12. ohne Daten, im Wert danach enthalten"]); }
  { const l = (t) => t >= B - 2 * TAG; liefere = tage(gleichm, l); gl("verbrauch: fehlen am Ende Tage, wird es gesagt", await vb("sensor.z", A, B), [80, "seit 09.12. keine Statistik"]); }
  { const H0 = T("2026-12-23T00:00:00+01:00"), nacht = (t, st) => st <= STD && t < H0 + 8 * STD && t >= H0 - 7 * STD; liefere = tage((t, st) => (st === TAG ? 5 : (st / STD) * 0.5), nacht); const r = await vb("sensor.z", H0, jetzt()); ok("verbrauch: nachts abgeschalteter Wechselrichter löst keinen Hinweis aus", r[0] > 3 && r[1] === "", r.join(" | ")); }
  { liefere = (id, m) => { const st = { "5minute": M5, hour: STD, day: TAG }[m.period]; if (st !== TAG) return []; let s = 0; const o = []; for (let t = A + 4 * TAG; t < Math.min(B, T(m.end_time)); t += TAG) o.push({ start: t, end: t + TAG, change: 10, sum: (s += 10) }); return o; }; gl("verbrauch: jüngerer Zähler nennt seinen Beginn", await vb("sensor.z", A, B), [60, "Statistik beginnt erst am 05.12.2026"]); }
  { liefere = () => []; gl("verbrauch: ohne jede Statistik null, nicht 0", (await vb("sensor.z", A, B))[0], null); }

  /* ---- Monatswerte ---- */
  { const start = T("2024-01-01T00:00:00+01:00"), mon = (y, m) => new w.Date(y, m, 1).getTime(); const L = [];
    liefere = (id, m) => { const a = T(m.start_time), b = T(m.end_time), o = []; if (m.period === "day") { const d = new w.Date(a); d.setHours(0, 0, 0, 0); for (; d.getTime() < b; d.setDate(d.getDate() + 1)) { const t = d.getTime(); if (t < a) continue; const e = new w.Date(d); e.setDate(e.getDate() + 1); if (t >= mon(2026, 5) && t < mon(2026, 6)) continue; o.push({ start: t, end: e.getTime(), change: t === mon(2026, 8) + 9 * TAG ? -700 : t === mon(2024, 4) + 4 * TAG ? -800 : t === mon(2026, 6) ? 31 : 1 }); } } else if (m.period === "month") { L.push(m); for (let y = 2024; y < 2027; y++) for (let k = 0; k < 12; k++) if (mon(y, k) >= a && mon(y, k) < b) o.push({ start: mon(y, k), end: mon(y, k + 1), change: y === 2024 && k === 4 ? -770 : (mon(y, k + 1) - mon(y, k)) / TAG }); } return o; };
    const r = (await U.monatswerte({ ...zaehler, config: { time_zone: "Europe/Berlin" } }, ["sensor.m1"], 2024, 0))["sensor.m1"], v = (k) => r[k] && Math.round(r[k].v);
    gl("monatswerte: alte Monate aus Monatswerten, neue aus Tagen", [v("2024-0"), v("2025-1"), v("2026-10")], [31, 28, 30]);
    gl("monatswerte: Monat mit Rücksprung zählt seine übrigen Tage", [v("2026-8"), r["2026-8"].rueck, v("2024-4"), r["2024-4"].rueck], [29, -700, 30, -800]);
    gl("monatswerte: fehlender Monat bleibt leer, der nächste nennt ihn", [r["2026-5"] === undefined, v("2026-6"), r["2026-6"].auch], [true, 61, 2026 * 12 + 5]); void start; void L; }

  /* ---- Externe Datenbank ---- */
  { const db = (f) => ({ ...zaehler, callWS: async (m) => { if (m.type === "call_service") return { response: { data: f(m.service_data) } }; return hw.callWS(m); } }), sp = U.spannen(["today", "yesterday"]);
    const linie = (rate) => (d) => { const o = []; for (let t = Math.ceil(T(d.start) / M5) * M5; t <= Math.min(T(d.end), jetzt()); t += M5) o.push([t, 5000 + rate * (t - A) / STD]); return o; };
    const r = await U.dbVerbrauch(db(linie(0.5)), { dienst: "pyscript.a" }, "sensor.db1", sp); ok("dbVerbrauch: heute und gestern aus den Ständen", r.st === "ok" && Math.abs(r.v[0] - ((jetzt() - U.midnight()) / STD) * 0.5) < 0.1 && Math.abs(r.v[1] - 12) < 0.01, `${r.st} ${r.v.join(" ")}`);
    liefere = tage(gleichm); const h2 = { ...db(() => []), states: { ...zaehler.states, "sensor.db2": zaehler.states["sensor.z"] } }; const l = await U.dbVerbrauch(h2, { dienst: "pyscript.b" }, "sensor.db2", sp); gl("dbVerbrauch: Datenbank leer -> Wert aus der HA-Statistik, gekennzeichnet", [l.st, Math.round(l.v[1]), U.dbHinweis("X", l)[0].k], ["leer", 10, "warn"]);
    const s = await U.dbVerbrauch({ ...db(() => { throw new Error("weg"); }), states: { ...zaehler.states, "sensor.db3": zaehler.states["sensor.z"] } }, { dienst: "pyscript.c" }, "sensor.db3", sp); gl("dbVerbrauch: Datenbank weg -> HA-Statistik", [s.st, Math.round(s.v[1])], ["fehler", 10]);
    gl("dbVerbrauch: kein Zähler eingetragen", (await U.dbVerbrauch(db(() => []), {}, "", sp)).st, "nozaehler"); const o = await U.dbVerbrauch(db(linie(1)), {}, "sensor.db4", sp); gl("dbVerbrauch: ohne eingetragenen Dienst nicht hängen bleiben", o.st, "fehler"); }

  /* ---- 7 Tag und Zeitzone ---- */
  { const k = (t, tz) => U.kalender(T(t), { config: { time_zone: tz } }); gl("kalender: Tag in der Zeitzone von Home Assistant", [k("2026-12-31T23:30:00Z", "Europe/Berlin"), k("2026-12-31T23:30:00Z", "America/New_York")].map((x) => [x.y, x.m, x.d, x.h]), [[2027, 0, 1, 0], [2026, 11, 31, 18]]); ok("kalender: unbekannte Zeitzone wirft nicht", k("2026-12-31T12:00:00Z", "Mond/Krater").y === 2026); }
  { const R = w.energieAtlas.resolveRange; gl("Zeiträume: ungültig oder in der Zukunft = null", ["y:2099", "m:2026-13", "d:2026-02-30", "last:0d", "quatsch", ""].map((x) => R(x)), Array(6).fill(null)); w.__stell(T("2026-03-29T12:00:00+02:00")); const t = R("today"); ok("Zeiträume: Umstellungstag – heute beginnt um Mitternacht (11 h bis 12 Uhr)", Math.round((jetzt() - t.t0) / STD) === 11, String((jetzt() - t.t0) / STD)); }

  /* ---- Tabelle: Einheiten bleiben auch schmal sichtbar ---- */
  { const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
    el.setConfig({ modules: [{ type: "matrix", columns: [{ name: "Jetzt", unit: "W" }, { name: "Tag", unit: "auto" }, { name: "Woche", unit: "auto" }], rows: [{ label: "A", cells: [{ entity: "sensor.w" }, { entity: "sensor.t1" }, { entity: "sensor.w1" }] }, { label: "B", cells: [{ entity: "sensor.w" }, { entity: "sensor.t2" }, { entity: "sensor.weg" }] }, { label: "C", cells: [{ entity: "sensor.w" }, { entity: "sensor.t1" }, { entity: "sensor.w2" }] }] }] });
    el.hass = { states: { ...h.states, "sensor.t1": z("0.158", "kWh"), "sensor.t2": z("0.096", "kWh"), "sensor.w1": z("0.61", "kWh"), "sensor.w2": z("2.2", "kWh") }, callWS: async () => ({}) }; await warte(30);
    const R = el.shadowRoot, sp = (n) => [...R.querySelectorAll(`tbody tr td:nth-child(${n})`)];
    gl("Tabelle: gemeinsame Einheit im Spaltenkopf, gemischte Spalte ohne", [...R.querySelectorAll("th .hu")].map((x) => x.textContent.trim()), ["W", "Wh", ""]);
    gl("Tabelle: in der gemischten Spalte trägt jeder Wert seine Einheit", [sp(3).map((x) => x.classList.contains("gem")), sp(4).filter((x) => !x.classList.contains("na")).map((x) => [x.textContent, x.classList.contains("gem")])], [[false, false, false], [["610Wh", true], ["2,20kWh", true]]]); el.remove(); }

  /* ---- Ein Zähler, viele Module, ein Wert ---- 10 kWh am Tag; am 10.12. springt der Zähler um 1.000 kWh zurück */
  { w.__stell(T("2026-12-23T00:00:30+01:00"));
    const tag0 = (x) => { const d = new w.Date(x); d.setHours(0, 0, 0, 0); return d.getTime(); }, sprung = T("2026-12-10T12:00:00+01:00"), P = { "5minute": M5, hour: STD };
    const f5 = (m) => { const a = T(m.start_time), b = m.end_time ? T(m.end_time) : jetzt(), o = [], menge = (x, y) => (y - x) / TAG * 10 - (x <= sprung && sprung < y ? 1000 : 0), z = (x, y) => { const e = Math.min(y, jetzt()); if (e > x) o.push({ start: x, end: y, change: menge(x, e), sum: 9000 + (e - T("2026-01-01T00:00:00+01:00")) / TAG * 10 - (e > sprung ? 1000 : 0), state: 0 }); };
      if (P[m.period]) for (let x = Math.ceil(a / P[m.period]) * P[m.period]; x < b; x += P[m.period]) z(x, x + P[m.period]);
      else { const d = new w.Date(tag0(a)); if (m.period === "month") d.setDate(1); for (; d.getTime() < b;) { const x = d.getTime(); if (m.period === "month") d.setMonth(d.getMonth() + 1); else d.setDate(d.getDate() + 1); z(x, d.getTime()); } }
      for (const r of o) r.state = r.sum; return o; };
    const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
    el.setConfig({ modules: [{ type: "tiles", tiles: [{ entity: "sensor.fz", name: "Kachel", range: "month", decimals: 0 }] }, { type: "matrix", columns: [{ name: "Monat", range: "month", decimals: 0 }], rows: [{ label: "A", cells: [{ entity: "sensor.fz" }] }] },
      { type: "graph", range: "month", period: "day", series: [{ entity: "sensor.fz", name: "G", change: true }] }, { type: "kosten-ueberblick", entity: "sensor.fz", monate: 1, decimals: 0 }, { type: "verbrauch-heatmap", entity: "sensor.fz", jahre: 1, decimals: 0 }, { type: "strom-jahr-kpi", bezug: "sensor.fz" }, { type: "strom-jahr-kpi", bezug: "sensor.fz", fusszeile_aus: true }] });
    const hz = { states: { "sensor.fz": z(String(9000 + 356 * 10 - 1000), "kWh", { state_class: "total_increasing", device_class: "energy" }) }, config: { time_zone: "Europe/Berlin" }, callWS: async (m) => (/statistics/.test(m.type) ? Object.fromEntries(m.statistic_ids.map((i) => [i, f5(m)])) : {}) };
    for (let i = 0; i < 4; i++) { el.hass = { ...hz }; await warte(700); }
    const je = el._mods.slice(0, 6).map((x) => { const q = x.el.shadowRoot || x.el, alles = [...q.querySelectorAll("*")].filter((y) => !/^(style|script)$/i.test(y.tagName)), txt = alles.flatMap((y) => [[...y.childNodes].filter((k) => k.nodeType === 3).map((k) => k.nodeValue).join(""), y.getAttribute("title") || ""]).join("|");
      return [x.t, [...q.querySelectorAll(".tv, td.v, .gv, .kv, .v, .val, .big")].some((y) => /(^|[^\d.,])210(,0)?\s*kWh/.test(y.textContent)), /Rücksprung|1 Tag ohne Daten/.test(txt)]; });
    gl("ein Zähler mit Rücksprung: jedes Modul zeigt 210 kWh und sagt, dass etwas fehlt", je, ["tiles", "matrix", "graph", "kosten-ueberblick", "verbrauch-heatmap", "strom-jahr-kpi"].map((m) => [m, true, true]));
    { const q = el._mods[6].el.shadowRoot, s = [...q.querySelectorAll(".sub")].pop(), hz1 = q.querySelector(".ea-hz"); gl("„Fußzeile ausblenden“ nimmt die Fußzeile weg, nicht den Hinweis dahinter", [s && s.style.display, !!hz1 && hz1.style.display !== "none"], ["none", true]); }
    el.remove(); w.__stell(T("2026-12-23T17:02:00+01:00")); }

  /* ---- Editor als eigene Ressource (Inline-Betrieb in Home Assistant) ---- */
  { const i = src.indexOf("/* ===== energie-atlas-editor ===== */"), j = src.indexOf("/* ===== ", i + 20), dom2 = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true }), w2 = dom2.window; w2.ResizeObserver = w.ResizeObserver; w2.CSSStyleSheet.prototype.replaceSync = function () {};
    w2.eval(`customElements.define("ha-form", class extends HTMLElement {}); customElements.define("ha-entity-picker", class extends HTMLElement {}); window.loadCardHelpers = async () => ({ createCardElement: async () => ({ constructor: {} }) });`);
    ok("Editor steht in einem eigenen Abschnitt", i > 0 && j > i); w2.eval(src.slice(0, i) + src.slice(j)); await warte(30);
    const EA = w2.customElements.get("energie-atlas"), p = EA.getConfigElement(); await warte(60); w2.eval(src.slice(i, j)); const ed = await p; ok("Editor wird später geladen: die Card wartet auf ihn", ed && ed.tagName === "ENERGIE-ATLAS-EDITOR", ed && ed.tagName); dom2.window.close(); }

  const gut = ergebnisse.filter(Boolean).length;
  console.log(`\n${gut}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(gut === ergebnisse.length && ergebnisse.length === ERWARTET ? 0 : 1);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
