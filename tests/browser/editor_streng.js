// Bild-Editor alt gegen neu: Aufbau, Formulare (Schema, Beschriftung, Daten), jede Feldaenderung, jeder Knopf – gemeldete Konfiguration muss gleich sein
//   node editor_streng.js <alt.js> <neu.js> <aus.json>     Umgebung: FAELLE=beispiele|voll  NUR=regex  TEIL=0/2  KARTEN=karten.json ([{ board, cfg }])
const { chromium } = require("playwright"), fs = require("fs"), path = require("path"), cp = require("child_process");
const [ALT, NEU, AUS] = process.argv.slice(2), E = process.env, [T0, T1] = (E.TEIL || "0/1").split("/").map(Number);
const BSP = JSON.parse(fs.readFileSync(path.join(__dirname, "beispiele.json")));
let faelle;
if (E.FAELLE === "voll") { const d = AUS + ".faelle"; cp.execFileSync(process.execPath, [path.join(__dirname, "browser_pruefung.js"), NEU, "/dev/null", "voll"], { env: { ...E, DUMP: d, NUR: "", KOMBI: "" }, stdio: "ignore" }); faelle = Object.entries(JSON.parse(fs.readFileSync(d))); fs.unlinkSync(d); }
else if (E.KARTEN) faelle = JSON.parse(fs.readFileSync(E.KARTEN)).map((k, i) => [`${k.board}#${i}`, k.cfg]);
else faelle = Object.entries(BSP.module);
faelle = faelle.filter(([n, c]) => !(c && c.__karte) && (!E.NUR || new RegExp(E.NUR).test(n))).filter((_, i) => i % T1 === T0);
const lade = (z) => { const D = fs.statSync(z).isDirectory(), f = D ? fs.readdirSync(z).filter((x) => x.endsWith(".js")).sort((a, b) => (a === "energie-atlas.js" ? -1 : b === "energie-atlas.js" ? 1 : a.localeCompare(b))) : ["energie-atlas.js"]; return { f, lies: (n) => fs.readFileSync(D ? path.join(z, n) : z, "utf8") }; };
(async () => {
  const br = await chromium.launch(), fehler = [];
  const seite = async (z) => {
    const P = lade(z), ctx = await br.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 700, height: 900 } }), page = await ctx.newPage();
    page.on("pageerror", (e) => fehler.push(`${z.slice(-25)}: ${e.message.slice(0, 200)}`));
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"></head><body><div id="b"></div>${P.f.map((f) => `<script type="module" src="/${f}"></script>`).join("")}</body></html>`;
    await ctx.route("http://atlas.test/**", (r) => { const n = decodeURIComponent(new URL(r.request().url()).pathname.slice(1)); return n.endsWith(".js") ? r.fulfill({ body: P.lies(n), contentType: "text/javascript; charset=utf-8" }) : r.fulfill({ body: html, contentType: "text/html; charset=utf-8" }); });
    await page.addInitScript({ path: path.join(__dirname, "seite.js") }); await page.goto("http://atlas.test/");
    await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 60 && customElements.get("energie-atlas-editor"));
    await page.waitForTimeout(1300);   // altes Paket haengt Anzeige-Felder nach 1 s an spaeter geladene Pakete
    await page.evaluate(() => {
      customElements.define("ha-form", class extends HTMLElement {}); customElements.define("ha-entity-picker", class extends HTMLElement {});
      const sort = (o) => (Array.isArray(o) ? o.map(sort) : o && typeof o === "object" ? Object.fromEntries(Object.keys(o).sort().map((k) => [k, sort(o[k])])) : o === undefined ? null : o);
      window.__j = (o) => JSON.stringify(sort(o));
      window.__auf = (cfg) => { const b = document.getElementById("b"); b.innerHTML = ""; const ed = document.createElement("energie-atlas-editor"); window.__ed = ed; window.__ev = [];
        ed.addEventListener("config-changed", (e) => { const c = JSON.parse(JSON.stringify(e.detail.config)); window.__ev.push(c); ed.setConfig(JSON.parse(JSON.stringify(c))); });
        ed.hass = window.__mk({ zust: "normal", daten: "normal", tz: "Europe/Berlin" }); ed.setConfig(JSON.parse(JSON.stringify(cfg.modules ? cfg : { type: "custom:energie-atlas", title: "T", modules: [cfg] }))); b.appendChild(ed); return new Promise((r) => setTimeout(r, 10)); };
      window.__bild = () => { const L = []; const lauf = (n, t) => { for (const c of n.childNodes) { if (c.nodeType === 3) { const s = c.textContent.trim(); if (s) L.push(t + "T " + s); continue; } if (c.nodeType !== 1 || c.tagName === "STYLE") continue; const T = c.tagName.toLowerCase();
          if (T === "ha-form") { const bek = new Set((c.schema || []).map((s) => s.name)); L.push(t + "FORM"); for (const s of c.schema || []) { const { label, ...r } = s; L.push(`${t} ${s.name} „${c.computeLabel(s)}“ ${__j(r.selector)} ${r.required ? "Pflicht" : ""} = ${__j((c.data || {})[s.name])}`); } continue; }
          L.push(`${t}<${T} ${c.className} ${c.title || ""} ${c.disabled ? "aus" : ""}${c.open ? " offen" : ""}`); lauf(c, t + " "); } }; lauf(window.__ed.shadowRoot, ""); return L; };
      const neuWert = (s, alt) => { const sel = Object.keys(s.selector || {})[0] || "text", o = (s.selector || {})[sel] || {}; if (sel === "boolean") return !alt; if (sel === "number") return (Number(alt) || 0) + (typeof o.step === "number" ? o.step : 1);
        if (sel === "select") { const w = (o.options || []).map((x) => (x && x.value != null ? x.value : x)).filter((x) => x !== alt && x !== ""); return w[0]; } if (sel === "entity") return o.multiple ? ["sensor.p58"] : "sensor.p58"; if (sel === "icon") return "mdi:test-tube"; if (sel === "area") return ["kueche"]; return "NeuX"; };
      window.__formen = () => [...window.__ed.shadowRoot.querySelectorAll("ha-form")];
      window.__feld = (i, j, leer) => { const f = window.__formen()[i]; if (!f) return "weg"; const s = (f.schema || []).filter((x) => x && x.name)[j]; if (!s) return null; const n = window.__ev.length, bek = Object.fromEntries((f.schema || []).filter((x) => x && x.name).map((x) => [x.name, (f.data || {})[x.name]]));
        f.dispatchEvent(new CustomEvent("value-changed", { detail: { value: { ...f.data, [s.name]: leer ? undefined : neuWert(s, (f.data || {})[s.name]) } }, bubbles: true, composed: true })); return `${s.name} ${window.__ev.length > n ? __j(window.__ev[window.__ev.length - 1]) : "keine Meldung"}`; };
      window.__knopf = (i) => { const K = [...window.__ed.shadowRoot.querySelectorAll("button")], k = K[i]; if (!k) return K.length; k.click(); return `${k.textContent.trim()}|${k.title} ${__j(window.__ev[window.__ev.length - 1])}`; };
      window.__kopf = () => window.__ed.shadowRoot.querySelectorAll(".ih").forEach((x) => x.click());
    });
    return page;
  };
  const S = [await seite(ALT), await seite(NEU)], beide = (f) => Promise.all(S.map(f)), U = [], z = { formulare: 0, felder: 0, knoepfe: 0, zeilen: 0 };
  const gleich = (wo, a, b, was) => { const A = JSON.stringify(a), C = JSON.stringify(b); if (A === C) return true; if (Array.isArray(a) && Array.isArray(b)) { let i = 0; while (i < a.length && a[i] === b[i]) i++; U.push({ wo, was, stelle: i, alt: String(a[i]).slice(0, 500), neu: String(b[i]).slice(0, 500), anzahl: [a.length, b.length] }); } else U.push({ wo, was, alt: A.slice(0, 900), neu: C.slice(0, 900) }); return false; };
  for (const [name, cfg] of faelle) {
    await beide((p) => p.evaluate((c) => window.__auf(c), cfg));
    let [a, b] = await beide((p) => p.evaluate(() => window.__bild())); z.zeilen += a.length; if (!gleich(name, a, b, "aufbau")) { fs.writeFileSync(AUS, JSON.stringify(U, null, 1)); continue; }
    const nF = await S[0].evaluate(() => window.__formen().length); z.formulare += nF; let ok = true;
    for (let i = 0; i < Math.min(nF, 40) && ok; i++) for (let j = 0; j < 26 && ok; j++) for (const leer of [false, true]) { [a, b] = await beide((p) => p.evaluate(([i, j, l]) => window.__feld(i, j, l), [i, j, leer])); if (a == null && b == null) { j = 99; break; } z.felder++; ok = gleich(name, a, b, `feld ${i}/${j}${leer ? " leeren" : ""}`); if (!ok) break; }
    if (ok) { [a, b] = await beide((p) => p.evaluate(() => window.__bild())); ok = gleich(name, a, b, "nach Feldern"); }
    if (ok) { await beide((p) => p.evaluate((c) => window.__auf(c), cfg)); await beide((p) => p.evaluate(() => window.__kopf())); const nK = await S[0].evaluate(() => window.__knopf(1e6)); const max = E.KNOEPFE ? +E.KNOEPFE : 40;
      for (let i = 0; i < Math.min(nK, max) && ok; i++) { [a, b] = await beide((p) => p.evaluate((i) => window.__knopf(i), i)); z.knoepfe++; ok = gleich(name, a, b, `knopf ${i}`); if (!ok) break; [a, b] = await beide((p) => p.evaluate(() => window.__bild())); ok = gleich(name, a, b, `knopf ${i} danach`); if (i > 10 && i < nK - 20) i++; } }
  }
  fs.writeFileSync(AUS, JSON.stringify(U, null, 1)); console.log(JSON.stringify({ faelle: faelle.length, ...z, unterschiede: U.length, fehler: fehler.length }), fehler.slice(0, 5));
  for (const u of U.slice(0, +(E.N || 12))) console.log(`# ${u.wo} · ${u.was} ${u.anzahl || ""}\n  alt: ${u.alt}\n  neu: ${u.neu}`);
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
