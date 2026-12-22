// node bild.js <bundle> <ausgabe.png> <breite> '<modul-json>' [zust] [daten] [festzeit]
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const [BUNDLE, AUS, BREITE, CFG, ZUST = "normal", DATEN = "normal", FEST = ""] = process.argv.slice(2);
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1000, height: 1400 }, deviceScaleFactor: 1 });
  const bundle = fs.readFileSync(BUNDLE);
  await ctx.route("http://atlas.test/**", (r) => new URL(r.request().url()).pathname === "/energie-atlas.js"
    ? r.fulfill({ body: bundle, contentType: "text/javascript; charset=utf-8" })
    : r.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>html,body{margin:0;background:#e9edf2;font-family:Roboto,Arial,sans-serif} #buehne{width:${BREITE}px;padding:8px;box-sizing:border-box}</style></head><body><div id="buehne"></div><script type="module" src="/energie-atlas.js"></script></body></html>` }));
  const page = await ctx.newPage();
  page.on("pageerror", (e) => console.log("pageerror:", e.message)); page.on("console", (m) => { if (m.type() === "error") console.log("console.error:", m.text().slice(0, 200)); });
  await page.addInitScript({ path: path.join(__dirname, "seite.js") });
  if (FEST) await page.clock.install({ time: new Date(FEST) });
  await page.goto("http://atlas.test/");
  await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
  if (FEST) await page.clock.resume();
  const info = await page.evaluate(async ({ cfg, zust, daten }) => {
    const b = document.getElementById("buehne"); const el = document.createElement("energie-atlas");
    const mods = Array.isArray(cfg) ? cfg : [cfg];
    el.setConfig({ title: "Prüfung", modules: mods }); el.hass = window.__mk({ zust, daten }); b.appendChild(el); el.hass = window.__mk({ zust, daten });
    await window.__ruhe(2000); el.hass = window.__mk({ zust, daten }); await window.__ruhe(800);
    const g = el.shadowRoot.querySelector(".glass");
    return { text: window.__text(el).slice(0, 700), breit: g.scrollWidth + "/" + g.clientWidth, err: window.__suche(el, ".err").map((x) => x.textContent) };
  }, { cfg: JSON.parse(CFG), zust: ZUST, daten: DATEN });
  console.log(JSON.stringify(info));
  await page.locator("#buehne").screenshot({ path: AUS });
  await browser.close();
})();
