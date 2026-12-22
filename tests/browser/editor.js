// Bild-Editor (energie-atlas-editor) im echten Browser prüfen. Home Assistants Formular-Baustein ha-form ist nachgebildet:
// er hält nur Schema und Daten; die Prüfung meldet Änderungen so, wie ha-form es tut (ganzes Datenobjekt, geleertes Feld = undefined).
//   node editor.js <energie-atlas.js> <ausgabe.json>          NUR='^tiles/' beschränkt auf passende Fälle
// Geprüft je Modul und Konfiguration (dieselben Fälle wie browser_pruefung.js):
//   still     – Öffnen allein meldet keine Änderung
//   verlust   – nach der ersten (inhaltsgleichen) Rückmeldung fehlt kein Wert der ursprünglichen Konfiguration und keiner ist verändert
//   noop      – ein Formular, das seine Daten unverändert zurückmeldet, ändert die Konfiguration nicht
//   feld      – ein geändertes Feld ändert genau diesen einen Wert; der alte Wert stellt den Stand wieder her
//   knopf     – Hinzufügen, Verschieben, Entfernen werfen nicht und liefern eine Konfiguration, die die Card annimmt
//   karte     – die Card nimmt die vom Editor gemeldete Konfiguration an
const { chromium } = require("playwright");
const fs = require("fs"); const path = require("path");
const [BUNDLE, AUS] = process.argv.slice(2);
const SEITE = `<!doctype html><html lang="de"><head><meta charset="utf-8"></head><body><div id="buehne" style="width:480px"></div><script type="module" src="/energie-atlas.js"></script></body></html>`;

