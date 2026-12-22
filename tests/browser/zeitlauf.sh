#!/bin/bash
# Kurzläufe der Browserprüfung zu besonderen Zeitpunkten und in fremden Zeitzonen, immer zwei gleichzeitig.
#   zeitlauf.sh <energie-atlas.js> <ausgabe-vorsilbe>
B="$1"; P="$2"; cd "$(dirname "$0")"
lauf() { node browser_pruefung.js "$B" "${P}_$1.json" kurz "$2" "$3" "$4" > "${P}_$1.txt" 2>&1; }
lauf sommerzeit   Europe/Berlin        2026-03-29T01:30:00Z ""            &  lauf winterzeit Europe/Berlin       2026-10-25T00:30:00Z "" ; wait
lauf jahreswechsel Europe/Berlin       2026-12-31T23:30:00Z ""            &  lauf schalttag  Europe/Berlin       2028-02-29T12:00:00Z "" ; wait
lauf mitternacht  Europe/Berlin        2026-12-19T23:10:00Z ""            &  lauf monatsende Europe/Berlin       2027-03-31T10:00:00Z "" ; wait
lauf kiritimati   Pacific/Kiritimati   ""                   Europe/Berlin &  lauf losangeles America/Los_Angeles ""                   Europe/Berlin ; wait
for n in sommerzeit winterzeit jahreswechsel schalttag mitternacht monatsende kiritimati losangeles; do
  node -e 'const r=JSON.parse(require("fs").readFileSync(process.argv[1]));const a={};for(const b of r.befunde)a[b.art]=(a[b.art]||0)+1;console.log(process.argv[2].padEnd(14),r.zaehler.laeufe+" Läufe",JSON.stringify(a))' "${P}_$n.json" "$n" 2>/dev/null || echo "$n: KEIN ERGEBNIS ($(tail -c 200 "${P}_$n.txt"))"
done
