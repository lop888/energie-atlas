// Welches Konfigurationsfeld wird ungefiltert als HTML eingebaut?   node xssfeld.js <bundle> <fallname> [fallname …]
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const [BUNDLE, ...FAELLE] = process.argv.slice(2);
const SEITE = `<!doctype html><html><head><meta charset="utf-8"></head><body><div id="buehne" style="width:480px"></div><script type="module" src="/energie-atlas.js"></script></body></html>`;
(async () => {
  const dump = path.join(require("os").tmpdir(), "xssfeld_" + process.pid + ".json");
  require("child_process").execFileSync(process.execPath, [path.join(__dirname, "browser_pruefung.js"), BUNDLE, "/dev/null", "voll"], { env: { ...process.env, DUMP: dump, NUR: "", KOMBI: "" }, stdio: "ignore" });
  const alle = JSON.parse(fs.readFileSync(dump, "utf8")); fs.unlinkSync(dump);
  const browser = await chromium.launch(); const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE" });
  const bundle = fs.readFileSync(BUNDLE);
  await ctx.route("http://atlas.test/**", (r) => r.fulfill(new URL(r.request().url()).pathname === "/energie-atlas.js" ? { body: bundle, contentType: "text/javascript; charset=utf-8" } : { body: SEITE, contentType: "text/html; charset=utf-8" }));
  const page = await ctx.newPage(); page.on("pageerror", () => {});
  await page.addInitScript({ path: path.join(__dirname, "seite.js") }); await page.goto("http://atlas.test/");
  await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
  const probe = (cfg) => page.evaluate(async (cfg) => {
    const b = document.getElementById("buehne"); b.innerHTML = ""; window.__xss = 0; window.__fehler.length = 0;
    const el = document.createElement("energie-atlas"); const h = () => window.__mk({ zust: "normal", daten: "normal", tz: "Europe/Berlin" });
    try { el.setConfig({ title: "T", modules: [cfg] }); el.hass = h(); b.appendChild(el); el.hass = h(); await window.__ruhe(1500); el.hass = h(); await window.__ruhe(250); } catch (e) { return -1; }
    const n = window.__xss + window.__suche(el, 'img[src="x"], script').length + window.__suche(el, "b").filter((x) => x.textContent === "fett").length + window.__fehler.filter((x) => /WINDOW/.test(x)).length; el.remove(); return n;
  }, cfg);
  const sauber = (v) => JSON.parse(JSON.stringify(v).replace(/<img src=x onerror=\\"[^"]*\\">/g, "T").replace(/A & B <b>fett<\/b>/g, "T"));
  for (const name of FAELLE) {
    const cfg = alle[name]; if (!cfg) { console.log(name, "unbekannt"); continue; }
    const treffer = [];
    for (const k of Object.keys(cfg)) {
      if (!/onerror|<b>/.test(JSON.stringify(cfg[k]))) continue;
      const c = sauber(cfg); c[k] = cfg[k];
      if ((await probe(c)) > 0) {
        if (Array.isArray(cfg[k]) && cfg[k].length && typeof cfg[k][0] === "object") {   // Liste aus Objekten: welcher Schlüssel?
          for (const k2 of Object.keys(cfg[k][0])) { if (!/onerror|<b>/.test(JSON.stringify(cfg[k][0][k2]))) continue; const c2 = sauber(cfg); c2[k] = sauber(cfg[k]); c2[k][0][k2] = cfg[k][0][k2]; if ((await probe(c2)) > 0) treffer.push(k + "[]." + k2); }
          if (!treffer.some((t) => t.startsWith(k + "[]"))) treffer.push(k + "[] (tiefer)");
        } else treffer.push(k);
      }
    }
    console.log(name.padEnd(24), treffer.length ? treffer.join(", ") : "kein Feld");
  }
  await browser.close();
})();
