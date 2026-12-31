// 1.3.5 (23.12.2026): Befunde aus dem Vergleich der echten Boards mit den Rohdaten.
//   node card_test13.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
// Die Uhr ist virtuell (vor(ms)); Start ist der 23.12.2026, 17:00 Uhr.
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = (ms = 25) => new Promise((r) => setTimeout(r, ms));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i != null ? " – " + i : ""}`); };
const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window;
w.eval(`{ const D = Date; let off = ${Date.parse("2026-12-23T17:00:00+01:00")} - D.now(); window.__vor = (ms) => { off += ms; }; window.__stell = (t) => { off = t - D.now(); }; const N = () => D.now() + off;
  window.Date = class extends D { constructor(...a) { if (a.length) super(...a); else super(N()); } static now() { return N(); } }; Date = window.Date; }`);
w.ResizeObserver = class { constructor(f) { this.f = f; } observe() { w.setTimeout(() => this.f && this.f([{ contentRect: { width: 800 } }]), 0); } disconnect() { this.f = null; } };   /* wie im Browser: meldet die Breite einmal von selbst */ w.CSSStyleSheet.prototype.replaceSync = w.CSSStyleSheet.prototype.replaceSync || function () {};
w.eval(`customElements.define("ha-form", class extends HTMLElement {}); customElements.define("ha-entity-picker", class extends HTMLElement {}); window.loadCardHelpers = async () => ({ createCardElement: async () => ({ constructor: {} }) });`);
w.eval(src);
const jetzt = () => w.Date.now(), vor = (ms) => w.__vor(ms);
const z = (s, u = "W", a = {}) => ({ state: String(s), attributes: { unit_of_measurement: u, friendly_name: "Name", ...a }, last_changed: new Date(jetzt() - 3600e3).toISOString(), last_updated: new Date(jetzt()).toISOString() });
const hass = (states, callWS = async () => ({}), mehr = {}) => ({ states, callWS, callService: async () => {}, entities: {}, config: { time_zone: "Europe/Berlin" }, language: "de", locale: { language: "de" },
  connection: { subscribeMessage: () => Promise.resolve(() => {}) }, ...mehr });
async function karte(mod, h) { const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el); el.setConfig({ modules: [mod] }); el.hass = h; for (let i = 0; i < 6; i++) await tick(); el.hass = { ...h }; for (let i = 0; i < 4; i++) await tick(); return el; }
async function weiter(el, h, ms) { vor(ms); el.hass = { ...h }; for (let i = 0; i < 6; i++) await tick(); }
const wurzel = (el) => { const m = el.shadowRoot.querySelector(".mod"); return m.shadowRoot || m; };
const text = (el) => { const r = wurzel(el).cloneNode ? [...wurzel(el).children].filter((x) => x.tagName !== "STYLE").map((x) => x.textContent).join(" ") : ""; return r.replace(/\s+/g, " "); };
const reihe = (m, wert = () => 5, luecke) => { const st = { "5minute": 300e3, hour: 3600e3, day: 864e5, month: 30 * 864e5 }[m.period], o = {}, ende = m.end_time ? Date.parse(m.end_time) : jetzt();
  for (const id of m.statistic_ids || []) { o[id] = []; for (let t = Math.ceil(Date.parse(m.start_time) / st) * st, i = 0; t < ende && i < 9000; t += st, i++) if (!luecke || !luecke(t)) { const v = wert(id, i, t); o[id].push({ start: t, end: t + st, mean: v, min: v, max: v, change: v, sum: i, state: i }); } } return o; };
const stat = (f, l) => async (m) => (/statistics_during/.test(m.type) ? reihe(m, f, l) : {});
const ERWARTET = 45;
(async () => {
  await w.customElements.whenDefined("energie-atlas"); await tick(50);
  const Z = 'sun.sun', nacht = { [Z]: z("below_horizon", "", {}) }, tag = { [Z]: z("above_horizon", "", {}) };

  /* ---- Editor: auf-/zugeklappt wandert mit ---- */
  {
    const ed = w.document.createElement("energie-atlas-editor"); ed.hass = hass({}); w.document.body.appendChild(ed);
    ed.setConfig({ type: "custom:energie-atlas", modules: [{ type: "tiles", name: "", tiles: [{ name: "K1", entity: "sensor.a" }, { name: "K2", entity: "sensor.b" }] }, { type: "graph", name: "G", series: [] }, { type: "matrix", name: "M", columns: [], rows: [] }] }); await tick(30);
    const auf = () => [...ed.shadowRoot.children].filter((x) => x.classList.contains("item")).slice(2).map((x) => !x.classList.contains("closed"));
    const kopfz = (i) => [...ed.shadowRoot.children].filter((x) => x.classList.contains("item")).slice(2)[i].querySelector(".ih"), knopf = (i, t2) => [...kopfz(i).querySelectorAll("button")].find((b) => b.title === t2);
    kopfz(1).click(); const v = auf().join(); knopf(1, "nach oben").click(); await tick(20);
    ok("Editor: offenes Modul bleibt nach „nach oben“ offen", v === "false,true,false" && auf().join() === "true,false,false", `${v} -> ${auf().join()}`);
    knopf(1, "entfernen").click(); await tick(20); ok("Editor: Entfernen lässt das offene Modul offen", auf().join() === "true,false", auf().join());
    knopf(0, "entfernen").click(); await tick(20); ok("Editor: wird das offene Modul entfernt, klappt kein anderes auf", auf().join() === "false", auf().join()); ed.remove();
  }
  {
    const ed = w.document.createElement("energie-atlas-editor"); ed.hass = hass({}); w.document.body.appendChild(ed);
    ed.setConfig({ type: "custom:energie-atlas", modules: [{ type: "gauges", gauges: [] }, { type: "tiles", tiles: [{ name: "K1", entity: "sensor.a" }, { name: "K2", entity: "sensor.b" }] }] }); await tick(30);
    const mods = () => [...ed.shadowRoot.children].filter((x) => x.classList.contains("item")).slice(2), k = (m, i) => [...mods()[m].querySelectorAll(".body .item")][i];
    k(1, 1).querySelector(".ih").click(); [...mods()[1].querySelector(".ih").querySelectorAll("button")].find((b) => b.title === "nach oben").click(); await tick(20);
    ok("Editor: auch eine offene Kachel im verschobenen Modul bleibt offen", !k(0, 1).classList.contains("closed") && k(0, 0).classList.contains("closed")); ed.remove();
  }

  /* ---- Zahlen: kein „-0“ ---- */
  { const el = await karte({ type: "tiles", tiles: [{ entity: "sensor.a", name: "A", decimals: 0 }, { entity: "sensor.b", name: "B", decimals: 1 }, { entity: "sensor.c", name: "C", decimals: 1 }] }, hass({ "sensor.a": z(-0.3), "sensor.b": z(-0.04), "sensor.c": z(-0.06) })); const t = text(el);
    ok("Kachel: -0,3 W gerundet ist „0“, nicht „-0“", !/-0(?![,\d])|-0,0(?!\d)/.test(t) && /-0,1/.test(t), t.trim()); el.remove(); }
  { const el = await karte({ type: "mst-fleet", units: [{ name: "A", soc: "sensor.s", power: "sensor.p", capacity_kwh: 2 }] }, hass({ "sensor.s": z(50, "%"), "sensor.p": z(-0.3) })); ok("mst-fleet: kein „-0 W“", !/-0 W/.test(text(el)), (text(el).match(/Netto-Leistung alle Marstek [^ ]+ W/) || [""])[0]); el.remove(); }

  /* ---- Kacheln: lange Werte ---- */
  { const el = await karte({ type: "tiles", columns: 4, tiles: [{ entity: "sensor.a", name: "Einspeisung dieses Jahr", decimals: 0 }, { entity: "sensor.t", name: "T" }] }, hass({ "sensor.a": z(13617, "kWh"), "sensor.t": z("18 °C reduziert · 21 °C normal", "") }));
    const v = [...wurzel(el).querySelectorAll(".tv")], n = v.map((x) => parseFloat(x.style.getPropertyValue("--n"))); ok("Kachel: Breite des Werts wird mitgegeben, langer Text darf zwei Zeilen", n[0] > 4 && n[0] < 7 && !v[0].classList.contains("lg") && v[1].classList.contains("lg"), n.join(" / ")); el.remove(); }

  { const el = await karte({ type: "tiles", tiles: [{ entity: "sensor.v", name: "V" }, { entity: "sensor.d", name: "D" }, { entity: "sensor.n", name: "N" }] }, hass({ "sensor.v": z("0.1.22", ""), "sensor.d": z("2026-12-04", ""), "sensor.n": z("1e3", "W") })); ok("Kachel: Version und Datum sind Text, keine Zahl („0,1“)", /0\.1\.22/.test(text(el)) && /2026-12-04/.test(text(el)) && /1\.000 W/.test(text(el)), text(el).trim()); el.remove(); }
  { const el = await karte({ type: "allround-kacheln", tiles: [{ entity: "sensor.v", name: "V" }, { entity: "sensor.n", name: "N" }] }, hass({ "sensor.v": z("0.1.22", ""), "sensor.n": z("12.5", "W") })); ok("Allrounder-Kachel: ebenso", /0\.1\.22/.test(text(el)) && /12,5/.test(text(el)), text(el).trim()); el.remove(); }

  /* ---- Graph ---- */
  const monate = (werte) => async (m) => { const o = {}; for (const id of m.statistic_ids || []) o[id] = m.period === "month" ? werte.map((c, i) => { const s = new w.Date(2026, 11 - werte.length + i, 1).getTime(); return { start: s, end: new w.Date(2026, 12 - werte.length + i, 1).getTime(), change: c, sum: 0, state: 0 }; }) : []; return o; };
  const gr = (el) => { const r = wurzel(el), sv = r.querySelector("svg") || r; return { t: text(el), sk: [...r.querySelectorAll(".sc, .scl, .sk")].map((x) => x.textContent), q: [...r.querySelectorAll(".qi")].map((x) => x.title).join(" | ") }; };
  { const el = await karte({ type: "graph", range: "last:12mo", show_scale: true, period: "month", style: "bar", series: [{ entity: "sensor.z", name: "Z", change: true }] }, hass({ "sensor.z": z(1000, "kWh", { state_class: "total_increasing" }) }, monate([100, 200, -19007, 150, 120, 90])));
    const D = el._mods[0].m.data, v = D.series[0].v.filter((x) => x != null); ok("Graph: Rücksprung eines Zählers (total_increasing) ist eine Lücke", !v.some((x) => x < 0) && v.includes(200) && v.includes(150), v.join(" ")); ok("Graph: … mit sichtbarem Hinweis", /Zähler-Rücksprung am \d\d\.\d\d\. um 19\.007 kWh/.test(el._mods[0].m.qnote.map((x) => x.t).join())); el.remove(); }
  { const el = await karte({ type: "graph", range: "last:12mo", period: "month", style: "bar", series: [{ entity: "sensor.zt", name: "Z", change: true }] }, hass({ "sensor.zt": z(1000, "€", { state_class: "total" }) }, monate([100, 200, -500, 150])));
    ok("Graph: „total“ (z. B. Kontostand) darf negativ sein", el._mods[0].m.data.series[0].v.includes(-500)); el.remove(); }
  { const el = await karte({ type: "graph", hours: 24, show_scale: true, style: "line", series: [{ entity: "sensor.a", name: "A" }] }, hass({ "sensor.a": z(5) }, stat((id, i) => 3 + (i % 40)))); const t = [...wurzel(el).querySelectorAll("*")].filter((x) => !x.children.length).map((x) => x.textContent.trim()).filter((x) => /^-\d/.test(x)); ok("Graph: lauter positive Werte – Skala beginnt nicht unter 0", !t.length, t.join(" ") || "ok"); el.remove(); }

  /* ---- Datenquelle extern: gemeinsamer Zwischenspeicher ---- */
  const DS = { dienst: "pyscript.ltss_series" }, stand = { "sensor.z1": (t) => 1000 + (t - Date.parse("2026-12-01")) / 36e5 * 0.5, "sensor.z2": (t) => 500 + (t - Date.parse("2026-12-01")) / 36e5 * 0.1 };
  let rufe = [], kaputt = false;
  const db = async (m) => { if (m.type !== "call_service") return {}; rufe.push(m.service_data); if (kaputt) throw new Error("weg"); const a = Date.parse(m.service_data.start), b = Math.min(Date.parse(m.service_data.end), jetzt()), d = []; for (let t = Math.ceil(a / 3e5) * 3e5; t <= b; t += 3e5) d.push([t, stand[m.service_data.sensor_id](t)]); return { response: { data: d } }; };
  const WRS = [{ name: "WR 1", kwp: 3, power: "sensor.p1", quelle: "extern", zaehler: "sensor.z1", energy: ["", "", "", ""] }, { name: "WR 2", kwp: 0.9, power: "sensor.p2", quelle: "extern", zaehler: "sensor.z2", energy: ["", "", "", ""] }];
  const board = async (h) => { const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el); el.setConfig({ datenquelle: DS, modules: [{ type: "wr-overview", inverters: WRS, total_power: "", total_energy: [] }, { type: "wr-compare", inverters: WRS }, { type: "wr-unit", ...WRS[0] }, { type: "wr-unit", ...WRS[1] },
    { type: "energie-kwh", cols: ["Heute", "7 Tage"], ranges: ["today", "last:7d"], rows: [{ name: "Z1", quelle: "extern", zaehler: "sensor.z1", ents: ["", ""] }] }] }); el.hass = h; for (let i = 0; i < 12; i++) await tick(2); el.hass = { ...h }; for (let i = 0; i < 6; i++) await tick(2); return el; };
  const Hx = hass({ ...nacht, "sensor.p1": z(16), "sensor.p2": z(120), "sensor.z1": z(1, "kWh"), "sensor.z2": z(1, "kWh") }, db);
  {
    const el = await board(Hx), n1 = rufe.length, alt = 2 * 2 + 2 * 5 + 2 * 5 + 3;
    ok("extern: fünf Module teilen sich die Abfragen (je Zähler: letzter Stand + 3 Zeiträume)", n1 <= 8 && n1 >= 6, `${n1} statt ${alt}`);
    const S0 = el._mods[1].el.shadowRoot, zeile = (i) => [...S0.querySelectorAll(".tr:not(.h):not(.sum)")][i].textContent.replace(/\s+/g, " ");
    const heute = 17 * 0.5; ok("extern: „heute“ aus der Abfrage des letzten Stands stimmt", zeile(0).includes((heute / 3).toFixed(2).replace(".", ",")), zeile(0)); ok("extern: 7 Tage stimmen", zeile(0).includes((168 * 0.5 / 3).toFixed(2).replace(".", ",")), zeile(0));
    rufe = []; await weiter(el, Hx, 301e3); for (let i = 0; i < 8; i++) await tick(2); ok("extern: nach 5 min nur der letzte Stand je Zähler neu", rufe.length >= 2 && rufe.length <= 4, rufe.length + " Abfragen");
    rufe = []; await weiter(el, Hx, 3700e3); for (let i = 0; i < 8; i++) await tick(2); ok("extern: Stände vergangener Tage bleiben, nach 1 h fragt nur der letzte Stand neu (bis 1.5.4 alle)", rufe.length >= 2 && rufe.length <= 4, rufe.length + " Abfragen");
    ok("wr-overview: Eigenverbrauch nach Sonnenuntergang ist nicht „aktiv“, der Speicher-Wechselrichter schon", /1 von 2 aktiv/.test(el._mods[0].el.shadowRoot.textContent), (el._mods[0].el.shadowRoot.textContent.match(/\d von \d aktiv/) || [""])[0]);
    kaputt = true; rufe = []; await weiter(el, Hx, 301e3); for (let i = 0; i < 8; i++) await tick(2); const f1 = rufe.length; kaputt = false; rufe = []; await weiter(el, Hx, 301e3); for (let i = 0; i < 8; i++) await tick(2);
    ok("extern: Fehler wird nicht gespeichert, nächste Runde fragt neu", f1 > 0 && rufe.length > 0 && !/nicht erreichbar/.test(el._mods[1].el.shadowRoot.innerHTML), `${f1} / ${rufe.length}`); el.remove();
  }
  { const el = await karte({ type: "wr-overview", inverters: [{ name: "A", kwp: 3, power: "sensor.p" }, { name: "B", kwp: 3, power: "sensor.q" }] }, hass({ ...tag, "sensor.p": z(45), "sensor.q": z(12) })); ok("wr-overview: tagsüber zählt ab 1 % der Nennleistung", /1 von 2 aktiv/.test(text(el)), (text(el).match(/\d von \d aktiv/) || [""])[0]); el.remove(); }

  /* ---- Sigenergy ---- */
  const sig = async (mehr) => { const st = { "sensor.ac": z(-109), "sensor.bat": z(0), "sensor.soc": z(10, "%"), "sensor.run": z("running", ""), "sensor.grid": z("on_grid", ""), "sensor.ems": z("max_self_consumption", ""), "sensor.a1": z("No Problem", ""), "sensor.a7": z("Unknown Alarm", ""), ...mehr };
    return karte({ type: "sig-hero", strings: [], ac_power: "sensor.ac", battery_power: "sensor.bat", soc: "sensor.soc", running: "sensor.run", grid_status: "sensor.grid", ems_mode: "sensor.ems", alarms: ["sensor.a1", "sensor.a7"] }, hass(st)); };
  const q = (el, id) => wurzel(el).getElementById(id);
  { const el = await sig({}); ok("sig-hero: neue Zustände (on_grid …) sind übersetzt", /In Betrieb/.test(text(el)) && /Netzparallel/.test(text(el)) && /Max\. Eigenverbrauch/.test(text(el)), text(el).slice(0, 160)); ok("sig-hero: on_grid ist grün", q(el, "p-grid").classList.contains("ok"));
    ok("sig-hero: „Unknown Alarm“ ist ein gelber Hinweis, kein Alarm", /1 unbekannte Meldung/.test(q(el, "p-alarm").textContent) && q(el, "p-alarm").classList.contains("warn")); ok("sig-hero: Akku ruht, 109 W aus dem Netz = Eigenbedarf", q(el, "l-ac").textContent === "Eigenbedarf", q(el, "l-ac").textContent); el.remove(); }
  { const el = await sig({ "sensor.a1": z("Over Temperature", ""), "sensor.bat": z(900) }); ok("sig-hero: ein bekannter Alarm bleibt rot", /1 Alarm/.test(q(el, "p-alarm").textContent) && q(el, "p-alarm").classList.contains("bad")); ok("sig-hero: Akku lädt aus dem Netz = AC-Laden", q(el, "l-ac").textContent === "AC-Laden"); el.remove(); }
  { const el = await sig({ "sensor.grid": z("On Grid", ""), "sensor.run": z("Running", "") }); ok("sig-hero: alte Schreibweise geht weiter", q(el, "p-grid").classList.contains("ok") && /In Betrieb/.test(text(el))); el.remove(); }

  /* ---- Achsen ---- */
  { const el = await karte({ type: "energie-trend", hours: 6, series: [{ entity: "sensor.a", name: "A", color: "#111" }] }, hass({ "sensor.a": z(500) }, stat((id, i) => (i % 2 ? 2400 : 100)))); const t = [...wurzel(el).querySelectorAll("svg text")].map((x) => x.textContent).filter((x) => /k$/.test(x)); ok("Achse: kein Wert doppelt", new Set(t).size === t.length && t.length > 1, t.join(" ")); el.remove(); }

  /* ---- Zähler: Schaltjahr ---- */
  { const J = (y, m, d) => new w.Date(y, m, d).getTime(), rows = []; for (let t = J(2023, 9, 1); t < jetzt(); t += 864e5) rows.push({ start: t, end: t + 864e5, sum: t < J(2024, 3, 1) - 1 ? 0 : 100, state: 0 });
    for (const r of rows) r.sum = Math.max(0, (r.end - J(2023, 9, 1)) / 864e5); const el = await karte({ type: "zaehler-kurve", medium: "wasser", entity: "sensor.w", jahre: 3 }, hass({ "sensor.w": z(1, "m³") }, async () => ({ "sensor.w": rows })));
    const t = [...wurzel(el).querySelectorAll("title")].map((x) => x.textContent).find((x) => /Ende Mär/.test(x)) || "", v = (/2024: ([\d,]+)/.exec(t) || [])[1]; ok("Zählerkurve: Ende März 2024 sind 91 Tage, nicht 90", Math.abs(parseFloat((v || "0").replace(",", ".")) - 91) < 0.15, t.replace(/\n/g, " · ")); el.remove(); }

  /* ---- Aquarium-Pumpe ---- */
  const plan = [{ start: 600, end: 1178, mode: "auto", value: 100 }, { start: 1178, end: 1201, mode: "auto", value: 100 }, { start: 1201, end: 600, mode: "auto", value: 45 }];
  const pumpe = (s) => ({ "sensor.plan": z(3, "", { schedule: s }), "switch.p": z("on", ""), "select.m": z("auto", "") });
  { const el = await karte({ type: "aq-pump", pumpe: "switch.p", pumpe_plan: "sensor.plan", pumpe_modus: "select.m" }, hass(pumpe(plan))); ok("aq-pump: nächste echte Änderung (20:01 → 45 %)", /ab 20:01 → 45 %/.test(text(el)), (text(el).match(/ab \d\d:\d\d → \d+ %/) || [""])[0]); el.remove(); }
  { const el = await karte({ type: "aq-pump", pumpe: "switch.p", pumpe_plan: "sensor.plan" }, hass(pumpe(plan.map((x) => ({ ...x, value: 80 }))))); ok("aq-pump: immer gleiche Drehzahl – kein „ab …“ und kein Hänger", /laut Zeitplan/.test(text(el))); el.remove(); }
  { const el = await karte({ type: "aq-pump", pumpe: "switch.p", pumpe_plan: "sensor.plan" }, hass(pumpe([{ start: 600, end: 1440, mode: "auto", value: 80 }, { start: 0, end: 600, mode: "stop", value: 80 }]))); ok("aq-pump: Wechsel um Mitternacht, Stopp = 0 %", /ab 00:00 → 0 %/.test(text(el)), (text(el).match(/ab \d\d:\d\d → \d+ %/) || [""])[0]); el.remove(); }
  { const h = pumpe([{ start: 600, end: 1440, mode: "stop", value: 80 }, { start: 0, end: 600, mode: "auto", value: 80 }]), wert = (el) => (text(el).match(/(?:Drehzahl jetzt|Strömungspumpe|Pumpe)\s*(\d+)\s*%/) || [])[1];
    const el = await karte({ type: "aq-pump", pumpe: "switch.p", pumpe_plan: "sensor.plan" }, hass(h)); ok("aq-pump: Abschnitt „Stopp“ zeigt jetzt 0 %, nicht den Planwert", wert(el) === "0", wert(el)); el.remove();
    const e2 = await karte({ type: "aq-hero", pumpe: "switch.p", pumpe_plan: "sensor.plan", pumpe_modus: "select.m" }, hass(h)); ok("aq-hero: Abschnitt „Stopp“ zeigt 0 %", wert(e2) === "0", wert(e2)); e2.remove(); }
  { const h = pumpe(plan); h["sensor.plan"].attributes.timer_on = false; h["number.d"] = z(55, "%");
    const el = await karte({ type: "aq-pump", pumpe: "switch.p", pumpe_plan: "sensor.plan", pumpe_drehzahl: "number.d" }, hass(h)), t = text(el);
    ok("aq-pump: Zeitplan der Pumpe ausgeschaltet – eingestellte Drehzahl statt Planwert", /Drehzahl jetzt\s*55\s*%/.test(t) && /Zeitplan aus – feste Drehzahl/.test(t) && !/ab \d\d:\d\d →/.test(t), (t.match(/Drehzahl jetzt.{0,60}/) || [""])[0]); el.remove(); }

  /* ---- Heatmap: Monat nach einer Lücke ---- */
  { const mon = [[2025, 7, 100], [2025, 8, 110], [2025, 10, 400], [2025, 11, 120], [2026, 0, 130]].map(([y, m, c]) => ({ start: new w.Date(y, m, 1).getTime(), end: new w.Date(y, m + 1, 1).getTime(), change: c }));
    const el = await karte({ type: "verbrauch-heatmap", entity: "sensor.k", name: "H", jahre: 2 }, hass({ "sensor.k": z(1, "kWh") }, async () => ({ "sensor.k": mon }))); const c = (k) => wurzel(el).querySelector(`[data-k="${k}"]`);
    ok("Heatmap: Monat nach der Lücke ist gekennzeichnet", c("2025-10").classList.contains("lu") && /enthält auch Okt 2025/.test(c("2025-10").title), c("2025-10").title); ok("Heatmap: … und bestimmt nicht die Farbskala", /, ?1(\.00)?\)/.test(c("2026-0").getAttribute("style")), c("2026-0").getAttribute("style")); ok("Heatmap: Monate ohne Lücke bleiben ohne Zeichen", !c("2025-11").classList.contains("lu")); el.remove(); }

  /* ---- Wetter ---- */
  { const el = await karte({ type: "wx-now", temp: "sensor.t", weather: "weather.w", sun: Z }, hass({ ...nacht, "sensor.t": z(3, "°C"), "weather.w": z("clear-night", "") })); ok("wx-now: klare Nacht heißt „Klar“", /Klar/.test(text(el)) && !/clear-night/.test(text(el))); el.remove(); }
  { const fc = [0, 1, 2, 3].map((i) => ({ datetime: new Date(jetzt() + i * 36e5).toISOString(), condition: "rainy", temperature: 5 + i, precipitation: i })); const el = await karte({ type: "wx-forecast", weather: "weather.w" }, hass({ "weather.w": z("rainy", "") }, async () => ({}), { connection: { subscribeMessage: async (cb) => { setTimeout(() => cb({ forecast: fc }), 0); return () => {}; } } })); await tick(20);
    ok("wx-forecast: ohne Regenwahrscheinlichkeit zeigen die Balken die Menge", /Regenmenge/.test(text(el)) && [...wurzel(el).querySelectorAll("svg rect")].some((x) => parseFloat(x.getAttribute("height")) > 5)); el.remove(); }

  /* ---- Strom: Hochrechnung am Jahresanfang ---- */
  w.__stell(Date.parse("2027-01-20T12:00:00+01:00"));
  { const J = (y, m, d) => new w.Date(y, m, d).getTime(), rows = (f) => { const o = []; let s = 0; for (let t = J(2024, 0, 1); t < jetzt(); t += 864e5) { s += f(new w.Date(t).getMonth()); o.push({ start: t, end: t + 864e5, sum: s, state: s }); } return o; };
    const el = await karte({ type: "strom-jahr-kpi", bezug: "sensor.b", einspeisung: "sensor.e" }, hass({ "sensor.b": z("x", "kWh"), "sensor.e": z("x", "kWh") }, async () => ({ "sensor.b": rows(() => 5), "sensor.e": rows((m) => (m === 0 ? 0.1 : m > 2 && m < 9 ? 60 : 5)) })));
    const t = text(el); ok("Jahresrückblick im Januar: Hochrechnung ist als unsicher gekennzeichnet", /noch unsicher: 2026 fielen bis heute erst 5 % des Bezugs und unter 1 % der Einspeisung an/.test(t), (t.match(/noch unsicher[^·]*an/) || [t.slice(-200)])[0]); ok("Jahresrückblick: unter 1 % steht „–“ statt einer Fantasiezahl", /Einspeisung ?– ?kWh/.test(t)); el.remove(); }

  /* ---- Netzwerk, Solar ---- */
  { const p = (bad, gut = 1e6) => z(1, "Mbit/s", { link_status: "1000M Full", rx_bad: bad, tx_bad: 0, rx_good: gut, tx_good: 0, rx_mbps: 1, tx_mbps: 0 }); const el = await karte({ type: "net-topology", tree: { name: "Box", children: [{ name: "Gut", port: "sensor.g" }, { name: "Schlecht", port: "sensor.s" }, { name: "Viele", port: "sensor.v" }] } }, hass({ "sensor.g": p(2), "sensor.s": p(500), "sensor.v": p(49111, 5e9) }));
    ok("net-topology: 2 Fehler unter 1 Mio. Paketen sind keine Warnung, 0,05 % oder 49.111 Stück schon", /Paketfehler: Schlecht \(500\), Viele \(49111\)/.test(text(el)) && !/Gut \(2\)/.test(text(el)), (text(el).match(/Paketfehler[^·]*/) || [""])[0]); el.remove(); }
  { const el = await karte({ type: "slc-generators", items: [{ name: "Ohne", power: "sensor.p" }, { name: "Mit", power: "sensor.p", today: "sensor.t" }] }, hass({ "sensor.p": z(5), "sensor.t": z(2, "kWh") })); ok("slc-generators: ohne Tagessensor kein einsames „kWh“", !/–kWh/.test(text(el).replace(/\s/g, "")), text(el).slice(0, 90)); el.remove(); }

  const gut = ergebnisse.filter(Boolean).length;
  console.log(`\n${gut}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  setTimeout(() => process.exit(gut === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1), 50);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
