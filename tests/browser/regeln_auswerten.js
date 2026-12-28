// Wertet regeln.js aus: Verstöße gegen die Grundregeln (Kommentar am Anfang von energie-atlas.js) je Modul.
//   node regeln_auswerten.js <ergebnis.json> [-v]     Exitcode 1, sobald ein Modul gegen eine Regel verstößt.
const d = JSON.parse(require("fs").readFileSync(process.argv[2])), V = process.argv.includes("-v"), erg = d.erg;
/* Bewusst erlaubt – mit Grund */
const FREI = /^(tiles|matrix|gauges|graph)(\/|$)|^(allround-kacheln|sankey|flow-grid|stacked-area|hydronic-flow|tree-flow)$/;   // zeigen die Einheit des Sensors
const ERLAUBT = {
  null: { "klima-house": /Räume|^0\/\d+$/, "klima-floors": /^0\/\d+$/, "klima-air": /^0 Räume$/, "heiz-kurve": /Sonderfälle \(0\)|Standardwerte|Kurve Neigung/, "wr-compare": /^0 % · –/ },   // Anzahl der Sensoren mit Wert; Abdeckung in %
  einheit: { "verbrauch-heatmap": /€|kWh|MWh/, "kosten-ueberblick": /./ },   // der Preis gilt je Einheit des Zählers
  einzeln: { "sig-hero": ["pv_power"], "mst-fleet": ["energy"], "mst-b2500": ["energy"], "heiz-schema": ["spreizung"], "aq-hero": ["pumpe_plan"], "aq-pump": ["pumpe_plan"], "wr-overview": ["total_power"] },   // Ersatzwert aus anderen Sensoren
};
const T = (r) => r.t.map((x) => x[0]), Z = /[-+−]?\d[\d.]*(?:,\d+)?/g, f = (s) => parseFloat(s.replace(/\./g, "").replace(",", ".").replace("−", "-").replace("+", ""));
const HIN = /ohne|fehl|gescheitert|keine Daten|nicht (erreichbar|geladen|lesbar|abrufbar|berechenbar)|unvollst|–|keine Rückm|kein Wert|n\. v\.|getrennt|unbekannt|zu wenig|enthalten|Rücksprung|Lücke|Aktualisierung/i;
/* gleiche Zahl bis auf die letzte Stelle bzw. die weiterlaufende Uhr (tol) */
const gleich = (a, b, tol = 0) => {
  if (a === b) return true; if (a.replace(Z, "#") !== b.replace(Z, "#")) return false;
  const p = a.match(Z) || [], q = b.match(Z) || [];
  return p.every((x, i) => { const n = x.includes(",") ? x.split(",")[1].length : 0; return Math.abs(f(x) - f(q[i])) <= Math.max(1.01 * 10 ** -n, tol * Math.abs(f(x))); });
};
/* abweichende Stellen zweier Textlisten */
const diff = (a, b, tol) => {
  const o = []; let i = 0, j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && gleich(a[i], b[j], tol)) { i++; j++; continue; }
    let s = 1, x = 0, y = 0, da = false;
    for (; s < 60 && !da; s++) for (x = 0; x <= s; x++) { y = s - x; if ((i + x >= a.length && j + y >= b.length) || (i + x < a.length && j + y < b.length && gleich(a[i + x], b[j + y], tol) && (i + x + 1 >= a.length || j + y + 1 >= b.length || gleich(a[i + x + 1], b[j + y + 1], tol) || s < 3))) { da = true; break; } }
    if (!da) { x = a.length - i; y = b.length - j; }
    o.push([a.slice(i, i + x).join(" | "), b.slice(j, j + y).join(" | ")]); i += x; j += y;
  }
  return o;
};
const erg2 = [], merke = (regel, modul, was) => erg2.push([regel, modul, was]);
const weg = ["ausfall", "unbekannt", "fehlt"], erlaubt = (k, m, t) => ERLAUBT[k][m] && ERLAUBT[k][m].test(t);
for (const [m, r] of Object.entries(erg)) {
  if (r.normal) {
    const N = T(r.normal);
    for (const l of weg) if (r[l]) for (const [t, svg] of r[l].t) {
      if (/\b(unavailable|unknown|None|undefined|null|NaN|Invalid)\b/.test(t)) merke("2 Ausfall: Rohtext", m, `${l}: ${t}`);
      if (!svg && /^(down|aus|an|zu|offen|geschlossen|ok|trocken|bereit|Ruhe|gut|normal)$|verbunden$|in Ordnung|ausgeglichen/i.test(t)) merke("2 Ausfall: behauptet einen Zustand", m, `${l}: ${t}`);
      if (!svg && /(?<![\d.,])[-+−]?0([.,]0+)?(?![\d.,]*\d)/.test(t) && !N.includes(t) && !erlaubt("null", m, t)) merke("3 Null ohne Messung", m, `${l}: ${t}`);
    }
    if (r.version) for (const t of T(r.version)) if (/(?<![\d.,])0,10?\b|0,1[^\d]/.test(t) && !N.includes(t)) merke("1 Zahl: Fassungsnummer als Zahl", m, t);
    if (r.einheiten && !FREI.test(m)) for (const [a, b] of diff(N, T(r.einheiten), 0.004)) if (!erlaubt("einheit", m, a + b)) merke("4 Einheit", m, `${a} -> ${b}`);
    for (const l of ["sprung", "luecke"]) if (r[l]) {
      const D = diff(N, T(r[l]), 0.004).filter(([a, b]) => /\d/.test(a + b) && !/≈/.test(a)), neu = [...T(r[l]).filter((t) => !N.includes(t)), ...r[l].tip.filter((t) => !r.normal.tip.includes(t))];
      if (l === "sprung" && T(r[l]).some((t) => /^[-−]\d[\d.]{3,}(,\d+)?\s*(kWh|m³|MWh)?$/.test(t) && !N.includes(t))) merke("5 Rücksprung: Minuswert", m, T(r[l]).filter((t) => /^[-−]\d/.test(t)).slice(0, 3).join(" "));
      if (D.length && !neu.some((t) => HIN.test(t))) merke(l === "sprung" ? "5 Rücksprung ohne Hinweis" : "6 Lücke ohne Hinweis", m, D.slice(0, 2).map((x) => x.join(" -> ")).join(" ¦ "));
    }
    if (r.fehler && r.normal.ws.length) { const F = [...T(r.fehler), ...r.fehler.tip, ...r.fehler.err]; if (!F.some((t) => HIN.test(t) && !r.normal.t.some((x) => x[0] === t))) merke("6 Abfrage gescheitert, nichts zu sehen", m, T(r.fehler).slice(0, 4).join(" | ")); }
  }
  if (r.einzeln) {
    const B = r.einzeln.basis, N = T(B), feld = r.einzeln.feld || {};
    for (const [id, x] of Object.entries(r.einzeln.ohne)) {
      if ((ERLAUBT.einzeln[m.split("/")[0]] || []).includes(feld[id])) continue;   // „modul/variante“ wie „modul“
      const D = diff(N, T(x), 0.02).filter(([a, b]) => /\d/.test(a) && /\d/.test(b) && !/–/.test(b) && !/≈|Uhr|^\d\d:\d\d$|in \d+ h|%\/\d+ min/.test(a)), neu = [...T(x).filter((t) => !N.includes(t)), ...x.tip.filter((t) => !B.tip.includes(t))];
      if (D.length && !neu.some((t) => HIN.test(t))) merke("6 Teilsumme ohne Hinweis", m, `ohne ${feld[id] || id}: ${D.slice(0, 2).map((y) => y.join(" -> ")).join(" ¦ ")}`);
    }
  }
}
for (const e of d.fehler || []) merke("Laufzeitfehler", e.split(" ")[0], e);
const je = {}; for (const [r, m, w] of erg2) ((je[r] = je[r] || {})[m] = je[r][m] || []).push(w);
for (const r of Object.keys(je).sort()) { console.log(`\n${r}`); for (const [m, L] of Object.entries(je[r])) console.log(`  ${m.padEnd(20)} ${(V ? L : L.slice(0, 3)).join("  ·  ").slice(0, V ? 2000 : 260)}${L.length > 3 && !V ? `  (+${L.length - 3})` : ""}`); }
const lagen = [...new Set(Object.values(erg).flatMap((r) => Object.keys(r)))];
console.log(`\n${Object.keys(erg).length} Module, Lagen: ${lagen.join(", ")} – ${erg2.length ? `${erg2.length} Verstöße` : "alle Grundregeln eingehalten"}`);
process.exit(erg2.length ? 1 : 0);
