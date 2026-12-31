# Prüfung im echten Browser (1.6.0, 31.12.2026)

Die Card läuft hier in Chromium – als JavaScript-Modul geladen wie in Home Assistant, mit einem nachgebildeten
Home Assistant (`seite.js`: Zustände, Statistik in der Zeitzone von HA, Verlauf, Wettervorhersage, Abos, Dienste).
Anders als in jsdom gibt es Layout, eine Prüfung der Zeichenbefehle (SVG), eine messbare Speicherbereinigung – und
eine Seite, die wirklich einfrieren kann. Keine Verbindung zu einem laufenden Home Assistant. Läuft nicht in
`alle_tests.sh`.

Voraussetzung: Node und Playwright mit Chromium (`npm i playwright@1.63.0 && npx playwright install chromium`; mit dieser Fassung geprüft). Ohne eigenes
Chromium: `EA_CHROME=1` nimmt das installierte Chrome (`regeln.js`, `aufraeumen.js`, `review.cjs`, `sammlung.cjs`).

    cd tests/browser
    node browser_pruefung.js ../../energie-atlas.js ergebnis.json voll        # alle Module, alle Daten (12.300 Läufe, ca. 40 min)
    node browser_pruefung.js ../../energie-atlas.js a.json voll Europe/Berlin "" "" 0/2    # … als erste von zwei Hälften (zweite: 1/2)
    node auswerten.js a.json b.json                                           # Zusammenfassung nach Befundart
    node browser_pruefung.js ../../energie-atlas.js ergebnis.json kurz        # Auswahl, ca. 8 min
    ./zeitlauf.sh ../../energie-atlas.js zeit                                 # kurz: Zeitumstellung, Jahreswechsel, Schalttag, Mitternacht, Monatsende, fremde Zeitzonen
    node regeln.js ../../energie-atlas.js regeln.json && node regeln_auswerten.js regeln.json   # Rechenregeln in jedem Modul, ca. 2 min
    node review.cjs ../..                                                     # Prüfbericht zu 1.4.1: fünf Befunde und ihre Abnahme, ca. 20 s
    node sammlung.cjs ../..                                                   # neue Testfälle aus der Testideen-Sammlung (seit 1.5.2), ca. 3 min
    node editor.js ../../energie-atlas.js editor.json                         # Bild-Editor: jedes Feld ändern und zurückstellen
    node aufraeumen.js ../../energie-atlas.js aufraeumen.json                 # nach dem Entfernen 35 min vorspulen: keine Abfrage mehr
    node leck.js ../../energie-atlas.js leck.json 30 "" 15                    # je Modul 30 Cards anlegen/entfernen: bleibt eine im Speicher?
    node leck2.js ../../energie-atlas.js '{"type":"tiles","tiles":[{"entity":"sensor.p1","range":"today"}]}' 12
    node vergleich.js alt/energie-atlas.js ../../energie-atlas.js vergleich.json   # zwei Fassungen bei stehender Uhr: Text und Diagramme gleich?
    node streng.js alt/energie-atlas.js ../../energie-atlas.js streng.json          # Umbau ohne sichtbare Änderung? jedes Element, jeder berechnete Stil, jede Abfrage
    node editor_streng.js alt/energie-atlas.js ../../energie-atlas.js editor.json   # dasselbe für den Bild-Editor: Formulare, Feldänderungen, Knöpfe
    node messen.js alt/energie-atlas.js ../../energie-atlas.js messen.json          # Aufbau, Dauerlast, Speicher, Abfragen vorher/nachher, ca. 4 min
    node dunkel.js ../../energie-atlas.js dunkel.json                               # Lesbarkeit im dunklen und hellen Design (Kontrast)
    node haenger.js ../../energie-atlas.js '{"type":"mst-venus"}' normal ausreisser     # wo hängt die Seite? (hält den Browser an, zeigt den Aufrufstapel)
    node xssfeld.js ../../energie-atlas.js net-wan/html                       # welches Konfigurationsfeld wird als HTML eingebaut?
    node bild.js ../../energie-atlas.js bild.png 360 '{"type":"kosten-ueberblick","entity":"sensor.p1","preis":0.3}'

Einschränken: `NUR='^mst-'` (Fälle nach Namen), `KOMBI=normal/ausreisser,text/normal` (Zustand/Daten-Paare),
`VON=300 BIS=400` (Fallnummern, zum Fortsetzen). Zwischenstand steht in `<ausgabe>.stand` und `<ausgabe>.teil`.

## regeln.js

Hält sich jedes Modul an die Rechenregeln (README der Card, Kommentar am Anfang des Kerns)? `beispiele.json` enthält zu jedem Modul
eine ausgefüllte Beispiel-Konfiguration und erfundene Zustände dazu. Jedes Modul wird in elf Lagen gezeichnet:

| Lage | Was Home Assistant liefert |
| --- | --- |
| `normal` | alles da |
| `ausfall`, `unbekannt`, `fehlt` | alle Sensoren `unavailable`, `unknown` oder nicht vorhanden |
| `null`, `version` | alle Werte 0 bzw. „0.1.22“ |
| `einheiten` | dieselben Werte in kW/MWh statt W/kWh (und umgekehrt), Statistik und Verlauf ebenso |
| `sprung` | jeder Zähler springt vor drei Tagen um rund 5.000 zurück |
| `luecke` | drei Tage ohne Statistik; wie bei Home Assistant steckt ihr Verbrauch im Tag danach |
| `fehler` | jede Abfrage scheitert |
| `einzeln` | je Durchgang ist genau ein Sensor nicht erreichbar |

