// 1.3.3 (19.12.2026): Befunde aus der Prüfung im echten Browser (Chromium).
//   node card_test11.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
// Das Layout selbst (nichts abgeschnitten bei 300–900 px) prüft tests/browser/ im echten Browser; jsdom rechnet kein Layout.
const fs = require("fs"); const { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i != null ? " – " + i : ""}`); };
const ERWARTET = 21;
const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true });
const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} }; w.eval(src);
const zust = (s, a = {}) => ({ state: String(s), attributes: { unit_of_measurement: "W", ...a } });
const hass = { states: { "sensor.a": zust(1200), "sensor.b": zust(55, { unit_of_measurement: "%" }), "sensor.p": zust(1013, { unit_of_measurement: "hPa" }), "sensor.t": zust(1.2),
  "binary_sensor.alarm": { state: "Übertemperatur", attributes: {} } }, callWS: async () => ({}), connection: { subscribeMessage: () => Promise.resolve(() => {}) }, config: { time_zone: "Europe/Berlin" } };
async function karte(mod) {
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig({ modules: [mod] }); el.hass = hass; for (let i = 0; i < 8; i++) await tick(); el.hass = hass; for (let i = 0; i < 4; i++) await tick(); return el;
}
const wurzel = (el) => { const m = el.shadowRoot.querySelector(".mod"); return m.shadowRoot || m; };
// alle Entitätsfelder des Moduls belegen (Pflichtfelder inklusive), dann das Listenfeld als einzelnen Text setzen
function voll(typ, feld, wert) {
  const c = { type: typ };
  for (const f of w.energieAtlas.editors[typ].fields) if (f.selector && f.selector.entity && !f.selector.entity.multiple) c[f.name] = /soc|stand/.test(f.name) ? "sensor.b" : "sensor.a";
  c[feld] = wert; return c;
}
(async () => {
  await w.customElements.whenDefined("energie-atlas"); await tick(); await tick();
  // 1–4) Feld mit Mehrfachauswahl, im YAML als einzelner Text geschrieben: vorher „Fehler: (c.alarms || []).map is not a function“
  for (const [typ, feld, wert] of [["sig-hero", "alarms", "binary_sensor.alarm"], ["sig-system", "alarms", "binary_sensor.alarm"], ["mst-venus", "mppt", "sensor.a"], ["net-wan", "lan_total", "sensor.a"]]) {
    const el = await karte(voll(typ, feld, wert)); const r = wurzel(el);
    const fehler = [...el.shadowRoot.querySelectorAll(".err"), ...r.querySelectorAll(".err")].map((x) => x.textContent.trim()).join(" | ");
    ok(`${typ}: ${feld} als einzelner Text statt Liste`, !/is not a function|Modulfehler/.test(fehler) && r.textContent.trim().length > 20, fehler || "kein Fehler");
    el.remove();
  }
  // 4b) Wechselrichter-Vergleich: „energy“ ist eine Liste (heute, Woche, Monat, Jahr); eine einzelne Entität gilt jetzt als „heute“
  {
    const el = await karte({ type: "wr-compare", inverters: [{ name: "Dach", color: "#e53935", kwp: 4, energy: "sensor.a" }] }); const r = wurzel(el);
    const fehler = [...el.shadowRoot.querySelectorAll(".err"), ...r.querySelectorAll(".err")].map((x) => x.textContent.trim()).join(" | ");
    ok("wr-compare: energy als einzelner Text statt Liste", !/is not a function|Modulfehler/.test(fehler) && /Dach/.test(r.textContent), fehler || "kein Fehler");
    el.remove();
  }
  // 5) Barometer: Skala min = max -> früher NaN in den Zeichenbefehlen (Zeiger und Striche fehlten)
  {
    const el = await karte({ type: "wx-baro", pressure: "sensor.p", t3: "sensor.t", t24: "sensor.t", min: 1000, max: 1000 }); const r = wurzel(el);
    const svg = r.querySelector("svg"); const html = svg ? svg.outerHTML : "";
    ok("wx-baro: Skala min = max zeichnet ohne NaN", !!svg && !/NaN/.test(html) && /<line/.test(html), svg ? (/NaN/.test(html) ? "NaN im SVG" : "sauber") : "kein SVG");
    el.remove();
  }
  // 6–7) Kostenüberblick: Umbruch nach der Breite der Card (@container), nicht des Browserfensters (@media)
  {
    const t0 = new Date(); const rows = []; for (let i = 60; i >= 1; i--) { const a = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - i); const b = new Date(t0.getFullYear(), t0.getMonth(), t0.getDate() - i + 1); rows.push({ start: a.getTime(), end: b.getTime(), change: 10 }); }
    const h2 = { ...hass, states: { ...hass.states, "sensor.z": zust(1, { unit_of_measurement: "kWh" }) }, callWS: async () => ({ "sensor.z": rows }) };
    const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
    el.setConfig({ modules: [{ type: "kosten-ueberblick", entity: "sensor.z", monate: 3, preis: 0.3 }] }); el.hass = h2; for (let i = 0; i < 12; i++) await tick(); await new Promise((r) => setTimeout(r, 150));
    const r = wurzel(el); const css = [...r.querySelectorAll("style")].map((s) => s.textContent).join("\n");
    ok("Kostenüberblick: schmales Raster über @container an der Liste", /\.kl\s*{[^}]*container-type:\s*inline-size/.test(css) && /@container \(max-width: \d+px\)\s*{\s*\.kr/.test(css), r.querySelectorAll(".kr").length + " Zeilen");
    // @media (Fensterbreite) nur noch als Rückfall für Browser ohne Container-Abfragen
    ok("Kostenüberblick: @media nur noch als Rückfall für alte Browser, letzte Spalte wächst mit",
      !/(?<!@supports not \(container-type: inline-size\) \{ )@media \(max-width: \d+px\)\s*{\s*\.kr/.test(css) && /@supports not \(container-type: inline-size\) \{ @media/.test(css) && /minmax\(110px,\s*auto\)/.test(css));
    el.remove();
  }
  // 8–10) Kachel, Tabelle und Gauge mit Zeitraum: Nach dem Entfernen der Card darf sie nicht im Speicher bleiben.
  // Vorher hielt der gemeinsame Statistik-Zwischenspeicher jedes Modul fest, bis für denselben Zeitraum wieder geladen
  // wurde – wurde die Ansicht nicht mehr geöffnet, für immer (jeder Wechsel der Ansicht ließ eine Card zurück).
  {
    const v8 = require("v8"); const vm = require("vm"); v8.setFlagsFromString("--expose-gc"); const gc = vm.runInNewContext("gc");
    const jetzt = Date.now(); const zeile = { start: jetzt - 7200e3, end: jetzt - 3600e3, change: 2, mean: 5, min: 4, max: 6 };
    const h3 = { ...hass, states: { ...hass.states, "sensor.z": zust(1, { unit_of_measurement: "kWh" }) }, callWS: async () => ({ "sensor.z": [zeile] }) };
    for (const [name, mod] of [["Kachel", { type: "tiles", tiles: [{ entity: "sensor.z", range: "last:24h" }] }],
      ["Tabelle", { type: "matrix", columns: [{ name: "24 h", range: "last:24h" }], rows: [{ label: "a", cells: [{ entity: "sensor.z" }] }] }],
      ["Gauge", { type: "gauges", style: "ring", gauges: [{ entity: "sensor.z", range: "last:24h", agg: "mean" }] }]]) {
      const schwach = [];
      for (let i = 0; i < 4; i++) {
        let el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
        el.setConfig({ modules: [mod] }); el.hass = h3; for (let k = 0; k < 6; k++) await tick(); el.hass = h3; await tick();
        schwach.push(new WeakRef(el)); el.remove(); el = null;
      }
      await new Promise((r) => setTimeout(r, 2600));          // Drossel-Uhren der Module ablaufen lassen
      for (let k = 0; k < 4; k++) { gc(); await tick(); }
      const lebend = schwach.filter((x) => x.deref()).length;
      ok(`${name} mit Zeitraum: entfernte Card wird freigegeben`, lebend === 0, `${lebend} von 4 leben noch`);
    }
  }
  // 11–13) Achsenraster bei Ausreißern: Ein einzelner unsinniger Messwert (z. B. 4.294.967.295 W von einem Modbus-Gerät)
  // ließ Millionen Rasterlinien entstehen – der ganze Browser-Tab fror ein, solange der Wert im angezeigten Zeitraum lag.
  {
    const u = w.energieAtlas.util || {};
    const da = typeof u.stufe === "function" && typeof u.achse === "function";
    const linien = (schritt, spanne) => Math.floor(spanne / u.stufe(schritt, spanne)) + 1;
    ok("Achsenraster: Schrittweite und Anzahl der Linien sind begrenzt", da && u.stufe(500, 2000) === 500 && u.stufe(2000, 24000) === 2000 && linien(1000, 4294967295) <= 13 && linien(5, 1e12) <= 13
      && u.achse(0, 1e12, 1).length <= 60 && u.achse(0, Infinity, 1).length === 0 && u.achse(0, 10, 0).length === 0 && u.achse(-500, 2001, 500).join() === "-500,0,500,1000,1500,2000",
      da ? `0xFFFFFFFF W -> ${linien(1000, 4294967295)} Linien` : "Hilfsfunktionen fehlen");
    const jetzt = Date.now(); const reihe = (wert, spitze) => { const z = []; for (let i = 280; i >= 1; i--) { const a = Math.floor((jetzt - i * 300e3) / 300e3) * 300e3; z.push({ start: a, end: a + 300e3, mean: i === 100 && spitze ? spitze : wert(i) }); } return z; };
    for (const [name, spitze, soll] of [["mit Ausreißer (2 MW in einer Zeile)", 2e6, null], ["ohne Ausreißer unverändert", 0, "-500,0,500,1,0k,1,5k,2,0k"]]) {
      const pa = spitze ? "sensor.a" : "sensor.a2", h4 = { ...hass, states: { ...hass.states, "sensor.a2": hass.states["sensor.a"] }, callWS: async () => ({ [pa]: reihe((i) => 900 + 900 * Math.sin(i / 20), spitze), "sensor.b": reihe(() => 55, 0) }) };
      const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
      el.setConfig({ modules: [{ type: "mst-venus", soc: "sensor.b", power: pa, hours: 24 }] }); el.hass = h4; for (let i = 0; i < 12; i++) await tick(); await new Promise((r) => setTimeout(r, 100));
      const r = wurzel(el); const svg = r.querySelector("svg"); const fehler = [...r.querySelectorAll(".err")].map((x) => x.textContent.trim()).join(" | ");
      const n = svg ? svg.querySelectorAll("line").length : -1;
      const achse = svg ? [...svg.querySelectorAll("text")].filter((t) => t.getAttribute("text-anchor") === "end").map((t) => t.textContent).join() : "";
      ok(`mst-venus ${name}`, !!svg && !fehler && n > 3 && n <= 60 && (soll == null || achse === soll), svg ? `${n} Linien${soll != null ? ", Achse " + achse : ""}${fehler ? ", " + fehler : ""}` : "kein Diagramm");
      el.remove();
    }
  }
  // 15–20) Text aus der Konfiguration (Name, Modell, Spaltenüberschrift …) wurde an sechs Stellen als HTML eingebaut:
  // „A & B“ oder „< 5 kW“ im Namen zerriss die Anzeige. Er muss als Text erscheinen.
  {
    const H = "<b>fett</b> & Co";
    const faelle = [
      ["net-wan: Name", voll("net-wan", "name", H)],
      ["net-switch: Modell", { ...voll("net-switch", "model", H), ports: [{ name: "1", state: "sensor.a" }] }],
      ["sig-hero: Name", voll("sig-hero", "name", H)],
      ["sig-battery: Spaltenüberschriften", { ...voll("sig-battery", "cols", [H, "B"]), charge: ["sensor.t", "sensor.t"], discharge: ["sensor.t", "sensor.t"] }],
      ["sig-strings: Name und Untertitel eines Strings", voll("sig-strings", "strings", [{ name: H, sub: H, power: "sensor.a", energy: "sensor.t" }, { name: "Süd", power: "sensor.a", energy: "sensor.t" }])],
      ["slc-storage: Namen der Speicher in der Summenzeile", { ...voll("slc-storage", "combined_soc", "sensor.b"), big: [{ name: H, soc: "sensor.b", power: [["sensor.a", 1]] }], small: [] }],
    ];
    for (const [name, mod] of faelle) {
      const el = await karte(mod); const r = wurzel(el);
      const fett = [...r.querySelectorAll("b")].filter((x) => x.textContent.toLowerCase() === "fett").length;
      const alsText = r.textContent.toLowerCase().includes("<b>fett</b> & co");
      ok(name + " als Text statt HTML", fett === 0 && alsText, alsText ? `${fett} eingebaute Elemente` : "Text nicht gefunden (" + r.textContent.replace(/\s+/g, " ").slice(0, 90) + ")");
      el.remove();
    }
  }
  // 21) Solar: Speicherpark mit falscher Listenform (Verzeichnis statt Liste, leerer Eintrag): Der Verlaufsabruf warf
  // einen Fehler, den niemand abfing (Meldung in der Browser-Konsole bei jedem Abruf).
  {
    let unbehandelt = 0; const zaehl = () => { unbehandelt++; }; process.on("unhandledRejection", zaehl);
    for (const mod of [{ type: "slc-storage", big: { a: { name: "A", soc: "sensor.b" } }, small: [] }, { type: "slc-storage", big: [null, { name: "A", soc: "sensor.b", soc_min: 10, soc_max: 90 }], small: [null] }]) {
      const el = await karte(mod); for (let i = 0; i < 6; i++) await tick(); el.remove();
    }
    await new Promise((r) => setTimeout(r, 50)); process.off("unhandledRejection", zaehl);
    ok("slc-storage: falsche Listenform wirft keinen ungefangenen Fehler", unbehandelt === 0, unbehandelt + " ungefangen");
  }
  const gut = ergebnisse.filter(Boolean).length;
  console.log(`\n${gut}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  setTimeout(() => process.exit(gut === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1), 50);
})().catch((e) => { console.error("Testabbruch:", e); process.exit(2); });
