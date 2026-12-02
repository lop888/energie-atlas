# Changelog

Alle nennenswerten Änderungen an Energie-Atlas. Versionen folgen [SemVer](https://semver.org/lang/de/).

## [1.1.0] – 2026-12-02

Großes Pflege-Update. Schwerpunkt: **Ausfälle und Datenlücken bleiben überall sichtbar** – kein Wert wird mehr still als 0, „aus“ oder „alles in Ordnung“ angezeigt, wenn ein Sensor nicht erreichbar ist.

### Neu
- **Gemeinsamer Unterbau** für alle Themen-Pakete (`REG.util.GlassBase`): einheitlicher Aufbau, Taktung, HTML-Schutz, Fehleranzeige. Pakete laden nach dem Kern und registrieren sich dort.
- **Optionale Felder**: Im Editor sind Pflichtfelder mit `*` gekennzeichnet. Leere optionale Felder blenden das zugehörige Element aus (Kachel, Zeile, Beschriftung …); gesetzt, aber ohne Daten = „–“. Geleerte Felder bleiben leer statt auf die Vorgabe zurückzuspringen.
- **Farben folgen dem Atlas**: Textfarbe, Akzent, Kachelfarbe/-deckkraft, Rahmen und Linien aller Pakete kommen aus den Einstellungen der Karte (auch dunkle Designs).
- **Zeitraum-Auswahl** im Verlaufsgraph zeigt den eingestellten Zeitraum direkt an.
- **Datenquelle intern/extern** als Symbol unter den Werten (Haus = Home Assistant, Server = externe DB, Haus mit ! = Ausweichquelle). Extern bleibt optional und standardmäßig aus.
- **Langzeitspeicher-Paket** (`lzs-filter`, `lzs-luecken`, `lzs-attribute`, `lzs-pruefen`) als Vorlage für eine eigene Speicher-Integration.
- **Heizung**: Anlagen-Schema (`heiz-schema`) mit Rohrtemperaturen, Pumpen, Zapfung, Gasuhr und Zeitprogramm.

### Geändert – Lücken und Ausfälle sichtbar
- **Wechselrichter**: Summe im Ertragsvergleich zeigt bei Lücken die Teilsumme plus Abdeckung in % der Nennleistung; /kWp nur über die Anlagen mit Daten; fehlende WR im Tooltip.
- **Wetter**: Tief/Hoch ohne Daten „–“ (vorher Platzhalter 99/−99); Wetterzustand unavailable ohne Icon; Wind unavailable nicht mehr „Windstille“; Kompass- und Barometernadel nur mit Wert; Windrose zählt keine alte Richtung über einen Ausfall.
- **Klima**: Etagen-Mittel zeigen die Abdeckung (z. B. 4/5) mit den fehlenden Räumen im Tooltip; Verlauf wird bei unavailable nicht mehr überbrückt; Feuchte ohne Daten als Hinweis; Lüftungsberater nennt Räume ohne Daten und meldet „Keine Innenwerte“ statt „Kein Lüftungsbedarf“.
- **Zähler / Strom**: Steht die Zähler-Statistik länger als 2 Tage, erscheint „Datenstand …“ statt stummer alter Werte; Monats- und Vertragssummen nennen Monate ohne Daten; Netto (Vergütung − Kosten) zeigt „–“, wenn eine Seite fehlt.
- **Aquarium**: Lecksensor, Pumpe oder Filter nicht erreichbar = Alarm statt „Alles in Ordnung“; Leckage-Kachel „–“ statt „trocken“; Pumpe „–“ statt „läuft“; Heizer „nicht erreichbar“ statt „aus“; Gesamtleistung nennt Geräte ohne Wert.
- **Energie**: Balken Bezug/Einspeisung bleibt leer, wenn eine Seite fehlt; Monatslegende nennt Monate ohne Daten.
- **Solar / Marstek / Netzwerk**: Nachtmodus und Ausfälle als „–“ statt 0 W; leere Tageslisten brechen nichts mehr; WAN unavailable grau.
- **Heizung**: Fehlen Neigung/Niveau/Raum-Soll, steht „Standardwerte – Rohdaten fehlen“ an Kurve und Urteil; Brenner unavailable = „Brenner –“ statt „aus“.
- **Finanzen**: Schlägt das Neuladen der To-do-Liste fehl, erscheint ein Hinweis mit dem Stand der angezeigten Daten.
- **Allrounder**: Gestapelte Fläche nennt den Kopfwert nur „jetzt“, wenn er aus den letzten 20 min stammt, sonst „zuletzt hh:mm“.
- **Langzeitspeicher**: Regel-Sensor unavailable = Hinweis statt leerer Listen.

### Behoben
- Kein doppelter Datenabruf mehr beim Öffnen eines Boards.
- Timer und Animationen ruhen, wenn das Board verlassen wird.
- Tempo-Punkte-Gauge rechnet nur noch, wenn sich die eigene Entität ändert.

### Bewusst unverändert
- **Zähler (Wasser/Gas)** interpolieren weiter zwischen Ablesungen und schreiben höchstens 45 Tage fort – nötig für Handablesungen, im Modul als „interpoliert“ ausgewiesen.

## [1.0.0] – 2026-11-22

Erste öffentliche Version.

- Basis-Card `custom:energie-atlas` mit Kacheln, Gauges, Verlaufsgraph, Tabelle, Batterien
- Rund 65 Themen-Module: Energie, Strom, Solar, Wechselrichter, Sigenergy, Marstek, Zähler, Heizung, Klima, Wetter, Aquarium, Netzwerk, Backups, Finanzen, Allrounder
- Glas-Design mit einstellbarer Deckkraft, Unschärfe, Milchglas und Farben
- Tempo-Punkte-Gauge (`dot-gauge-card`) im Paket
- Alle Entitäten leer vorbelegt, Auswahl im visuellen Editor

[1.1.0]: https://github.com/lop888/energie-atlas/releases/tag/v1.1.0
[1.0.0]: https://github.com/lop888/energie-atlas/releases/tag/v1.0.0
