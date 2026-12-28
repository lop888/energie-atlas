// v1.5.1: Langzeitspeicher-Paket v1.3b – die Karten Ausfälle, Index-Gedächtnis und Profile sagen nur, was sie wissen.
//   node card_test19.js <energie-atlas.js>
// 1) „Keine Ausfälle in den letzten 30 Tagen“ stand auch neben „3 Ausfälle“, wenn die Rangliste fehlte oder nicht lesbar war. Fehlende Zahlen
//    standen als 0 da, und ein kaputter Eintrag ließ die ganze Karte scheitern.
// 2) Ein umbenannter Sensor blieb unter dem alten Namen stehen, bis der Sensor der Liste einen neuen Stand hatte.
// 3) Ein ungültiges Profil aus dem Altbestand (Prio „kaputt“, Mindestdauer 0,9) ließ sich auf der Karte nicht richtigstellen.
// 1 und 2 stammen aus einer unabhängigen Nachprüfung der Integration Langzeitspeicher; deren sechs Proben stehen unten im Original.
process.env.TZ = process.env.TZ || "Europe/Berlin";
const fs = require("fs"), { JSDOM } = require("jsdom");
const src = fs.readFileSync(process.argv[2], "utf8"), warte = (ms) => new Promise((r) => setTimeout(r, ms));
let n = 0, gut = 0; const ERW = 83;
const ok = (name, b, info = "") => { n++; if (b) gut++; else console.log("FEHL " + name, info); };
const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" }), w = dom.window, document = w.document;
w.ResizeObserver = class { observe() {} disconnect() {} }; const fehler = []; w.addEventListener("error", (e) => fehler.push(String(e.message))); w.eval(src);

