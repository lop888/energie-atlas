# Changelog

Alle nennenswerten Änderungen an Energie-Atlas. Versionen folgen [SemVer](https://semver.org/lang/de/).

## [1.2.0] – 2026-12-10

Langzeitspeicher-Paket auf v1.3 (passend zur jetzt veröffentlichten Integration
[Langzeitspeicher](https://github.com/lop888/langzeitspeicher)).

### Neu
- **Modul `lzs-ausfaelle`**: Ausfälle der Sensoren in 24 h / 7 / 30 Tagen, Rangliste der häufigsten, ausgeblendete Sensoren. Quelle: ein SQL-Sensor mit `fehler_board()` (SQL 842–845 der Integration).
- **Modul `lzs-ausnahmen`**: Ausfall-Liste – Muster für Sensoren, deren Lücken keine Geräteausfälle sind, ausblenden (Integration ab 0.1.26).
- **Modul `lzs-profile`**: Profile mit Priorität, Zeitfenster (auch nach Sonnenauf-/-untergang), Mindestdauer; „immer/nie senden“ (Integration ab 0.1.29).
- `lzs-pruefen` zeigt zusätzlich, welches Profil greift und ob ein Sensor in der Ausfall-Liste ausgeblendet ist.
- Alle Langzeitspeicher-Module lassen sich am Kopf zuklappen; der Zustand wird je Browser gemerkt (`offen: true` = beim Laden offen).

## [1.1.1] – 2026-12-06

Prüf- und Fehlerbehebungsrunde. Schwerpunkt: kein Wert mehr still als 0, „grün“ oder „keine Alarme“, wenn Daten fehlen – und sauberes Aufräumen beim Board-Wechsel.

### Neu
- **Modul `lzs-logbuch`** (Langzeitspeicher-Paket): Index-Gedächtnis – die letzten Änderungen an Einheit, Geräteklasse, Statistik-Art, Verdichtung, Umbenennen und Entfernen der gespeicherten Entitäten als Tabelle, mit Status-Hinweis (wartet / nicht erreichbar / aus). Quelle: Sensor „Letzte Index-Änderung“ der Integration (ab 0.1.23); leer = automatisch gefunden. Optionen `logbuch`, `name`, `anzahl` (1–10).

### Behoben – Nachprüfung (06.12.2026, abends)
- **Finanzen**: Module melden sich beim Board-Wechsel vom gemeinsamen Speicher ab (vorher blieb jedes alte Modul im Speicher-Abo hängen).
- **Wetter-Vorhersage**: ohne Wetter-Entität kein Abo mehr; nach einem Abo-Fehler neuer Versuch nach 60 s (vorher nie wieder); `hours: 0` und Einträge ohne Temperatur führen nicht mehr zu Absturz bzw. NaN.
- **Heizschema**: ein einzelner Fehler beim Abruf des Gas-Tagesstartwerts sperrt ihn nicht mehr bis Mitternacht (60 s Pause, dann neuer Versuch).
- **dot-gauge-card**: `decimals` außerhalb 0–20 wirft nicht mehr; Entitätswechsel während eines laufenden Abrufs übernimmt keine Referenzwerte der alten Entität mehr; `hass` vor `setConfig` wirft nicht.
- **Gauges**: `segments` aus YAML werden nach `from` sortiert (falsche Farben/Bänder bei unsortierter Liste); Segmentfarben werden escaped.
- **Allrounder**: `decimals` außerhalb 0–20 wirft nicht mehr.
- Editor: doppelte Typ-Schleife entfernt; Dateikopf auf v1.1.1.

### Behoben – Ausfälle und falsche Zahlen
- **Sigenergy Tagesbilanz**: Fehlt ein Tageszähler (z. B. Netzbezug), werden Autarkie/Eigenverbrauch nicht mehr als 100 % erfunden; Hinweis „ohne Daten: …“.
- **Sigenergy Alarme**: Alarm-Sensoren ohne Zustand ergeben „Alarme: keine Daten“ bzw. „n. v.“ statt grünem „Keine Alarme“.
- **Sigenergy Strings / Messvergleich**: ausgefallene Strings „–“ statt 0 W; ohne AC-Wert keine rote Abweichung.
- **Solar Tageserträge**: Summe der Stundenmittel statt Tagesmittel × 24 (war bei nachts nicht erreichbaren Wechselrichtern zu hoch); Einheit des Leistungssensors (W/kW) wird beachtet.
- **Solar Einheiten**: Leistung in kW/MW und Energie in Wh/MWh werden umgerechnet (eigene Faktoren bleiben unberührt).
- **Wechselrichter**: Gesamtleistung ohne eigenen Sensor zeigt „Teilsumme ohne n“, bei Totalausfall „–“; WR-Einzel ohne Messwert keine rote Abweichung; Spaltenüberschriften folgen den eingestellten Zeiträumen; `total_invert` standardmäßig aus; Titel aus `name`.
- **Marstek**: Summen und Gesamt-SoC nur aus Einheiten mit Werten, Hinweis auf fehlende; B2500 +/− setzt bei unbekanntem Wert nichts mehr (vorher 0 + Schritt), Doppelklick-Sperre.
- **Strom / Zähler**: „heute“ wurde bei Tagesstatistik teils halbiert (Ende der laufenden Statistik-Zeile in der Zukunft) – behoben.
- **Verträge**: Helfer-Entitäten jetzt per `helfer:` (YAML) setzbar – vorher waren die Vertragskarten unbenutzbar. Fehlende Preise werden nicht als 0 ct gerechnet, unbekanntes Abschlags-Intervall nicht als vierteljährlich.
- **Netzwerk**: Port ohne Zustand/Link-Info = „keine Daten“ statt „Link down“; Switch zeigt „keine Daten“ statt „alles verbunden“.
- **Klima**: Feuchte-KPI ohne Werte „–“ statt grüner 0; „x von y Räume“; Batterie-Sensor ohne Wert als Hinweis.
- **Wetter**: Wind (m/s, mph, kn) und Luftdruck (Pa, kPa, inHg …) nach Sensoreinheit in km/h bzw. hPa; Regen-Balken nach Mitternacht sofort neu; fehlender Heute-Wert = „heute ohne Daten“.
- **Backup**: fehlender Zeitstempel oder freier Platz = Warnung statt grünem Banner.
- **Heizung**: Ventilstellung unbekannt = kein geratener Heizfluss.
- **Finanzen**: Betrag „12.50“ = 12,50 € (vorher 1.250 €); Überfälliges nicht zusätzlich in „30 Tage“/„12 Monate“.
- **Batterien**: binäre Akkus ohne Zustand grau statt grün und voll. Format „updates“: alle Update-Entitäten ohne Zustand = „–“.

### Behoben – Technik
- **Aufräumen beim Board-Wechsel**: Die Karte hat jetzt ein `disconnectedCallback`; Wetter-Abos, Timer, Animationen und Observer werden beim Verlassen beendet und beim Zurückkehren neu aufgebaut (vorher blieben z. B. Vorhersage-Abos offen).
- **HTML-Schutz**: Zustände und Attribute aus Geräten (Sigenergy-Modell/Firmware/Alarmtexte, Marstek-Status, Netzwerk device_tracker/link_status, externe IP, Einheit der Tempo-Punkte) sowie Namen/Farben/Fehlertexte werden escaped.
- **Editor**: Gruppen erfassen nur die Modul-Knöpfe (vorher bei gesetzten Farben die Farb-Knöpfe); Themen-Module erscheinen schon beim ersten Öffnen mit Namen.
- `fusszeile_aus` blendet nur die Fußzeile aus, keine Hinweise/Warnungen.
- Gedrosselte Updates werden nachgeholt statt verworfen; nach Ladefehlern 60 s Pause statt Abfrage bei jedem Update (Strom, Zähler, Aquarium); Spitzenwert-Abfrage (Solar) gebremst.
- Farbsegmente mit Dezimalkomma (`0,5=#43a047`), ungültige Zeiträume (`m:2026-13`), Nachkommastellen > 20, IP-Adressen in Attributen, abgelaufene „in …“-Zeiten, leeres Graph-Raster, externe Quelle ohne Dienst.
- Tempo-Punkte-Gauge: leere Vorlage im Kartenpicker wirft keinen Fehler; Einheit folgt der Entität.
- Glas-Einstellungen gelten auch für Heizung und Langzeitspeicher.
- Textfarbe folgt ohne eigene Einstellung dem HA-Theme (`--primary-text-color`).

### Hinweis
- Sigenergy- und Marstek-Module sind mit den Entitätsnamen der jeweiligen Integrationen als **Vorlage** vorbelegt; alle anderen Module starten leer.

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

[1.1.1]: https://github.com/lop888/energie-atlas/releases/tag/v1.1.1
[1.1.0]: https://github.com/lop888/energie-atlas/releases/tag/v1.1.0
[1.0.0]: https://github.com/lop888/energie-atlas/releases/tag/v1.0.0
