// Fasst die Ergebnisdateien der Browserprüfung zusammen:  node auswerten.js <a.json> [b.json …]
const fs = require("fs");
const alle = []; const z = {}; let faelle = 0, kombis = 0, dauer = 0;
for (const f of process.argv.slice(2)) { const r = JSON.parse(fs.readFileSync(f)); alle.push(...r.befunde); for (const k in r.zaehler) z[k] = (z[k] || 0) + r.zaehler[k]; faelle = r.faelle; kombis = r.kombis; dauer += r.dauer_s; }
const art = {}; for (const b of alle) art[b.art] = (art[b.art] || 0) + 1;
console.log(`Fälle ${faelle} x ${kombis} Kombinationen, Läufe ${z.laeufe}, Hänger ${z.zeitlimit}, Abstürze ${z.absturz || 0}, Rechenzeit ${dauer} s`);
console.log("Befunde nach Art:", JSON.stringify(art));
const unm = alle.filter((b) => b.art === "seite" && /unmoeglich\]/.test(b.wo)).length;
console.log("davon Konsolenmeldungen nur mit unmöglichen Daten:", unm);
const zeile = (b) => b.wo.replace(/ \[.*/, ""); const ko = (b) => b.wo.replace(/.*\[|\]/g, "");
const gruppe = (filter, schluessel, titel) => { const m = {}; for (const b of alle.filter(filter)) { const k = schluessel(b); (m[k] = m[k] || new Set()).add(ko(b)); }
  console.log(`\n== ${titel} (${Object.keys(m).length})`); for (const [k, v] of Object.entries(m).sort()) console.log("  " + k.slice(0, 150).padEnd(60) + " " + (v.size <= 5 ? [...v].join(" ") : v.size + " Kombinationen")); };
gruppe((b) => b.art === "zeitlimit", zeile, "HÄNGER (Seite eingefroren)");
gruppe((b) => b.art === "absturz", zeile, "ABSTURZ (Tab abgestürzt, meist Speicher voll)");
gruppe((b) => b.art === "langsam", (b) => zeile(b), "LANGSAM (> 6 s)");
gruppe((b) => b.art === "raster", (b) => zeile(b) + " | " + b.was, "RASTER (zu viele Linien)");
gruppe((b) => b.art === "abbruch" || b.art === "wurf", (b) => zeile(b) + " | " + b.was.slice(0, 90), "ABBRUCH/WURF");
gruppe((b) => b.art === "ungefangen", (b) => zeile(b) + " | " + b.was.replace(/\s+/g, " ").slice(0, 90), "UNGEFANGENE FEHLER");
gruppe((b) => b.art === "xss", zeile, "HTML AUSGEFÜHRT");
gruppe((b) => b.art === "nach_entfernen", zeile, "ABFRAGEN NACH DEM ENTFERNEN");
gruppe((b) => b.art === "text", (b) => zeile(b) + " | " + b.was.replace(/\s+/g, " ").slice(0, 80), "TEXT NaN/undefined/Invalid Date/Infinity");
gruppe((b) => b.art === "modulfehler", (b) => zeile(b) + " | " + b.was.slice(0, 80), "MODUL ZEIGT TECHNISCHEN FEHLER");
gruppe((b) => b.art === "seite" && !/unmoeglich\]/.test(b.wo), (b) => zeile(b) + " | " + (/pageerror/.test(b.was) ? b.was.slice(0, 70) : "SVG-Attribut ungültig"), "KONSOLE (ohne unmögliche Daten)");
gruppe((b) => b.art === "breite", (b) => zeile(b) + " | " + b.was, "ÜBERBREITE");
