<h1>
  <a href="https://lop888.github.io/energie-atlas/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/lop888/energie-atlas/main/images/titel-dunkel.svg">
      <img src="https://raw.githubusercontent.com/lop888/energie-atlas/main/images/titel-hell.svg" width="100%" alt="Energie-Atlas – Eine Karte, frei kombinierbare Module">
    </picture>
  </a>
</h1>

Eine Baukasten-Card für Home Assistant: **ein** Rahmen, darin 86 frei kombinierbare Module – von Kacheln, Gauges, Graph und Tabelle bis zu 81 fertigen Themen-Modulen für Energie, Solar, Heizung, Wetter und mehr. Standardmäßig im Glas-Design, über Farbe, Deckkraft und Milchglas aber an jedes Dashboard anpassbar. Alles lässt sich im visuellen Editor einstellen, YAML ist optional.

*A modular glass-style dashboard card for Home Assistant (UI in German).*

![Glas-Ansicht](images/glas.png)

## Funktionen

- **Kacheln** – Wert, Zustand, Attribut, Laufzeit, „vor …“, Zählerverbrauch über einen Zeitraum; Icon-Ampel mit eigenen Schwellen
- **Gauges** – Halbkreis, Ring, Tacho mit Zeiger, Balken waagerecht/senkrecht, große Zahl; eigene Farbsegmente; optional Mittel-/Min-/Maxwert über einen Zeitraum
- **Verlaufsgraph** – Linie, Fläche, Stufen, Balken, gestapelt, Punkte, Min/Max-Band; zweite Y-Achse; Zeitraum-Auswahl direkt auf der Karte (letzte X Stunden/Tage, Woche, Monat, Jahr, fester Monat); Zähler als Verbrauch je Tag
- **Klickbare Legende** – in allen Diagrammen (auch den Themen-Modulen) blendet ein Klick auf die Legende eine Linie aus oder ein; die Skala passt sich an, der Zustand bleibt je Browser gespeichert
- **Tabelle** – Zeilen × Spalten, Spalten wahlweise als Verbrauch je Zeitraum (heute / 7 Tage / Monat …), Ampelpunkte
- **Batterien** – alle Akkus (`device_class: battery`) automatisch, gefiltert nach Bereich, sortiert nach Ladestand
- **Aussehen** – Deckkraft von Karte, Kacheln und Rahmen, Unschärfe, Milchglas-Effekt, Hintergrund- und Kachelfarbe, Textfarbe für dunkle Designs
- **Ehrliche Daten** – Lücken bleiben sichtbar und werden nicht weginterpoliert; ist ein Sensor nicht erreichbar, zeigt die Card „–“ oder einen Hinweis statt 0, „aus“ oder „alles in Ordnung“
- **Genaue Zeiträume** – Summen und Mittelwerte zählen nur Statistikzeilen, die ganz im gewählten Zeitraum liegen; die Ränder werden feiner nachgefragt (Tag → Stunde → 5 min). Wo es keine feinen Daten mehr gibt, bleibt der Rand eine Lücke mit Hinweis – nichts wird hochgerechnet. Mittelwerte zählen nach der Zeit, zu der es Daten gibt (28 Tage Februar, Sommerzeit-Tage mit 23/25 h, halbe Tage halb) – in jedem Raster derselbe Wert
- **Schneller Aufbau** – was schon einmal geladen war, bleibt im Browser; aus Home Assistant kommt nur noch, was seither dazugekommen ist. Jede Abfrage prüft mit, ob das Gespeicherte noch stimmt (siehe [Hinweise](#hinweise))
- **Optionale Felder** – Pflichtfelder sind im Editor mit * markiert; leere optionale Felder blenden das zugehörige Element aus
- **Vorlagen** – Sigenergy- und Marstek-Module sind mit den Entitätsnamen der jeweiligen Integrationen vorbelegt; alle anderen Module starten leer
- **Verträge** – die Vertragskarten lesen ihre Helfer (Abrechnungsbeginn, Preise, Abschläge …) aus `helfer:` im YAML. Ein Abschlag am 29., 30. oder 31. zählt in kürzeren Monaten am letzten Tag (wie bei den Finanzen). Das Vorjahr endet am selben Kalendertag zur selben Uhrzeit, am 29. Februar am 28. (auch bei „Strom Jahr“). Die Sensoren unter `helfer:` (`s_b_kwh`, `s_b_kosten` …) zählen vom Abrechnungsbeginn bis jetzt. Ist das Abrechnungsjahr vorbei, bleiben Hochrechnung und Tabellen auf dem Stand des letzten Vertragstags stehen, bis der neue Abrechnungsbeginn eingetragen ist

| Farbe & Milchglas | Dunkel |
|---|---|
| ![Farbe](images/farbe.png) | ![Dunkel](images/dunkel.png) |

![Auswertung](images/auswertung.png)

## Installation

**Marketplace (HACS):** Einstellungen → Marketplace → *Add from link* → Link dieses Repos, Kategorie *Dashboard* → installieren → Browser neu laden.

**Manuell:** `energie-atlas.js` nach `/config/www/` kopieren und unter Einstellungen → Dashboards → Ressourcen als *JavaScript-Modul* mit der URL `/local/energie-atlas.js` eintragen.

## Beispiel

```yaml
type: custom:energie-atlas
title: Energie
modules:
  - type: tiles
    columns: 3
    tiles:
      - name: Hausverbrauch
        icon: mdi:home-lightning-bolt
        entity: sensor.hausverbrauch
      - name: Ladestand
        icon: mdi:battery-70
        entity: sensor.akku_soc
        color: down        # niedriger = schlechter
        warn: 30
        bad: 15
  - type: gauges
    columns: 2
    style: arc
    gauges:
      - entity: sensor.akku_soc
        name: Akku
        min: 0
        max: 100
        segments:
          - { from: 0,  color: "#db4437" }
          - { from: 20, color: "#ffa600" }
          - { from: 50, color: "#43a047" }
  - type: graph
    name: Leistung · 24 h
    hours: 24
    style: area
    series:
      - entity: sensor.pv_leistung
        name: PV
        color: "#ffa600"
      - entity: sensor.hausverbrauch
        name: Haus
```

Aussehen anpassen (alles optional):

```yaml
hintergrund_farbe: "#0b1622"
glas_deckkraft: 55
kachel_farbe: "#1f3347"
kachel_deckkraft: 70
textfarbe: "#eef3f8"
milch: 0
```

![Editor](images/editor.png)

## Themen-Module

Neben den 5 Basis-Modulen (Kacheln, Gauges, Graph, Tabelle, Batterien) bringt die Datei 81 fertige Themen-Module mit, zusammen 86. Im Editor stehen sie in Gruppen unter „Modul hinzufügen“; alle Entitäten sind leer vorbelegt und werden dort ausgewählt.

| Gruppe | Module | Beispiele |
|---|--:|---|
| Strom & Energie | 12 | Energiefluss, Tages-/Wochen-/Monats-kWh, Jahresübersicht, Vertrag & Abschlag |
| Solar & Speicher | 20 | PV-Übersicht, Wechselrichter-Vergleich, Strings, Speicher (u. a. Sigenergy, Marstek Venus/B2500) |
| Wasser & Gas | 4 | Zählerstände, Hochrechnung, Quartale, Ablesung eintragen |
| Zähler & Kosten | 2 | Verbrauchs-Heatmap (Jahre × Monate), Kostenüberblick je Monat mit Vergleich zum Vorjahres- oder Vormonat |
| Heizung & Klima | 5 | Anlagen-Schema (Therme, Speicher, Heizkreis, Trinkwasser), Heizkurve mit Wärmepumpen-Check, Haus-Querschnitt mit allen Räumen, Lüftungsempfehlung |
| Wetter | 8 | Aktuell, Wind, Luftdruck-Tendenz, Regen, Helligkeit, Gezeiten |
| Server & Netzwerk | 5 | Internet, Netzwerk-Topologie, Switch-Ports, Router/Mesh, Backup-Laufwerke |
| Aquarium, Finanzen | 11 | Temperatur/Heizung/Pumpe; Rechnungen & Fälligkeiten (Speicher: eine To-do-Liste) |
| Allrounder | 6 | Sankey-Fluss, Fluss-Raster, Fläche gestapelt, Baum/Verteilung, Heiz-/Kühlkreis, Kacheln mit Gauges |
| Langzeitspeicher | 8 | Regeln der Integration [Langzeitspeicher](https://github.com/lop888/langzeitspeicher) anzeigen und bearbeiten (was wird gespeichert, Lücken, Attribute, „warum wird X (nicht) gespeichert?“), Profile, Ausfall-Liste mit Rangliste und Ausnahmen, Index-Gedächtnis (letzte Änderungen an Einheit/Klasse/IDs) |

Manche Themen-Module sind auf bestimmte Integrationen zugeschnitten (z. B. Sigenergy, Marstek, FRITZ!, Ecowitt, BSH-Gezeiten, Vitodens-Therme) und zeigen ohne passende Entitäten nur „–“. Heizungs-Schema, Netzwerk-Topologie und Finanzen sind als Vorlage gedacht. Die Langzeitspeicher-Module brauchen die Integration [Langzeitspeicher](https://github.com/lop888/langzeitspeicher) (PostgreSQL/TimescaleDB als LTSS-Ersatz); sie finden deren Sensoren selbst.

## Rechenregeln

Gelten seit 1.4.0 in allen Modulen gleich. Sie stehen einmal im Kern der Card und werden für jedes Modul automatisch geprüft (`tests/browser/regeln.js`).

| Regel | Bedeutung |
|---|---|
| Zahl | Nur echte Zahlen zählen. Eine Version „0.1.22“, eine Uhrzeit oder ein Datum ist keine. |
| Ausfall | Fehlt ein Sensor oder ist er nicht erreichbar, steht „–“ oder „nicht erreichbar“ da – nie 0, „aus“ oder „down“. |
| Null | Eine 0 steht nur da, wenn 0 gemessen wurde. |
| Einheit | Gerechnet wird in W und kWh, egal ob der Sensor W, kW, Wh, kWh oder MWh liefert. Kacheln, Tabelle, Gauges und Graph zeigen die Einheit des Sensors. |
| Rücksprung | Springt ein Zähler zurück (Tausch, Korrektur, Import), zählt das nicht als Verbrauch, und die Card sagt es dazu. |
| Lücke | Fehlende Daten bleiben sichtbar. Einer Summe, der etwas fehlt, sieht man das an („ohne Filter“, „2 Tage ohne Daten“). Ein Mittelwert zählt nur die Zeit mit Daten, und ein Anteil (z. B. Ladestand aller Speicher) nimmt Zähler und Nenner aus denselben Geräten – sonst steht „–“ da. |
| Tag | Kalendertag in Ortszeit, auch bei der Zeitumstellung (23 oder 25 Stunden). |

## Änderungen

Siehe [CHANGELOG.md](CHANGELOG.md).

## Tests

Laufzeittests mit Node und jsdom: `cd tests && npm ci && ./alle_tests.sh ../energie-atlas.js`. `card_test6.js` prüft die Zeitraumauswertung gegen eine Nachbildung des HA-Recorders (`rec_sim.js`); `card_test15.js` rechnet erfundene Zähler mit Datenlücken und Rücksprüngen gegen eine unabhängige Rechnung; `card_test17.js` hält die fünf Befunde des Prüfberichts zu 1.4.1 mit ihren Randfällen fest; `card_test18.js` prüft, dass derselbe Zähler in allen Modulen denselben Wert zeigt, und die Bausteine des Kerns; `card_test19.js` zeigt die Karten des Langzeitspeichers mit fehlenden und kaputten Daten; `vertrag.cjs` und `card_test20.js` prüfen die Vertragskarten (Schaltjahr, Zeitumstellung, Abschläge am Monatsende, abgelaufenes Abrechnungsjahr, Jahresbetrag, unmögliche Daten); `card_test21.js` vergleicht, was aus dem Vorrat im Browser kommt, mit der ganzen Antwort von Home Assistant (neue Seite, Pause, Korrektur, Ausfall, Zeitumstellung, falsch gehende Uhr); `tests/recorder/` prüft Zähler und Mittelwerte gegen einen echten HA-Recorder (pytest-homeassistant-custom-component, SQLite) – Anleitung dort. `tests/browser/` prüft die Card in einem echten Browser (Chromium über Playwright): Layout bei verschiedenen Breiten, Zeichenbefehle, eingefrorene Seiten, Aufräumen, Speicher, den Bild-Editor und die Rechenregeln oben – Anleitung dort.

## Hinweise

- **Vorrat im Browser** (seit 1.6.0): Statistik und Verlauf vergangener Zeiten liegen in der Datenbank des Browsers (IndexedDB „energie-atlas“, je Gerät, höchstens 16 MB; was 30 Tage niemand braucht, wird gelöscht). Jede Abfrage überlappt mit dem Gespeicherten; passt es nicht zusammen, wird der Sensor ganz neu geladen. Eine Korrektur weiter zurück findet die Card, wenn sie einmal am Tag und nach dem Neuladen der Seite im Hintergrund alles vergleicht. Alles vergessen: Websitedaten der Home-Assistant-Seite löschen oder in der Browser-Konsole `energieAtlas.util.vergiss()`. Die Werte bleiben auch nach dem Abmelden auf dem Gerät.
- Die **Tempo-Punkte**-Gauge (`dot-gauge-card`) ist im Paket enthalten.
- Die **externe Datenquelle** (Graph-Linien mit `quelle: extern`) ist optional und nur nötig, wenn Verlaufsdaten aus einer eigenen Datenbank über einen Dienst kommen sollen. Ohne Eintrag nutzt die Card immer die Home-Assistant-Historie. Der Dienst nennt zu seinen Werten keine Dauer: Im Mittelwert (Ø) zählt jeder so lange, wie sein Abschnitt (Stunde, Tag, Monat) im gewählten Zeitraum dauert; ein Abschnitt ohne Wert zählt nicht.
- Erweiterbar: eigene Modul-Pakete melden sich mit `window.energieAtlas.melde(typ, Klasse, { label, group, fields }, { req, ent })` an (der alte Weg über `modules` und `editors` geht weiter). Grundklassen, Stil-Bausteine, Diagramme und Rechenfunktionen des Kerns stehen ihnen unter `window.energieAtlas.util` offen (z. B. `GlassBase`, `DatenMod`, `stil`, `dia`, `num`, `pw`, `kwh`, `statistik`, `verbrauch`, `mittelwert`, `monatswerte`); ihre Zusagen stehen als Tests in `tests/card_test14.js` und `tests/card_test18.js`.

## Herkunft

Erstellt mit Claude (Anthropic) im Rahmen eines privaten Home-Assistant-Projekts. Seit Dezember 2026 zusätzlich mehrere unabhängige Prüfrunden durch andere KI-Modelle; jeder Befund wird zuerst als Test nachgestellt, dann behoben. Ohne Gewähr, ohne Support – Fehlermeldungen und Ideen gern als Issue.

## Lizenz

MIT
