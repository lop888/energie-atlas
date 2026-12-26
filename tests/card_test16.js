// v1.4.1: Aufbau und Dauerlast – ein Modul zeichnet erst, wenn die Breite bekannt ist, und Animationen lösen kein Layout aus.
//   node card_test16.js <energie-atlas.js>
const { JSDOM } = require("jsdom"), fs = require("fs"); const src = fs.readFileSync(process.argv[2], "utf8");
let n = 0, gut = 0; const ERW = 8, ok = (name, b, info = "") => { n++; if (b) gut++; else console.log("FEHL " + name, info); };
const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true }), w = dom.window; const RO = [];
w.ResizeObserver = class { constructor(f) { this.f = f; RO.push(this); } observe(el) { this.el = el; } disconnect() { this.f = null; } melde(b) { if (this.f) this.f([{ contentRect: { width: b } }]); } };
w.CSSStyleSheet.prototype.replaceSync = w.CSSStyleSheet.prototype.replaceSync || function () {};
const IO = []; w.IntersectionObserver = class { constructor(f) { this.f = f; this.els = []; IO.push(this); } observe(e) { this.els.push(e); } disconnect() { this.els = []; this.aus = true; } };
w.eval(src);
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const hass = () => ({ states: { "sensor.t": { entity_id: "sensor.t", state: "7.5", attributes: { unit_of_measurement: "°C", friendly_name: "T" }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() } }, callWS: async () => ({}), config: { time_zone: "Europe/Berlin" }, locale: { language: "de" }, connection: { sendMessagePromise: async () => ({}), subscribeMessage: async () => () => {} } });
(async () => {
  let ZAHL = 0;
  class Probe extends w.energieAtlas.util.GlassBase { update() { ZAHL++; this.box.innerHTML = `<b>${this._hass.states["sensor.t"].state}</b>`; } }
  w.energieAtlas.modules["probe"] = Probe;
  const neu = () => { const e = w.document.createElement("energie-atlas"); e.setConfig({ modules: [{ type: "probe" }] }); e.hass = hass(); w.document.body.appendChild(e); e.hass = hass(); return e; };
  { const e = neu(), m = e._mods[0].m; ok("wartet auf die Breite", ZAHL === 0, ZAHL); m._ro.melde(700); ok("zeichnet mit der gemeldeten Breite, genau einmal", ZAHL === 1 && m._w === 700, ZAHL); await warte(200); ok("… und nicht noch einmal nach der Wartezeit", ZAHL === 1, ZAHL); e.remove(); }
  { ZAHL = 0; const e = neu(); await warte(220); ok("meldet der Browser keine Breite (verdeckt), wird trotzdem gezeichnet", ZAHL === 1, ZAHL); e.remove(); }
  { ZAHL = 0; const e = neu(); e.remove(); await warte(220); ok("vorher entfernt: kein Zeichnen mehr", ZAHL === 0, ZAHL); }
  { const e = neu(), io = IO[IO.length - 1], el = e._mods[0].el; io.f([{ target: el, isIntersecting: false }]); const a = el.classList.contains("ea-ruht"); io.f([{ target: el, isIntersecting: true }]); ok("außerhalb des Bildes ruht das Modul, zurück im Bild nicht", a && !el.classList.contains("ea-ruht")); e.remove(); ok("Beobachter wird beim Entfernen abgemeldet", io.aus); }
  /* Animationen, die in jedem Bild ein Layout oder Neuzeichnen erzwingen: nicht wieder einführen */
  const schlecht = [...src.matchAll(/@keyframes\s+([\w-]+)\s*\{((?:[^{}]*\{[^{}]*\})+)\s*\}/g)].filter((m) => /[{;\s](top|left|right|bottom|width|height|margin|box-shadow)\s*:/.test(m[2])).map((m) => m[1]);
  ok("keine Animation über top/left/width/height/box-shadow", !schlecht.length, schlecht.join(", "));
  console.log(`${gut}/${n} bestanden (erwartet ${ERW} Prüfungen)`); process.exit(gut === ERW && n === ERW ? 0 : 2);
})();
