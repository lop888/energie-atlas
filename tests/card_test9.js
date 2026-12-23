// 1.3.1 (16.12.2026): Langzeitspeicher-Paket v1.3a – zwei Korrekturen aus der HA-Fassung nachgezogen.
//   node card_test9.js <bundle.js>
// 1) Ändert sich der Regel-Sensor, während jemand in ein Eingabefeld tippt, wird nicht gezeichnet. Vorher
//    wurde die neue Signatur trotzdem gemerkt – die Änderung blieb unsichtbar, bis sich der Sensor erneut
//    änderte. Jetzt holt das nächste HA-Update sie nach.
// 2) "Abbrechen" während des Profil-Speicherns: vorher las der Code nach dem await this.edit.id, obwohl
//    Abbrechen this.edit schon auf null gesetzt hatte – interner Fehler als Meldung, neues Profil nicht aufgeklappt.
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i != null ? " – " + i : ""}`); };
const ERWARTET = 4;
const chips = (m) => [...m.box.querySelectorAll(".chip")].map((c) => c.textContent).join(" ");
function fenster() {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
  w.eval(src); return w;
}
const regel = (lu, inc, extra = {}) => ({
  entity_id: "sensor.lzs_regeln", state: "5", last_updated: lu,
  attributes: { inc_entities: inc, exc_entities: [], inc_labels: [], exc_labels: [], inc_devices: [], exc_devices: [],
    inc_areas: [], exc_areas: [], inc_domains: [], exc_domains: [], inc_globs: [], exc_globs: [],
    standard: "alles", entry_id: "e1", dienst_domain: "lzs", nach_filterregeln: 5, entitaeten_gesamt: 9,
    profile: [], profil_listen: {}, profil_konflikte: [], version: "0.1.44", ...extra },
});
const hass = (st, aufrufe = []) => ({
  states: { "sensor.lzs_regeln": st, "sensor.neu": { entity_id: "sensor.neu", state: "1", attributes: { friendly_name: "Neuer Sensor" } } },
  user: { is_admin: true }, callWS: async () => [], connection: { sendMessagePromise: async () => [] },
  callService: async (...a) => { aufrufe.push(a); },
});
(async () => {
  const w = fenster(); await w.customElements.whenDefined("energie-atlas"); for (let i = 0; i < 4; i++) await tick();
  const REG = w.energieAtlas;
  /* 1) Regeländerung während des Tippens */
  {
    const el = w.document.createElement("div"); w.document.body.appendChild(el);
    const m = new REG.modules["lzs-filter"]({ regeln: "sensor.lzs_regeln", offen: true }, el);
    m.zu = false;
    m.hass = hass(regel("t1", [])); for (let i = 0; i < 4; i++) await tick();
    m.offen = "inc_entities"; m._render(true);
    const inp = m.root.querySelector('input[data-liste="inc_entities"]');
    inp.focus();
    ok("Eingabefeld hat den Fokus (Voraussetzung)", m.root.activeElement === inp);
    const h2 = hass(regel("t2", ["sensor.neu"]));
    m.hass = h2; await tick();
    ok("während des Tippens wird nicht neu gezeichnet", !/Neuer Sensor/.test(chips(m)));
    inp.blur(); m.offen = null;
    m.hass = h2; await tick();       // nächstes HA-Update, Regel-Sensor unverändert
    ok("danach holt das nächste HA-Update die Änderung nach", /Neuer Sensor/.test(chips(m)),
      /Neuer Sensor/.test(chips(m)) ? "sichtbar" : "fehlt");
  }
  /* 2) Abbrechen während des Speicherns */
  {
    const el = w.document.createElement("div"); w.document.body.appendChild(el);
    const m = new REG.modules["lzs-profile"]({ regeln: "sensor.lzs_regeln" }, el);
    m.hass = hass(regel("t1", [])); for (let i = 0; i < 4; i++) await tick();
    let fertig;
    m._antwort = () => new Promise((r) => { fertig = r; });
    m.edit = { id: "p1", form: { name: "Nacht", prio: "5", art: "sperre", was: "fehler", wann: { typ: "immer" }, mindestdauer: 0 } };
    const lauf = m._speichern();
    m.edit = null;                    // "Abbrechen" während der Dienst läuft
    fertig({ id: "p1" }); await lauf; await tick();
    ok("Abbrechen während des Speicherns: kein interner Fehler, Profil bleibt offen",
      !m.meldung && m.auf && m.auf.has("p1"), m.meldung ? m.meldung.text : "keine Meldung");
  }
  const n = ergebnisse.filter(Boolean).length;
  console.log(`${n}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(n === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
