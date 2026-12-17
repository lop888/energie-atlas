# Changelog

Alle nennenswerten Änderungen an Energie-Atlas. Versionen folgen [SemVer](https://semver.org/lang/de/).

## [1.3.2] – 2026-12-17

### Behoben
- **Kostenüberblick, laufender Monat gegen einen kürzeren Vergleichsmonat:** Verglichen wurden die vollen Tage 1 bis gestern mit „denselben Tagen“ des Vergleichsmonats – hat der weniger Tage, lief die eigene Seite trotzdem bis gestern. Am 31. März mit Vergleich „Vormonat“ standen 30 Tage März gegen 28 Tage Februar: bei gleichem Verbrauch „↑ 7 %“, bei doppeltem „↑ 114 %“ statt 100 %. Betroffen sind nur der 30. und 31. März mit Vergleich „Vormonat“ (im Schaltjahr nur der 31.); der Vergleich mit dem Vorjahresmonat war nie betroffen. Jetzt zählen auf beiden Seiten nur die Tage, die es in beiden Monaten gibt; der Hinweis nennt sie dann („Tag 1–28“ statt „bis gestern“). Abgeschlossene Monate und die Kosten selbst sind unverändert.

### Geprüft (17.12.2026, ohne Befund)
- Statische Prüfung (ESLint, nur Regeln für echte Fehler): keine undefinierten Namen, doppelten Schlüssel, unerreichbaren Zweige.
- Belastungsprobe über alle 81 Themen-Module und die Basis-Module (Graph mit allen Zeitraum-Angaben, Gauges, Kacheln, Matrix, Batterien): 11.025 Läufe je Durchgang mit fehlenden, ungültigen, leeren, negativen und HTML-haltigen Zuständen sowie leeren, lückenhaften und fehlerhaften Verlaufs- und Statistikdaten – kein Wurf, kein ungefangener Fehler, kein „NaN“/„undefined“/„Invalid Date“ in der Ausgabe, kein ungefiltertes HTML. Dasselbe zur Zeitumstellung (29.03., 25.10.), zum Jahreswechsel, am Schalttag und am Monatsende.
- Aufräumen: Nach dem Entfernen der Card bleibt in keinem Modul ein Intervall, ein Abo oder eine Abfrage aktiv.
- Recorder-Tests gegen ein echtes Home Assistant (5/5).

### Tests
- `tests/card_test10.js` (5 Prüfungen), gegen 1.3.1: 2/5.

## [1.3.1] – 2026-12-16

### Behoben (Langzeitspeicher-Paket v1.3a)
- **Regeländerung während des Tippens:** Änderte sich der Regel-Sensor, während ein Eingabefeld offen war, wurde (richtig) nicht neu gezeichnet – die neue Fassung galt aber schon als gezeichnet. Die Änderung blieb unsichtbar, bis sich der Sensor erneut änderte. Jetzt holt das nächste HA-Update sie nach.
- **Abbrechen während des Profil-Speicherns:** „Abbrechen“, während der Dienst noch lief, führte zu einer internen Fehlermeldung („Cannot read properties of null“), und das gespeicherte Profil wurde nicht aufgeklappt. Die Profil-ID wird jetzt vor dem Warten gemerkt.
- Beides war in der HA-Fassung des Pakets schon behoben (v1.3a) und fehlte hier.

### Tests
- `tests/card_test9.js` (4 Prüfungen), gegen 1.3.0: 2/4.

## [1.3.0] – 2026-12-16

### Neu
- **Klickbare Legende in allen Diagrammen:** Ein Klick auf einen Legenden-Eintrag blendet die Linie (bzw. Reihe, Jahr, Gerät) aus oder wieder ein; die Skala rechnet ohne sie neu, Tooltips zeigen nur sichtbare Linien, im Verlaufsgraph folgen Kopfwert, Min/Max und Einheit der ersten sichtbaren Linie. Mindestens eine Linie bleibt immer sichtbar. Der Zustand wird je Browser gemerkt.
  - Gemeinsamer Kern `REG.util.leg` (Verlaufsgraph und `GlassBase`), angeschlossen: Energie (Verlauf, 12 Monate), Strom (Monate je Jahr), Solar (Tagesverlauf inkl. SoC), Wechselrichter (Tagesverlauf), Sigenergy (Strings, Batterie: Laden/Entladen/SoC, letzte Tage), Marstek (alle Diagramme), Wasser & Gas (kumulierte Jahreskurve inkl. Hochrechnung), Wetter (Innen/Außen), Aquarium (Leistung, Energie je Tag), Netzwerk (Download/Upload), Allrounder (gestapelte Fläche).
  - Optionen: Verlaufsgraph `legende_fest` (Legende nicht klickbar, Klick wie bisher) und je Linie `hidden` (beim Laden ausgeblendet); Themen-Module über das Anzeige-Paket `legende_fest` und `legende_aus` („Name1, Name2“).
- **Verbrauchs-Heatmap** (`verbrauch-heatmap`, neues Paket `energie-atlas-kosten`): Jahre × Monate aus der Langzeitstatistik eines Zählers, Farbe nach Verbrauch (gemeinsame Skala oder je Jahr), laufender Monat schraffiert, Monate ohne Daten grau, Jahre ohne Daten werden weggelassen. Eine negative Monatsänderung (Zählerwechsel, Import-Sprung) bleibt eine Lücke statt 0. Einstellbar: Anzahl Jahre oder alle verfügbaren, Farbe, optional Preis. Monat antippen zeigt Wert (und Kosten) im Kopf.
- **Kostenüberblick** (`kosten-ueberblick`): Liste der letzten Monate mit Verbrauch, Kosten (Arbeitspreis, optional Grundpreis; laufender Monat anteilig) und Veränderung zum Vorjahresmonat oder Vormonat. Der laufende Monat wird nur über volle Tage (1. bis gestern) mit denselben Tagen des Vergleichsmonats verglichen – keine Hochrechnung. Tage ohne Statistik werden angezeigt; ist ein Monat unvollständig, gibt es keinen Prozentwert („Vergleich unvollständig“).

### Behoben (Nachtrag 16.12., Attribut-Kacheln)
- **Attribut-Kacheln öffnen das Attribut:** Ein Klick auf eine Kachel im Format „Attribut“ (z. B. „Stunde · ab 30 T“, „SQL-Schema“, „erstellt“) öffnete das HA-Detailfenster der Entität, das nur deren Zustand zeigt (z. B. immer „0.1.42“). Jetzt öffnet sich ein eigenes Fenster mit dem Attribut: angezeigter Wert, Verlauf der letzten 7 Tage (Zahlen als Stufenlinie mit Lücken, sonst die letzten Änderungen) und ein Knopf „Entität öffnen“. Das Fenster liegt im Zusatz-Paket `energie-atlas-kosten` (1.1), weil die Basis-Ressource in HA sonst die Größengrenze von 128 KB überschreitet; ohne das Paket bleibt es beim Detailfenster. Test: `card_test7.js` Nr. 22–25 (gegen den ersten 1.3.0-Stand: rot).

### Behoben (Nachprüfung 16.12., Stand vor diesem Nachtrag) – Tests: `tests/card_test8.js` (8 Prüfungen, vorher 1/8)
- **Heatmap und Kostenüberblick in der Zeitzone von Home Assistant:** Statistikzeilen beginnen um Mitternacht HA-Zeit; die Zuordnung zu Monat/Tag lief bisher über die Browserzeit plus 12 h. Bei großer Abweichung (HA UTC+14, Browser Berlin) landete der Dezember im November – samt Kosten. Jetzt zählen Monat, Tag, „heute“ und der laufende Monat in der HA-Zeitzone.
- **Attribut-Fenster mit sehr langem Verlauf:** Min/Max wurden per Spread berechnet; ab rund 130.000 Einträgen „Verlauf nicht abrufbar“. Jetzt schrittweise, und zum Zeichnen bleibt je Pixelspalte erster, kleinster, größter und letzter Punkt (Lücken bleiben vollständig).
- **Legenden-Zustand je Graph:** Der gemerkte Zustand hing an Titel und Linien-Namen. Zwei Graphen mit gleichem Titel und gleichen Namen, aber anderen Entitäten, teilten ihn. Jetzt enthält der Schlüssel eine Kennung der ganzen Modul-Konfiguration (eine Änderung der Konfiguration setzt den Zustand zurück).
- **Tastatur:** Legenden-Einträge, Heatmap-Monate und die Knöpfe im Attribut-Fenster sind fokussierbar (`role="button"`, Legende mit `aria-pressed`) und reagieren auf Enter/Leertaste; Esc schließt das Attribut-Fenster, das beim Öffnen den Fokus auf „Schließen“ setzt.

### Klargestellt (Nachprüfung)
- `energie-atlas.js` enthält weiterhin **alle** Pakete, auch `energie-atlas-kosten` – installiert wird wie bisher nur diese eine Datei. Die Aufteilung in eigene Pakete betrifft nur, wer die Pakete einzeln als Inline-Ressourcen in HA einträgt (das Werkzeug dafür begrenzt eine Inline-Ressource auf 128.000 Bytes; eine Grenze von Home Assistant selbst ist das nicht).

### Tests
- `tests/card_test7.js` (25 Prüfungen): Legende im Graph und in einem Themen-Modul, Heatmap, Kostenüberblick. Gegen 1.2.2: rot.

## [1.2.2] – 2026-12-15

Nachprüfung 15.12.2026 (unabhängige KI-Prüfung, Stand 1.2.1).

### Behoben
- **Lücke mitten im Zeitraum sichtbar:** Fehlte eine Statistikzeile zwischen zwei vorhandenen (z. B. eine Stunde), zeigte der Graph dort nichts und die nächste Stunde den Verbrauch beider Stunden – ohne Hinweis. HA rechnet den Verbrauch der nächsten Zeile gegen die letzte bekannte Summe, die Summe stimmt also; nachfeinern würde doppelt zählen. Jetzt erscheint ein Hinweis „Lücke im Zeitraum … – der Wert danach enthält den Verbrauch der Lücke“. Test: `card_test6.js` Nr. 16 (gegen 1.2.1: rot).
- **Tests:** `tests/package-lock.json` liegt bei (`npm ci` funktioniert); die Recorder-Tests weisen den echten SHA-256 des geprüften Bundles aus statt eines festen Werts.

### Geändert
- Graph fragt mehrere Linien parallel ab (vorher nacheinander).

## [1.2.1] – 2026-12-15

Fasst die Korrekturen der Zwischenstände 1.1.2–1.1.7 (13.–15.12.2026) mit dem Langzeitspeicher-Paket v1.3 aus 1.2.0 zusammen. Schwerpunkt: Zeiträume, die genau stimmen.

### Behoben (Überblick)
- **Gemeinsame Zeitraumauswertung** für Graph, Kachel, Matrix und Gauge: nur ganz im Zeitraum liegende Recorder-Zeilen, Ränder feiner, sonst sichtbare Lücke (15. Juni im Monatsraster 24 statt 720 kWh; letzte 24 h 24 statt 43 kWh; Messungen am 1. Juli ändern keine Juni-Kennzahl).
- **Mittelwerte nach Dauer gewichtet**, auch im History-Ersatzpfad.
- **Statistik-Cache**: rollende Fenster laden nicht mehr bei jedem HA-Update; Neuzeichnen direkt nach dem Abruf; „gestern“ nach Mitternacht und fester Tag nach seinem Ende korrekt.
- Graph-Abfragegrenzen, Punkte-Grenze, Matrix-Einheitenwechsel (Wh → kWh), Datenstand-Hinweise (nicht anhäufen, Alter nur aus echten Recorder-Daten), Ampel-Format `ampel` mit eigenen Texten, Fehleranzeigen.
- Langzeitspeicher-Paket: ein vor der Card geladenes neueres Zusatzpaket wird nicht mehr überschrieben.

### Tests
- `tests/` liegt jetzt im Repo (`alle_tests.sh`, `package.json` mit jsdom), dazu `tests/recorder/` gegen einen echten HA-Recorder.

Die Einzelheiten der Zwischenstände folgen hier:

### Zwischenstand 1.1.7 – 2026-12-15

Nachprüfung 14.12.2026 (zwei unabhängige KI-Prüfungen) mit echtem HA-Recorder. Tests: `tests/card_test6.js` (16 Prüfungen, gegen 1.1.6: 0/16) mit Recorder-Nachbildung `tests/rec_sim.js`; zusätzlich gegen den echten Recorder (HA 2026.2, SQLite): 5/5, gegen 1.1.6: 0/5.

#### Behoben
- **Gemeinsame Zeitraumauswertung für Graph, Kachel, Matrix und Gauge**: HA richtet Tages-/Monatsabfragen auf Kalendergrenzen aus und liefert Stunden-/5-min-Zeilen nach ihrem Beginn. 1.1.6 schickte zwar die richtigen Grenzen, zählte aber jede gelieferte Zeile voll. Jetzt zählen nur Zeilen, die vollständig im Zeitraum liegen; Ränder werden feiner nachgefragt (Tag → Stunde → 5 min). Wo es keine feinen Daten mehr gibt, bleibt der Rand eine Lücke (Hinweis im Graph ab 1 h) – nichts wird hochgerechnet oder verteilt.
  - 15. Juni im Monatsraster: 24 statt 720 kWh; letzte 24 h im Tagesraster: 24 statt 43 kWh
  - Messung am 1. Juli ändert keine Juni-Kachel/-Tabelle mehr (vorher 2.400 kWh), Juni-Maximum nicht vom Folgetag
  - 8-kWh-Spitze kurz vor 19:30 zählt nicht mehr zu „letzte 24 h“, kurz danach zählt sie (auch im Stundenraster)
  - „dieser Monat“ enthält die letzten Minuten wie „heute“ (vorher erst nach der Stundenverdichtung)
- **Mittelwerte nach Dauer gewichtet**: Sommerzeit-Tag 23 h / 25 h zählt entsprechend; im History-Ersatzpfad Wert × Gültigkeitsdauer (23:59 h 0 W + 1 min 1.440 W = Ø 1 W statt 720 W).
- **Regression 1.1.6 im Statistik-Cache**: rollende Fenster („letzte 24 h“) luden bei jedem HA-Update neu (21 statt 1 Abruf bei 20 Updates, auch während der Fehlerpause). Nur Kalenderzeiträume werden auf Verschiebung geprüft; die Fehlerpause gilt immer.
- **Neuzeichnen nach Abrufende**: Kachel, Gauge und Matrix zeigen ein neues Statistik-Ergebnis sofort, nicht erst beim nächsten HA-Update.
- **live → abgeschlossen**: Ein Zeitraum gilt nicht mehr 60 s über sein Ende hinaus als live („gestern“ um 00:00:30 zeigte den aktuellen Wert statt Ø). Ein fester Tag, der beim letzten Abruf noch lief, wird nach Mitternacht einmal bis zum echten Ende geladen.
- **Graph-Fehleranzeige**: beim ersten Statistikfehler bleibt der gültige Live-Wert sichtbar; alte Min/Max verschwinden.
- **Zähler: Datenstand-Warnung** richtet sich nur nach dem letzten echten Recorder-Datensatz – der Live-Punkt der Hochrechnung ließ sie verschwinden.
- **Ladereihenfolge mit dem Langzeitspeicher-Zusatzpaket**: Ist das neuere Zusatzpaket vor der Card geladen, überschreibt die gebündelte ältere Fassung es nicht mehr (vorher Mischstand 1.0/1.3).

#### Geändert
- Abfrage- und Zeichenraster sind getrennt: ein Graph fragt je Linie bis zu ~5 Mal ab (Kern + Ränder). `card_test3.js` Test 9 prüft entsprechend das erste Abfrageraster.
- Tests: `tests/package.json` legt jsdom fest, `alle_tests.sh` ist ausführbar und startet `card_test6.js`.

#### Offen (bewusst später)
- Zähler-Jahresmodule bündeln, Browser- vs. HA-Zeitzone, Band mit negativem Faktor, `modules: null` im Editor, Teilraster am Ende.

### Zwischenstand 1.1.6 – 2026-12-14

Prüfrunde 7 (14.12.2026, abends, zwei unabhängige KI-Prüfungen). Test: `tests/card_test5.js` (8 Prüfungen; gegen 1.1.5: 1/8).

#### Behoben
- **Graph fragt genau den gewählten Zeitraum ab**: Vorher diente das nach außen gerundete Zeichenraster auch als Abfragegrenze – ein einzelner Tag im Monatsraster summierte den ganzen Monat (1 kWh → 30 kWh), „letzte 24 h“ im Tagesraster fragte über 43 h ab. Das Raster dient jetzt nur dem Zeichnen.
- **„gestern“ nach Mitternacht**: Graph und Statistik-Kacheln laden neu, sobald sich ein Kalender-Zeitraum verschoben hat (vorher blieb bis zu 1 h bzw. bis zum nächsten Neuladen der alte Tag stehen).
- **Matrix erkennt Einheitenwechsel**: 2 Wh → 2.000 Wh blieb als „2 Wh“ stehen, weil Zahl und Farbe gleich blieben. Vergleichsschlüssel ist jetzt das komplette Zell-Markup.
- **Datenstand-/Fehlerhinweise häufen sich nicht mehr** (Zähler, Strom-Jahr, Aquarium): Bei übersprungenem Markup wurde der Hinweis jedes Mal erneut angehängt (20 Darstellungen → 21 Hinweise).
- **Ampel**: nur die eigenen Zustände `gruen`/`gelb`/`rot` (vorher galten geerbte Namen wie `constructor` als grün); Ampeltexte im visuellen Editor.

#### Offen
- Zähler-Jahresmodule teilen die erste Abfrage, laden aber bei jeder Zähleränderung einzeln neu (Messung: 31 Abfragen nach 10 Änderungen). Optimierung folgt separat.

### Zwischenstand 1.1.5 – 2026-12-14

#### Neu
- **Kachel-Format `ampel`**: Zustand `gruen`/`gelb`/`rot` wird zu 0/1/2 und passt damit zur Farbe `state3`. Anzeige-Text frei per `text_gruen`/`text_gelb`/`text_rot` (sonst „grün“/„gelb“/„rot“), `unavailable` zeigt wie jede Kachel „–“, andere unbekannte Zustände erscheinen unverändert in Grau. Test: `tests/card_test4.js` (gegen 1.1.4: 3/7). Gedacht für die TLS-Ampel des Langzeitspeichers (0.1.38), passt für jede Ampel-Entität.

### Zwischenstand 1.1.4 – 2026-12-13

Prüfrunde 6 (13.12.2026, abends).

#### Behoben
- **Punkte-Grenze genau**: Die Grenze von 10.000 Rasterpunkten zählte die Ausrichtung des ersten Rasters nicht mit (10.000 h im Stundenraster ergaben 10.001 Punkte), und das Monatsraster war gar nicht begrenzt. Jetzt zählt die tatsächliche Rasterzahl; ein Zeitraum über 10.000 Monate ist ein sichtbarer Fehler.
- Tests liegen jetzt im Paket (`tests/`), `card_test3.js` hat 10 Prüfungen.

### Zwischenstand 1.1.3 – 2026-12-13

Prüfrunde 5 (13.12.2026, abends): Befunde einer externen Prüfung, jeder mit Test nachgestellt (`tests/card_test3.js`; gegen 1.1.2 0/8).

#### Behoben
- **Gedrosselte Module holen das letzte Update nach**: Kacheln (2 s), Matrix (1,5 s) und Akkus (5 s) verwarfen HA-Updates im Drosselfenster. Kam danach keine weitere Änderung, blieb der alte Wert stehen. Jetzt wird das letzte Update am Ende des Fensters gezeichnet.
- **Statistikwerte erscheinen ohne fremdes HA-Update**: Kacheln, eingebaute Gauges und Matrix-Zellen mit Zeitraum zeigten „…“ bzw. „–“, bis zufällig ein anderes HA-Update kam. Jetzt wird nach dem Laden nachgezeichnet.
- **Lange Verlaufs-Zeiträume mit feinem Raster**: Höchstens 10.000 Rasterpunkte, sonst das nächstgröbere Raster mit Hinweis; Min/Max ohne `Math.min(...werte)` (warf bei sehr vielen Werten `RangeError`, der Graph blieb bei „Lade Verlauf…“ stehen).
- **Zeitraum unbekannt oder in der Zukunft** (`range: y:2099`, Tippfehler): sichtbarer Fehler im Graph statt stiller Rückfall auf die letzten Stunden bzw. einer Abfrage mit Start nach Ende. Kacheln/Gauges zeigen dafür „–“.

### Zwischenstand 1.1.2 – 2026-12-13

Prüfrunde 13.12.2026: echte Fehler bei Ausfall des Recorders/der Statistik und bei Randfällen der Konfiguration.

### Behoben – Nachprüfung im Browser (13.12.2026, morgens)
- **Verlaufsgraph, Zähler (`change: true`) ohne Verbrauchsstatistik**: Der Ersatzweg über die History rechnete mit Zählerständen wie mit Momentanwerten, führte den letzten Stand in leere Intervalle fort und summierte alles (Test: Stände 100 → 103 kWh ergaben Σ 2.109 kWh statt 3). Jetzt kein Verbrauch aus Rohständen: Anzeige „–“ und Hinweis „keine Verbrauchsstatistik im Zeitraum“.
- **Verlaufsgraph: Zeitraumwert blieb stehen**: Bei leerem Ergebnis, Fehler oder Zeitraumwechsel blieb oben der alte Σ/Ø-Wert neben „keine Daten im Zeitraum“. Jetzt „–“; ein ausdrücklicher Live-Wert (Graph ohne Zähler, laufender Zeitraum) bleibt.
- **Zähler-Jahr: Neuversuch nach Fehler**: Scheiterte der durch eine Zähleränderung ausgelöste Abruf, kam der nächste erst bei einer weiteren Änderung oder nach 30 min – entgegen dem Hinweis „neuer Versuch in 1 min“. Jetzt wird er nach der 60-s-Pause nachgeholt.

#### Behoben
- **Fehlerpause auch mit altem Stand**: Scheiterte die Aktualisierung bei vorhandenem, aber veraltetem Cache, fragte die Card bei *jedem* HA-Update erneut ab (Test: 20 Updates = 20 Abfragen, jetzt 1) und ersetzte die Anzeige durch die Fehlermeldung. Jetzt 60 s Pause, der letzte Stand bleibt sichtbar mit Hinweis „Aktualisierung fehlgeschlagen – zeige Stand …“. Betrifft Strom-Jahr/Vertrag (Basis), Zähler-Jahr, Aquarium-Leistung/-Woche und Verlauf-Raster.
- **Graph mit festem Zeitraum** (z. B. letzter Monat, fester Monat): nach einem Fehler beim Laden kein neuer Versuch mehr bis zum Neuladen der Seite. Jetzt neuer Versuch nach 60 s.
- **Fußzeile vs. Datenstand-Hinweis**: `fusszeile_aus` blendete den roten Hinweis „Datenstand … – seither keine neue Statistik“ aus, `fusszeile` überschrieb ihn mit dem eigenen Text. Hinweise sind jetzt keine Fußzeile mehr und bleiben immer sichtbar.
- **`modules: null`** im YAML: führte zu „c.modules is not iterable“, jetzt leere Card.
- **`last:<n>mo` am Monatsende**: 31.03. minus 1 Monat ergab 03.03. (28 statt 31 Tage). Jetzt Tag auf das Monatsende begrenzt (28./29.02.).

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
