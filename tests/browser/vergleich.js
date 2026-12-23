// Zeichnen zwei Fassungen der Card dasselbe? Jeder Fall wird mit beiden Paketen bei stehender Uhr gezeichnet;
// verglichen werden der sichtbare Text und alle Diagramme (SVG). Unterschiede sind nur dort zu erwarten, wo
// eine Korrektur sichtbar wirken soll.
//   node vergleich.js <alt.js> <neu.js> <ausgabe.json>     NUR='^wx-' beschränkt, KOMBI=normal/normal,normal/luecken
// <ausgabe.json> nennt je Fall die erste abweichende Stelle, <ausgabe.json>.voll die vollständigen Textlisten beider Fassungen.
// Bei einer Fassung vor 1.4.0 kommt bei „luecken“ manches noch aus dem Zwischenspeicher der vorigen Lage – im Zweifel KOMBI einzeln laufen lassen.
const { chromium } = require("playwright");
const fs = require("fs"); const path = require("path");
const [ALT, NEU, AUS] = process.argv.slice(2);
const SEITE = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>html,body{margin:0;font-family:Arial,sans-serif} #buehne{width:480px;padding:8px;box-sizing:border-box}</style></head><body><div id="buehne"></div><script type="module" src="/energie-atlas.js"></script></body></html>`;
const UHR = new Date("2026-11-12T13:17:00Z");
(async () => {
  const dump = AUS + ".faelle";
  require("child_process").execFileSync(process.execPath, [path.join(__dirname, "browser_pruefung.js"), NEU, "/dev/null", "voll"], { env: { ...process.env, DUMP: dump, NUR: "", KOMBI: "" }, stdio: "ignore" });
  const nur = process.env.NUR ? new RegExp(process.env.NUR) : null;
  const faelle = Object.entries(JSON.parse(fs.readFileSync(dump, "utf8"))).filter(([n]) => (!nur || nur.test(n)) && !/\/(schrott|voll2|html2?)$|kaputt/.test(n)); fs.unlinkSync(dump);
  const kombis = (process.env.KOMBI || "normal/normal,normal/luecken,weg/normal,negativ/normal").split(",").map((x) => x.split("/"));
  const browser = await chromium.launch({ args: ["--js-flags=--max-old-space-size=1024"] });
  async function seite(bundlePfad) {
    const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1000, height: 900 }, deviceScaleFactor: 1 });
    const bundle = fs.readFileSync(bundlePfad);
    await ctx.route("http://atlas.test/**", (r) => r.fulfill(new URL(r.request().url()).pathname === "/energie-atlas.js" ? { body: bundle, contentType: "text/javascript; charset=utf-8" } : { body: SEITE, contentType: "text/html; charset=utf-8" }));
    const page = await ctx.newPage(); page.on("pageerror", () => {});
    await page.addInitScript({ path: path.join(__dirname, "seite.js") });
    await page.clock.setFixedTime(UHR);
    await page.goto("http://atlas.test/");
    await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
    return page;
  }
  const zeichne = (page, cfg, zust, daten) => page.evaluate(async ({ cfg, zust, daten }) => {
    const b = document.getElementById("buehne"); b.innerHTML = "";
    const el = document.createElement((cfg && cfg.__karte) || "energie-atlas"); const h = () => window.__mk({ zust, daten, tz: "Europe/Berlin" });
    try { if (cfg && cfg.__karte) { const { __karte, ...rest } = cfg; el.setConfig(rest); } else el.setConfig({ title: "T", modules: [cfg] }); el.hass = h(); b.appendChild(el); el.hass = h(); await window.__ruhe(1500); el.hass = h(); await window.__ruhe(250); }
    catch (e) { return { text: "WURF " + e.message, svg: "" }; }
    // Zufalls-Kennungen (id="g123…", url(#…)) neutralisieren
    const svg = window.__suche(el, "svg").map((x) => x.outerHTML.replace(/(id="|url\(#|href="#)(?:[a-zA-Z_-]*\d[\w-]*|ea[a-z0-9]{5,})/g, "$1X")).join("\n");
    const T = [], lauf = (n) => { if (n.nodeType === 3) { const s = n.textContent.replace(/\s+/g, " ").trim(); if (s) T.push(s); return; } if (n.nodeType !== 1 && n.nodeType !== 11) return; if (n.nodeType === 1 && /^(style|script|defs|option)$/i.test(n.tagName)) return; if (n.nodeType === 1 && n.tagName.toLowerCase() === "title") { T.push("~" + n.textContent.trim()); return; } if (n.nodeType === 1 && n.getAttribute && n.getAttribute("title")) T.push("~" + n.getAttribute("title")); if (n.shadowRoot) lauf(n.shadowRoot); for (const c of n.childNodes) lauf(c); }; lauf(el);
    const out = { text: window.__text(el), svg, T }; el.remove(); return out;
  }, { cfg, zust, daten });
  const A = await seite(ALT), B = await seite(NEU);
  const unterschiede = [], voll = {}; let laeufe = 0; const start = Date.now();
  const stelle = (a, b) => { let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++; return { alt: a.slice(Math.max(0, i - 60), i + 90), neu: b.slice(Math.max(0, i - 60), i + 90) }; };
  for (const [name, cfg] of faelle) {
    for (const [zust, daten] of kombis) {
      let a, b;
      try { [a, b] = await Promise.race([Promise.all([zeichne(A, cfg, zust, daten), zeichne(B, cfg, zust, daten)]), new Promise((_, nok) => setTimeout(() => nok(new Error("ZEITLIMIT")), 40000))]); }
      catch (e) { unterschiede.push({ wo: `${name} [${zust}/${daten}]`, art: "abbruch", was: e.message }); if (/ZEITLIMIT/.test(e.message)) { console.log("Abbruch: Seite hängt bei", name); fs.writeFileSync(AUS, JSON.stringify({ laeufe, unterschiede }, null, 1)); process.exit(3); } continue; }
      laeufe++;
      if (JSON.stringify(a.T) !== JSON.stringify(b.T)) voll[`${name} [${zust}/${daten}]`] = [a.T, b.T];
      if (a.text !== b.text) unterschiede.push({ wo: `${name} [${zust}/${daten}]`, art: "text", ...stelle(a.text, b.text) });
      // die Tempo-Punkte der Dot-Gauge laufen (Animation) und sind nicht vergleichbar
      if (a.svg !== b.svg && !/^gauges\/dot|^dot-gauge-card|^gauges\/leer|^rahmen/.test(name)) unterschiede.push({ wo: `${name} [${zust}/${daten}]`, art: "svg", ...stelle(a.svg, b.svg) });
    }
  }
  fs.writeFileSync(AUS + ".voll", JSON.stringify(voll));
  fs.writeFileSync(AUS, JSON.stringify({ alt: ALT, neu: NEU, faelle: faelle.length, kombis: kombis.length, laeufe, dauer_s: Math.round((Date.now() - start) / 1000), unterschiede }, null, 1));
  const je = {}; for (const u of unterschiede) { const k = u.wo.split("/")[0] + " (" + u.art + ")"; je[k] = (je[k] || 0) + 1; }
  console.log(JSON.stringify({ faelle: faelle.length, laeufe, unterschiede: unterschiede.length, je }));
  await browser.close();
})().catch((e) => { console.error("Abbruch:", e); process.exit(2); });
