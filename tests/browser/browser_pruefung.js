// Energie-Atlas im echten Browser (Chromium, als JavaScript-Modul geladen wie in Home Assistant).
//   node browser_pruefung.js <energie-atlas.js> <ausgabe.json> [umfang=voll|kurz] [zone] [festzeit ISO] [ha-zone]
// Je Modul mehrere Konfigurationen x Zustände x Verlaufsdaten. Befunde: ungefangene Fehler, „Modulfehler“,
// NaN/undefined/Invalid Date im sichtbaren Text, ausgeführtes HTML aus Zuständen, Überbreite, Abfragen nach dem Entfernen.
const { chromium } = require("playwright");
const fs = require("fs"); const path = require("path");
const [BUNDLE, AUS, UMFANG = "voll", ZONE = "Europe/Berlin", FEST = "", HAZONE = "", TEIL = ""] = process.argv.slice(2);   // TEIL = "0/2": nur jeder zweite Fall
const SEITE = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>
  html,body{margin:0;background:#22262b;font-family:Roboto,Arial,sans-serif} #buehne{width:480px;padding:8px;box-sizing:border-box}</style></head>
  <body><div id="buehne"></div><script type="module" src="/energie-atlas.js"></script></body></html>`;

const FORMATS = ["state", "since", "secs_ago", "days", "mio", "mb_gb", "year_since", "year_until", "onoff", "version", "updates", "attr", "ago", "until", "backup_state", "backup_latest", "backup_all", "ampel"];
const GTYPES = ["dot", "arc", "ring", "needle", "bar", "vbar", "value"];
const GSTYLES = ["line", "area", "step", "step_area", "bar", "stack_area", "stack_bar", "points", "band"];
const COLORS = ["none", "up", "down", "onoff", "flag", "state3"];
const RANGES = ["last:24h", "last:48h", "last:7d", "last:30d", "last:90d", "last:12mo", "today", "yesterday", "week", "lastweek", "month", "lastmonth", "year", "lastyear", "m:2026-02", "m:2024-02", "y:2025", "y:2024"];
const XSS = `<img src=x onerror="window.__xss=(window.__xss||0)+1">`;

function kern() {
  const k = [];
  // Kacheln: jedes Format, mit und ohne Zeitraum
  k.push(["tiles/formate", { type: "tiles", columns: 3, tiles: FORMATS.map((f, i) => ({ name: "K " + f, icon: "mdi:flash", entity: i % 6 === 5 ? "binary_sensor.b1" : `sensor.p${i}`, format: f, attribute: "wert",
    color: COLORS[i % COLORS.length], warn: 100, bad: 2000, text_on: "an", text_off: "aus", text_gruen: "gut", text_gelb: "na ja", text_rot: "schlecht" })) }]);
  k.push(["tiles/zeitraum", { type: "tiles", columns: 4, tiles: RANGES.map((r, i) => ({ name: r, entity: `sensor.p${1 + 16 * (i % 3)}`, range: r, decimals: i % 4, unit: i % 2 ? "kWh" : "" })) }]);
  k.push(["tiles/leer", { type: "tiles", tiles: [{}, { entity: "" }, { entity: "sensor.fehlt", format: "attr" }, { entity: "sensor.p1", format: "quatsch", range: "quatsch" }, { name: XSS, entity: "sensor.p2", unit: XSS, text_on: XSS }] }]);
  for (const st of GTYPES) k.push(["gauges/" + st, { type: "gauges", style: st, columns: 3, gauges: [
    { entity: "sensor.p0", name: "A", min: 0, max: 5000 }, { entity: "sensor.p2", name: "B", preset: "temp", unit: "°C", decimals: 2 },
    { entity: "sensor.p3", name: "C", range: "today", agg: "mean" }, { entity: "sensor.p4", name: "D", range: "last:7d", agg: "max", segmente: "0=#43a047, 60=#ffa600, 85=#db4437" },
    { entity: "sensor.p5", name: "E", min: 100, max: 100 }, { entity: "sensor.p6", name: "F", min: 50, max: -50, mode: "diff", k: 0, diff_scale: 0 },
    { entity: "sensor.fehlt", name: XSS, segmente: "quatsch=,=,5" }, {}] }]);
  for (const st of GSTYLES) for (const r of ["", "last:24h", "last:7d", "month", "year", "m:2026-02"]) k.push([`graph/${st}/${r || "24h"}`, { type: "graph", name: "G " + st, range: r || undefined, hours: 24, style: st,
    range_picker: true, show_scale: true, decimals: 1, series: [{ entity: "sensor.p0", name: "Leistung", color: "#000080" }, { entity: "sensor.p1", name: "Zähler", color: "#ffa600", change: true, axis: "right" },
      { entity: "sensor.p17", name: "", style: "bar", cap: 500, over: 100, factor: "0,001", hidden: st === "line" }] }]);
  k.push(["graph/leer", { type: "graph", series: [] }], ["graph/ohne", { type: "graph" }], ["graph/kaputt", { type: "graph", name: XSS, hours: "abc", points_per_hour: -3, height: 99999, period: "quatsch", factor: "x",
    series: [{ entity: "sensor.fehlt", name: XSS, color: "javascript:alert(1)" }, {}, null, { entity: "sensor.p1", cap: "x", over: "y", factor: 0 }] }]);
  k.push(["matrix", { type: "matrix", highlight_last: true, columns: [{ name: "Jetzt" }, { name: "Heute", range: "today" }, { name: "7 Tage", range: "last:7d" }, { name: "Monat", range: "month" }, { name: XSS }],
    rows: [{ label: "A", cells: [{ entity: "sensor.p0" }, { entity: "sensor.p1" }, { entity: "sensor.p1" }, { entity: "sensor.p17" }, { entity: "sensor.p2" }] },
      { label: XSS, cells: [{ entity: "sensor.fehlt" }, {}, null, { entity: "binary_sensor.b0" }] }, { label: "leer" }, {}] }]);
  k.push(["batteries", { type: "batteries", areas: [], exclude: "", low: 20, mid: 50 }], ["batteries/kaputt", { type: "batteries", areas: "keller", exclude: XSS, low: "x", mid: -5 }]);
  // die zweite Card im Paket: dot-gauge-card (eigenes Element, kein Atlas-Modul)
  k.push(["dot-gauge-card/voll", { __karte: "dot-gauge-card", entity: "sensor.p0", name: "Leistung", min: 0, max: 5000, decimals: 1 }],
    ["dot-gauge-card/leer", { __karte: "dot-gauge-card", entity: "" }],
    ["dot-gauge-card/fehlt", { __karte: "dot-gauge-card", entity: "sensor.gibt_es_nicht", name: "" }],
    ["dot-gauge-card/diff", { __karte: "dot-gauge-card", entity: "sensor.p2", mode: "diff", k: 0, diff_scale: 0, min: 50, max: 50, segmente: "0=#43a047, 60=#ffa600", ref_days: 3, ref_window_h: 2 }],
    ["dot-gauge-card/kaputt", { __karte: "dot-gauge-card", entity: XSS, name: XSS, min: "abc", max: null, decimals: 99, segments: "quatsch", ref_days: -5, avg_min: 0, speed: "x", needle: "ja", outlier: "viel", cap: 0 }]);
  k.push(["rahmen", { type: "tiles", half: true, kachel_deckkraft: 50, kachel_rand_deckkraft: "abc", tiles: [{ entity: "sensor.p0", deckkraft: 200 }] }]);
  return k;
}

// Werte für die Felder eines Themen-Moduls (aus dem Editor-Schema)
const SINK = (n, tief = 0) => Array.from({ length: n }, (_, i) => ({ entity: `sensor.p${3 * i + 1}`, name: "Teil " + i, label: "L" + i, power: `sensor.p${3 * i}`, energy: `sensor.p${3 * i + 1}`,
  soc: `sensor.p${3 * i + 3}`, temp: `sensor.p${3 * i + 2}`, value: `sensor.p${i}`, color: ["#e53935", "#43a047", "#1e88e5"][i % 3], icon: "mdi:flash", unit: "W", id: "t" + i, kwp: 4.2, max: 800,
  entities: [`sensor.p${i}`, `sensor.p${i + 1}`], sensor: `sensor.p${i + 4}`, switch: "switch.s0", number: "number.n1", state: `binary_sensor.b${i % 6}`, status: `sensor.p${i + 7}`,
  voltage: `sensor.p${4 + 16 * (i % 2)}`, current: `sensor.p${5 + 16 * (i % 2)}`, in: `sensor.p${i}`, out: `sensor.p${i + 1}`, charge: `sensor.p${i + 2}`, discharge: `sensor.p${i + 3}`,
  ...(tief < 2 ? { children: SINK(2, tief + 1), ports: SINK(2, tief + 1), rows: SINK(2, tief + 1), items: SINK(2, tief + 1), strings: SINK(2, tief + 1), rooms: SINK(2, tief + 1) } : {}) }));
const VERZ = () => ({ beginn: "input_datetime.d0", preis: "input_number.n0", abschlag: "input_number.n0", grundpreis: "input_number.n0", einspeisung: "input_number.n0", today: "sensor.p1", week: "sensor.p17",
  month: "sensor.p33", year: "sensor.p49", total: "sensor.p1", entity: "sensor.p1", name: "Verzeichnis", 2025: 4100, 2024: 3900, a: "sensor.p0", b: "sensor.p1" });

function wert(f, art, i) {
  const sel = f.sel; const n = (f.name || "").toLowerCase();
  // Spaltenüberschriften sind eine Liste aus Texten (die geratene Objektliste ergäbe nur „[object Object]“)
  if (sel === "object" && n === "cols" && art !== "schrott" && art !== "voll2") return /^html/.test(art) ? [XSS, "A & B <b>fett</b>", "C", "D"] : ["Heute", "7 Tage", "14 Tage", "Monat"];
  if (art === "schrott") {
    if (sel === "object") return [XSS, 5, null, [null], { a: { b: null } }, "", true][i % 7];
    if (sel === "number") return ["abc", -1e9, 1e9, "", null, NaN, "1,5"][i % 7];
    if (sel === "boolean") return "ja";
    if (sel === "select") return "gibt_es_nicht";
    if (sel === "entity") return ["sensor.gibt_es_nicht", "", "quatsch", XSS, null, 5][i % 6];
    return [XSS, "sensor.gibt_es_nicht", "", " ", "0", null][i % 6];
  }
  if (art === "html" || art === "html2") {   // richtige Struktur, aber freier Text ist HTML (html2: jedes Textfeld, Listen andersherum)
    if (sel === "text" && (art === "html2" || /name|titel|title|label|ueberschrift|unit|einheit|text|legende|format|waehrung/.test(n))) return XSS;
    if (sel === "object") return (i % 2 === (art === "html" ? 1 : 0)) ? [XSS, "A & B <b>fett</b>", XSS]
      : SINK(2).map((x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, typeof v === "string" && !/^(sensor|binary_sensor|switch|number)\./.test(v) && !/^#|^mdi:/.test(v) ? XSS : v])));
    return wert(f, "voll", i);
  }
  const zwei = art === "voll2" || art === "voll3";
  if (sel === "entity" || (sel === "text" && !/name|titel|title|label|ueberschrift|unit|einheit|text|farbe|color|legende|format|waehrung|datum/.test(n))) {
    if (f.dom === "sun" || n === "sun" || n === "sonne") return "sun.sun";
    if (f.dom === "weather" || n === "weather" || n === "wetter") return "weather.home";
    if (f.dom === "todo" || /todo|liste/.test(n)) return "todo.liste";
    if (f.dom === "switch") return "switch.s0";
    if (f.dom === "input_number" || f.dom === "number") return "input_number.n0";
    if (f.dom === "input_datetime") return "input_datetime.d0";
    if (f.dom === "binary_sensor") return `binary_sensor.b${i % 6}`;
    const eins = `sensor.p${(zwei ? 7 : 0) + (i * 3) % 50}`;
    return f.viele ? [eins, `sensor.p${(i * 5 + 2) % 50}`, `binary_sensor.b${i % 6}`] : eins;
  }
  if (sel === "text") return /farbe|color/.test(n) ? (zwei ? "rgb(10,200,30)" : "#3366cc") : /unit|einheit/.test(n) ? (zwei ? "" : "kWh") : /legende_aus/.test(n) ? "A, B" : (zwei ? "Z" : "Titel " + f.name);
  if (sel === "number") {
    if (f.min == null && f.max == null) return /^min|_min$|unten/.test(n) ? (zwei ? -20 : 0) : /^max|_max$|oben/.test(n) ? (zwei ? 40 : 100) : (zwei ? 1 : 5);
    const lo = f.min != null ? f.min : 0; const hi = f.max != null ? f.max : 10; return zwei ? lo : Math.round(((lo + hi) / 2) * 10) / 10;
  }
  if (sel === "boolean") return !zwei;
  if (sel === "select") return f.opts && f.opts.length ? f.opts[zwei ? f.opts.length - 1 : 0] : undefined;
  if (sel === "icon") return "mdi:flash";
  if (sel === "object") return art === "voll3" ? ["sensor.p1", "sensor.p4", "sensor.p7"] : zwei ? VERZ() : SINK(3);
  return undefined;
}

async function main() {
  const bundle = fs.readFileSync(BUNDLE);
  const seitenfehler = []; let aktuell = "laden";
  let browser, page;
  // Browser samt Seite frisch aufbauen (auch nach einem Hänger: eine eingefrorene Seite lässt sich nicht neu laden)
  async function oeffnen() {
    browser = await chromium.launch({ args: ["--js-flags=--max-old-space-size=1024"] });   // Speicher der Seite deckeln: ein Durchgeher stürzt dann selbst ab, statt den Rechner leerzuräumen
    const ctx = await browser.newContext({ timezoneId: ZONE, locale: "de-DE", viewport: { width: 1000, height: 900 }, deviceScaleFactor: 1 });
    await ctx.route("http://atlas.test/**", (r) => {
      const u = new URL(r.request().url());
      if (u.pathname === "/energie-atlas.js") return r.fulfill({ body: bundle, contentType: "text/javascript; charset=utf-8" });
      return r.fulfill({ body: SEITE, contentType: "text/html; charset=utf-8" });
    });
    page = await ctx.newPage();
    page.on("pageerror", (e) => seitenfehler.push({ wo: aktuell, was: "pageerror: " + (e.stack || e.message).split("\n").slice(0, 3).join(" | ") }));
    page.on("console", (m) => { if (m.type() === "error") seitenfehler.push({ wo: aktuell, was: "console.error: " + m.text().slice(0, 300) }); });
    await page.addInitScript({ path: path.join(__dirname, "seite.js") });
    if (FEST) await page.clock.install({ time: new Date(FEST) });
    await page.goto("http://atlas.test/");
    await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50, null, { timeout: 15000 });
    if (FEST) await page.clock.resume();
  }
  async function schliessen() {
    const alt = browser; browser = null;
    try { await Promise.race([alt.close(), new Promise((r) => setTimeout(r, 6000))]); } catch (e) { /* egal */ }
    try { require("child_process").execSync("pkill -KILL -P " + process.pid, { stdio: "ignore" }); } catch (e) { /* keine Kinder mehr */ }
  }
  await oeffnen();
  const schema = await page.evaluate(() => Object.entries(window.energieAtlas.editors).map(([t, e]) => ({ t, blank: e.blank ? e.blank() : { type: t },
    req: (window.energieAtlas.req || {})[t] || null,
    fields: e.fields.map((f) => { const sel = Object.keys(f.selector || {})[0] || "text"; const s = (f.selector || {})[sel] || {};
      return { name: f.name, sel, min: s.min, max: s.max, viele: !!s.multiple, dom: Array.isArray(s.domain) ? s.domain[0] : s.domain || (s.filter && s.filter[0] && s.filter[0].domain) || null,
        opts: (s.options || []).map((o) => (o && o.value != null ? o.value : o)) }; }) })));
  schema.sort((a, b) => a.t.localeCompare(b.t));

  const faelle = [];   // [name, modul-konfiguration]
  for (const [n, c] of kern()) faelle.push([n, c]);
  for (const m of schema) {
    faelle.push([m.t + "/leer", { type: m.t }]);
    faelle.push([m.t + "/vorlage", m.blank]);
    for (const art of ["voll", "voll2", "voll3", "html", "html2", "schrott"]) {
      const c = { ...m.blank, type: m.t };
      m.fields.forEach((f, i) => { const v = wert(f, art, i); if (v !== undefined) c[f.name] = v; });
      faelle.push([m.t + "/" + art, c]);
    }
  }
  const KOMBI_VOLL = [["normal", "normal"], ["weg", "normal"], ["leer", "normal"], ["text", "normal"], ["negativ", "normal"], ["riesig", "normal"], ["html", "normal"],
    ["normal", "leer"], ["normal", "luecken"], ["normal", "kaputt"], ["normal", "ausreisser"], ["normal", "fehler"], ["normal", "unmoeglich"], ["html", "unmoeglich"], ["weg", "fehler"], ["text", "luecken"], ["negativ", "kaputt"]];
  const KOMBI_KURZ = [["normal", "normal"], ["normal", "luecken"], ["weg", "leer"], ["normal", "kaputt"]];
  // KOMBI='normal/ausreisser,normal/kaputt' beschränkt auf einzelne Zustand/Daten-Paare
  const kombis = process.env.KOMBI ? process.env.KOMBI.split(",").map((x) => x.split("/")) : UMFANG === "voll" ? KOMBI_VOLL : KOMBI_KURZ;
  const nur = process.env.NUR ? new RegExp(process.env.NUR) : null;   // NUR='^mst-fleet/' beschränkt auf passende Fälle
  const liste = (UMFANG === "voll" ? faelle : faelle.filter(([n]) => !/\/schrott$|\/voll2$|\/voll3$/.test(n))).filter(([n]) => !nur || nur.test(n));

  if (process.env.DUMP) { fs.writeFileSync(process.env.DUMP, JSON.stringify(Object.fromEntries(liste), null, 1)); await schliessen(); return; }   // nur die erzeugten Konfigurationen ausgeben
  const [teilNr, teilVon] = TEIL ? TEIL.split("/").map(Number) : [0, 1];
  const VON = Number(process.env.VON || 0), BIS = Number(process.env.BIS || 1e9);   // Fallbereich (zum Fortsetzen)
  const befunde = []; const zaehler = { laeufe: 0, modulfehler: 0, text: 0, xss: 0, breit: 0, nach: 0, fehler: 0, zeitlimit: 0, absturz: 0, langsam: 0, raster: 0 };
  let fallNr = -1;
  const hazone = HAZONE || ZONE;
  const start = Date.now();
  for (const [name, cfg] of liste) {
    fallNr++;
    if (fallNr % teilVon !== teilNr || fallNr < VON || fallNr >= BIS) continue;
    fs.writeFileSync(AUS + ".stand", `${fallNr}/${liste.length} Fälle, ${zaehler.laeufe} Läufe, ${zaehler.zeitlimit} Hänger, ${befunde.length} Befunde, ${Math.round((Date.now() - start) / 1000)} s, jetzt ${name}\n`);
    if (fallNr % 10 === teilNr) fs.writeFileSync(AUS + ".teil", JSON.stringify({ bis: fallNr, zaehler, befunde }));
    for (const [zust, daten] of kombis) {
      aktuell = `${name} [${zust}/${daten}]`;
      let r; const t0 = Date.now();
      try {
        r = await Promise.race([new Promise((_, nok) => setTimeout(() => nok(new Error("ZEITLIMIT 25 s")), 25000)), page.evaluate(async ({ cfg, zust, daten, hazone, breiten }) => {
          const b = document.getElementById("buehne"); b.innerHTML = "";
          window.__fehler.length = 0; window.__xss = 0; Object.assign(window.__ws, { offen: 0, nachEntfernen: 0, entfernt: false });
          const out = { wurf: null, text: "", err: [], breit: [], xss: 0, nach: 0, fehler: [] };
          const el = document.createElement((cfg && cfg.__karte) || "energie-atlas");
          const h = () => window.__mk({ zust, daten, tz: hazone });
          try { if (cfg && cfg.__karte) { const { __karte, ...rest } = cfg; el.setConfig(rest); } else el.setConfig({ title: "T", modules: [cfg] }); el.hass = h(); b.appendChild(el); el.hass = h(); } catch (e) { out.wurf = String((e && e.stack) || e).split("\n").slice(0, 3).join(" | "); }
          await window.__ruhe(daten === "haengt" ? 200 : 1500);
          try { el.hass = h(); } catch (e) { out.wurf = out.wurf || String((e && e.stack) || e).split("\n").slice(0, 3).join(" | "); }
          await window.__ruhe(250);
          out.text = window.__text(el);
          out.raster = Math.max(0, ...window.__suche(el, "svg").map((x) => x.querySelectorAll("line, text").length));
          out.err = window.__suche(el, ".err").map((x) => x.textContent.trim().slice(0, 200));
          for (const bw of breiten) {
            b.style.width = bw + "px"; await new Promise((r2) => requestAnimationFrame(() => requestAnimationFrame(r2)));
            const mods = window.__suche(el, ".mod"); const glas = el.shadowRoot && el.shadowRoot.querySelector(".glass");
            const zuBreit = (glas && glas.scrollWidth > glas.clientWidth + 2) || mods.some((m) => m.scrollWidth > m.clientWidth + 2) || el.getBoundingClientRect().width > bw + 1;
            const ueber = Math.max(glas ? glas.scrollWidth - glas.clientWidth : 0, ...mods.map((m) => m.scrollWidth - m.clientWidth), ...mods.map((m) => (m.shadowRoot && m.shadowRoot.querySelector(".glass") ? m.shadowRoot.querySelector(".glass").scrollWidth - m.shadowRoot.querySelector(".glass").clientWidth : 0)));
            if (zuBreit || ueber > 2) out.breit.push(bw + ":+" + ueber);
          }
          b.style.width = "480px";
          // Klicks auf alles Anklickbare im Diagrammkopf (Legende, Zeitraumwahl) dürfen nichts werfen
          try { for (const x of window.__suche(el, "[role=button], .lg, .leg span, .rp button").slice(0, 6)) x.click(); } catch (e) { out.wurf = out.wurf || "klick: " + String((e && e.stack) || e).split("\n").slice(0, 2).join(" | "); }
          await window.__ruhe(300);
          out.xss = window.__xss + window.__suche(el, 'img[src="x"], script').length + window.__suche(el, "b").filter((x) => x.textContent === "fett").length
            + window.__fehler.filter((x) => /WINDOW is not defined/.test(x)).length;   // auch: in Großbuchstaben eingebautes HTML (Ereignis lief, scheiterte nur an WINDOW)
          el.remove(); window.__ws.entfernt = true;
          await new Promise((r2) => setTimeout(r2, 30));
          out.nach = window.__ws.nachEntfernen;
          out.fehler = window.__fehler.slice(0, 5);
          return out;
        }, { cfg, zust, daten, hazone, breiten: zust === "normal" && (daten === "normal" || daten === "luecken") ? [300, 320, 360, 400, 480, 900] : [] })]);
      } catch (e) {
        const absturz = /crash|closed|disconnected/i.test(e.message);   // Tab abgestürzt (meist: Speicher voll)
        befunde.push({ wo: aktuell, art: /ZEITLIMIT/.test(e.message) ? "zeitlimit" : absturz ? "absturz" : "abbruch", was: String(e.message).slice(0, 300) });
        if (/ZEITLIMIT/.test(e.message) || absturz) {   // Seite hängt (Endlosschleife?) oder ist abgestürzt: Browser neu starten und weiter
          if (absturz) zaehler.absturz++; else zaehler.zeitlimit++;
          await schliessen();
          try { await oeffnen(); } catch (e2) { befunde.push({ wo: aktuell, art: "abbruch", was: "Browser ließ sich nicht neu starten: " + String(e2.message).slice(0, 200) }); await schliessen(); await oeffnen(); }
        }
        continue;
      }
      zaehler.laeufe++;
      const dauer = Date.now() - t0;
      if (dauer > 6000) { zaehler.langsam++; befunde.push({ wo: aktuell, art: "langsam", was: dauer + " ms für einen Durchgang" }); }
      if (r.raster > 600) { zaehler.raster++; befunde.push({ wo: aktuell, art: "raster", was: r.raster + " Linien/Beschriftungen in einem Diagramm" }); }
      const sauber = cfg && /\/(vorlage|voll|voll2|voll3)$|^(tiles|gauges|graph|matrix|batteries)/.test(name) && !/kaputt|\/leer$/.test(name);
      if (r.wurf) { zaehler.fehler++; befunde.push({ wo: aktuell, art: "wurf", was: r.wurf }); }
      for (const f of r.fehler) { zaehler.fehler++; befunde.push({ wo: aktuell, art: "ungefangen", was: f.slice(0, 400) }); }
      for (const e of r.err) if (/Modulfehler|Cannot read|is not a function|is not iterable|undefined|of null|is not defined/.test(e)) { zaehler.modulfehler++; befunde.push({ wo: aktuell, art: "modulfehler", was: e }); }
      const t = r.text.replace(/<img src=x[^>]*>|<script>.*?<\/script>|window\.__xss[^ ]*/g, " ");
      const m = t.match(/.{0,40}(\bNaN\b|undefined|Invalid Date|\[object |Infinity).{0,40}/);
      if (m && !(zust === "text" && /\bNaN\b/.test(m[0]) && /NaN W|NaN kWh/.test("")) ) { zaehler.text++; befunde.push({ wo: aktuell, art: "text", was: m[0] }); }
      if (r.xss) { zaehler.xss++; befunde.push({ wo: aktuell, art: "xss", was: "HTML aus Zustand/Name wurde ausgeführt oder eingebaut (" + r.xss + ")" }); }
      if (r.breit.length && sauber) { zaehler.breit++; befunde.push({ wo: aktuell, art: "breite", was: r.breit.join(" ") }); }
      if (r.nach) { zaehler.nach++; befunde.push({ wo: aktuell, art: "nach_entfernen", was: r.nach + " Abfragen nach dem Entfernen" }); }
    }
  }
  for (const f of seitenfehler) { befunde.push({ wo: f.wo, art: "seite", was: f.was }); }
  const ergebnis = { bundle: BUNDLE, umfang: UMFANG, zone: ZONE, hazone, fest: FEST, faelle: liste.length, kombis: kombis.length, zaehler, seitenfehler: seitenfehler.length,
    dauer_s: Math.round((Date.now() - start) / 1000), befunde };
  fs.writeFileSync(AUS, JSON.stringify(ergebnis, null, 1));
  console.log(JSON.stringify({ ...ergebnis, befunde: befunde.length }));
  await browser.close();
}
main().catch((e) => { console.error("Abbruch:", e); process.exit(2); });
