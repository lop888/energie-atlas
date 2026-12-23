# Prüfung im echten Browser (1.3.5, 23.12.2026)

Die Card läuft hier in Chromium – als JavaScript-Modul geladen wie in Home Assistant, mit einem nachgebildeten
Home Assistant (`seite.js`: Zustände, Statistik in der Zeitzone von HA, Verlauf, Wettervorhersage, Abos, Dienste).
Anders als in jsdom gibt es Layout, eine Prüfung der Zeichenbefehle (SVG), eine messbare Speicherbereinigung – und
eine Seite, die wirklich einfrieren kann. Keine Verbindung zu einem laufenden Home Assistant. Läuft nicht in
`alle_tests.sh`.

Voraussetzung: Node und Playwright mit Chromium (`npm i playwright && npx playwright install chromium`).

    cd tests/browser
    node browser_pruefung.js ../../energie-atlas.js ergebnis.json voll        # alle Module, alle Daten (12.300 Läufe, ca. 40 min)
    node browser_pruefung.js ../../energie-atlas.js a.json voll Europe/Berlin "" "" 0/2    # … als erste von zwei Hälften (zweite: 1/2)
    node auswerten.js a.json b.json                                           # Zusammenfassung nach Befundart
    node browser_pruefung.js ../../energie-atlas.js ergebnis.json kurz        # Auswahl, ca. 8 min
    ./zeitlauf.sh ../../energie-atlas.js zeit                                 # kurz: Zeitumstellung, Jahreswechsel, Schalttag, Mitternacht, Monatsende, fremde Zeitzonen
    node editor.js ../../energie-atlas.js editor.json                         # Bild-Editor: jedes Feld ändern und zurückstellen
    node aufraeumen.js ../../energie-atlas.js aufraeumen.json                 # nach dem Entfernen 35 min vorspulen: keine Abfrage mehr
    node leck.js ../../energie-atlas.js leck.json 30 "" 15                    # je Modul 30 Cards anlegen/entfernen: bleibt eine im Speicher?
    node leck2.js ../../energie-atlas.js '{"type":"tiles","tiles":[{"entity":"sensor.p1","range":"today"}]}' 12
    node vergleich.js alt/energie-atlas.js ../../energie-atlas.js vergleich.json   # zwei Fassungen bei stehender Uhr: Text und Diagramme gleich?
    node haenger.js ../../energie-atlas.js '{"type":"mst-venus"}' normal ausreisser     # wo hängt die Seite? (hält den Browser an, zeigt den Aufrufstapel)
    node xssfeld.js ../../energie-atlas.js net-wan/html                       # welches Konfigurationsfeld wird als HTML eingebaut?
    node bild.js ../../energie-atlas.js bild.png 360 '{"type":"kosten-ueberblick","entity":"sensor.p1","preis":0.3}'

Einschränken: `NUR='^mst-'` (Fälle nach Namen), `KOMBI=normal/ausreisser,text/normal` (Zustand/Daten-Paare),
`VON=300 BIS=400` (Fallnummern, zum Fortsetzen). Zwischenstand steht in `<ausgabe>.stand` und `<ausgabe>.teil`.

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

Bekannt und kein Fehler der Card (Stand 1.3.5):

- `modulfehler` bei `voll2` und `schrott`: Dort steht ein Verzeichnis oder Unsinn, wo eine Liste erwartet wird. Das
  Modul meldet es (mit einem technischen Text), der Rest der Card läuft weiter.
- `text` „NaN“ bei `heiz-kurve/schrott`: Unsinn in Zahlenfeldern.
- `seite` bei `unmoeglich`: `NaN` in Zeichenbefehlen bei Daten, die Home Assistant nie sendet; ebenso bei
  `heiz-kurve/schrott`.
- `breite` unter 340 px (sehr kleine Handys) bei rund zehn Modulen.

## editor.js

Home Assistants Formular-Baustein `ha-form` ist nachgebildet (er hält nur Schema und Daten). Geprüft wird je Modul und
Konfiguration: Öffnen allein meldet keine Änderung; nach der ersten Rückmeldung fehlt kein Wert und keiner ist
verändert; ein Formular, das seine Daten unverändert zurückmeldet, ändert nichts; ein geändertes Feld ändert genau
diesen Wert, der alte Wert stellt den Stand wieder her; Hinzufügen, Verschieben und Entfernen liefern eine
Konfiguration, die die Card annimmt.