(async () => {
  // dieselben Fälle wie die Browserprüfung
  const dump = AUS + ".faelle";
  require("child_process").execFileSync(process.execPath, [path.join(__dirname, "browser_pruefung.js"), BUNDLE, "/dev/null", "voll"], { env: { ...process.env, DUMP: dump, NUR: "", KOMBI: "" }, stdio: "ignore" });
  const nur = process.env.NUR ? new RegExp(process.env.NUR) : null;
  const faelle = Object.entries(JSON.parse(fs.readFileSync(dump, "utf8"))).filter(([n, c]) => (!nur || nur.test(n)) && !(c && c.__karte)); fs.unlinkSync(dump);   // nur Atlas-Module (dot-gauge-card hat einen eigenen, festen Editor)

  const bundle = fs.readFileSync(BUNDLE);
  const seitenfehler = []; let aktuell = "laden"; let browser, page, cdp, stapel = null;
  async function oeffnen() {
    browser = await chromium.launch({ args: ["--js-flags=--max-old-space-size=1024"] });
    const ctx = await browser.newContext({ timezoneId: "Europe/Berlin", locale: "de-DE", viewport: { width: 1000, height: 900 } });
    await ctx.route("http://atlas.test/**", (r) => r.fulfill(new URL(r.request().url()).pathname === "/energie-atlas.js" ? { body: bundle, contentType: "text/javascript; charset=utf-8" } : { body: SEITE, contentType: "text/html; charset=utf-8" }));
    page = await ctx.newPage();
    page.on("pageerror", (e) => seitenfehler.push({ wo: aktuell, was: "pageerror: " + (e.stack || e.message).split("\n").slice(0, 3).join(" | ") }));
    page.on("console", (m) => { if (m.type() === "error") seitenfehler.push({ wo: aktuell, was: "console.error: " + m.text().slice(0, 300) }); });
    await page.addInitScript({ path: path.join(__dirname, "seite.js") });
    await page.goto("http://atlas.test/");
    await page.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.editors || {}).length > 50);
    cdp = await ctx.newCDPSession(page); await cdp.send("Debugger.enable");
    cdp.on("Debugger.paused", (ev) => { stapel = ev.callFrames.slice(0, 6).map((f) => `${f.functionName || "(anonym)"} Z. ${f.location.lineNumber + 1}`).join(" < "); });
    await einrichten();
  }
  async function schliessen() {
    const alt = browser; browser = null;
    try { await Promise.race([alt.close(), new Promise((r) => setTimeout(r, 5000))]); } catch (e) { /* egal */ }
    try { require("child_process").execSync("pkill -KILL -P " + process.pid, { stdio: "ignore" }); } catch (e) { /* keine Kinder mehr */ }
  }
  const einrichten = () => page.evaluate(() => {
    customElements.define("ha-form", class extends HTMLElement {}); customElements.define("ha-entity-picker", class extends HTMLElement {});
    const blaetter = (o, p = "", out = {}) => {
      if (o && typeof o === "object") {
        for (const [k, v] of Object.entries(o)) blaetter(v, p ? p + "." + k : k, out);   // leere Listen/Objekte zählen nicht als Wert
      } else if (o !== undefined) out[p] = o;
      return out;
    };
    const diff = (a, b) => {
      const A = blaetter(a), B = blaetter(b), d = [];
      for (const k of new Set([...Object.keys(A), ...Object.keys(B)])) {
        if (!(k in A)) d.push("+" + k + "=" + JSON.stringify(B[k])); else if (!(k in B)) d.push("-" + k + " (war " + JSON.stringify(A[k]) + ")");
        else if (A[k] !== B[k]) d.push("~" + k + ": " + JSON.stringify(A[k]) + " -> " + JSON.stringify(B[k]));
      }
      return d;
    };
    const kurz = (e) => String((e && e.stack) || e).split("\n").slice(0, 3).join(" | ");
    const neuWert = (s, alt) => {
      const sel = Object.keys(s.selector || {})[0] || "text"; const o = (s.selector || {})[sel] || {};
      if (sel === "boolean") return !alt;
      if (sel === "number") { const a = Number(alt) || 0; const st = typeof o.step === "number" ? o.step : 1; const n = Math.round((a + st) * 1000) / 1000; return o.max != null && n > o.max ? Math.round((a - st) * 1000) / 1000 : n; }
      if (sel === "select") { const w = (o.options || []).map((x) => (x && x.value != null ? x.value : x)).filter((x) => x !== alt && x !== ""); return w.length ? w[0] : undefined; }
      if (sel === "entity") return o.multiple ? ["sensor.p58"] : (alt === "sensor.p58" ? "sensor.p57" : "sensor.p58");
      if (sel === "icon") return alt === "mdi:test-tube" ? "mdi:flask" : "mdi:test-tube";
      if (sel === "text" || sel === "color_rgb" || sel === "template") return sel === "color_rgb" ? [1, 2, 3] : (alt === "NeuX" ? "NeuY" : "NeuX");
      return undefined;   // Auswahl von Bereichen, Objekten usw. nicht nachgestellt
    };
    // Paarlisten [Entität, Faktor]: Eine Zeile ohne Entität wird samt Faktor entfernt – gewollt, kein Verlust
    const ohneEntitaet = (vorher, x) => { const m = /^-(.*)\.(\d+)\.([1-9]\d*) \(war /.exec(x); if (!m) return false; const e = blaetter(vorher)[`${m[1]}.${m[2]}.0`]; return e === undefined || e === "" || e === null; };
    window.__editorFall = async (cfg, tief) => {
      const out = { wurf: null, still: 0, verlust: [], dazu: 0, noop: [], feld: [], knopf: [], karte: null, formulare: 0, felder: 0, knoepfe: 0, fehler: [] };
      const b = document.getElementById("buehne"); b.innerHTML = ""; window.__fehler.length = 0;
      const warte = (ms = 15) => new Promise((r) => setTimeout(r, ms));
      const ed = document.createElement("energie-atlas-editor"); const ev = [];
      // wie Home Assistant: nach jeder gemeldeten Änderung bekommt der Editor die neue Konfiguration zurück
      ed.addEventListener("config-changed", (e) => { const c = JSON.parse(JSON.stringify(e.detail.config)); ev.push(c); try { ed.setConfig(JSON.parse(JSON.stringify(c))); } catch (x) { out.wurf = out.wurf || "setConfig nach Änderung: " + kurz(x); } });
      const orig = { type: "custom:energie-atlas", title: "T", modules: [JSON.parse(JSON.stringify(cfg))] };
      try { ed.hass = window.__mk({ zust: "normal", daten: "normal", tz: "Europe/Berlin" }); ed.setConfig(JSON.parse(JSON.stringify(orig))); b.appendChild(ed); } catch (e) { out.wurf = "öffnen: " + kurz(e); return out; }
      await warte(25);
      out.still = ev.length;
      const formulare = () => [...ed.shadowRoot.querySelectorAll("ha-form")];
      const sende = (f, value) => { const n = ev.length; try { f.dispatchEvent(new CustomEvent("value-changed", { detail: { value }, bubbles: true, composed: true })); } catch (e) { out.wurf = out.wurf || "Feldänderung: " + kurz(e); } return ev.length > n ? ev[ev.length - 1] : null; };
      const annehmen = (c, wo) => { try { const k = document.createElement("energie-atlas"); k.setConfig(JSON.parse(JSON.stringify(c))); } catch (e) { out.karte = out.karte || wo + ": " + kurz(e).slice(0, 200); } };
      let F = formulare(); out.formulare = F.length;
      if (!F.length) { out.wurf = "kein Formular gezeichnet"; out.fehler = window.__fehler.slice(0, 5); return out; }
      // erste, inhaltsgleiche Rückmeldung: Stand E0
      let stand = sende(F[0], { ...F[0].data });
      if (!stand) { out.wurf = out.wurf || "Titel-Formular meldet nichts"; out.fehler = window.__fehler.slice(0, 5); return out; }
      if (tief) {
        const A = blaetter(orig), B = blaetter(stand);
        for (const [k, v] of Object.entries(A)) {
          if (v === "" || v == null || v === "[]" || v === "{}") continue;
          if (!(k in B)) out.verlust.push("-" + k + " (war " + JSON.stringify(v) + ")"); else if (B[k] !== v) out.verlust.push("~" + k + ": " + JSON.stringify(v) + " -> " + JSON.stringify(B[k]));
        }
        out.dazu = Object.keys(B).filter((k) => !(k in A)).length;
      }
      annehmen(stand, "nach dem Öffnen");
      // jedes Formular meldet seine Daten unverändert zurück
      F = formulare();
      for (let i = 0; i < Math.min(F.length, 60); i++) {
        const e = sende(F[i], { ...F[i].data });
        if (!e) { if (tief) out.noop.push(`Formular ${i}: keine Meldung`); continue; }
        // 1. Durchgang darf Vorgaben ausschreiben (neue Schlüssel); verändern oder entfernen darf er nichts
        // … und leere Einträge (""/null) aufräumen
        const d = diff(stand, e).filter((x) => x[0] !== "+" && !/ \(war (""|null)\)$/.test(x) && !ohneEntitaet(stand, x)); if (d.length && tief) out.noop.push(`Formular ${i}: ` + d.slice(0, 3).join("; "));
        stand = e;
      }
      // 2. Durchgang: jetzt darf sich gar nichts mehr ändern
      F = formulare();
      for (let i = 0; i < Math.min(F.length, 60); i++) {
        const e = sende(F[i], { ...F[i].data }); if (!e) continue;
        const d = diff(stand, e); if (d.length && tief) out.noop.push(`Formular ${i} (2. Mal): ` + d.slice(0, 3).join("; "));
        stand = e;
      }
      annehmen(stand, "nach unveränderter Rückmeldung");
      // Felder ändern und zurückstellen
      if (tief) {
        F = formulare();
        for (let i = 0; i < Math.min(F.length, 14); i++) {
          const f = F[i]; const schema = (f.schema || []).filter((s) => s && s.name).slice(0, 10);
          for (const s of schema) {
            const alt = f.data ? f.data[s.name] : undefined; const neu = neuWert(s, alt); if (neu === undefined) continue;
            const paar = /^(.*)#(\d+)#(\d+)$/.exec(s.name);   // Zelle einer Paarliste
            if (paar && paar[3] !== "0" && !(f.data && f.data[`${paar[1]}#${paar[2]}#0`])) continue;   // Faktor einer Zeile ohne Entität: wird (gewollt) nicht gespeichert
            out.felder++;
            const vor = stand; const e1 = sende(f, { ...f.data, [s.name]: neu });
            if (!e1) { out.feld.push(`${s.name}: Änderung wird nicht gemeldet`); continue; }
            const d1 = diff(vor, e1).filter((x) => !/^\+.*=""$/.test(x));   // Auffüllen einer Liste mit leeren Plätzen zählt nicht
            if (!d1.length) out.feld.push(`${s.name}: Änderung kommt nicht in der Konfiguration an (${JSON.stringify(alt)} -> ${JSON.stringify(neu)})`);
            else if (d1.length > (Array.isArray(neu) ? neu.length + 1 : paar ? 4 : 1)) out.feld.push(`${s.name}: ändert ${d1.length} Werte: ` + d1.slice(0, 4).join("; "));
            const e2 = sende(f, { ...f.data, [s.name]: alt === "" ? undefined : alt });
            if (!e2) { out.feld.push(`${s.name}: Zurückstellen wird nicht gemeldet`); continue; }
            const d2 = diff(vor, e2).filter((x) => !/^\+.*=""$/.test(x) && !/ \(war (""|null)\)$/.test(x)); if (d2.length) out.feld.push(`${s.name}: alter Wert stellt den Stand nicht wieder her: ` + d2.slice(0, 3).join("; "));
            stand = e2;
          }
        }
        annehmen(stand, "nach Feldänderungen");
      }
      // Knöpfe: je Liste hinzufügen, verschieben, entfernen
      const knopf = async (finde, name) => {
        const k = finde(); if (!k || k.disabled) return false; out.knoepfe++;
        const n = ev.length; try { k.click(); } catch (e) { out.knopf.push(name + ": " + kurz(e)); return false; }
        await warte(20);
        if (ev.length === n) { out.knopf.push(name + ": keine Meldung"); return false; }
        stand = ev[ev.length - 1]; annehmen(stand, name); return true;
      };
      const sr = () => ed.shadowRoot;
      const adds = () => [...sr().querySelectorAll("button.add")].filter((x) => !x.closest(".modadds") && !/zurücksetzen/i.test(x.textContent));
      const nAdd = Math.min(adds().length, 5);
      for (let i = 0; i < nAdd; i++) {
        const vorher = JSON.parse(JSON.stringify(stand));
        if (!(await knopf(() => adds()[i], "hinzufügen " + i))) continue;
        if (blaetter(stand) && Object.keys(blaetter(stand)).length < Object.keys(blaetter(vorher)).length) out.knopf.push(`hinzufügen ${i}: danach weniger Werte als vorher`);
      }
      const titel = (t) => () => [...sr().querySelectorAll(`button[title="${t}"]`)].filter((x) => !x.disabled).pop();
      await knopf(titel("nach oben"), "nach oben"); await knopf(titel("nach unten"), "nach unten");
      for (let i = 0; i < 3; i++) await knopf(titel("entfernen"), "entfernen");
      await warte(10);
      out.fehler = window.__fehler.slice(0, 5);
      ed.remove();
      return out;
    };
  });
  await oeffnen();

  const befunde = []; const z = { faelle: 0, formulare: 0, felder: 0, knoepfe: 0, haenger: 0 };
  for (const [name, cfg] of faelle) {
    aktuell = name; z.faelle++;
    const tief = !/\/(schrott|voll2|voll3)$|kaputt/.test(name);   // falsche Struktur: nur „stürzt nicht ab“
    let r;
    try { r = await Promise.race([page.evaluate(({ cfg, tief }) => window.__editorFall(cfg, tief), { cfg, tief }), new Promise((_, nok) => setTimeout(() => nok(new Error("ZEITLIMIT 90 s")), 90000))]); }
    catch (e) {
      if (/ZEITLIMIT/.test(e.message)) {   // Editor hängt: Browser anhalten, Aufrufstapel lesen, frisch starten
        z.haenger++; stapel = null;
        try { await cdp.send("Debugger.pause"); await new Promise((r) => setTimeout(r, 1500)); } catch (e2) { /* egal */ }
        befunde.push({ wo: name, art: "haenger", was: "Editor friert ein (über 90 s) – " + (stapel || "Stapel nicht lesbar") });
        await schliessen(); await oeffnen();
      } else befunde.push({ wo: name, art: "abbruch", was: String(e.message).slice(0, 300) });
      continue;
    }
    z.formulare += r.formulare; z.felder += r.felder; z.knoepfe += r.knoepfe;
    if (r.wurf) befunde.push({ wo: name, art: "wurf", was: r.wurf });
    if (r.still) befunde.push({ wo: name, art: "still", was: r.still + " Änderung(en) allein durch das Öffnen" });
    for (const x of r.verlust.slice(0, 6)) befunde.push({ wo: name, art: "verlust", was: x });
    for (const x of r.noop.slice(0, 6)) befunde.push({ wo: name, art: "noop", was: x });
    for (const x of r.feld.slice(0, 8)) befunde.push({ wo: name, art: "feld", was: x });
    for (const x of r.knopf.slice(0, 6)) befunde.push({ wo: name, art: "knopf", was: x });
    if (r.karte) befunde.push({ wo: name, art: "karte", was: r.karte });
    for (const x of r.fehler) befunde.push({ wo: name, art: "ungefangen", was: String(x).slice(0, 300) });
  }
  for (const f of seitenfehler) befunde.push({ wo: f.wo, art: "seite", was: f.was });
  const nachArt = {}; for (const b of befunde) nachArt[b.art] = (nachArt[b.art] || 0) + 1;
  fs.writeFileSync(AUS, JSON.stringify({ bundle: BUNDLE, zaehler: z, nachArt, befunde }, null, 1));
  console.log(JSON.stringify({ zaehler: z, nachArt }));
  await schliessen();
})().catch((e) => { console.error("Abbruch:", e); process.exit(2); });
