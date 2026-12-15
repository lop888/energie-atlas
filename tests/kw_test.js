const fs = require("fs"); const { JSDOM } = require("jsdom");
const core = fs.readFileSync(process.argv[2], "utf8"), pak = fs.readFileSync(process.argv[3], "utf8");
const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
const fehler = []; w.addEventListener("error", (e) => fehler.push(String(e.message)));
w.eval(core); w.eval(pak);
const tick = () => new Promise((r) => setTimeout(r, 0));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i ? " – " + i : ""}`); };
const ERWARTET = 9;   // so viele Prüfungen muss der Lauf erreichen
(async () => {
  await w.customElements.whenDefined("energie-atlas"); for (let i = 0; i < 3; i++) await tick();
  const now = Date.now(), H = 3600;
  const st = (s, extra = {}) => ({ state: s, attributes: { friendly_name: "x", ...extra }, last_changed: new Date(now).toISOString() });
  const states = {
    "input_boolean.kaltwasser_fliesst_gesamt": st("on"), "input_boolean.kaltwasser_1_fliesst": st("on"), "input_boolean.kaltwasser_2_fliesst": st("off"),
    "input_boolean.kaltwasser_3_fliesst": st("unavailable"), "input_boolean.kaltwasser_4_fliesst": st("off"), "input_boolean.kaltwasser_5_fliesst": st("off"),
    "sensor.keller_kaltwasser_temperatur": st("11.20", { unit_of_measurement: "°C" }), "sensor.keller_kaltwasser_1_max_10m": st("11.60"), "sensor.keller_kaltwasser_1_min_10m": st("11.20"),
    "sensor.keller_kaltwasser_temperatur_2": st("12.00"), "sensor.keller_kaltwasser_2_max_10m": st("12.10"), "sensor.keller_kaltwasser_2_min_10m": st("11.90"),
    "sensor.keller_kaltwasser_temperatur_3": st("unavailable"), "sensor.keller_kaltwasser_3_max_10m": st("unknown"), "sensor.keller_kaltwasser_3_min_10m": st("unknown"),
    "sensor.keller_kaltwasser_temperatur_4": st("12.5"), "sensor.keller_kaltwasser_4_max_10m": st("12.5"), "sensor.keller_kaltwasser_4_min_10m": st("12.4"),
    "sensor.keller_kaltwasser_temperatur_5": st("12.8"), "sensor.keller_kaltwasser_5_max_10m": st("12.9"), "sensor.keller_kaltwasser_5_min_10m": st("12.7"),
  };
  let ws = [];
  const callWS = async (m) => { ws.push(m.type);
    if (m.type === "automation/config") return { config: { variables: { an_abfall_k: 0.3, aus_anstieg_k: 0.1, mindest_sensoren: 2 } } };
    if (m.type === "history/history_during_period") { const o = {}; for (const id of m.entity_ids) o[id] = id.endsWith("_1_fliesst")
      ? [{ s: "off", lu: now / 1000 - 24 * H }, { s: "on", lu: now / 1000 - 2 * H }, { s: "off", lu: now / 1000 - 1.5 * H }, { s: "unavailable", lu: now / 1000 - H }, { s: "on", lu: now / 1000 - 600 }]
      : id.endsWith("_2_fliesst") ? [{ s: "off", lu: now / 1000 - 12 * H }] : [{ s: "off", lu: now / 1000 - 24 * H }]; return o; }
    return {}; };
  const h = { states, callWS, connection: { subscribeMessage: () => Promise.resolve(() => {}) }, language: "de" };
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig({ modules: [
    { type: "fluss-schwellen" },
    { type: "zeitstrahl", name: "Wasser fließt", hours: 24, entities: ["input_boolean.kaltwasser_fliesst_gesamt", "input_boolean.kaltwasser_1_fliesst", "input_boolean.kaltwasser_2_fliesst"], namen: "Gesamt, Sensor 1, Sensor 2" },
  ] });
  el.hass = h; for (let i = 0; i < 6; i++) await tick(); el.hass = { ...h }; for (let i = 0; i < 4; i++) await tick();
  const mods = [...el.shadowRoot.querySelectorAll(".mod")].map((m) => m.shadowRoot);
  const s = mods[0].innerHTML, z = mods[1].innerHTML;
  ok("Schwellen: aus Automation gelesen", /Schwellen aus der Automation: an 0,3 K/.test(s));
  ok("Schwellen: Sensor 1 an-Schwelle 11,30 / Abfall 0,40 K blau", /<td>11,30<\/td>/.test(s) && /class="hit">0,40 K/.test(s));
  ok("Schwellen: Sensor 3 ohne Werte = – und Warnung, keine 0", /⚠/.test(s) && !/0,00 °C/.test(s));
  ok("Schwellen: Gesamt 1 von 4 bekannten", /1 von 4 Sensoren/.test(s), (s.match(/\d von \d Sensoren/) || [""])[0]);
  ok("Zeitstrahl: an-Segmente gezeichnet", (z.match(/class="seg on"/g) || []).length >= 2, `${(z.match(/class="seg on"/g) || []).length} Segmente`);
  ok("Zeitstrahl: Lücke (unavailable + vor Beginn) sichtbar", (z.match(/class="seg gap"/g) || []).length >= 2, `${(z.match(/class="seg gap"/g) || []).length} Lücken`);
  ok("Zeitstrahl: Namen aus 'namen'", /Sensor 1/.test(z) && /Gesamt/.test(z));
  const n0 = ws.filter((x) => x.startsWith("history")).length;
  for (let i = 0; i < 10; i++) { states["input_boolean.kaltwasser_2_fliesst"] = st(i % 2 ? "on" : "off"); el.hass = { ...h, states: { ...states } }; await tick(); }
  ok("Zeitstrahl: Wechsel ohne neue Abfrage", ws.filter((x) => x.startsWith("history")).length === n0, `${ws.filter((x) => x.startsWith("history")).length - n0} Zusatzabfragen`);
  // Automation nicht lesbar -> Ersatzwerte + sichtbarer Hinweis
  const el2 = w.document.createElement("energie-atlas"); w.document.body.appendChild(el2);
  el2.setConfig({ modules: [{ type: "fluss-schwellen", automation: "automation.gibts_nicht" }] });
  el2.hass = { ...h, callWS: async () => { throw new Error("not found"); } }; for (let i = 0; i < 5; i++) await tick(); el2.hass = { ...h, callWS: async () => { throw new Error("not found"); } }; await tick();
  const s2 = el2.shadowRoot.querySelector(".mod").shadowRoot.innerHTML;
  ok("Schwellen: Automation fehlt -> Hinweis + Ersatzwerte", /Schwellen aus der Card/.test(s2) && /<td>11,30<\/td>/.test(s2));
  console.log("globale Fehler:", fehler.length, fehler.slice(0, 3));
  const fehl = ergebnisse.filter((b) => !b).length;
  console.log(`\n${ergebnisse.length - fehl}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  // Auch ungefangene Fehler der Card (window "error") sind ein Fehlschlag
  const code = fehl > 0 || fehler.length > 0 || ergebnisse.length !== ERWARTET ? 1 : 0;
  setTimeout(() => process.exit(code), 50);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
