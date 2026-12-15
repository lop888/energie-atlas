// Jedes registrierte Modul mit leerer Konfiguration und mit nicht vorhandener Entität rendern.
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
const fehler = []; w.addEventListener("error", (e) => fehler.push(String(e.message)));
w.eval(src);
const tick = () => new Promise((r) => setTimeout(r, 0));
(async () => {
  await w.customElements.whenDefined("energie-atlas");
  const typen = Object.keys(w.energieAtlas.modules).sort();
  const h = { states: { "sensor.x": { state: "unavailable", attributes: {} } }, callWS: async () => ({}),
    connection: { subscribeMessage: () => Promise.resolve(() => {}) }, language: "de", locale: {} };
  const kaputt = [];
  for (const t of typen) for (const cfg of [{ type: t }, { type: t, entity: "sensor.fehlt", entities: ["sensor.x"] }]) {
    const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
    try { el.setConfig({ modules: [cfg] }); el.hass = h; await tick(); el.hass = h; await tick(); }
    catch (e) { kaputt.push(`${t}: ${e.message}`); }
    el.remove(); await tick();
  }
  console.log(`Module: ${typen.length}, Würfe: ${kaputt.length}, globale Fehler: ${fehler.length}`);
  for (const k of [...kaputt, ...fehler].slice(0, 15)) console.log("  " + k);
  // Exitcode für CI: ein Wurf, ein ungefangener Fehler oder gar kein Modul ist ein Fehlschlag
  const code = kaputt.length > 0 || fehler.length > 0 || typen.length === 0 ? 1 : 0;
  setTimeout(() => process.exit(code), 50);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
