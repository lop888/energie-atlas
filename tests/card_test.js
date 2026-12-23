// Laufzeittest Energie-Atlas in jsdom. Aufruf: node card_test.js <pfad/energie-atlas.js>
const fs = require("fs");
const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");

function neuesFenster() {
  const dom = new JSDOM(`<!doctype html><html><body></body></html>`, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.eval(src);
  return w;
}
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const ergebnisse = [];
const pruefe = (name, ok, info) => { ergebnisse.push({ name, ok, info }); console.log(`${ok ? "OK  " : "FEHL"} ${name}${info ? " – " + info : ""}`); };

function hass(states, callWS) {
  return { states, callWS, connection: { subscribeMessage: () => Promise.resolve(() => {}) }, language: "de", locale: {}, themes: {} };
}

async function karte(w, config, h) {
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas");
  w.document.body.appendChild(el);
  el.setConfig(config);
  el.hass = h;
  for (let i = 0; i < 5; i++) await tick();
  return el;
}

(async () => {
  // 1) Fehlerpause bei altem Cache (strom-jahr-kpi, Base._load)
  {
    const w = neuesFenster();
    let aufrufe = 0, kaputt = false, jetzt = Date.now();
    const realNow = w.Date.now; w.Date.now = () => jetzt;
    const tag = 864e5, rows = [];
    for (let i = 400; i >= 1; i--) rows.push({ start: jetzt - i * tag, end: jetzt - (i - 1) * tag, sum: 1000 - i, state: 1000 - i });
    const ws = async () => { aufrufe++; if (kaputt) throw new Error("recorder weg"); return { "sensor.bezug": rows, "sensor.einsp": rows }; };
    const st = { "sensor.bezug": { state: "1000", attributes: {} }, "sensor.einsp": { state: "1000", attributes: {} } };
    const el = await karte(w, { modules: [{ type: "strom-jahr-kpi", bezug: "sensor.bezug", einspeisung: "sensor.einsp" }] }, hass(st, ws));
    const a0 = aufrufe;
    kaputt = true; jetzt += 31 * 60e3;            // Cache veraltet, Recorder liefert Fehler
    for (let i = 0; i < 20; i++) { el.hass = hass(st, ws); await tick(); await tick(); }
    const n = aufrufe - a0;
    pruefe("Fehlerpause mit veraltetem Cache (20 HA-Updates)", n <= 1, `${n} Abfragen`);
    const m = el.shadowRoot.querySelector(".mod"), html = (m.shadowRoot || m).innerHTML;
    pruefe("Alter Stand bleibt sichtbar + Hinweis", !/class="err"/.test(html) && /Aktualisierung fehlgeschlagen/.test(html), /class="err"/.test(html) ? "nur Fehlermeldung" : "");
    jetzt += 61e3; el.hass = hass(st, ws); await tick(); await tick();
    pruefe("Nach 60 s neuer Versuch", aufrufe - a0 === n + 1, `${aufrufe - a0} Abfragen`);
    w.Date.now = realNow;
  }
  // 2) Graph mit festem Zeitraum: nach Fehler neuer Versuch
  {
    const w = neuesFenster();
    let aufrufe = 0, kaputt = true, jetzt = Date.now();
    w.Date.now = () => jetzt;
    const ws = async (m) => { aufrufe++; if (kaputt) throw new Error("recorder weg"); return {}; };
    const st = { "sensor.p": { state: "5", attributes: { unit_of_measurement: "W" } } };
    const el = await karte(w, { modules: [{ type: "graph", name: "G", range: "lastmonth", series: [{ entity: "sensor.p" }] }] }, hass(st, ws));
    const a0 = aufrufe;
    kaputt = false; jetzt += 61e3;
    for (let i = 0; i < 3; i++) { el.hass = hass(st, ws); for (let k = 0; k < 4; k++) await tick(); }
    pruefe("Graph fester Zeitraum: Neuversuch nach Fehler", aufrufe > a0, `${a0} -> ${aufrufe} Abfragen`);
    pruefe("Graph: Fehlermeldung verschwindet", !/Fehler: recorder weg/.test(el.shadowRoot.innerHTML));
  }
  // 3) modules: null
  {
    const w = neuesFenster();
    await w.customElements.whenDefined("energie-atlas");
    const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
    let fehler = null; try { el.setConfig({ title: "x", modules: null }); } catch (e) { fehler = e.message; }
    pruefe("modules: null", fehler === null, fehler || "");
  }
  // 4) fusszeile_aus darf den Datenstand-Hinweis nicht ausblenden
  {
    const w = neuesFenster();
    let jetzt = Date.now(); w.Date.now = () => jetzt;
    const tag = 864e5, rows = [];
    for (let i = 400; i >= 5; i--) rows.push({ start: jetzt - i * tag, end: jetzt - (i - 1) * tag, sum: 1000 - i, state: 1000 - i });   // endet vor 4 Tagen
    const ws = async () => ({ "sensor.bezug": rows, "sensor.einsp": rows });
    const st = { "sensor.bezug": { state: "1000", attributes: {} }, "sensor.einsp": { state: "1000", attributes: {} } };
    const el = await karte(w, { modules: [{ type: "strom-jahr-kpi", bezug: "sensor.bezug", einspeisung: "sensor.einsp", fusszeile: "Meine Fußzeile" }] }, hass(st, ws));
    for (let i = 0; i < 5; i++) await tick();
    const root = el.shadowRoot.querySelector(".mod");
    const inner = (root.shadowRoot || root);
    const txt = inner.textContent;
    pruefe("Eigene Fußzeile überschreibt Datenstand-Hinweis nicht", /Datenstand/.test(txt), /Datenstand/.test(txt) ? "" : "Hinweis weg");
  }
  const fehl = ergebnisse.filter((e) => !e.ok).length;
  console.log(`\n${ergebnisse.length - fehl}/${ergebnisse.length} bestanden`);
  // Exitcode für CI: jede fehlgeschlagene Prüfung (oder gar keine) ist ein Fehler
  process.exit(fehl > 0 || ergebnisse.length === 0 ? 1 : 0);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
