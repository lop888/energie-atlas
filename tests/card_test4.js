// 1.1.5 (14.12.2026): Kachel-Format "ampel" – Zustand gruen/gelb/rot, Farbe state3, eigene Texte.
// node card_test4.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i ? " – " + i : ""}`); };
const ERWARTET = 7;
const FARBE = { gruen: "#43a047", gelb: "#ffa600", rot: "#db4437", grau: "#9e9e9e" };
function fenster() {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} }; w.eval(src); return w;
}
async function kachel(zustand, extra = {}) {
  const w = fenster();
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig({ modules: [{ type: "tiles", tiles: [{ entity: "sensor.tls", name: "TLS", format: "ampel", color: "state3", ...extra }] }] });
  el.hass = { states: { "sensor.tls": { state: zustand, attributes: {} } }, callWS: async () => ({}), connection: {} };
  for (let i = 0; i < 8; i++) await tick();
  const m = el.shadowRoot.querySelector(".mod"); const root = m.shadowRoot || m;
  const tv = root.querySelector(".tv"), ic = root.querySelector("ha-icon");
  return { text: tv ? tv.textContent.trim() : "", farbe: ic ? (ic.getAttribute("style") || "").replace("color:", "") : "" };
}

(async () => {
  for (const [z, f] of [["gruen", FARBE.gruen], ["gelb", FARBE.gelb], ["rot", FARBE.rot]]) {
    const k = await kachel(z);
    ok(`Zustand „${z}“ färbt passend`, k.farbe === f, `Text „${k.text}“, Farbe ${k.farbe}`);
  }
  const t = await kachel("gruen", { text_gruen: "geprüft" });
  ok("Eigener Text text_gruen", t.text === "geprüft", `Text „${t.text}“`);
  const u = await kachel("unavailable");
  ok("unavailable: „–“ in Grau wie bei allen Kacheln", u.text === "–" && u.farbe === FARBE.grau, `Text „${u.text}“, Farbe ${u.farbe}`);
  const b = await kachel("blau");
  ok("Fremder Zustand: Text unverändert, grau", b.text === "blau" && b.farbe === FARBE.grau, `Text „${b.text}“, Farbe ${b.farbe}`);
  const g = await kachel("gelb", { text_rot: "Störung" });
  ok("Fremder Text greift nicht (gelb bleibt „gelb“)", g.text === "gelb", `Text „${g.text}“`);
  const n = ergebnisse.filter(Boolean).length;
  console.log(`\n${n}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(n === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1);
})();
