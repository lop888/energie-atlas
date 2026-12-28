// Läuft in der Seite (Chromium): nachgebildetes Home Assistant für die Card.
// window.__mk(opt) -> hass-Objekt; opt = { zust: "normal"|"weg"|"leer"|"text"|"negativ"|"riesig"|"html",
//                                          daten: "normal"|"leer"|"luecken"|"kaputt"|"ausreisser"|"fehler"|"haengt", tz }
(() => {
  const XSS = `<img src=x onerror="window.__xss=(window.__xss||0)+1"><script>window.__xss=99</script>`;
  window.__xss = 0;
  window.__ws = { offen: 0, gesamt: 0, typen: {}, nachEntfernen: 0, entfernt: false, abos: 0, abgemeldet: 0, dienste: [] };
  window.__fehler = [];
  window.addEventListener("error", (e) => { if (!/ResizeObserver loop/.test(e.message || "")) window.__fehler.push("error: " + (e.message || e)); });
  window.addEventListener("unhandledrejection", (e) => window.__fehler.push("rejection: " + ((e.reason && (e.reason.stack || e.reason.message)) || e.reason)));

  // feste Pseudozufallszahlen: gleiche Eingabe -> gleiche Daten
  const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; };

  const EINHEITEN = [["W", "power"], ["kWh", "energy"], ["°C", "temperature"], ["%", "humidity"], ["V", "voltage"], ["A", "current"],
    ["hPa", "pressure"], ["m³", "gas"], ["L", "water"], ["km/h", "wind_speed"], ["mm", "precipitation"], ["lx", "illuminance"],
    ["€", "monetary"], ["Hz", "frequency"], ["Mbit/s", "data_rate"], ["GB", "data_size"]];

  function zustand(id, i, art) {
    const [u, dc] = EINHEITEN[i % EINHEITEN.length];
    let s = String(Math.round((10 + hash(id) * 4000) * 10) / 10);
    if (art === "weg") s = i % 2 ? "unavailable" : "unknown";
    else if (art === "leer") s = "";
    else if (art === "text") s = ["abc", "nan", "None", "null", "1,5", "12 W", " 7 ", "0x1F", "on"][i % 9];   // "nan"/"inf": so schreibt Python (HA) sie – ein "NaN" in der Anzeige stammt dann sicher aus der Card
    else if (art === "negativ") s = String(-Math.round(hash(id) * 5000 * 100) / 100);
    else if (art === "riesig") s = ["1e15", "99999999999", "0.000000001", "1e-9", "-1e12", "inf", "0", "-0"][i % 8];
    else if (art === "html") s = XSS;
    const name = art === "html" ? "Name " + XSS : "Fühler " + id.split(".")[1];
    const jetzt = new Date(Date.now() - 60000 * (1 + (i % 50))).toISOString();
    return { entity_id: id, state: s, attributes: { unit_of_measurement: art === "html" ? XSS : u, device_class: dc, friendly_name: name,
      state_class: u === "kWh" || u === "m³" || u === "L" ? "total_increasing" : "measurement", wert: art === "html" ? XSS : 5 },
      last_changed: jetzt, last_updated: jetzt };
  }

  function staaten(art) {
    const st = {};
    for (let i = 0; i < 60; i++) { const id = `sensor.p${i}`; st[id] = zustand(id, i, art); }
    for (let i = 0; i < 6; i++) st[`binary_sensor.b${i}`] = { entity_id: `binary_sensor.b${i}`, state: art === "weg" ? "unavailable" : (i % 2 ? "on" : "off"),
      attributes: { friendly_name: art === "html" ? XSS : "Melder " + i, device_class: ["door", "window", "motion", "problem", "connectivity", "battery"][i] },
      last_changed: new Date(Date.now() - 3600e3 * i).toISOString(), last_updated: new Date().toISOString() };
    for (let i = 0; i < 5; i++) st[`sensor.akku${i}`] = { entity_id: `sensor.akku${i}`, state: art === "weg" ? "unavailable" : art === "html" ? XSS : String([5, 18, 45, 80, 100][i]),
      attributes: { device_class: "battery", unit_of_measurement: "%", friendly_name: art === "html" ? XSS : "Akku " + i }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() };
    st["sun.sun"] = { entity_id: "sun.sun", state: art === "weg" ? "unavailable" : "above_horizon", attributes: { elevation: 12.3, azimuth: 181.2,
      next_rising: new Date(Date.now() + 8 * 3600e3).toISOString(), next_setting: new Date(Date.now() + 3 * 3600e3).toISOString(),
      next_dawn: new Date(Date.now() + 7 * 3600e3).toISOString(), next_dusk: new Date(Date.now() + 4 * 3600e3).toISOString(), next_noon: new Date(Date.now() + 20 * 3600e3).toISOString(),
      rising: false, friendly_name: "Sonne" }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() };
    st["weather.home"] = { entity_id: "weather.home", state: art === "weg" ? "unavailable" : art === "html" ? XSS : "partlycloudy", attributes: { temperature: 7.2, humidity: 81, pressure: 1013.2,
      wind_speed: 14, wind_bearing: 220, temperature_unit: "°C", friendly_name: "Zuhause", supported_features: 3 }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() };
    st["todo.liste"] = { entity_id: "todo.liste", state: "2", attributes: { friendly_name: "Liste", supported_features: 15 }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() };
    for (const d of ["input_number.n0", "number.n1", "switch.s0", "input_boolean.i0", "input_datetime.d0", "input_text.t0", "input_select.a0", "climate.c0", "person.p0"]) {
      const dom = d.split(".")[0];
      st[d] = { entity_id: d, state: art === "weg" ? "unavailable" : art === "html" ? XSS : { input_number: "12.5", number: "40", switch: "on", input_boolean: "off", input_datetime: "2026-01-01",
        input_text: "frei", input_select: "A", climate: "heat", person: "home" }[dom],
        attributes: { friendly_name: art === "html" ? XSS : "Ding " + d, min: 0, max: 100, step: 0.5, unit_of_measurement: "€", options: ["A", "B"], current_temperature: 21.3, temperature: 22, hvac_action: "heating",
          has_date: true, has_time: false, year: 2026, month: 1, day: 1 }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() };
    }
    return st;
  }

  const SCHRITT = { "5minute": 300e3, hour: 3600e3, day: 86400e3, week: 7 * 86400e3, month: 30 * 86400e3 };
  // Kalendergrenzen in der Zeitzone von Home Assistant (nicht des Browsers): so liefert sie der Recorder
  const ZF = {}; const fmtZ = (tz) => ZF[tz] || (ZF[tz] = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  const teile = (t, tz) => { const o = {}; for (const p of fmtZ(tz).formatToParts(new Date(t))) o[p.type] = +p.value; return o; };
  const versatz = (t, tz) => { const p = teile(t, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(t / 1000) * 1000; };
  const ortszeit = (y, m, d, tz) => { let t = Date.UTC(y, m, d); for (let i = 0; i < 3; i++) t = Date.UTC(y, m, d) - versatz(t, tz); return t; };   // Mitternacht y-m-d in tz
  function raster(t0, t1, period, tz) {
    const out = [];
    if (period === "5minute" || period === "hour") {
      const s = SCHRITT[period]; let t = Math.ceil(t0 / s) * s;
      for (; t < t1 && out.length < 20000; t += s) out.push([t, t + s]);
      return out;
    }
    const p = teile(t0, tz); let y = p.year, m = p.month - 1, d = p.day;
    const weiter = () => { if (period === "month") { m++; d = 1; } else d += period === "week" ? 7 : 1; const n = new Date(Date.UTC(y, m, d)); y = n.getUTCFullYear(); m = n.getUTCMonth(); d = n.getUTCDate(); };
    if (period === "month") d = 1;
    if (period === "week") { while (new Date(Date.UTC(y, m, d)).getUTCDay() !== 1) { const n = new Date(Date.UTC(y, m, d + 1)); y = n.getUTCFullYear(); m = n.getUTCMonth(); d = n.getUTCDate(); } }
    while (ortszeit(y, m, d, tz) < t0) weiter();
    for (let a = ortszeit(y, m, d, tz); a < t1 && out.length < 20000;) { weiter(); const b = ortszeit(y, m, d, tz); out.push([a, b]); a = b; }
    return out;
  }

  function statistik(m, daten, tz) {
    const t0 = new Date(m.start_time).getTime(); const t1 = m.end_time ? new Date(m.end_time).getTime() : Date.now();
    const res = {};
    if (!(t1 > t0)) return res;
    for (const id of m.statistic_ids || []) {
      if (daten === "leer") continue;
      const rows = []; const basis = 1000 + hash(id) * 5000; const jeH = 0.2 + hash(id + "x") * 2;
      for (const [a, b] of raster(t0, t1, m.period || "hour", tz)) {
        if (b > Date.now() + 1) break;                       // HA liefert keine Zukunft
        const k = hash(id + a);
        if (daten === "luecken" && k < 0.25) continue;
        const std = (b - a) / 3600e3; const ch = jeH * std * (0.5 + k);
        const summe = basis + jeH * ((a - 1.6e12) / 3600e3);
        const mittel = 100 + hash(id + "m") * 900 + 200 * Math.sin(a / 7e6) + 50 * k;
        const r = { start: a, end: b, sum: summe + ch, state: summe + ch, change: ch, mean: mittel, min: mittel * 0.8, max: mittel * 1.3, last_reset: null };
        if (daten === "kaputt" || daten === "unmoeglich") {
          const z = Math.floor(k * 8);
          if (z === 0) { r.sum = null; r.state = null; r.change = null; r.mean = null; r.min = null; r.max = null; }
          else if (z === 1) { r.change = -ch * 3; r.sum = summe - 500; r.state = summe - 500; }
          else if (z === 2) { r.mean = null; r.min = null; r.max = null; }
          else if (z === 3) { r.change = 0; r.mean = 0; r.min = 0; r.max = 0; }
          else if (z === 4) { r.change = 1e12; r.mean = 1e12; r.max = 1e12; }
          else if (z === 5) { continue; }
          if (daten === "unmoeglich") {
            if (z === 2) { r.mean = "abc"; r.change = "x"; r.sum = "NaN"; }
            else if (z === 3) { delete r.end; delete r.change; }
            else if (z === 4) { r.start = String(a); }
            else if (z === 6) { r.change = 1e15; r.max = Infinity; r.min = -Infinity; }
          }
        }
        // "ausreisser": sonst normale Daten, aber einzelne Zeilen mit einem Geräte-Unsinnswert (0xFFFFFFFF), wie ihn Modbus-Geräte liefern
        if (daten === "ausreisser" && (rows.length === 3 || Math.floor(k * 40) === 0)) { r.mean = 4294967295; r.max = 4294967295; r.change = 4294967295; r.sum += 4294967295; r.state = r.sum; }
        rows.push(r);
      }
      res[id] = rows;
    }
    if (daten === "unmoeglich" && (m.statistic_ids || []).length > 1) res[m.statistic_ids[0]] = null;
    return res;
  }

  function verlauf(m, daten, art) {
    const t0 = new Date(m.start_time).getTime(); const t1 = m.end_time ? new Date(m.end_time).getTime() : Date.now();
    const res = {};
    for (const id of m.entity_ids || []) {
      if (daten === "leer") continue;
      const rows = []; const n = Math.min(400, Math.max(3, Math.round((t1 - t0) / 600e3)));
      for (let i = 0; i < n; i++) {
        const t = t0 + (t1 - t0) * i / n; const k = hash(id + i);
        if (daten === "luecken" && k < 0.2) { rows.push({ s: k < 0.1 ? "unavailable" : "unknown", lu: t / 1000 }); continue; }
        let s = String(Math.round((500 + 400 * Math.sin(i / 9) + 100 * k) * 10) / 10);
        if (daten === "kaputt") s = ["abc", "", "unknown", "-5", s, s, "unavailable", "0"][Math.floor(k * 8)];
        if (daten === "ausreisser" && i === Math.floor(n / 2)) s = "4294967295";
        if (daten === "unmoeglich") s = ["abc", "", null, "1e400", "-5", s, "unavailable", XSS][Math.floor(k * 8)];
        if (art === "html" && i % 7 === 0) s = XSS;
        const r = { s, lu: t / 1000 }; if (i === 0) r.a = { unit_of_measurement: "W", wert: i }; else if (i % 5 === 0) r.a = { wert: daten === "unmoeglich" ? XSS : i };
        if (daten === "unmoeglich" && i % 11 === 0) delete r.lu;
        rows.push(r);
      }
      res[id] = rows;
    }
    return res;
  }

  window.__raster = raster;   // Zeitraster des Recorders (auch für regeln_seite.js)
  window.__mk = (opt = {}) => {
    const art = opt.zust || "normal"; const daten = opt.daten || "normal";
    /* andere Datenlage: Die Card merkt sich Statistik einige Minuten – sonst käme die Antwort der vorigen Lage */
    const lage = `${art}|${daten}|${opt.tz || ""}`; if (lage !== window.__lageAlt) { window.__lageAlt = lage; const U = (window.energieAtlas || {}).util; if (U && U.vergiss) U.vergiss(); }
    const st = staaten(art);
    const hazone = opt.tz || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const antwort = (m) => {
      const t = m && m.type;
      if (t === "recorder/statistics_during_period") return statistik(m, daten, hazone);
      if (t === "recorder/statistic_during_period") {   // ein Mittelwert über alle Stunden mit Daten
        const v = (statistik({ ...m.fixed_period, statistic_ids: [m.statistic_id], period: "hour" }, daten, hazone)[m.statistic_id] || []).map((r) => r.mean).filter((x) => x != null);
        return daten === "unmoeglich" ? { mean: "abc" } : { mean: v.length ? v.reduce((a, x) => a + x, 0) / v.length : null };
      }
      if (t === "history/history_during_period") return verlauf(m, daten, art);
      if (t === "todo/item/list") return { items: daten === "leer" ? [] : [{ uid: "1", summary: art === "html" ? XSS : "Milch", status: "needs_action", due: "2026-12-31", description: art === "html" ? XSS : "x" },
        { uid: "2", summary: "Brot", status: "completed" }, { uid: "3", summary: daten === "kaputt" ? null : "Abschlag 50 €", status: "needs_action", due: daten === "kaputt" ? "quatsch" : "2027-01-15" }] };
      if (t === "config/label_registry/list") return daten === "leer" ? [] : [{ label_id: "ltss_test", name: art === "html" ? XSS : "Test" }];
      return daten === "unmoeglich" ? null : {};
    };
    const callWS = (m) => {
      const w = window.__ws; w.gesamt++; w.typen[m && m.type] = (w.typen[m && m.type] || 0) + 1; if (w.entfernt) w.nachEntfernen++;
      if (daten === "haengt") return new Promise(() => {});
      w.offen++;
      return new Promise((ok, nok) => setTimeout(() => {
        w.offen--;
        if (daten === "fehler") nok({ code: "unknown_error", message: "Recorder nicht bereit " + XSS }); else { try { ok(antwort(m)); } catch (e) { nok(e); } }
      }, 1));
    };
    const vorhersage = () => daten === "leer" ? [] : Array.from({ length: 6 }, (_, i) => ({ datetime: new Date(Date.now() + i * 86400e3).toISOString(),
      condition: art === "html" ? XSS : ["sunny", "rainy", "cloudy", "snowy", "fog", "quatsch"][i], temperature: daten === "kaputt" ? null : 8 - i, templow: 1 - i, precipitation: i, wind_speed: 10 + i, wind_bearing: 45 * i,
      precipitation_probability: 10 * i }));
    return {
      states: st,
      callWS,
      callService: (...a) => { window.__ws.dienste.push(a.slice(0, 2).join(".")); return daten === "fehler" ? Promise.reject(new Error("Dienst fehlgeschlagen")) : Promise.resolve({}); },
      connection: {
        sendMessagePromise: (m) => {
          const w = window.__ws; w.gesamt++; w.typen["smp:" + (m && m.type)] = (w.typen["smp:" + (m && m.type)] || 0) + 1; if (w.entfernt) w.nachEntfernen++;
          if (daten === "fehler") return Promise.reject({ code: "unknown_error", message: "abgelehnt" });
          if (m && m.type === "config/label_registry/list") return Promise.resolve(antwort(m));
          if (m && m.type === "call_service") { window.__ws.dienste.push(m.domain + "." + m.service); return Promise.resolve({ context: {}, response: daten === "kaputt" ? null : { erklaerung: [], profile: [], ok: true } }); }
          return Promise.resolve(daten === "kaputt" ? null : {});
        },
        subscribeMessage: (cb, m) => {
          const w = window.__ws; w.abos++; w.typen["abo:" + (m && m.type)] = (w.typen["abo:" + (m && m.type)] || 0) + 1; if (w.entfernt) w.nachEntfernen++;
          if (daten === "fehler") return Promise.reject(new Error("Abo abgelehnt"));
          setTimeout(() => { try { cb({ type: m.forecast_type || "daily", forecast: vorhersage() }); } catch (e) { window.__fehler.push("abo-callback: " + (e.stack || e)); } }, 1);
          return Promise.resolve(() => { w.abgemeldet++; });
        },
      },
      config: { time_zone: opt.tz || Intl.DateTimeFormat().resolvedOptions().timeZone, latitude: 52.5, longitude: 13.4, currency: "EUR", unit_system: { temperature: "°C", length: "km" } },
      language: "de", locale: { language: "de", number_format: "language", time_format: "language" },
      user: { name: "Test", is_admin: true }, devices: {}, areas: { keller: { area_id: "keller", name: art === "html" ? XSS : "Keller" } }, entities: {},
      themes: { darkMode: true }, localize: (k) => k,
    };
  };

  // sichtbarer Text samt aller Schattenbäume
  window.__text = (wurzel) => {
    const teile = []; const lauf = (n) => {
      if (n.nodeType === 3) { teile.push(n.textContent); return; }
      if (n.nodeType !== 1 && n.nodeType !== 11) return;
      if (n.nodeType === 1 && (n.tagName === "STYLE" || n.tagName === "SCRIPT")) return;
      if (n.shadowRoot) lauf(n.shadowRoot);
      for (const c of n.childNodes) lauf(c);
    }; lauf(wurzel); return teile.join(" ").replace(/\s+/g, " ").trim();
  };
  window.__suche = (wurzel, sel) => { const out = []; const lauf = (n) => { if (n.querySelectorAll) out.push(...n.querySelectorAll(sel)); const alle = n.querySelectorAll ? n.querySelectorAll("*") : []; for (const e of alle) if (e.shadowRoot) lauf(e.shadowRoot); }; lauf(wurzel.shadowRoot || wurzel); return out; };
  // warten, bis keine Abfrage mehr offen ist und zwei Bilder gezeichnet sind
  window.__ruhe = async (max = 1500) => {
    const ende = performance.now() + max; let still = 0;
    while (performance.now() < ende) {
      await new Promise((r) => setTimeout(r, 4));
      if (window.__ws.offen === 0) { if (++still >= 14) break;   /* rund 70 ms Ruhe: Die Card sammelt Abfragen 20 ms und zeichnet nach einer Antwort leicht verzögert */ } else still = 0;
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  };
})();
