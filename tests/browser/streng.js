// Strenger Vergleich zweier Fassungen, für Umbauten, bei denen sich nichts ändern soll: Aufbau, Attribute, berechnete Stile und Lage jedes Elements,
// Bedienung (Fadenkreuz, Legende, Klicks, Eingaben), gemerkte Einstellungen, Dienstaufrufe und Abfragen.
//   node streng.js <alt: Datei|Ordner> <neu: Datei|Ordner> <aus.json>
// Umgebung: BREITEN=366,900  LAGEN=normal,ausfall  NUR=regex  TEIL=0/2  BEDIENUNG=1  ZEIT=1 (32 min vorspulen, Karte entfernen und zurückholen)  DUNKEL=1
//   WEITER=1 (nach dem ersten Unterschied eines Falls weiter)  ERLAUBT=datei.json (gewollte Änderungen: [[regex, ersatz], …])
//   KARTEN=karten.json ZUSTAENDE=zustaende.json: eigene Karten ([{ board, cfg }]) und Zustände statt beispiele.json
const { chromium } = require("playwright"), fs = require("fs"), path = require("path");
const [ALT, NEU, AUS] = process.argv.slice(2), E = process.env;
const UHR = E.UHR || "2026-12-23T15:47:00Z", BREITEN = (E.BREITEN || "900").split(",").map(Number), LAGEN = (E.LAGEN || "normal").split(","), [T0, T1] = (E.TEIL || "0/1").split("/").map(Number);
const BSP = JSON.parse(fs.readFileSync(path.join(__dirname, "beispiele.json")));
let faelle, zust = BSP.zustaende;
if (E.KARTEN) {
  const Z = JSON.parse(fs.readFileSync(E.ZUSTAENDE)); zust = {}; for (const [k, v] of Object.entries(Z)) zust[k] = { state: v.state, attributes: v.attributes };
  faelle = JSON.parse(fs.readFileSync(E.KARTEN)).map((k, i) => [`${k.board}#${i}:${(k.cfg.modules || []).map((m) => m.type).join("+")}`, k.cfg]);
} else faelle = Object.entries(BSP.module);
if (E.NUR) { const re = new RegExp(E.NUR); faelle = faelle.filter(([n]) => re.test(n)); }
faelle = faelle.filter((_, i) => i % T1 === T0);
const ERLAUBT = E.ERLAUBT ? JSON.parse(fs.readFileSync(E.ERLAUBT)).map(([re, zu]) => [new RegExp(re, "g"), zu]) : [];
const glatt = (z) => ERLAUBT.reduce((s, [re, zu]) => s.replace(re, zu), z);
const lade = (z) => { const D = fs.statSync(z).isDirectory(), f = D ? fs.readdirSync(z).filter((x) => x.endsWith(".js")).sort((a, b) => (a === "energie-atlas.js" ? -1 : b === "energie-atlas.js" ? 1 : a.localeCompare(b))) : ["energie-atlas.js"]; return { f, lies: (n) => fs.readFileSync(D ? path.join(z, n) : z) }; };
(async () => {
  const br = await chromium.launch(), fehler = [];
  const seite = async (z, B) => {
    const P = lade(z), ctx = await br.newContext({ timezoneId: E.ZONE || "Europe/Berlin", locale: "de-DE", viewport: { width: Math.max(1000, B), height: 900 }, deviceScaleFactor: 1 }), page = await ctx.newPage();
    page.__wo = ""; page.on("pageerror", (e) => fehler.push(`${z.slice(-20)} ${page.__wo}: ${e.message.slice(0, 200)}`));
    const html = `<!doctype html><html lang="de"><head><meta charset="utf-8"><style>html,body{margin:0;font-family:Arial,sans-serif;${E.DUNKEL ? "--primary-text-color:#e1e1e1;background:#111;color:#e1e1e1" : ""}} #buehne{width:${B}px;padding:8px;box-sizing:border-box}</style></head><body><div id="buehne"></div>${P.f.map((f) => `<script type="module" src="/${f}"></script>`).join("")}</body></html>`;
    await ctx.route("http://atlas.test/**", (r) => { const n = new URL(r.request().url()).pathname.slice(1); return n.endsWith(".js") ? r.fulfill({ body: P.lies(n), contentType: "text/javascript; charset=utf-8" }) : r.fulfill({ body: html, contentType: "text/html; charset=utf-8" }); });
    await page.addInitScript({ path: path.join(__dirname, "seite_streng.js") }); await page.addInitScript({ path: path.join(__dirname, "seite.js") }); await page.addInitScript({ path: path.join(__dirname, "regeln_seite.js") });
    await page.clock.install({ time: new Date(UHR) }); await page.goto("http://atlas.test/");
    await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.modules || {}).length > 60 && customElements.get("energie-atlas-editor"));
    await page.clock.pauseAt(new Date(+new Date(UHR) + 120e3)); await page.clock.runFor(300);
    await page.evaluate((z) => { window.__zust = z; }, zust);
    return page;
  };
  const erg = { alt: ALT, neu: NEU, faelle: faelle.length, aufnahmen: 0, elemente: 0, abfragen: { alt: 0, neu: 0 }, unterschiede: [], fehler }, start = Date.now();
  for (const B of BREITEN) {
    const S = [await seite(ALT, B), await seite(NEU, B)], beide = (f) => Promise.all(S.map(f));
    const lauf = async (ms) => { await beide(async (p) => { await p.clock.runFor(ms); await p.evaluate(() => window.__bilder(3)); }); };
    for (const [name, cfg] of faelle) for (const lage of LAGEN) {
      const wo0 = `${name} [${lage}] ${B}px`; let ab = false;
      S.forEach((p) => { p.__wo = wo0; });
      const pruefe = async (schritt) => {
        if (ab) return; const [a, b] = await beide((p) => p.evaluate(() => window.__aufnahme(window.__el))); erg.aufnahmen++; erg.elemente += a.length;
        const A = a.map(glatt), C = b.map(glatt); let i = 0; while (i < A.length && i < C.length && A[i] === C[i]) i++;
        if (i === A.length && i === C.length) return;
        const u = { wo: wo0, schritt, stelle: i, alt: (A[i] || "").slice(0, 700), neu: (C[i] || "").slice(0, 700), davor: A.slice(Math.max(0, i - 3), i).map((x) => x.slice(0, 160)), anzahl: [A.length, C.length], verschieden: A.filter((x, k) => x !== C[k]).length };
        if (A[i] && C[i] && A[i].replace(/\|[^|]*$/, "") === C[i].replace(/\|[^|]*$/, "")) { const [x, y] = await beide((p) => p.evaluate((k) => window.__stil(k), i)); if (x && y) { const q = (s) => Object.fromEntries(s.split(";").map((t) => { const k = t.indexOf(":"); return [t.slice(0, k).trim(), t.slice(k + 1).trim()]; })); u.stil = [0, 1, 2].flatMap((k) => { const m = q(x[k]), n = q(y[k]); return Object.keys(m).filter((w) => m[w] !== n[w]).slice(0, 8).map((w) => `${["", "::before ", "::after "][k]}${w}: ${m[w]} -> ${n[w]}`); }); } }
        erg.unterschiede.push(u); if (!E.WEITER) ab = true;
      };
      const proto = async (schritt) => { const [a, b] = await beide((p) => p.evaluate(() => { const r = window.__protokoll; window.__protokoll = []; let S = []; try { S = Object.entries(localStorage).map((x) => "speicher:" + x.join("=")).sort(); } catch (e) { /* egal */ } return [...r, ...S]; })); if (JSON.stringify(a) !== JSON.stringify(b)) erg.unterschiede.push({ wo: wo0, schritt, art: "protokoll", alt: a.slice(0, 12), neu: b.slice(0, 12) }); };
      try {
        await beide((p) => p.evaluate(({ c, l }) => window.__setze(c, l), { c: cfg, l: lage })); await beide((p) => p.evaluate(() => window.__bilder(4)));
        for (let i = 0; i < 5; i++) { await lauf(700); await beide((p) => p.evaluate((l) => window.__neu(l), lage)); }
        await lauf(400); await pruefe("aufbau");
        if (E.BEDIENUNG) {
          const nH = (await beide((p) => p.evaluate(() => window.__zeige(-1))))[0];
          for (let i = 0; i < Math.min(nH, 4); i++) { for (const f of [0.02, 0.3, 0.55, 0.97]) { await beide((p) => p.evaluate(([i, f]) => window.__zeige(i, f), [i, f])); await pruefe(`zeiger ${i}@${f}`); } await beide((p) => p.evaluate((i) => window.__zeige(i, null), i)); await pruefe(`zeiger weg ${i}`); }
          const nL = (await beide((p) => p.evaluate(() => window.__klick("[data-li]", -1))))[0];
          for (let i = 0; i < Math.min(nL, 5); i++) { await beide((p) => p.evaluate((i) => window.__klick("[data-li]", i), i)); await lauf(50); await pruefe(`legende aus ${i}`); await beide((p) => p.evaluate((i) => window.__klick("[data-li]", i), i)); await lauf(50); await pruefe(`legende an ${i}`); }
          for (const sel of ["[data-e]", "[data-entity]", "[data-ent]", "[data-tog]", "[data-act]", "[data-klapp]", "[data-m]", "button", ".glass"]) { const n = (await beide((p) => p.evaluate((s) => window.__klick(s, -1), sel)))[0]; for (let i = 0; i < Math.min(n, 6); i++) { await beide((p) => p.evaluate(([s, i]) => window.__klick(s, i), [sel, i])); } if (n) { await lauf(300); await pruefe(`klick ${sel}`); } }
          await proto("klicks");
          if ((await beide((p) => p.evaluate(() => window.__eingabe())))[0]) { await lauf(300); await pruefe("eingabe"); await proto("eingabe"); await lauf(4000); await pruefe("eingabe danach"); }
        }
        if (E.ZEIT && !new RegExp(E.OHNEZEIT || "energie-wr|gauges|dot-gauge").test(name)) {   /* Zeichenschleifen: Vorspulen dauert dort 22 s je Minute */
          await beide((p) => p.evaluate((l) => window.__neu(l, undefined, 1.05), lage)); await lauf(2500); await pruefe("neue Werte"); await lauf(32000); await beide((p) => p.evaluate((l) => window.__neu(l, undefined, 0.8), lage)); await lauf(3000); await pruefe("neue Werte 2");
          for (let i = 0; i < 32; i++) { await beide(async (p) => { await p.clock.runFor(60e3); await p.evaluate(([l, i]) => window.__neu(l, undefined, 1 + i / 500), [lage, i]); }); if (i % 8 === 7) await lauf(500); }
          await lauf(3000); await pruefe("nach 32 min");
          await beide((p) => p.evaluate(() => { window.__el2 = window.__el; window.__ende = window.__ws2.length; window.__el.remove(); })); await beide((p) => p.clock.runFor(20 * 60e3));
          await beide((p) => p.evaluate((l) => { window.__ende2 = window.__ws2.length; document.getElementById("buehne").appendChild(window.__el2); window.__neu(l); }, lage)); await lauf(2000); await beide((p) => p.evaluate((l) => window.__neu(l), lage)); await lauf(2500); await pruefe("zurueck auf dem Board");
        }
        const [wa, wb] = await beide((p) => p.evaluate(() => ({ n: window.__ws2.length, nach: (window.__ende2 || 0) - (window.__ende || 0), l: window.__ws2.map((x) => x.join("|")).sort() })));
        erg.abfragen.alt += wa.n; erg.abfragen.neu += wb.n;
        if (JSON.stringify(wa) !== JSON.stringify(wb)) { const nurA = wa.l.filter((x) => !wb.l.includes(x)), nurB = wb.l.filter((x) => !wa.l.includes(x)); erg.unterschiede.push({ wo: wo0, art: "abfragen", alt: wa.n, neu: wb.n, nachEntfernen: [wa.nach, wb.nach], nurAlt: nurA.slice(0, 5), nurNeu: nurB.slice(0, 5) }); }
      } catch (e) { erg.unterschiede.push({ wo: wo0, art: "abbruch", was: String(e.message).slice(0, 300) }); if (/Target|closed/.test(e.message)) { console.log("Abbruch", wo0, e.message); fs.writeFileSync(AUS, JSON.stringify(erg, null, 1)); process.exit(3); } }
      fs.writeFileSync(AUS + ".teil", JSON.stringify(erg)); fs.writeFileSync(AUS + ".stand", `${wo0} ${erg.aufnahmen} Aufnahmen, ${erg.unterschiede.length} Unterschiede, ${Math.round((Date.now() - start) / 1000)} s`);
    }
    await beide((p) => p.context().close());
  }
  erg.dauer_s = Math.round((Date.now() - start) / 1000); fs.writeFileSync(AUS, JSON.stringify(erg, null, 1));
  const je = {}; for (const u of erg.unterschiede) { const k = u.wo.split(" ")[0]; je[k] = (je[k] || 0) + 1; }
  console.log(JSON.stringify({ faelle: erg.faelle, breiten: BREITEN, lagen: LAGEN, aufnahmen: erg.aufnahmen, elemente: erg.elemente, abfragen: erg.abfragen, unterschiede: erg.unterschiede.length, je, fehler: fehler.length, dauer_s: erg.dauer_s }));
  await br.close();
})().catch((e) => { console.error(e); process.exit(1); });
