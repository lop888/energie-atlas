// Gelten die Grundregeln in jedem Modul? Zeichnet jedes Modul mit einer sinnvoll gefüllten Beispiel-Konfiguration (beispiele.json)
// in mehreren Lagen; jede Lage bekommt eine eigene Seite (die Card merkt sich Statistik für einige Minuten).
//   node regeln.js <energie-atlas.js | Ordner mit *.js> <ausgabe.json>      NUR='^net-'  LAGE=ausfall,einheiten
const { chromium } = require("playwright"); const fs = require("fs"), path = require("path");
const [ZIEL, AUS] = process.argv.slice(2); const BSP = JSON.parse(fs.readFileSync(process.env.BEISPIELE || path.join(__dirname, "beispiele.json")));
const ordner = fs.statSync(ZIEL).isDirectory(); const dateien = ordner ? fs.readdirSync(ZIEL).filter((f) => f.endsWith(".js")).sort((a, b) => (a === "energie-atlas.js" ? -1 : b === "energie-atlas.js" ? 1 : a.localeCompare(b))) : [path.basename(ZIEL)];
const UHR = process.env.UHR || "2026-12-23T15:47:00Z", BREITE = Number(process.env.BREITE || 900), KERN = ["tiles", "gauges", "graph", "matrix", "batteries"];
const LAGEN = (process.env.LAGE || "normal,ausfall,unbekannt,fehlt,einheiten,null,version,sprung,luecke,fehler,einzeln").split(",");
const SEITE = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>html,body{margin:0;font-family:Arial,sans-serif} #buehne{width:${BREITE}px;padding:8px;box-sizing:border-box}</style></head><body><div id="buehne"></div>${dateien.map((f) => `<script type="module" src="/${f}"></script>`).join("")}</body></html>`;
(async () => {
  const br = await chromium.launch(process.env.EA_CHROME ? { channel: "chrome" } : {}), erg = {}, fehler = [], nur = process.env.NUR ? new RegExp(process.env.NUR) : null;
  const eine = async (l) => {
    const ctx = await br.newContext({ timezoneId: process.env.ZONE || "Europe/Berlin", locale: "de-DE", viewport: { width: process.env.HANDY ? BREITE : Math.max(1000, BREITE), height: 900 } }), page = await ctx.newPage(); let wo = "laden";
    page.on("pageerror", (e) => fehler.push(`${wo} [${l}]: ${e.message.slice(0, 200)}`)); page.on("console", (m) => { if (m.type() === "error" && !/ERR_|Failed to load/.test(m.text())) fehler.push(`${wo} [${l}]: ${m.text().slice(0, 200)}`); });
    await ctx.route("http://atlas.test/**", (r) => { const n = new URL(r.request().url()).pathname.slice(1); return n.endsWith(".js") ? r.fulfill({ body: fs.readFileSync(ordner ? path.join(ZIEL, n) : ZIEL), contentType: "text/javascript; charset=utf-8" }) : r.fulfill({ body: SEITE, contentType: "text/html; charset=utf-8" }); });
    await page.addInitScript({ path: process.env.SEITEJS || path.join(__dirname, "seite.js") }); await page.addInitScript({ path: path.join(__dirname, "regeln_seite.js") });
    await page.clock.install({ time: new Date(UHR) }); await page.goto("http://atlas.test/");
    await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.modules || {}).length > 60);
    await page.clock.pauseAt(new Date(+new Date(UHR) + 120e3)); await page.clock.runFor(300);   // ab hier läuft die Uhr nur mit runFor: jede Lage sieht dieselben Zeiten
    await page.evaluate((z) => { window.__zust = z; }, BSP.zustaende);
    const da = await page.evaluate(() => Object.keys(window.energieAtlas.modules));
    const zeichne = async (cfg, lage, weg) => {
      await page.evaluate(({ cfg, l, weg }) => { const b = document.getElementById("buehne"); b.innerHTML = ""; const el = document.createElement("energie-atlas"); window.__ws2 = []; const h = window.__lage(l, weg); el.setConfig({ title: "", datenquelle: { dienst: "pyscript.demo" }, modules: [cfg] }); el.hass = h; b.appendChild(el); el.hass = h; window.__el = el; }, { cfg, l: lage, weg });
      for (let i = 0; i < (weg ? 3 : 6); i++) { await page.clock.runFor(700); await page.evaluate(({ l, weg }) => { window.__el.hass = window.__lage(l, weg); }, { l: lage, weg }); }
      await page.clock.runFor(400);
      return page.evaluate((bild) => { const r = window.__lies(window.__el); return { ...r, ws: window.__ws2.slice(), ...(bild ? { bild: window.__aussehen(window.__el) } : {}) }; }, !!process.env.AUSSEHEN);
    };
    /* einzeln: je Durchgang ist genau eine Entität nicht erreichbar – jede Zahl, die sich dadurch ändert, braucht einen Hinweis */
    const teil = /^einzeln/.test(l) ? Number(l.slice(7) || 0) : -1, viele = process.env.TEILE ? Number(process.env.TEILE) : 4;
    let nr = 0;
    for (const [t, cfg] of Object.entries(BSP.module)) {
      if ((nur && !nur.test(t)) || (!da.includes(cfg.type) && !KERN.includes(cfg.type))) continue; wo = t;
      if (teil >= 0) {
        if (nr++ % viele !== teil) continue;
        const feld = {}, lauf = (o, k) => { if (typeof o === "string") { if (BSP.zustaende[o] && !feld[o]) feld[o] = k; } else if (o && typeof o === "object") for (const [q, v] of Object.entries(o)) lauf(v, Array.isArray(o) ? k : q); }; lauf(cfg, "");
        const e = ((erg[t] = erg[t] || {}).einzeln = { basis: await zeichne(cfg, "normal"), ohne: {}, feld });
        for (const id of Object.keys(feld)) { wo = `${t} ohne ${id}`; const r = await zeichne(cfg, "normal", id); delete r.ws; e.ohne[id] = r; }
        continue;
      }
      (erg[t] = erg[t] || {})[l] = await zeichne(cfg, l);
      if (process.env.BILDER) { fs.mkdirSync(process.env.BILDER, { recursive: true }); await (await page.$("#buehne")).screenshot({ path: path.join(process.env.BILDER, `${t.replace("/", "-")}_${l}.png`), animations: "disabled" }); }
    }
    await ctx.close();
  };
  const alle = LAGEN.flatMap((l) => (l === "einzeln" ? Array.from({ length: process.env.TEILE ? Number(process.env.TEILE) : 4 }, (_, i) => "einzeln" + i) : [l]));
  await Promise.all(alle.map(eine));
  fs.writeFileSync(AUS, JSON.stringify({ ziel: ZIEL, uhr: UHR, fehler, erg })); console.log(`${Object.keys(erg).length} Module × ${LAGEN.length} Lagen, Fehler ${fehler.length}`, fehler.slice(0, 3)); await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