const S = "sensor.lzs_beta_ausfalle", eng = (t) => t.replace(/\s+/g, " "), dicht = (t) => t.replace(/ /g, "");
const zeile = (id = "sensor.x", mehr = {}) => ({ entity_id: id, anzahl: 3, gesamt_min: 15, laengster_min: 6, letzter_beginn: "2026-12-06T16:00:00+00:00", laeuft: false, ...mehr });
const voll = { fehler_entitaeten: 4, ausfaelle_24h: 1, ausfaelle_7d: 2, laufend: 0, betroffen_30d: 1, fehler_zeilen: 9, fehler_kb: 0.9 };
const ruhig = { fehler_entitaeten: 4, ausfaelle_24h: 0, ausfaelle_7d: 0, laufend: 0, betroffen_30d: 0, fehler_zeilen: 9, fehler_kb: 0.9 };
const KEINE = /Keine Ausfälle in den letzten 30 Tagen/, NOCH_KEINE = /Noch keine Fehler-Entitäten/, UNSINN = /NaN|undefined|Invalid|null|\[object/;

(async () => {
  await w.customElements.whenDefined("energie-atlas"); await warte(5);
  const REG = w.energieAtlas;
  const bauen = (typ, c = {}) => { const el = document.createElement("div"); document.body.appendChild(el); return { el, m: new REG.modules[typ]({ offen: true, ...c }, el), box: () => el.shadowRoot.querySelector(".wrap") }; };
  /* Karte Ausfälle: Attribute und Zustand des Sammelsensors hinein, Text heraus */
  const karte = (c = {}) => { const k = bauen("lzs-ausfaelle", { sensor: S, ...c }); return { ...k, zeigen(attrs, state = "3", namen = {}, mehr = {}) {
    const states = { [S]: { entity_id: S, state, last_updated: "1", attributes: attrs, ...mehr } };
    for (const [id, x] of Object.entries(namen)) states[id] = { entity_id: id, state: "1", attributes: x === null ? undefined : { friendly_name: x } };
    try { k.m.hass = { states }; } catch (e) { return `GESCHEITERT ${e.message}`; }
    return eng(k.box().textContent);
  } }; };
  const text = (...a) => karte().zeigen(...a);

  /* ---------------- Rangliste fehlt oder ist kaputt: keine Entwarnung, auch nicht bei 0 ---------------- */
  for (const roh of [null, "", "kein JSON", "{}", "5", "null", {}, 5, true]) for (const state of ["3", "0"]) {
    const t = text({ ...(state === "0" ? ruhig : voll), rangliste: roh }, state);
    ok(`Rangliste ${JSON.stringify(roh)} bei ${state}`, /fehlt oder ist nicht lesbar/.test(t) && !KEINE.test(t) && !NOCH_KEINE.test(t) && !UNSINN.test(t), t);
  }
  /* ---------------- Rangliste leer: „keine“ nur, wenn auch der Zähler 0 sagt und nichts dagegenspricht ---------------- */
  ok("wirklich keine (Liste)", KEINE.test(text({ ...ruhig, rangliste: [] }, "0")));
  ok("wirklich keine (Text)", KEINE.test(text({ ...ruhig, rangliste: "[]" }, "0")));
  ok("der Zähler genügt, die übrigen Zahlen dürfen fehlen", KEINE.test(text({ fehler_entitaeten: 4, rangliste: [] }, "0")));
  let t = text({ ...voll, rangliste: [] }, "3");
  ok("3 gezählt, Liste leer", /3 Ausfälle gezählt, aber die Rangliste ist leer/.test(t) && !KEINE.test(t), t);
  ok("Einzahl", /1 Ausfall gezählt, aber/.test(text({ ...voll, rangliste: [] }, "1")));
  for (const feld of ["laufend", "ausfaelle_7d", "ausfaelle_24h", "betroffen_30d"]) ok(`${feld} spricht dagegen`, !KEINE.test(text({ ...ruhig, rangliste: [], [feld]: 1 }, "0")));
  t = text({ ...ruhig, rangliste: [] }, "abc"); ok("Zähler ist keine Zahl", /Zahl der Ausfälle ist unbekannt/.test(t) && !KEINE.test(t), t);
  for (const state of ["", "unknown", "unavailable"]) { t = text({ ...ruhig, rangliste: [] }, state); ok(`Sensor „${state}“`, /nicht verfügbar/.test(t) && !KEINE.test(t), t); }
  ok("noch gar keine Fehler-Entität", NOCH_KEINE.test(text({ ...ruhig, fehler_entitaeten: 0, rangliste: [] }, "0")));
  for (const fehlt of [undefined, null, "", "x", true]) ok(`fehler_entitaeten ${fehlt}: unbekannt, nicht 0`, !NOCH_KEINE.test(text({ ...ruhig, fehler_entitaeten: fehlt, rangliste: [] }, "0")));
  t = text({ ...voll, fehler_entitaeten: 0, rangliste: [zeile()] }, "3", { "sensor.x": "Keller" });
  ok("neben Ausfällen steht nicht „noch keine“", !NOCH_KEINE.test(t) && /Keller/.test(t), t);

  /* ---------------- Kaputte Einträge fallen einzeln weg, der Rest steht durchgezählt da ---------------- */
  const murks = [null, zeile("sensor.a"), 5, "x", {}, { entity_id: 7 }, { entity_id: " " }, [], zeile("sensor.b", { laeuft: true })];
  t = text({ ...voll, rangliste: murks }, "3", { "sensor.a": "Anton", "sensor.b": "Berta" });
  ok("sieben von neun unbrauchbar", /1\.Anton/.test(t) && /2\.Berta ?läuft/.test(t) && /7 Einträge der Rangliste nicht lesbar, die übrigen stehen hier/.test(t), t);
  ok("Liste als Text", /1 Eintrag der Rangliste nicht lesbar, die übrigen/.test(text({ ...voll, rangliste: JSON.stringify([null, zeile()]) })));
  t = text({ ...voll, rangliste: [null] }); ok("nur Unbrauchbares", /1 Eintrag der Rangliste nicht lesbar\. Welche Sensoren/.test(t) && !KEINE.test(t), t);
  ok("eine heile Liste: kein Hinweis", !/nicht lesbar|gezählt, aber/.test(text({ ...voll, rangliste: [zeile()] })));

  /* ---------------- Fehlende Zahlen sind unbekannt ---------------- */
  const kacheln = (attrs) => { const k = karte(); k.zeigen({ rangliste: [zeile("sensor.x", { laeuft: true })], ...attrs }); return [...k.box().querySelectorAll(".mini b")].map((b) => b.textContent).join("|"); };
  ok("Kacheln: nichts da", kacheln({}) === "–|–|–|–", kacheln({}));
  ok("Kacheln: nur Unsinn", kacheln({ ausfaelle_24h: null, ausfaelle_7d: "", laufend: true, betroffen_30d: [] }) === "–|–|–|–");
  ok("Kacheln: Zahlen und Zahltext", kacheln({ ausfaelle_24h: 0, ausfaelle_7d: "2", laufend: 1, betroffen_30d: 1234 }) === "0|2|1|1.234", kacheln({ ausfaelle_24h: 0, ausfaelle_7d: "2", laufend: 1, betroffen_30d: 1234 }));
  t = text({ rangliste: [zeile("sensor.x", { laeuft: true })] });
  ok("„laufen gerade“ und Fußzeile", /– ?laufen gerade/.test(t) && !/0 ?laufen gerade/.test(t) && /– Fehler-Entitäten · – Zeilen \(– KB\)/.test(t), t);
  t = dicht(text({ ...voll, rangliste: [{ entity_id: "sensor.x" }, { entity_id: "sensor.y", anzahl: "", gesamt_min: true, laengster_min: "x", letzter_beginn: "Quatsch" }] }));
  ok("Zeile ohne Angaben", /1\.sensor\.x––––/.test(t) && /2\.sensor\.y––––/.test(t), t);
  ok("vollständige Angaben wie bisher", /1\.Keller ?sensor\.x 3× ?15 min ?6 min ?06\.12\.2026, 17:00/.test(text({ ...voll, rangliste: [zeile()] }, "3", { "sensor.x": "Keller" })), text({ ...voll, rangliste: [zeile()] }, "3", { "sensor.x": "Keller" }));

  /* ---------------- Namen: Umbenannt wird gleich gezeigt, alles andere zeichnet nicht neu ---------------- */
  const k = karte({ anzahl: 2 }), liste = { ...voll, rangliste: [zeile("sensor.x"), zeile("sensor.y"), zeile("sensor.z")] }, tab = () => k.box().querySelector("table");
  ok("erster Name", /Keller/.test(k.zeigen(liste, "3", { "sensor.x": "Keller", "sensor.y": "Y", "sensor.z": "Z" })));
  let alt = tab(); k.zeigen(liste, "3", { "sensor.x": "Keller", "sensor.y": "Y", "sensor.z": "Z", "sensor.anderer": "neu" }); ok("ein fremdes Ereignis zeichnet nicht neu", tab() === alt);
  k.zeigen(liste, "3", { "sensor.x": "Keller", "sensor.y": "Y", "sensor.z": "Umbenannt" }); ok("ein Name, der nicht zu sehen ist, auch nicht", tab() === alt);
  t = k.zeigen(liste, "3", { "sensor.x": "Dach", "sensor.y": "Y" }); ok("umbenannt, ohne dass sich der Sammelsensor änderte", /Dach/.test(t) && !/Keller/.test(t) && tab() !== alt, t);
  alt = tab(); k.zeigen(liste, "3", { "sensor.x": "Dach", "sensor.y": "Y" }); ok("danach wieder Ruhe", tab() === alt);
  ok("gelöscht oder ohne Attribute: die ID", /1\.sensor\.x/.test(dicht(k.zeigen(liste, "3", { "sensor.x": null }))));
  ok("neuer Zustand", /7Ausfälle/.test(dicht(k.zeigen(liste, "7"))));
  ok("neuer Stand", /sensor\.neu/.test(k.zeigen({ ...voll, rangliste: [zeile("sensor.neu")] }, "7", {}, { last_updated: "2" })));
  { /* anderer Sammelsensor mit demselben Zeitstempel (automatisch gesucht) */
    const q = bauen("lzs-ausfaelle"), quelle = (id, name) => ({ states: { [id]: { entity_id: id, state: "3", last_updated: "1", attributes: { ...voll, rangliste: [zeile(name)] } } } });
    q.m.hass = quelle("sensor.lzs_a_ausfalle", "sensor.erste"); q.m.hass = quelle("sensor.lzs_b_ausfalle", "sensor.zweite"); ok("andere Quelle", /sensor\.zweite/.test(q.box().textContent)); }
  { /* aufgeklappt bleibt aufgeklappt, auch wenn ein Name neu gezeichnet wird */
    k.box().querySelector("[data-klapp]").dispatchEvent(new w.MouseEvent("click", { bubbles: true, composed: true })); const zu = k.box().querySelector(".koerper").classList.contains("zu");
    k.zeigen(liste, "7", { "sensor.x": "Boden" }); ok("Zuklappen bleibt erhalten", zu && k.box().querySelector(".koerper").classList.contains("zu") && /Boden/.test(k.box().textContent)); }

  /* ---------------- Index-Gedächtnis: derselbe veraltete Name, dieselben kaputten Einträge ---------------- */
  {
    const g = bauen("lzs-logbuch", { logbuch: "sensor.log" }), zeigen = (name) => { try { g.m.hass = { states: { "sensor.log": { entity_id: "sensor.log", state: "2026-12-06T16:00:00+00:00", last_updated: "1", attributes: { eintraege_gesamt: 2, status: "ok",
      eintraege: [null, { art: "neu", entity_id: "sensor.x", neu: "W" }, { art: "basis", entity_id: "*", neu: 5 }] } }, "sensor.x": { entity_id: "sensor.x", attributes: { friendly_name: name } } } }; } catch (e) { return `GESCHEITERT ${e.message}`; } return g.box().textContent; };
    ok("Index-Gedächtnis: Name und „alle“", /Keller/.test(zeigen("Keller")) && /alle/.test(zeigen("Keller")), zeigen("Keller"));
    const vor = g.box().querySelector("table"); zeigen("Keller"); ok("Index-Gedächtnis: gleicher Name zeichnet nicht neu", !!vor && g.box().querySelector("table") === vor);
    ok("Index-Gedächtnis: umbenannt", /Dach/.test(zeigen("Dach")));
  }

  /* ---------------- Profile: ein ungültiges aus dem Altbestand richtigstellen (Langzeitspeicher ab 0.1.66 zeigt es mit dem Grund an) ---------------- */
  {
    const R = "sensor.lzs_regeln", { el, m } = bauen("lzs-profile"), gesendet = [], frei = { name: "Alt", art: "sperre", was: "fehler", wann: { typ: "immer" }, ziele: ["sensor.x"], kurz: "ungültig – wird nicht angewendet (Prio 1–99)", gueltig: false, aktiv: false, treffer: 0 };
    const profile = [{ ...frei, id: "text", prio: "kaputt", mindestdauer: "10 s" }, { ...frei, id: "bruch", prio: 20.5, mindestdauer: 0.9 }, { ...frei, id: "wahr", prio: true, mindestdauer: true }, { ...frei, id: "gut", prio: 10, mindestdauer: 60, gueltig: true }];
    m.hass = { states: { [R]: { entity_id: R, state: "1", last_updated: "1", attributes: { entry_id: "e", dienst_domain: "lzs", inc_entities: [], profile } } }, user: { is_admin: true },
      connection: { sendMessagePromise: async (x) => { gesendet.push(x); return { response: { id: x.service_data && x.service_data.profil && x.service_data.profil.id } }; } } };
    const $ = (wahl) => el.shadowRoot.querySelector(wahl), klick = (wahl) => $(wahl).dispatchEvent(new w.MouseEvent("click", { bubbles: true, composed: true })), feld = () => $('input[data-f="mindestdauer"]');
    ok("steht als ungültig da, mit Grund", /ungültig – wird nicht angewendet \(Prio 1–99\)/.test(el.shadowRoot.textContent));
    for (const id of ["text", "bruch", "wahr"]) {
      klick(`[data-pauf="${id}"]`); klick(`[data-pa="bearbeiten"][data-pid="${id}"]`);
      ok(`${id}: freie Prio vorgeschlagen`, m.edit.form.prio === 20, m.edit.form.prio);
      ok(`${id}: Mindestdauer nicht als 0 ausgeben`, feld().value === "", feld().value);
      gesendet.length = 0; klick('[data-pa="speichern"]'); await warte(5);
      ok(`${id}: erst eingeben`, !gesendet.some((x) => x.service === "profil_setzen") && /Mindestdauer in ganzen Sekunden/.test(el.shadowRoot.textContent), JSON.stringify(gesendet));
      if (!m.edit) { m.edit = null; continue; }
      const i = feld(); i.value = "45"; i.dispatchEvent(new w.Event("input", { bubbles: true, composed: true })); klick('[data-pa="speichern"]'); await warte(5);
      const p = ((gesendet.find((x) => x.service === "profil_setzen") || {}).service_data || {}).profil || {}; ok(`${id}: gespeichert`, p.id === id && p.prio === 20 && p.mindestdauer === 45, JSON.stringify(p));
    }
    klick('[data-pauf="gut"]'); klick('[data-pa="bearbeiten"][data-pid="gut"]'); ok("ein gültiges bleibt, wie es ist", m.edit.form.prio === 10 && feld().value === "60", feld().value);
  }

  /* ---------------- Die sechs Proben der unabhängigen Nachprüfung ---------------- */
  {
    const row = { entity_id: "sensor.x", anzahl: 3, gesamt_min: 15, laengster_min: 6, laeuft: true };
    const view = () => { const v = bauen("lzs-ausfaelle", { sensor: S }); return (list, name = "Keller") => { try { v.m.hass = { states: { [S]: { entity_id: S, state: "3", last_updated: "2026-12-26T10:00:00Z", attributes: { fehler_entitaeten: 1, betroffen_30d: 1, rangliste: list } },
      "sensor.x": { entity_id: "sensor.x", attributes: { friendly_name: name } } } }; } catch (e) { return `GESCHEITERT ${e.message}`; } return eng(v.box().textContent); }; };
    ok("Probe 1: gültige Liste", /Keller/.test(view()([row])));
    ok("Probe 2: defekte Liste bei drei Ausfällen ist keine Entwarnung", !/Keine Ausfälle/.test(view()("kein JSON")));
    ok("Probe 3: leere Liste bei drei Ausfällen ist keine Entwarnung", !/Keine Ausfälle/.test(view()([])));
    ok("Probe 4: fehlender laufend-Wert ist nicht null", !/0 ?laufen gerade/.test(view()([row])));
    ok("Probe 5: unbrauchbare Zeile blockiert nicht die anderen", /Keller/.test(view()([null, row])));
    const show = view(); show([row]); ok("Probe 6: Umbenennung ohne neuen Statistik-Zeitstempel", /Dach/.test(show([row], "Dach")));
  }
  /* ---------------- in der Card, wie auf dem Board ---------------- */
  {
    const el = document.createElement("energie-atlas"); el.setConfig({ modules: [{ type: "lzs-ausfaelle", sensor: S, name: "Ausfälle · Rangliste" }] });
    const h = (name) => ({ states: { [S]: { entity_id: S, state: "3", last_updated: "1", attributes: { ...voll, rangliste: [zeile()] } }, "sensor.x": { entity_id: "sensor.x", state: "1", attributes: { friendly_name: name } } }, callWS: async () => ({}), connection: {}, language: "de" });
    el.hass = h("Keller"); document.body.appendChild(el); await warte(30); const lies = () => { const m = el.shadowRoot.querySelector(".mod"); return (m.shadowRoot || m).textContent; };
    const vor = lies(); el.hass = h("Dach"); await warte(30); ok("in der Card", /Ausfälle · Rangliste/.test(vor) && /Keller/.test(vor) && /Dach/.test(lies()), lies().slice(-200));
  }
  ok("keine ungefangenen Fehler", !fehler.length, fehler.slice(0, 3).join(" | "));
  console.log(`${gut}/${n} bestanden (erwartet ${ERW} Prüfungen)`); process.exit(gut === n && n === ERW ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