`regeln_auswerten.js` meldet je Regel die Module, die dagegen verstoßen (Exitcode 1), und nennt die wenigen bewussten Ausnahmen mit Grund.
Die Uhr steht (nur `clock.runFor` stellt sie weiter), zwei Läufe liefern deshalb dasselbe.

Ein neues Modul gehört mit einer Beispiel-Konfiguration in `beispiele.json`; fehlende Zustände dort ergänzen.

Aussehen: `AUSSEHEN=1 BREITE=366 node regeln.js …` hält zusätzlich fest, wo Text über das Modul hinausragt, abgeschnitten ist oder auf
anderem Text liegt (`erg.<Modul>.<Lage>.bild`), mit `HANDY=1` auch in einem entsprechend schmalen Fenster. `BILDER=ordner` legt
Bildschirmfotos ab.

## streng.js

Für Umbauten, bei denen sich nichts ändern soll (seit 1.5.0). Beide Fassungen laufen nebeneinander bei stehender Uhr mit `beispiele.json`; verglichen werden
Aufbau, Attribute, berechnete Stile (auch `::before`, `::after`) und Lage jedes Elements, gemerkte Einstellungen, Dienstaufrufe und Abfragen.
`BEDIENUNG=1` fährt Fadenkreuze ab, klickt Legenden und Knöpfe und füllt Eingaben, `ZEIT=1` spult 32 Minuten vor, entfernt die Karte und holt sie
zurück. Zwei Läufe derselben Fassung sind gleich. Gewollte Änderungen nennt `ERLAUBT=datei.json`.

    BEDIENUNG=1 ZEIT=1 BREITEN=900,366 node streng.js alt/energie-atlas.js ../../energie-atlas.js streng.json                       # ca. 25 min
    LAGEN=ausfall,unbekannt,fehlt,einheiten,null,version,sprung,luecke,fehler BREITEN=480 node streng.js alt/energie-atlas.js ../../energie-atlas.js lagen.json

## review.cjs

Teil 1 sind die sieben Prüfungen des Prüfberichts zu 1.4.1, unverändert übernommen; Teil 2 die Abnahme von 1.4.2 mit den dort genannten
Zusatzfällen (wiederholtes Scrollen, Nullleistung, Entfernen der Card, sichtbares Modul neben einem ruhenden …). Aus dem Projektstamm auch
ohne Angabe: `node tests/browser/review.cjs`. 1.4.1 fällt bei 12 von 14 durch, zwei sind Kontrollen. Mehr Randfälle ohne Browser stehen in
`tests/card_test17.js`.

## browser_pruefung.js

Zeichnet jedes Modul und die `dot-gauge-card` mit

- **Konfiguration:** leer, Vorlage des Editors, voll ausgefüllt (drei Formen für Listenfelder), jeder freie Text als
  HTML (`html`, `html2`), Unsinn (`schrott`);
- **Zuständen:** normal, fehlend, leer, Text statt Zahl (auch `nan`, wie Python es schreibt), negativ, riesig, HTML;
- **Statistik und Verlauf:** normal, leer, lückenhaft, fehlerhaft (`kaputt`), ein einzelner Geräte-Unsinnswert
  (`ausreisser`: 4.294.967.295), Fehler vom Server, unmöglich (Texte in Statistikzeilen – sendet HA nie).

| Art | Bedeutung |
| --- | --- |
| `zeitlimit` | die Seite ist eingefroren: der Lauf wurde nach 25 s abgebrochen, der Browser neu gestartet |
| `absturz` | der Tab ist abgestürzt (meist Speicher voll; der Speicher der Seite ist auf 1 GB gedeckelt) |
| `langsam`, `raster` | ein Durchgang über 6 s bzw. über 600 Linien in einem Diagramm |
| `ungefangen`, `wurf`, `seite` | Fehler, den niemand abfängt, bzw. Meldung in der Browser-Konsole (z. B. `NaN` in einem Zeichenbefehl) |
| `modulfehler` | das Modul zeigt eine technische Fehlermeldung |
| `text` | „NaN“, „undefined“, „Invalid Date“, „[object Object]“ im sichtbaren Text |
| `xss` | HTML aus einem Zustand, einem Namen oder der Konfiguration wurde eingebaut oder ausgeführt |
| `breite` | Inhalt ragt über die Card hinaus (300–900 px) |
| `nach_entfernen` | Abfrage, nachdem die Card entfernt wurde |

Bekannt und kein Fehler der Card (Stand 1.4.0):

- `seite` bei `unmoeglich`: `NaN` in Zeichenbefehlen bei Daten, die Home Assistant nie sendet.
- `breite` bei Karten unter 340 px und rund zehn Modulen mit sehr langen Werten; `energie-hero` auch bei 900 px, wenn der Speicher
  im Test „3.000 %“ meldet.

## editor.js

Home Assistants Formular-Baustein `ha-form` ist nachgebildet (er hält nur Schema und Daten). Geprüft wird je Modul und
Konfiguration: Öffnen allein meldet keine Änderung; nach der ersten Rückmeldung fehlt kein Wert und keiner ist
verändert; ein Formular, das seine Daten unverändert zurückmeldet, ändert nichts; ein geändertes Feld ändert genau
diesen Wert, der alte Wert stellt den Stand wieder her; Hinzufügen, Verschieben und Entfernen liefern eine
Konfiguration, die die Card annimmt.
