// 1.4.0: Zufallstest der Zählerrechnung. Erfindet Zähler mit Datenlücken und Rücksprüngen und vergleicht monatswerte, verbrauch und staende
// mit einer unabhängigen Rechnung aus den Stundenwerten. Gleicher Startwert = gleiche Zähler.
//   node card_test15.js <bundle.js> [anzahl=150] [startwert=11]      Exitcode 1 bei einer Abweichung
process.env.TZ = "Europe/Berlin"; const fs = require("fs"), { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8"), ANZ = +process.argv[3] || 150; let z = +process.argv[4] || 11; const R = () => (z = (z * 48271) % 2147483647) / 2147483647, ri = (a, b) => a + Math.floor(R() * (b - a + 1));
const H = 3600e3, TAG = 864e5, tag0 = (t) => new Date(t).setHours(0, 0, 0, 0), tagN = (t) => { const d = new Date(tag0(t)); d.setDate(d.getDate() + 1); return +d; }, mon0 = (t) => { const d = new Date(tag0(t)); d.setDate(1); return +d; }, monN = (t) => { const d = new Date(mon0(t)); d.setMonth(d.getMonth() + 1); return +d; };
(async () => {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true }), w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} }; w.CSSStyleSheet.prototype.replaceSync = function () {};
  w.eval(`{ const D = Date; let off = 0; window.__stell = (t) => { off = t - D.now(); }; const N = () => D.now() + off; window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N()); } static now() { return N(); } }; Date = window.Date; } window.loadCardHelpers = async () => ({ createCardElement: async () => ({ constructor: {} }) }); customElements.define("ha-form", class extends HTMLElement {});`);
  w.eval(src); await w.customElements.whenDefined("energie-atlas"); await new Promise((r) => setTimeout(r, 50)); const U = w.energieAtlas.util; let schlecht = 0, n1 = 0, n2 = 0, n3 = 0, n4 = 0;
  for (let nr = 0; nr < ANZ; nr++) {
    const z0 = z, jetzt = Date.parse(`2026-${String(ri(1, 12)).padStart(2, "0")}-${String(ri(1, 28)).padStart(2, "0")}T${String(ri(0, 23)).padStart(2, "0")}:00:30`), monate = ri(3, 26), von = mon0(jetzt - monate * 30.4 * TAG), rate = [0.05, 0.4, 3][ri(0, 2)];
    w.__stell(jetzt); if (U.vergiss) U.vergiss();
    /* Stundenwerte: Verbrauch je Stunde, Lücken, Rücksprünge (groß gegen den Tagesverbrauch) */
    const S = []; let s = ri(0, 1) ? 0 : 1000 * R(), neu = s === 0; const L = [], RS = [];
    for (let i = ri(0, 4); i > 0; i--) { const a = von + R() * (jetzt - von - 3 * TAG), d = [ri(1, 20) * H, ri(1, 12) * TAG, ri(20, 45) * TAG][ri(0, 9) < 6 ? 0 : ri(0, 9) < 8 ? 1 : 2]; L.push([a, Math.min(a + d, jetzt - 2 * H)]); }
    for (let i = ri(0, 2); i > 0; i--) RS.push([Math.floor((von + (0.1 + 0.8 * R()) * (jetzt - von)) / H) * H, rate * 24 * ri(60, 4000)]);
    for (let t = von; t + H <= jetzt; t += H) { const v = rate * (R() < 0.2 ? 0 : 0.5 + R()); let sp = 0; for (const [b, m] of RS) if (b === t) sp += m; s += v - sp; const weg = L.some(([a, b]) => t >= a && t < b); S.push({ t, s, v, sp, weg }); }
    const da = S.filter((x) => !x.weg); if (da.length < 100) continue;
    const zeilen = (k0, kN, typ) => { const G = new Map(); for (const x of da) { const k = k0(x.t); G.set(k, x); } let vor = null; const o = []; for (const [k, x] of G) { o.push({ start: k, end: kN(k), sum: x.s, state: x.s, change: vor == null ? x.s : x.s - vor }); vor = x.s; } return o; };
    const D = zeilen(tag0, tagN), M = zeilen(mon0, monN), ST = zeilen((t) => t, (t) => t + H);
    const h = { states: { "sensor.z": { state: String(da[da.length - 1].s), attributes: { unit_of_measurement: "kWh", state_class: "total_increasing" } } }, config: { time_zone: "Europe/Berlin" }, callWS: async (m) => { let a = Date.parse(m.start_time), b = m.end_time ? Date.parse(m.end_time) : jetzt, Q = m.period === "day" ? D : m.period === "month" ? M : m.period === "hour" ? ST : []; if (m.period === "day") { a = tag0(a); b = tagN(b - 1); } if (m.period === "month") { a = mon0(a); b = monN(b - 1); } return { "sensor.z": Q.filter((r) => r.start >= a && r.start < b).map((r) => ({ ...r })) }; } };
    /* unabhängig: Verbrauch je Tag mit Daten = Summe der Stundenwerte seit dem letzten Tag mit Daten; ein Tag mit Rücksprung zählt nicht */
    const jeTag = new Map(); let sum = 0, spr = 0, k = 0; for (const x of S) { sum += x.v; spr += x.sp; if (x.weg) continue; const T0 = tag0(x.t), o = jeTag.get(T0) || { v: 0, sp: 0 }; o.v += sum; o.sp += spr; sum = 0; spr = 0; jeTag.set(T0, o); }
    const ersterTag = tag0(da[0].t), soll = new Map(); for (const [T0, o] of jeTag) { if (T0 === ersterTag && !neu) continue; if (o.sp) continue; const q = mon0(T0); soll.set(q, (soll.get(q) || 0) + o.v); }
    const y0 = new Date(von), r = (await U.monatswerte(h, ["sensor.z"], y0.getFullYear(), y0.getMonth()))["sensor.z"] || {};
    for (const [q, v] of soll) { if (q <= mon0(da[0].t)) continue; const d = new Date(q), e = r[`${d.getFullYear()}-${d.getMonth()}`]; n1++; if (!e || e.v == null || Math.abs(e.v - v) > 1e-6 * Math.max(1, v) + 1e-6) { schlecht++; if (schlecht < 8) console.log("monatswerte", { z0, monat: d.toLocaleDateString("de-DE"), soll: v, ist: e, L: L.map((x) => x.map((y) => new Date(y).toLocaleString("de-DE")).join(" – ")), RS: RS.map(([b, m]) => [new Date(b).toLocaleString("de-DE"), Math.round(m)]) }); } }
    /* verbrauch über ganze Tage */
    for (let j = 0; j < 4; j++) { const b = tag0(jetzt - ri(0, 40) * TAG), a = tag0(b - ri(1, 200) * TAG); if (a <= tagN(da[0].t)) continue; let v = 0, i = 0; for (const [T0, o] of jeTag) if (T0 >= a && T0 < b && !o.sp) { v += o.v; i++; }
      const e = await U.verbrauch(h, "sensor.z", a, b, {}); n2++; if (b - a <= 3 * TAG) continue; if (i ? Math.abs((e.v || 0) - v) > 1e-6 * Math.max(1, v) + 1e-6 : e.v != null && e.v !== 0) { schlecht++; if (schlecht < 8) console.log("verbrauch", { z0, a: new Date(a).toLocaleDateString("de-DE"), b: new Date(b).toLocaleDateString("de-DE"), soll: v, ist: e, L: L.map((x) => x.map((y) => new Date(y).toLocaleString("de-DE")).join(" – ")), RS: RS.map(([b, m]) => [new Date(b).toLocaleString("de-DE"), Math.round(m)]) }); } }
    /* kurze Fenster (bis 3 Tage, volle Stunden): aus Stundenwerten */
    const jeStd = []; { let v = 0, sp = 0; for (const x of S) { v += x.v; sp += x.sp; if (x.weg) continue; jeStd.push([x.t, v, sp]); v = 0; sp = 0; } }
    for (let j = 0; j < 4; j++) { const b = Math.floor((jetzt - R() * 300 * TAG) / H) * H, a = b - ri(2, 72) * H; if (a <= da[0].t + H) continue; const X = jeStd.filter(([t]) => t >= a && t < b && t + H <= b), v = X.reduce((q, [, y, sp]) => q + (sp ? 0 : y), 0), e = await U.verbrauch(h, "sensor.z", a, b, {}); n4++;
      if (!X.length ? e.v != null : Math.abs((e.v || 0) - v) > 1e-6 * Math.max(1, v) + 1e-6) { schlecht++; if (schlecht < 8) console.log("verbrauch kurz", { z0, a: new Date(a).toLocaleString("de-DE"), b: new Date(b).toLocaleString("de-DE"), soll: v, ist: e, L: L.map((x) => x.map((y) => new Date(y).toLocaleString("de-DE")).join(" – ")), RS: RS.map(([y, m]) => [new Date(y).toLocaleString("de-DE"), Math.round(m)]) }); }
      /* Regel 6: fehlt am Anfang ein ganzer Tag oder mehr, steckt er im ersten Wert – das muss dabeistehen */
      if (X.length && X[0][0] - a >= TAG && !e.hin) { schlecht++; console.log("Hinweis fehlt", { z0, a: new Date(a).toLocaleString("de-DE"), erster: new Date(X[0][0]).toLocaleString("de-DE"), e }); } }
    /* staende: fortlaufend ohne Rücksprünge, nie fallend */
    { const P = U.staende(D.map((x) => ({ ...x })), null); n3++; let g = 0, erst = true; for (const [T0, o] of jeTag) { if (erst) { erst = false; continue; } if (!o.sp) g += o.v; } const d = P[P.length - 1].s - P[0].s; if (Math.abs(d - g) > 1e-6 * Math.max(1, g) + 1e-6 || P.some((p, i) => i && p.s < P[i - 1].s - 1e-6)) { schlecht++; if (schlecht < 8) console.log("staende", { z0, soll: g, ist: d, RS: RS.map(([b, m]) => [new Date(b).toLocaleString("de-DE"), Math.round(m)]) }); } }
  }
  const n = n1 + n2 + n3 + n4; console.log(`${ANZ} Zähler: ${n1} Monate, ${n2 + n4} Zeiträume, ${n3} Reihen\n\n${n - schlecht}/${n} bestanden`); process.exit(schlecht ? 1 : 0);
})();
