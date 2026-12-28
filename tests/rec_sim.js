// Nachbildung von recorder/statistics_during_period für die Card-Tests (1.1.7).
// Verhalten wie HA Core (geprüft gegen den echten Recorder in qarecorder/, Nachprüfung 14.12.2026):
//  - 5minute/hour: alle Zeilen, deren BEGINN in [start, end) liegt (laufen evtl. über end hinaus)
//  - day:   start -> lokaler Tagesanfang, end -> Tagesanfang NACH dem Endtag (auch bei end genau 00:00)
//  - month: start -> Monatserster, end -> Erster nach dem Monat des Endwerts
//  - Stunden entstehen aus den 5-min-Werten, Tag/Monat aus den Stunden (mean = Mittel der Stundenmittel)
//  - change = sum der Zeile – letzte sum vor Zeilenbeginn
// Uhrzeit: Europe/Berlin (TZ des Testprozesses). Kein Ersatz für den echten Recorder-Test.
"use strict";
const M5 = 300e3, H = 3600e3;
function recSim(opt) {
  // opt.slots: Map startMs -> { sum?, mean?, min?, max? } im 5-min-Raster
  // opt.jetzt(): aktuelle Zeit; opt.kurzTage: Aufbewahrung der 5-min-Statistik (Standard 10)
  const slots = opt.slots, kurzTage = opt.kurzTage == null ? 10 : opt.kurzTage;
  const fertig5 = () => Math.floor(opt.jetzt() / M5) * M5;                 // nur abgeschlossene 5-min-Raster
  const fertigH = () => opt.stundenBis != null ? opt.stundenBis : Math.floor(opt.jetzt() / H) * H;
  const kurz = () => [...slots.keys()].filter((t) => t + M5 <= fertig5() && t >= opt.jetzt() - kurzTage * 864e5).sort((a, b) => a - b)
    .map((t) => ({ start: t, end: t + M5, ...slots.get(t) }));
  const stunden = () => {
    const g = new Map();
    for (const t of [...slots.keys()].sort((a, b) => a - b)) {
      const hs = Math.floor(t / H) * H; if (hs + H > fertigH()) continue;
      if (!g.has(hs)) g.set(hs, []); g.get(hs).push(slots.get(t));
    }
    return [...g.entries()].map(([hs, a]) => zus(hs, hs + H, a));
  };
  function zus(s, e, a) {
    const r = { start: s, end: e };
    const su = a.filter((x) => x.sum != null); if (su.length) { r.sum = su[su.length - 1].sum; r.state = r.sum; }
    const me = a.filter((x) => x.mean != null);
    if (me.length) { r.mean = me.reduce((x, y) => x + y.mean, 0) / me.length; r.min = Math.min(...me.map((x) => x.min ?? x.mean)); r.max = Math.max(...me.map((x) => x.max ?? x.mean)); }
    return r;
  }
  const tag0 = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const tagN = (t) => { const d = new Date(tag0(t)); d.setDate(d.getDate() + 1); return d.getTime(); };
  const mon0 = (t) => { const d = new Date(tag0(t)); d.setDate(1); return d.getTime(); };
  const monN = (t) => { const d = new Date(mon0(t)); d.setMonth(d.getMonth() + 1); return d.getTime(); };
  function gruppe(rows, k0, kN) {
    const g = new Map();
    for (const r of rows) { const k = k0(r.start); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
    return [...g.entries()].map(([k, a]) => zus(k, kN(k), a));
  }
  const anfragen = [];
  // recorder/statistic_during_period (1.4.2): Mittel über alle vorhandenen Stunden, angebrochene Ränder aus den 5-min-Werten; fehlende Zeit zählt nicht
  function mittel(m) {
    const a = Date.parse(m.fixed_period.start_time), b = Math.min(Date.parse(m.fixed_period.end_time), opt.jetzt()), h0 = Math.ceil(a / H) * H, h1 = Math.floor(b / H) * H;
    const kz = kurz(), x = (b - a < H ? kz.filter((r) => r.start >= a && r.start < b)
      : [...kz.filter((r) => (r.start >= a && r.start < h0) || (r.start >= h1 && r.start < b)), ...stunden().filter((r) => r.start >= h0 && r.start < h1)]).filter((r) => r.mean != null);
    const d = x.reduce((s, r) => s + r.end - r.start, 0);
    return { mean: d ? x.reduce((s, r) => s + r.mean * (r.end - r.start), 0) / d : null };
  }
  async function callWS(m) {
    if (m.type === "recorder/statistic_during_period") { anfragen.push(m); return mittel(m); }
    if (m.type !== "recorder/statistics_during_period") return {};
    anfragen.push(m);
    let s = Date.parse(m.start_time), e = Date.parse(m.end_time), rows;
    const hs = stunden();
    if (m.period === "5minute") rows = kurz();
    else if (m.period === "hour") rows = hs;
    else if (m.period === "day") { rows = gruppe(hs, tag0, tagN); s = tag0(s); e = tagN(e); }
    else { rows = gruppe(hs, mon0, monN); s = mon0(s); e = monN(e); }
    const basis = m.period === "5minute" ? kurz() : hs;
    const vorSumme = (t) => { let v = null; for (const r of basis) if (r.end <= t && r.sum != null) v = r.sum; return v; };
    const out = rows.filter((r) => r.start >= s && r.start < e).map((r) => {
      const x = { start: r.start, end: r.end };
      for (const k of ["mean", "min", "max", "state", "sum"]) if (m.types.includes(k) && r[k] != null) x[k] = r[k];
      if (m.types.includes("change") && r.sum != null) { const v = vorSumme(r.start); x.change = v == null ? r.sum : r.sum - v; }
      return x;
    });
    return out.length ? { [m.statistic_ids[0]]: out } : {};
  }
  return { callWS, anfragen };
}
// Zähler: kwh(t) = Verbrauch im 5-min-Raster ab t; Startstand basis
function zaehler(von, bis, kwh, basis = 1000) {
  const m = new Map(); let s = basis;
  for (let t = von; t < bis; t += M5) { s += kwh(t); m.set(t, { sum: s }); }
  return m;
}
// Leistung: w(t) = Mittel im 5-min-Raster
function leistung(von, bis, w) {
  const m = new Map();
  for (let t = von; t < bis; t += M5) { const v = w(t); m.set(t, { mean: v, min: v, max: v }); }
  return m;
}
module.exports = { recSim, zaehler, leistung, M5, H };
