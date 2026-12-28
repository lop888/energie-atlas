// Lesbarkeit im dunklen und hellen Design: Kontrast jedes Textes gegen den wirksamen Hintergrund
//   node dunkel.js <energie-atlas.js> <aus.json> [NUR]
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const [B, AUS, NUR] = process.argv.slice(2);
const BSP = JSON.parse(fs.readFileSync(path.join(__dirname, "beispiele.json")));
(async () => {
  const br = await chromium.launch(), raus = {};
  for (const [art, css, bg] of [["dunkel", "--primary-text-color:#e1e1e1;--secondary-text-color:#9b9b9b;--ha-card-background:#1c1c1c;--primary-background-color:#111;background:#111;color:#e1e1e1", [17, 17, 17]], ["hell", "--primary-text-color:#212121;--ha-card-background:#fff;background:#fafafa;color:#212121", [250, 250, 250]]]) {
    const ctx = await br.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1000, height: 900 } }), page = await ctx.newPage();
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>html,body{margin:0;font-family:Arial,sans-serif;${css}} #buehne{width:900px;padding:8px;box-sizing:border-box} ha-icon{display:inline-block;width:20px;height:20px}</style></head><body><div id="buehne"></div><script type="module" src="/energie-atlas.js"></script></body></html>`;
    await ctx.route("http://atlas.test/**", (r) => new URL(r.request().url()).pathname.endsWith(".js") ? r.fulfill({ body: fs.readFileSync(B, "utf8"), contentType: "text/javascript; charset=utf-8" }) : r.fulfill({ body: html, contentType: "text/html; charset=utf-8" }));
    await page.addInitScript({ path: path.join(__dirname, "seite_streng.js") }); await page.addInitScript({ path: path.join(__dirname, "seite.js") }); await page.addInitScript({ path: path.join(__dirname, "regeln_seite.js") });
    await page.clock.install({ time: new Date("2026-12-23T15:47:00Z") }); await page.goto("http://atlas.test/");
    await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.modules || {}).length > 60);
    await page.clock.pauseAt(new Date("2026-12-23T15:49:00Z")); await page.clock.runFor(300);
    await page.evaluate((z) => { window.__zust = z; }, BSP.zustaende);
    for (const [name, cfg] of Object.entries(BSP.module)) {
      if (NUR && !new RegExp(NUR).test(name)) continue;
      await page.evaluate((c) => window.__setze(c, "normal"), cfg); await page.evaluate(() => window.__bilder(3));
      for (let i = 0; i < 4; i++) { await page.clock.runFor(700); await page.evaluate(() => window.__bilder(2)); await page.evaluate(() => window.__neu("normal")); }
      await page.evaluate(() => window.__bilder(3));
      const f = await page.evaluate((bg) => {
        const P = (s) => { const m = /rgba?\(([^)]+)\)/.exec(s); if (!m) return null; const a = m[1].split(/[ ,/]+/).map(Number); return [a[0], a[1], a[2], a[3] == null ? 1 : a[3]]; };
        const mix = (u, o) => [0, 1, 2].map((i) => o[i] * o[3] + u[i] * (1 - o[3])), L = (c) => { const f = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
        const eltern = (e) => e.parentElement || (e.getRootNode() instanceof ShadowRoot ? e.getRootNode().host : null), raus = [], schon = new Set();
        const lauf = (n) => { for (const c of n.childNodes) {
          if (c.nodeType === 3 && c.textContent.trim()) {
            const e = c.parentElement; if (!e || /^(style|script|title|option|datalist)$/i.test(e.tagName)) continue; const r = e.getBoundingClientRect(); if (!r.width || !r.height) continue;
            const svg = e instanceof SVGElement, st = getComputedStyle(e); let f = P(svg ? st.fill : st.color); if (!f) continue; let op = 1; const K = []; for (let x = e; x; x = eltern(x)) { const s = getComputedStyle(x); op *= Number(s.opacity); K.push(x); }
            if (op < 0.1) continue; let H = bg; for (const x of K.reverse()) { if (x instanceof SVGElement) continue; const s = getComputedStyle(x), b = P(s.backgroundColor); if (b && b[3] > 0) H = mix(H, b); else if (/gradient/.test(s.backgroundImage)) { const q = P(s.backgroundImage); if (q) H = mix(H, q); } }
            /* Text auf einer SVG-Flaeche: Element darunter suchen */
            if (svg) { const x = r.left + r.width / 2, y = r.top + r.height / 2, W = e.getRootNode(); const L2 = (W.elementsFromPoint ? W.elementsFromPoint(x, y) : []).filter((q) => q !== e && q instanceof SVGGeometryElement); for (const q of L2.reverse()) { const s = getComputedStyle(q), b = P(s.fill); if (b && s.fill !== "none") { b[3] *= Number(s.fillOpacity) * Number(s.opacity); H = mix(H, b); } } }
            const v = mix(H, [f[0], f[1], f[2], f[3]]), a = L(v), b = L(H), k = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
            if (k < 2) { const key = `${e.tagName}.${e.getAttribute("class") || ""}|${f.join(",")}`; if (!schon.has(key)) { schon.add(key); raus.push({ k: +k.toFixed(2), wo: `${e.tagName.toLowerCase()}.${e.getAttribute("class") || ""} < ${(e.parentElement || {}).tagName || ""}.${((e.parentElement || {}).getAttribute && e.parentElement.getAttribute("class")) || ""}`, farbe: f.slice(0, 3).join(","), grund: H.map(Math.round).join(","), text: c.textContent.trim().slice(0, 40) }); } }
          }
          if (c.nodeType === 1) { if (c.shadowRoot) lauf(c.shadowRoot); lauf(c); }
        } };
        lauf(document.getElementById("buehne")); return raus;
      }, bg);
      if (f.length) (raus[name] = raus[name] || {})[art] = f;
    }
    await ctx.close();
  }
  fs.writeFileSync(AUS, JSON.stringify(raus, null, 1));
  for (const [n, o] of Object.entries(raus)) for (const [art, L] of Object.entries(o)) for (const x of L) console.log(`${n.padEnd(22)} ${art.padEnd(6)} ${String(x.k).padEnd(5)} ${x.farbe} auf ${x.grund}  ${x.wo}  „${x.text}“`);
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
