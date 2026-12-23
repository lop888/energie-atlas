// 1.2.0/1.2.1 (16.12.2026): klickbare Legende, Attribut-Fenster für Attribut-Kacheln (Kern-Graph + Themen-Modul), Verbrauchs-Heatmap, Kostenüberblick.
// TZ=Europe/Berlin node card_test7.js <bundle.js>   – Exitcode 0 nur, wenn alle ERWARTET Prüfungen bestehen.
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"); const { JSDOM } = require("jsdom");
const { recSim, leistung, H } = require("./rec_sim.js");
const src = fs.readFileSync(process.argv[2], "utf8");
const tick = () => new Promise((r) => setTimeout(r, 25));   // v1.4.0: Statistikabfragen werden 20 ms lang gesammelt
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
const ergebnisse = [];
const ok = (n, b, i) => { ergebnisse.push(!!b); console.log(`${b ? "OK  " : "FEHL"} ${n}${i != null ? " – " + i : ""}`); };
const ERWARTET = 25;
function fenster(start) {
  const dom = new JSDOM(`<!doctype html><body></body>`, { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window; w.ResizeObserver = class { observe() {} disconnect() {} };
  let jetzt = start; const D = w.Date;
  class Uhr extends D { constructor(...a) { if (a.length) super(...a); else super(jetzt); } static now() { return jetzt; } }
  w.Date = Uhr; w.uhr = (t) => { jetzt = t; }; w.jetzt = () => jetzt;
  w.eval(src); return w;
}
async function karte(w, cfg, h) {
  await w.customElements.whenDefined("energie-atlas");
  const el = w.document.createElement("energie-atlas"); w.document.body.appendChild(el);
  el.setConfig(cfg); el.hass = h; for (let i = 0; i < 8; i++) await tick(); await warte(150); return el;
}
const modRoot = (el, i = 0) => { const m = el.shadowRoot.querySelectorAll(".mod")[i]; return m.shadowRoot || m; };
const klick = (w, x) => x.dispatchEvent(new w.MouseEvent("click", { bubbles: true, composed: true }));
const L = (...a) => new Date(...a).getTime();
const txt = (x) => (x ? x.textContent.replace(/\s+/g, " ").trim() : "");
// Zaehler im Stundenraster (reicht fuer Tag/Monat): kwh(t) je Stunde, ausser in Luecken
function zStunden(von, bis, kwh, luecke) { const m = new Map(); let s = 0; for (let t = von; t < bis; t += H) { if (luecke && luecke(t)) continue; s += kwh(t); m.set(t, { sum: s }); } return m; }

(async () => {
  /* ---------- Legende im Kern-Graph ---------- */
  {
    const now = L(2026, 11, 15, 12), w = fenster(now);
    const slots = new Map([...leistung(now - 2 * 864e5, now, () => 100)].map(([t, v]) => [t, v]));
    const rec = recSim({ slots, jetzt: () => w.jetzt() });
    const recB = recSim({ slots: leistung(now - 2 * 864e5, now, () => 1000), jetzt: () => w.jetzt() });
    const ws = async (m) => { if (!m.statistic_ids) return rec.callWS(m); const o = {}; for (const id of m.statistic_ids) Object.assign(o, await (id === "sensor.b" ? recB : rec).callWS({ ...m, statistic_ids: [id] })); return o; };   // v1.4.0: beide Linien kommen in einer Abfrage
    const h = { states: { "sensor.a": { state: "100", attributes: { unit_of_measurement: "W" } }, "sensor.b": { state: "1000", attributes: { unit_of_measurement: "W" } } }, callWS: ws, connection: {} };
    const cfg = { modules: [{ type: "graph", name: "Test", hours: 24, show_scale: true, decimals: 0, series: [{ entity: "sensor.a", name: "A" }, { entity: "sensor.b", name: "B" }] }] };
    const el = await karte(w, cfg, h), r = modRoot(el);
    const oben = () => { const x = [...r.querySelectorAll(".sc.l")].map((e) => Number(e.textContent.replace(/\./g, "").replace(",", "."))); return Math.max(...x); };
    const vorher = oben();
    const li = r.querySelectorAll(".lg [data-li]");
    ok("Legende hat klickbare Einträge", li.length === 2, li.length);
    let mehr = null; w.document.addEventListener("hass-more-info", () => { mehr = true; });
    klick(w, li[1]); await tick();
    ok("Klick blendet B aus (durchgestrichen)", r.querySelectorAll(".lg [data-li]")[1].classList.contains("off"));
    ok("Klick auf Legende öffnet keine Details", mehr === null);
    ok("Skala rechnet ohne B neu", vorher > 900 && oben() < 200, `${vorher} -> ${oben()}`);
    const gemerkt = w.localStorage.getItem(Object.keys(w.localStorage).find((k) => k.startsWith("ea-leg|graph|Test")) || "x");
    ok("Zustand je Browser gemerkt", gemerkt === "[1]", gemerkt);
    klick(w, r.querySelectorAll(".lg [data-li]")[0]); await tick();
    ok("Letzte sichtbare Linie lässt sich nicht ausblenden", !r.querySelectorAll(".lg [data-li]")[0].classList.contains("off"));
    klick(w, r.querySelectorAll(".lg [data-li]")[1]); await tick(); klick(w, r.querySelectorAll(".lg [data-li]")[0]); await tick();
    ok("Kopfwert folgt der ersten sichtbaren Linie (B)", txt(r.querySelector(".gv")).startsWith("1.000"), txt(r.querySelector(".gv")));
    const el2 = await karte(w, cfg, h);
    ok("Neu geladene Karte übernimmt den gemerkten Zustand", modRoot(el2).querySelectorAll(".lg [data-li]")[0].classList.contains("off"));
    const el3 = await karte(w, { modules: [{ ...cfg.modules[0], name: "Fest", legende_fest: true }] }, h);
    ok("legende_fest: Legende nicht klickbar", modRoot(el3).querySelectorAll(".lg [data-li]").length === 0);
    const el4 = await karte(w, { modules: [{ ...cfg.modules[0], name: "Vorgabe", series: [{ entity: "sensor.a", name: "A" }, { entity: "sensor.b", name: "B", hidden: true }] }] }, h);
    ok("hidden: Linie startet ausgeblendet", modRoot(el4).querySelectorAll(".lg [data-li]")[1].classList.contains("off"));
  }
  /* ---------- Legende in einem Themen-Modul (energie-monate) ---------- */
  {
    const now = L(2026, 11, 15, 12), w = fenster(now);
    const rb = recSim({ slots: zStunden(L(2025, 10, 1), now, () => 1), jetzt: () => w.jetzt() });
    const re = recSim({ slots: zStunden(L(2025, 10, 1), now, () => 3), jetzt: () => w.jetzt() });
    const ws = async (m) => { const a = await rb.callWS({ ...m, statistic_ids: ["sensor.bez"] }), b = await re.callWS({ ...m, statistic_ids: ["sensor.ein"] }); return { ...a, ...b }; };
    const h = { states: { "sensor.bez": { state: "1", attributes: {} }, "sensor.ein": { state: "1", attributes: {} } }, callWS: ws, connection: {} };
    const el = await karte(w, { modules: [{ type: "energie-monate", bezug: "sensor.bez", einspeisung: "sensor.ein", months: 12 }] }, h), r = modRoot(el);
    const n = (col) => r.querySelectorAll(`rect[fill="${col}"]`).length;
    const vor = n("#228b22");
    klick(w, r.querySelectorAll(".legend [data-li]")[1]); await tick(); await tick();
    ok("Themen-Modul: Einspeisung per Legende ausgeblendet", vor > 0 && n("#228b22") === 0 && n("#b22222") > 0, `${vor} -> ${n("#228b22")}`);
  }
  /* ---------- Verbrauchs-Heatmap ---------- */
  {
    const now = L(2026, 11, 15, 12), w = fenster(now);
    const feb25 = (t) => t >= L(2025, 1, 1) && t < L(2025, 2, 1);
    const rec = recSim({ slots: zStunden(L(2024, 2, 1), now, () => 1, feb25), jetzt: () => w.jetzt() });
    const h = { states: { "sensor.z": { state: "1", attributes: { unit_of_measurement: "kWh" } } }, callWS: rec.callWS, connection: {} };
    const el = await karte(w, { modules: [{ type: "verbrauch-heatmap", entity: "sensor.z", jahre: 4, preis: 0.3 }] }, h), r = modRoot(el);
    const jahre = [...r.querySelectorAll(".hm .y")].map(txt);
    ok("Heatmap: Jahre ohne Daten werden weggelassen", jahre.join(",") === "2026,2025,2024", jahre.join(","));
    ok("Heatmap: laufender Monat schraffiert", !!r.querySelector('.c.run[data-k="2026-11"]'));
    ok("Heatmap: Februar 2025 ohne Daten bleibt grau", !!r.querySelector('.c.na[data-k="2025-1"]'));
    ok("Heatmap: Kopf zeigt laufenden Monat mit Kosten (348 kWh, 104,40 €)", /348 kWh/.test(txt(r.querySelector(".tv"))) && /104,40 €/.test(txt(r.querySelector(".tv"))), txt(r.querySelector(".tv")));
    klick(w, r.querySelector('[data-k="2024-2"]')); await tick();
    ok("Heatmap: Antippen März 2024 zeigt 743 kWh (Zeitumstellung)", /743 kWh/.test(txt(r.querySelector(".tv"))), txt(r.querySelector(".tv")));
    const el1 = await karte(w, { modules: [{ type: "verbrauch-heatmap", entity: "sensor.z", jahre: 1 }] }, h);
    ok("Heatmap: 1 Jahr eingestellt = nur 2026", [...modRoot(el1).querySelectorAll(".hm .y")].map(txt).join(",") === "2026");
  }
  /* ---------- Kostenüberblick ---------- */
  {
    const now = L(2026, 11, 15, 12), w = fenster(now);
    const okt5 = (t) => t >= L(2026, 9, 5) && t < L(2026, 9, 6);
    const rec = recSim({ slots: zStunden(L(2024, 10, 1), now, (t) => (t >= L(2026, 0, 1) ? 1.1 : 1), okt5), jetzt: () => w.jetzt() });
    const h = { states: { "sensor.z": { state: "1", attributes: { unit_of_measurement: "kWh" } } }, callWS: rec.callWS, connection: {} };
    const el = await karte(w, { modules: [{ type: "kosten-ueberblick", entity: "sensor.z", monate: 3, preis: 0.3, vergleich: "vorjahr" }] }, h), r = modRoot(el);
    const z = [...r.querySelectorAll(".kr")].map(txt);
    ok("Kosten: laufender Monat 383 kWh / 114,84 €", /383 kWh/.test(z[0]) && /114,84 €/.test(z[0]), z[0]);
    ok("Kosten: laufender Monat bis gestern verglichen (+10 %)", /↑ 10 %/.test(z[0]) && /bis gestern/.test(z[0]), z[0]);
    ok("Kosten: November +10 % zum Vorjahresmonat", /↑ 10 %/.test(z[1]) && /Nov\. 25/.test(z[1]), z[1]);
    ok("Kosten: Oktober mit fehlendem Tag sichtbar, kein Prozentwert", /1 Tag ohne Daten/.test(z[2]) && /Vergleich unvollständig/.test(z[2]), z[2]);
  }
  /* ---------- 1.2.1: Attribut-Kachel öffnet das Attribut, nicht nur die Entität ---------- */
  {
    const now = L(2026, 11, 16, 18), w = fenster(now);
    const verlauf = [10, 12, null, 15].map((x, i) => ({ s: x == null ? "unavailable" : "616", lu: (now - (4 - i) * 864e5) / 1000, a: x == null ? {} : { stufe_60_mb: x, erstellt: "2026-12-15" } }));
    const ws = async (m) => (m.type === "history/history_during_period" ? { "sensor.g": verlauf } : {});
    const h = { states: { "sensor.g": { state: "616", attributes: { friendly_name: "LZS Größe", stufe_60_mb: 15, erstellt: "2026-12-15" } } }, callWS: ws, connection: {} };
    const el = await karte(w, { modules: [{ type: "tiles", tiles: [{ entity: "sensor.g", format: "attr", attribute: "stufe_60_mb", name: "Stunde · ab 30 T" }, { entity: "sensor.g", format: "state", name: "Gesamt" }] }] }, h);
    let mehr = null; w.document.addEventListener("hass-more-info", (e) => { mehr = e.detail.entityId; });
    const kach = modRoot(el).querySelectorAll(".tile");
    klick(w, kach[0]); await warte(50);
    const ap = el.shadowRoot.querySelector(".ap");
    ok("Attribut-Kachel öffnet Attribut-Fenster statt Entität", !!ap && mehr === null && /15/.test(txt(ap.querySelector(".apv"))), ap ? txt(ap.querySelector(".apv")) : "kein Fenster");
    ok("Attribut-Fenster zeigt Verlauf mit Lücke (2 Abschnitte)", !!ap && (ap.querySelector("path").getAttribute("d").match(/M/g) || []).length === 2);
    klick(w, ap.querySelector("[data-m]")); await tick();
    ok("Knopf „Entität öffnen“ öffnet die Entität", mehr === "sensor.g" && !el.shadowRoot.querySelector(".ap"));
    mehr = null; klick(w, kach[1]); await tick();
    ok("Zustands-Kachel öffnet weiterhin die Entität", mehr === "sensor.g" && !el.shadowRoot.querySelector(".ap"));
  }
  const n = ergebnisse.filter(Boolean).length;
  console.log(`\n${n}/${ergebnisse.length} bestanden (erwartet ${ERWARTET} Prüfungen)`);
  process.exit(n === ERWARTET && ergebnisse.length === ERWARTET ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(2); });
