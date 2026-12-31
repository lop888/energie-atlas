// Läuft in der Seite: Zustände, Statistik, Verlauf und externe Datenbank für die Regelprüfung – in sich stimmig (Zähler laufen gleichmäßig) und in jeder Einheit.
(() => {
  const FAKT = { mW: ["W", 1e-3], W: ["W", 1], kW: ["W", 1e3], MW: ["W", 1e6], Wh: ["E", 1e-3], kWh: ["E", 1], MWh: ["E", 1e3] };
  const TAUSCH = { W: "kW", kW: "W", kWh: "MWh", MWh: "kWh", Wh: "kWh" };
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };
  const um = (von, nach) => (FAKT[von] && FAKT[nach] && FAKT[von][0] === FAKT[nach][0] ? FAKT[von][1] / FAKT[nach][1] : 1);
  const T0 = Date.UTC(2020, 0, 1); window.__sprung = Date.UTC(2026, 11, 20, 12, 20); window.__luecke = [Date.UTC(2026, 11, 14, 23), Date.UTC(2026, 11, 17, 23)];
  const zaehler = (z) => /^total/.test((z.attributes || {}).state_class || "");
  const rate = (id) => 0.2 + hash(id + "r") * 1.6;                                           // je Stunde, in der Einheit des Normalfalls
  const einheit = (l, u) => (l === "einheiten" && TAUSCH[u] ? TAUSCH[u] : u);
  /* v1.6.0: Der Zähler läuft weiter, wenn die Uhr vorgestellt wird; seine Vergangenheit steht fest. Vorher galt der Zustand aus beispiele.json immer für „jetzt“, damit verschob sich alles Frühere */
  let bezug = 0; const stand = (id, z, t, l) => { const v = parseFloat(z.state); bezug = bezug || Date.now(); return v - (rate(id) * (bezug - t)) / 3600e3 + (l === "sprung" && t < window.__sprung ? 5000 : 0); };
  const WEG = { ausfall: "unavailable", unbekannt: "unknown" };
  function staaten(l, weg) {
    const o = {}, basis = window.__mk({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone }).states; o["sun.sun"] = basis["sun.sun"];
    if (WEG[l]) o["sun.sun"] = { ...o["sun.sun"], state: WEG[l], attributes: { friendly_name: "Sonne" } };
    if (l === "fehlt") delete o["sun.sun"];
    if (l !== "fehlt") for (const [id, z] of Object.entries(window.__zust)) {
      if (weg === id) { o[id] = { entity_id: id, state: "unavailable", attributes: { friendly_name: z.attributes.friendly_name, unit_of_measurement: z.attributes.unit_of_measurement, state_class: z.attributes.state_class, device_class: z.attributes.device_class }, last_changed: new Date(Date.now() - 7 * 60e3).toISOString(), last_updated: new Date(Date.now() - 60e3).toISOString() }; continue; }
      const a = { ...z.attributes }; let s = zaehler(z) && /^-?\d+(\.\d+)?$/.test(z.state) ? String(+stand(id, z, Date.now(), "").toPrecision(12)) : z.state; const num = /^-?\d+(\.\d+)?$/.test(s), dom = id.split(".")[0];
      if (WEG[l]) { s = WEG[l]; for (const k of Object.keys(a)) if (!["friendly_name", "unit_of_measurement", "device_class", "state_class", "options", "min", "max", "step", "mode"].includes(k)) delete a[k]; }
      else if (l === "einheiten" && num && a.unit_of_measurement) { const u = einheit(l, a.unit_of_measurement); if (u !== a.unit_of_measurement) { s = String(+(parseFloat(s) * um(a.unit_of_measurement, u)).toPrecision(12)); a.unit_of_measurement = u; } }
      else if (l === "null" && num && (dom === "sensor" || dom === "number" || dom === "counter")) s = "0";
      else if (l === "version" && num && dom === "sensor") s = "0.1.22";
      o[id] = { entity_id: id, state: s, attributes: a, last_changed: new Date(Date.now() - 7 * 60e3).toISOString(), last_updated: new Date(Date.now() - 60e3).toISOString() };
    }
    return o;
  }
  function statistik(m, l, S) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone, res = {}, t0 = Date.parse(m.start_time), t1 = m.end_time ? Date.parse(m.end_time) : Date.now();
    if (l === "fehlt") return res;
    for (const id of m.statistic_ids || []) {
      const z = window.__zust[id]; if (!z || !/^(sensor|counter)\./.test(id)) continue; const zl = zaehler(z), u0 = z.attributes.unit_of_measurement, sc = z.attributes.state_class; if (!sc) continue;
      const uS = einheit(l, u0), fam = FAKT[u0], w = m.units || {}, uR = fam && fam[0] === "W" && w.power ? w.power : fam && fam[0] === "E" && w.energy ? w.energy : uS, f = um(u0, uR), rows = [];
      for (const [a, b] of window.__raster(t0, t1, m.period || "hour", tz)) {
        if (m.period === "5minute" && a < Date.now() - 10 * 864e5) continue;
        if (l === "luecke" && a >= window.__luecke[0] && a < window.__luecke[1]) continue;
        const e = Math.min(b, m.period === "5minute" || m.period === "hour" ? Date.now() : Math.floor((Date.now() - 1e4) / 3600e3) * 3600e3); if (e <= a) break; if (b > Date.now() && (m.period === "5minute" || m.period === "hour")) break;   // Tage und Monate wachsen bei Home Assistant stündlich, Stunden und 5 Minuten gibt es erst, wenn sie um sind
        const r = { start: a, end: b };
        if (zl) { const v = l === "null" ? 0 : stand(id, z, e, l) - stand(id, z, a, l); r.change = v * f; r.state = stand(id, z, e, l) * f; r.sum = (rate(id) * (e - T0) / 3600e3 - (l === "sprung" && e >= window.__sprung ? 5000 : 0)) * f; }
        else { const v = l === "null" ? 0 : parseFloat(z.state) * (1 + 0.3 * Math.sin(a / 9e6 + hash(id) * 6)); r.mean = v * f; r.min = v * 0.9 * f; r.max = v * 1.1 * f; }
        rows.push(r);
      }
      if (l === "luecke" && zl) for (const r of rows) if (r.start === window.__luecke[1]) r.change += rate(id) * (window.__luecke[1] - window.__luecke[0]) / 3600e3 * f;   // wie HA: die Zeile nach der Lücke enthält deren Verbrauch, auch wenn die Lücke vor dem Abfragebeginn liegt
      res[id] = rows;
    }
    return res;
  }
  function verlauf(m, l) {
    const res = {}, t0 = Date.parse(m.start_time), t1 = m.end_time ? Date.parse(m.end_time) : Date.now();
    for (const id of m.entity_ids || []) { const z = window.__zust[id]; if (!z || l === "fehlt") continue; const v = parseFloat(z.state), num = /^-?\d/.test(z.state), rows = [], u0 = z.attributes.unit_of_measurement, f = um(u0, einheit(l, u0));
      for (let t = t0; t < t1; t += 600e3) rows.push({ s: WEG[l] ? WEG[l] : !num ? z.state : l === "null" ? "0" : l === "version" ? "0.1.22" : String(+((zaehler(z) ? stand(id, z, t, l) : v * (1 + 0.3 * Math.sin(t / 9e6 + hash(id) * 6))) * f).toPrecision(8)), lu: t / 1000 });
      res[id] = rows; }
    return res;
  }
  window.__lage = (l, weg) => {
    const h = window.__mk({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone }), alt = h.callWS; h.states = staaten(l, weg);
    h.callWS = (m) => {
      const t = m && m.type, spaet = (x) => new Promise((ok) => setTimeout(() => ok(x), 5));
      if (l === "fehler" && (/^(recorder|history|todo|weather)\//.test(t) || t === "call_service")) return new Promise((_, nok) => setTimeout(() => nok(new Error("Abfrage gescheitert")), 5));
      if (t === "recorder/statistics_during_period") { window.__ws2.push(["stat", m.period, m.statistic_ids.length, m.start_time, m.end_time, m.statistic_ids.join(","), (m.types || []).join(","), JSON.stringify(m.units || "")]); return spaet(statistik(m, l)); }
      if (t === "recorder/statistic_during_period") { const p = m.fixed_period, id = m.statistic_id, v = (statistik({ ...p, statistic_ids: [id], period: "hour" }, l)[id] || []).map((r) => r.mean).filter((x) => x != null);
        window.__ws2.push(["mittel", "", 1, p.start_time, p.end_time, id]); return spaet({ mean: v.length ? v.reduce((a, x) => a + x, 0) / v.length : null }); }
      if (t === "history/history_during_period") { window.__ws2.push(["hist", "", m.entity_ids.length, m.start_time, m.end_time, m.entity_ids.join(",")]); return spaet(verlauf(m, l)); }
      if (t === "call_service" && m.domain === "pyscript") { const d = m.service_data, z = window.__zust[d.sensor_id], out = []; window.__ws2.push(["db", "", 1, d.start, d.end, d.sensor_id]);
        if (z && l !== "fehlt" && !WEG[l]) { const u0 = z.attributes.unit_of_measurement, f = um(u0, einheit(l, u0)); for (let x = Math.ceil(Date.parse(d.start) / 300e3) * 300e3, b = Math.min(Date.parse(d.end), Date.now()); x <= b; x += 300e3) out.push([x, l === "null" ? 0 : +(stand(d.sensor_id, z, x, l) * f).toPrecision(12)]); }
        return spaet({ response: { ok: true, data: out } }); }
      return alt(m);
    };
    return h;
  };
  // sichtbarer Text je Knoten: [Text, liegt in einem Diagramm?]; dazu Hinweise (Warnzeichen mit Tooltip)
  window.__lies = (wurzel) => {
    const t = [], tip = [], lauf = (n, svg) => { if (n.nodeType === 3) { const s = n.textContent.replace(/\s+/g, " ").trim(); if (s) t.push([s, svg]); return; }
      if (n.nodeType !== 1 && n.nodeType !== 11) return; if (n.nodeType === 1) { const T = n.tagName.toLowerCase(); if (T === "style" || T === "script" || T === "defs" || T === "option") return; if (T === "title") { tip.push(n.textContent.trim()); return; } if (n.getAttribute("title")) tip.push(n.getAttribute("title")); if (getComputedStyle(n).display === "none") return; if (T === "svg") svg = 1; }
      if (n.shadowRoot) lauf(n.shadowRoot, svg); for (const c of n.childNodes) lauf(c, svg); };
    lauf(wurzel, 0); return { t, tip, err: window.__suche(wurzel, ".err").map((x) => x.textContent.trim().slice(0, 160)) };
  };
  // Aussehen: Text, der über das Modul hinausragt, abgeschnitten ist oder in einem Diagramm auf anderem Text liegt -> ["Art: Text [px]", …]
  window.__aussehen = (karte) => {
    const F = new Set(), els = (n, o = []) => { for (const e of n.querySelectorAll("*")) { if (/^(style|script|defs|option|title|lineargradient|stop)$/i.test(e.tagName)) continue; o.push(e); if (e.shadowRoot) els(e.shadowRoot, o); } return o; };
    const eigen = (e) => [...e.childNodes].filter((n) => n.nodeType === 3 && n.nodeValue.trim()).map((n) => n.nodeValue.trim()).join(" "), auf = (e) => e.parentElement || (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null);
    for (const x of karte._mods || []) {
      const mr = x.el.getBoundingClientRect(), svgT = new Map(), html = [];
      for (const e of els(x.el.shadowRoot || x.el)) {
        const tx = eigen(e); if (!tx) continue; const cs = getComputedStyle(e); if (cs.display === "none" || cs.visibility === "hidden" || cs.opacity === "0") continue;
        const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue; const svg = e instanceof SVGElement; let rollt = false, clip = null;
        for (let p = e; p && p !== karte; p = auf(p)) { const ox = getComputedStyle(p).overflowX; if (/auto|scroll/.test(ox)) { rollt = true; break; } if (!clip && p !== e && /hidden|clip/.test(ox)) clip = p; }
        const g = document.createRange(); g.selectNodeContents(e); const rr = svg ? [r] : [...g.getClientRects()].filter((q) => q.width > 1); if (!rr.length) continue;
        const re = Math.max(...rr.map((q) => q.right)), li = Math.min(...rr.map((q) => q.left)), s = tx.slice(0, 60);
        if (!rollt && (re > mr.right + 2 || li < mr.left - 2)) F.add(`ragt hinaus: ${s} [${Math.round(Math.max(re - mr.right, mr.left - li))} px]`);
        if (!svg && /hidden|clip/.test(cs.overflowX) && e.scrollWidth > e.clientWidth + 1) F.add(`abgeschnitten: ${s} [${e.scrollWidth}>${e.clientWidth}]`);
        else if (clip && !rollt && re > clip.getBoundingClientRect().right + 1.5) F.add(`abgeschnitten: ${s} [${Math.round(re - clip.getBoundingClientRect().right)} px]`);
        if (!svg) for (const q of rr) html.push([q, s, e]);
        if (svg && e.tagName.toLowerCase() === "text") { const S = e.ownerSVGElement; if (!svgT.has(S)) svgT.set(S, []); svgT.get(S).push([r, s]); }
      }
      for (let i = 0; i < html.length; i++) for (let j = i + 1; j < html.length; j++) { const [p, s, e] = html[i], [q, z, f] = html[j]; if (e === f || e.contains(f) || f.contains(e)) continue;
        if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 5) F.add(`liegt aufeinander: ${s} + ${z}`); }
      for (const a of svgT.values()) for (let i = 0; i < a.length; i++) for (let j = i + 1; j < a.length; j++) {
        const p = a[i][0], q = a[j][0], bx = Math.min(p.right, q.right) - Math.max(p.left, q.left), by = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        if (bx > 2 && by > 3 && bx * by > 0.18 * Math.min(p.width * p.height, q.width * q.height)) F.add(`liegt aufeinander: ${a[i][1]} + ${a[j][1]}`);
      }
    }
    return [...F];
  };
})();
