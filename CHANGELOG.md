# Changelog

Alle nennenswerten Änderungen an Energie-Atlas. Versionen folgen [SemVer](https://semver.org/lang/de/).

## [1.6.0] – 2026-12-31

**Schnellerer Aufbau.** Was schon einmal geladen war, bleibt im Browser; aus Home Assistant kommt nur noch, was seither dazugekommen ist. Hat Home Assistant eine Ansicht
aufgebaut, stehen die Werte dadurch meist in ein bis zwei Zehntelsekunden da, vorher dauerte es bis zu zwei Sekunden. Vorhandene Konfigurationen laufen unverändert, die
Karten zeigen dieselben Werte; wo sich eine Zahl ändert, steht es unten.

### Neu
- **Vorrat im Browser:** Vergangene Stunden, Tage und Monate ändern sich nicht mehr. Statistik und Verlauf bleiben deshalb im Speicher und in der Datenbank des Browsers
  (IndexedDB, je Gerät, höchstens 16 MB), gefragt wird nur nach dem Ende jeder Reihe. Bisher wurde nach fünf Minuten wieder alles geladen, auch Tageswerte über vier Jahre.
- **Gegenprobe:** Jede Abfrage überlappt mit dem Gespeicherten. Passt es nicht zusammen (Korrektur, Import, andere Datenbank), wird der Sensor sofort ganz neu geladen.
  Eine Korrektur weiter zurück ist am Ende der Reihe nicht zu sehen. Dafür lädt die Card einmal am Tag und nach dem Neuladen der Seite im Hintergrund alles, was gerade zu
  sehen ist, und vergleicht; weicht etwas ab, zeichnet sie neu.
- **Vorausladen:** Beim Öffnen der Seite geht die Abfrage schon hinaus, während Home Assistant die Cards noch aufbaut. Danach kommen im Leerlauf die Reihen der Ansichten
  dazu, die in den letzten drei Tagen offen waren, viele Sensoren je Abfrage, höchstens einmal je fünf Minuten und nicht im Datensparmodus.

### Geändert
- **Kacheln, Gauges und Tabellen mit Zeitraum:** Der Wert steht da, sobald er geladen ist. Vorher blieb bis zu zwei Sekunden lang „…“ stehen.
- **Zeiträume:** Die feinen Ränder (heute in Stunden, laufende Stunde in fünf Minuten) werden gleichzeitig mit dem Rest gefragt, nicht erst nach dessen Antwort.
- **Werte vom DB-Server** (`quelle: extern`): Stände vergangener Tage bleiben im Browser, gefragt wird meist nur noch der letzte Stand. Ist der Stand am Beginn des Zeitraums
  schon da, steht der Wert sofort auf der Card, gerechnet mit dem jetzigen Stand aus Home Assistant; die Antwort des Servers kommt danach. Beim ersten Besuch nach Mitternacht
  fehlt der Stand für „heute“ noch, dann wartet die Card auf den Server. Laufende Zeiträume zählen bis jetzt statt bis zum letzten 5-Minuten-Wert.
- **Speicherpark:** Die Prognose erscheint mit dem Verlauf, nicht erst mit der nächsten Meldung von Home Assistant.

### Behoben
- **„Unbekanntes Modul“ beim Öffnen der Seite:** Home Assistant baut die Cards, sobald es den Kern gibt, die Modul-Pakete melden sich einen Moment später an. Bis zur nächsten
  Zustandsänderung stand so lange der rote Fehler da. Jetzt steht dort „Lade…“, und die Card zeichnet, sobald ihr Paket da ist.
- **Wechselrichter + Zähler:** Der Trend vergleicht die letzten 24 Stunden mit dem Schnitt der letzten vollen Tage. In diesem Schnitt steckte auch der angebrochene heutige
  Tag. Bei zehn Tagen fiel der Trend dadurch kurz nach Mitternacht um rund zehn Prozentpunkte zu hoch aus, am Abend kaum noch.

### Gemessen
Echtes Home Assistant 2026.12 mit drei Jahren Statistik auf demselben Rechner wie der Browser (kein Netzwerk dazwischen), 29 Ansichten mit 200 Modulen, letzter Besuch vor acht
Stunden, alt und neu im Wechsel, Median aus vier Durchgängen:

| | 1.5.4 | 1.6.0 |
|---|---|---|
| Ansicht wechseln, bis alles dasteht: langsamste Ansicht | 2,04 s | 0,11 s |
| Wartezeit aller Module zusammen, nachdem die Card da ist | 24,8 s | 2,1 s |
| die 17 Module, die über 0,3 s brauchten (Median) | 0,96 s | 0,05 s |
| alle Module zusammen bei viermal langsamerem Prozessor (Handy, ein Durchgang) | 32,2 s | 8,5 s |

Module, die schon vorher nach 0,03 bis 0,16 s fertig waren, brauchen jetzt 0,02 bis 0,05 s; das ist fast nur noch Zeichnen. Beim allerersten Besuch ist nichts gespeichert,
dann dauert es höchstens so lange wie bisher. Beim Öffnen der Seite kommt die Zeit dazu, die Home Assistant selbst braucht.

Nachgemessen in einer echten Anlage im Heimnetz mit externem DB-Server (28 Ansichten, letzter Besuch auf acht Stunden gestellt). Das Browserfenster lag dabei im
Hintergrund, die Zahlen sind deshalb grob. Gezählt ist ab dem Moment, in dem Home Assistant die Ansicht aufgebaut hat: Die drei Ansichten, die mit 1.5.4 gut zwei Sekunden
brauchten, sind nach 0,05 bis 0,2 s fertig, alle zusammen nach 3,3 bis 3,6 s statt 8,6 s. Wo schon vorher nach 0,1 bis 0,3 s alles dastand, ist kaum ein Unterschied.

### Geprüft (31.12.2026)
- Mitgelieferte Tests: 4.423 von 4.423 Einzelprüfungen (78 neu).
- Vorrat gegen die direkte Antwort eines echten Home Assistant: 882 zufällige Abfragen in drei Zeitzonen mit 296.000 Statistikzeilen und 259 Abfragen mit 965.000 Rohwerten,
  auch nach Pausen und während neue Werte kommen, keine Abweichung. Nachträglich verschobene Summen werden sofort bemerkt, ein einzelner geänderter Tag beim Nachprüfen.
- In einer echten Anlage: 29 Ansichten zweimal durchgeblättert, kein Fehler. Alles Gespeicherte (174 Statistikreihen mit 31.780 Zeilen, 11 Verläufe mit 6.699 Rohwerten)
  gegen die direkte Antwort von Home Assistant verglichen: gleich. Dabei fiel ein Sensor ohne einen einzigen gültigen Wert auf, der jedes Mal ganz neu geladen wurde; das ist
  behoben.
- 1.5.4 gegen 1.6.0 am selben Home Assistant bei stehender Uhr: 96 Beispielkarten und 203 Module aus echten Boards, beim ersten Besuch und acht Stunden später, gleicher Inhalt.
- Im Browser mit nachgebildetem Home Assistant: große Matrix mit 12.274 Läufen ohne Fehler, Hänger oder Absturz, Rechenregeln in elf Lagen ohne Verstoß, Abnahme (`review.cjs`),
  24 von 24 Prüfungen in `sammlung.cjs`, `aufraeumen.js` mit 86 Modulen ohne Befund. Strenger Vergleich (`streng.js`) mit Bedienung und 32 Minuten Zeitlauf, 254.000 Elemente:
  Unterschiede nur bei den Werten vom DB-Server (siehe oben) und bei Punkten, die mit der Uhrzeit wandern.
- Statische Prüfung (ESLint) ohne Fehler.

### Tests
- Neu `tests/card_test21.js` (78 Prüfungen). Von 35 Neuerungen, einzeln wieder ausgebaut, bemerkt er jede.
- `card_test12.js` und `card_test20.js` leeren zwischen ihren Fällen den Vorrat, `card_test13.js` erwartet, dass Stände vergangener Tage vom DB-Server bleiben, `card_test14.js`
  rechnet Zählerstände fest statt je Abfrage. `sammlung.cjs` wartet vor dem Fall mit unbekannten Modulen die vier Sekunden ab, in denen die Card auf ihre Pakete wartet.
- `tests/browser/regeln_seite.js`: Die nachgebildeten Zähler laufen weiter, wenn die Uhr vorgestellt wird, und Tage und Monate wachsen stündlich wie bei Home Assistant.

## [1.5.4] – 2026-12-30

**Vertragskarten: abgelaufenes Abrechnungsjahr und Jahresbetrag.** Fehler, die beim Nachprüfen von 1.5.3 aufgefallen sind. Geändert ist wieder nur das Strom-Paket.
Vorhandene Konfigurationen laufen unverändert.

### Behoben
- **Abrechnungsjahr vorbei, neuer Beginn noch nicht eingetragen:** Die Hochrechnung zum Vertragsende zählte Verbrauch, Einspeisung und Grundpreis der Tage danach mit und
  wurde jeden Tag falscher. Jetzt bleibt sie auf dem Stand des letzten Vertragstags. Auch die Zeile dieses Jahres unter „Abrechnungsjahre im Vergleich“ endet dort,
  und statt „Tag 388 von 365“ steht da, seit wann das Jahr vorbei ist. „Verbrauch seit …“ und die Beträge von heute kommen aus den Helfern und zählen weiter.
- **Abschlag als Jahresbetrag** (Intervall „gesamte Vertragslaufzeit“): Der Hochrechnung fehlte ein Tag, aus 600 € im Jahr wurden zum Vertragsende 598,36 €. Jetzt ist es
  am letzten Vertragstag genau der Jahresbetrag, auch im Schaltjahr.
- **Zeitzonen mit Umstellung um Mitternacht** (z. B. Chile): Seit 1.5.3 fehlte dem Vorjahr eine Stunde, wenn es an einem Umstellungstag anfing oder endete.

### Geprüft (30.12.2026)
- Mitgelieferte Tests: 4.345 von 4.345 Einzelprüfungen (22 neu). An 1.5.3 scheitern von den neuen 15.
- Im Browser: Abnahme (`review.cjs`), 24 von 24 Prüfungen in `sammlung.cjs`, Rechenregeln in elf Lagen ohne Verstoß, `aufraeumen.js` mit 86 Modulen ohne Befund.
- Gegenrechnung: 3.600 zufällige Verträge, laufende und abgelaufene, in fünf Zeitzonen (darunter Chile) gegen eine eigene Kalenderrechnung: 1.297.560 angezeigte Zahlen,
  keine Abweichung. 1.5.3 lag bei 400 meist abgelaufenen Verträgen in 2.219 von 34.455 Zahlen daneben.
- 1.5.3 gegen 1.5.4 mit laufendem Vertrag: Strom- und Vertragskarten mit Bedienung, Zeitlauf, neun Störlagen und dunklem Design, rund 18.000 Elemente mit allen
  berechneten Stilen, kein Unterschied.
- Statische Prüfung (ESLint) ohne Fehler.

### Tests
- `tests/card_test20.js` um 22 Prüfungen erweitert (66): Vertragsende, Tage und Monate danach, Jahresbetrag, Handy-Ansicht der Jahrestabelle, Tag ohne Mitternacht.

## [1.5.3] – 2026-12-30

**Vertragskarten: Schaltjahr, Monatsende, Vertragsende.** Fünf Befunde aus einer unabhängigen Prüfung, jeder zuerst am Original nachgestellt. Geändert ist nur das
Strom-Paket (Vertrag und Strom Jahr), alles andere ist Zeile für Zeile wie in 1.5.2. Vorhandene Konfigurationen laufen unverändert.

### Behoben
- **Abschlag am 29., 30. oder 31.:** Die Hochrechnung schob ihn in kürzeren Monaten in den nächsten Monat. 50 € am 31. ergaben ab Januar bis Ende Februar 50 € statt
  100 €. Jetzt zählt er am letzten Tag des Monats, wie schon bei den Finanzen.
- **Vergleich mit dem Vorjahr, wenn ein 29. Februar dazwischenliegt:** Das Vorjahr reichte einen Tag zu weit, in allen drei Vertragskarten und in der Hochrechnung.
  Februar 2024 gegen Februar 2023 zeigte bei gleichem Tagesverbrauch ±0 % statt +4 %. Jetzt endet es am selben Kalendertag zur selben Uhrzeit, am 29. Februar
  am 28. „Strom Jahr“ verglich an diesem einen Tag mit dem 1. März und hält sich jetzt an dieselbe Regel.
- **Hochrechnung bis zum Tag einer Zeitumstellung:** Sie endete im März um 1 Uhr des nächsten Tages und im Oktober schon um 23 Uhr. Jetzt endet sie um Mitternacht.
- **Monate:** War das Abrechnungsjahr vorbei, wiederholte die Tabelle ihre letzte Zeile, bis es vierzehn waren. Jetzt endet sie mit dem Abrechnungsjahr.
- **Unmögliche Daten:** Ein Abrechnungsbeginn am 31.04. oder in Monat 13 rutschte still in einen anderen Monat. Jetzt steht dort, dass es kein gültiges Datum ist.
  Auch einen unmöglichen Preiswechsel oder Stichtag nennt die Karte, die damit rechnet.

### Geprüft (30.12.2026)
- Mitgelieferte Tests: 4.323 von 4.323 Einzelprüfungen (251 neu). An 1.5.2 scheitern von den neuen 174.
- Im Browser: Abnahme (`review.cjs`), 24 von 24 Prüfungen in `sammlung.cjs`, Rechenregeln in elf Lagen ohne Verstoß, `aufraeumen.js` mit 86 Modulen ohne Befund.
- Gegenrechnung: 3.600 zufällige Verträge (Beginn an jedem Tag, Abschläge am 1. bis 31., Schaltjahre, Umstellungstage) in fünf Zeitzonen gegen eine eigene
  Kalenderrechnung, gut eine Million angezeigte Zahlen. Drei lagen um eine Einheit daneben, alle in der Zeitzone Chile (behoben in 1.5.4; hier stand zuerst „ohne
  Abweichung“). 1.5.2 lag bei 400 Verträgen in 2.834 von 23.964 Zahlen daneben.
- Alt gegen neu mit laufendem Vertrag: Strom- und Vertragskarten mit Bedienung, Zeitlauf, neun Störlagen und dunklem Design, rund 21.000 Elemente mit allen berechneten
  Stilen. Einziger Unterschied ist der Text, wenn der Abrechnungsbeginn fehlt.
- Statische Prüfung (ESLint) ohne Fehler.

### Tests
- Neu `tests/vertrag.cjs` (207 Prüfungen, unverändert aus dem Prüfbericht) und `tests/card_test20.js` (44). Der zweite deckt ab, was der erste nicht merkt: Sieben der
  zwölf Korrekturen ließen sich ausbauen, ohne dass `vertrag.cjs` scheitert (Hochrechnung, Saldo, Jahre, Einspeisung, 29. Februar).
- `tests/browser/sammlung.cjs` zählt übersprungene Prüfungen in der Schlusszeile mit. `EA_CHROME=1` (installiertes Chrome) gilt auch für `regeln.js` und `aufraeumen.js`.
- `tests/browser/beispiele.json`: Der Abschlagstag der Einspeisung stand auf 49,35 und ist jetzt der 15.

## [1.5.2] – 2026-12-28

**Neue Testfälle, zehn Korrekturen.** Vorhandene Konfigurationen laufen unverändert. Mit vollständigen Daten sieht alles aus wie in 1.5.1.

### Behoben
- **Verlaufsgraph, gestapelt:** Minuswerte (z. B. ein Akku beim Entladen) lagen auf der Reihe davor und verdeckten sie, die Skala endete bei 0. Jetzt stapeln
  sie für sich von der Nulllinie nach unten.
- **Wechselrichter:** Fehlte bei einem die Nennleistung, war die Summe in kWh/kWp zu hoch, und die Übersicht zeigte Auslastungen wie „240 %“. Beides rechnet
  jetzt nur mit Anlagen, deren Nennleistung eingetragen ist, und die Übersicht nennt, wie viele ohne Angabe sind.
- **Wettervorhersage:** Lieferte der Wetterdienst nichts Neues, stand die Vorhersage von gestern da wie eine frische. Vergangene Stunden und Tage fallen jetzt weg.
  Ist gar nichts mehr übrig, steht dort „Vorhersage veraltet“ mit dem letzten Zeitpunkt.
- **Attribut-Kachel, Fenster beim Antippen:** „In den letzten 7 Tagen unverändert“ stand auch dann da, wenn Home Assistant das Attribut gar nicht aufzeichnet.
- **Tagesbilanz (Sigenergy):** Passen die Zähler nicht zusammen, floss aus der Sonne mehr in den Verbrauch, als sie geliefert hatte. Der Rest steht jetzt als
  „Verbrauch ohne bekannte Quelle“ darunter.
- **Batterien in mehreren Spalten:** Auf dem Handy blieben vom Namen nur drei bis vier Buchstaben. Jetzt steht er über die ganze Breite der Kachel, dafür
  entfällt dort das Symbol. Auf breiten Karten und mit einer Spalte ist alles wie vorher.
- **Legende:** Eine unbrauchbare gespeicherte Auswahl im Browser wird ganz ignoriert.

### Verbessert
- **„Bewegung reduzieren“** (Einstellung von Handy oder Rechner) gilt für alle Module. Vorher liefen in 13 weiter Animationen. Die Werte aktualisieren sich weiter.
- **Tastatur:** Der ausgewählte Knopf bleibt ausgewählt, wenn neue Werte eintreffen. Vorher sprang die Auswahl in acht Modulen an den Seitenanfang.
- **Tab oder App wieder im Vordergrund:** Die Card zeichnet sofort neu und wartet nicht auf die nächste Meldung von Home Assistant.

### Geprüft (28.12.2026)
- Mitgelieferte Tests: 4.072 von 4.072 Einzelprüfungen, dazu die Abnahme im Browser (`review.cjs`) und die Rechenregeln in elf Lagen ohne Verstoß.
- Neu `tests/browser/sammlung.cjs`: 24 Prüfungen im echten Browser, alle bestanden. An 1.5.1 scheitern zwölf davon.
- Alt gegen neu mit heilen Daten, alle Module in zwei Breiten mit Bedienung, jedes Element mit allen berechneten Stilen: rund 165.000 Elemente, kein Unterschied.

## [1.5.1] – 2026-12-28

**Langzeitspeicher: „Keine Ausfälle“ steht nur noch da, wenn es stimmt.** Zwei Befunde aus einer unabhängigen Nachprüfung der Integration, nachgestellt und an der
Ursache behoben. Geändert sind nur die Module Ausfälle, Index-Gedächtnis und Profile, alles andere ist Zeile für Zeile wie in 1.5.0.

### Behoben
- **Ausfälle:** „Keine Ausfälle in den letzten 30 Tagen“ stand auch neben „3 Ausfälle“, wenn die Rangliste fehlte oder nicht lesbar war. Jetzt steht dort, was
  fehlt. „Keine“ heißt es nur noch, wenn die Liste lesbar und leer ist, der Zähler 0 sagt und keine andere Zahl dagegenspricht. Fehlende Zahlen
  zeigen „–“ statt 0 (Regel „Null“), und ein kaputter Eintrag in der Liste hält die übrigen nicht mehr auf.
- **Ausfälle, Index-Gedächtnis:** Umbenannte Sensoren erscheinen gleich unter ihrem neuen Namen. Vorher blieb der alte stehen, bis der Sensor der Liste einen
  neuen Stand hatte.
- **Profile:** Ein ungültiges Profil aus dem Altbestand (Langzeitspeicher zeigt es ab 0.1.66 mit dem Grund an) lässt sich auf der Karte richtigstellen: Statt
  einer unbrauchbaren Prio schlägt sie eine freie vor, und eine unbrauchbare Mindestdauer muss man neu eingeben. Vorher wurde aus „10 s“ still eine
  0 („Fehler gar nicht weitergeben“) und aus „true“ eine 1.

### Geprüft (28.12.2026)
- Mitgelieferte Tests: 4.072 von 4.072 Einzelprüfungen (20 Dateien, 83 neu). An 1.5.0 scheitern von den neuen 57.
- Alt gegen neu mit heilen Daten: die acht Langzeitspeicher-Module in zwei Breiten mit Bedienung und Zeitlauf, in neun Störlagen und im dunklen Design,
  50.767 Elemente mit allen berechneten Stilen – kein Unterschied.
- Rechenregeln in elf Lagen ohne Verstoß, Belastungslauf 1.088 Läufe ohne Befund, statische Prüfung (ESLint) ohne Fehler.

### Tests
- Neu `tests/card_test19.js` (83 Prüfungen): fehlende, leere und kaputte Rangliste, fehlende Zahlen, Umbenennen, Richtigstellen ungültiger Profile, dazu die
  sechs Proben der Nachprüfung.

## [1.5.0] – 2026-12-28

**Kernkonsolidierung: Was mehrere Module gleich machen, steht nur noch einmal da.** 1.4.0 hatte das Rechnen in den Kern geholt, jetzt folgen Gerüst,
Diagramme, Aussehen, Einheiten, Zeit, Anmeldung und Bild-Editor. Vorhandene Konfigurationen laufen unverändert, Werte und Aussehen bleiben gleich –
bis auf die Punkte unter „Behoben“ und „Verbessert“.

### Behoben
- **Dunkles Design ohne eingestellte Textfarbe:** Schwarze Schrift auf dunklem Grund stand in den Langzeitspeicher-Modulen, in Sankey und Heizkreis, in der
  zweiten Zeile der Batterien, am Zeiger des Tacho-Gauges, an den Markierungen der Verbrauchs-Heatmap und bei den Paketfehlern des Switches. Alles folgt
  jetzt der Textfarbe des Designs.
- **Allrounder:** Die Einheit „mW“ galt als „MW“. Bei „Fläche gestapelt“ scheiterte die Abfrage, wenn die Einheit von Hand klein geschrieben war („kw“).
- **Bild-Editor:** Der Stern für Pflichtfelder richtete sich bei Modulen mit Listen nach dem zuvor geöffneten Modul.
- **Heizkurve:** Der Verlauf wurde alle 15 Minuten auch in einem verdeckten Browser-Tab neu geladen.
- **Ablesung eintragen (Wasser, Gas):** Das Titel-Symbol folgt der eingestellten Akzentfarbe.

### Verbessert
- **Wischen auf dem Handy:** In den Tagesdiagrammen von Solar, Wechselrichter, Sigenergy, Marstek, Wetter und Netzwerk fährt waagerechtes Wischen jetzt die Werte
  ab, senkrechtes scrollt die Seite. Vorher brach der Browser die Anzeige nach der ersten Berührung ab.
- **Werte eintragen:** Lehnt Home Assistant eine Eingabe ab, steht der Grund in der Zeile, und der getippte Wert bleibt stehen.
- **Bild-Editor:** Backup-Laufwerke zeigen ihre Vorgaben, Allrounder-Module heißen in der Liste wie ihr Titel, geleerte Einträge stehen als „(noch leer)“ da.
- **Speicher:** Verlässt man eine Ansicht, hält kein wartender Timer sie mehr fest. Vorher blieben acht Diagramm-Module bis zu einer Minute im Speicher.
- **Strom, Wasser & Gas, Aquarium** holen das letzte Update nach, wenn Home Assistant danach ruhig ist.

### Umbau
- **Gerüst:** Rahmen, Breitenmessung, Klick, Laden und Fehlerhinweis hatten 13 eigene Fassungen neben der Grundklasse. Jetzt sind es drei aufeinander
  aufbauende Grundklassen im Kern.
- **Diagramme:** Acht Fadenkreuze mit Tooltip, sieben Fassungen für „Statistik auf ein Raster legen“, dazu Gitter, Zeitachsen, Nachtschatten und Linien mit
  Lücken gibt es je einmal.
- **Aussehen:** Titel, Kennwerte, Legende, Pillen, Balken, Energiefluss, Akku-Zelle und Tabellen kommen aus Stil-Bausteinen. Die Textfarbe steht an
  einer Stelle statt an 100.
- **Rechnen:** Zählerstand zwischen zwei Ablesungen, Volumen, Wind, Druck, Datenrate, Datum, Dauer, Durchschnitt und die Texte und Restzeiten der Speicher
  rechnet nur noch der Kern. Der Graph holt Rohwerte über dieselbe Abfrage wie alle anderen.
- **Eingabe:** Die Listen zum Eintragen von Werten (Strom, Wasser, Gas) sind eine Klasse in einem eigenen Abschnitt.
- **Bild-Editor:** Listen, Gruppen, Überschrift und Fußzeile sind fest eingebaut. Vorher hängten sich vier Pakete nachträglich hinein.
- **Aufgeräumt:** alte Editor-Beschreibungen, zwei überflüssige Timer, die Abschnitte `anzeige` und `gruppen`. Nicht zusammengelegt ist, was nur ein Modul
  braucht, und die `dot-gauge-card`, die auch allein läuft.

### Für eigene Modul-Pakete
- Alles, was Pakete bisher nutzten, gibt es weiter: 73 öffentliche Funktionen sind unverändert, 6 innen neu gebaut (gleicher Aufruf, gleiches
  Ergebnis), keine ist weggefallen. Module melden sich auf dem alten Weg an (`modules`, `editors`, `ver`) oder in einem Aufruf: `energieAtlas.melde(typ, Klasse,
  { label, group, fields }, { req, ent, labels })`. Ohne `fields` entstehen die Editor-Felder aus den Vorgaben.
- Neu im Kern: Grundklassen `Geruest`, `GlassBase`, `DatenMod` (feste Abfrage, alter Stand bleibt bei einem Fehler stehen), Stil-Bausteine `stil("grund", "werte", …)`,
  Diagramme `dia.*`, Speicher `speicher.*`, `einheit` und `umrechnen`, `m3`, `kmh`, `hpa`, `mbit`, `gb`, `standBei` und `zuwachs`, `tagZeit`, `dauer`, `uhr`, `schnitt`,
  `mehrInfo`, `klickZiel`. Textfarbe in eigenem Stil: `var(--ea-schrift)`.
- Überschriften und Fußzeilen gelten auch für Pakete, die erst später geladen werden.

### Vorher und nachher
| | 1.4.2 | 1.5.0 |
|---|---|---|
| Dateigröße | 1.016 KB | 936 KB (−8 %) |
| gepackt, wie der Browser sie lädt | 299 KB | 283 KB (−5 %) |
| kopierte Code-Blöcke / Zeilen darin | 58 / 413 | 5 / 29 |
| doppelte Stil-Regeln | 122 | 61 |
| eigene Gerüste, Größen-Beobachter, Dauer-Timer im Code | 17, 11, 2 | 4, 2, 0 |
| Abfragen beim Öffnen von elf Boards mit 155 Karten | 84 | 84 |
| Speicher mit 96 Karten | 5,1 MB | 5,0 MB |
| Aufbau und laufender Betrieb | | gleich schnell (Unterschiede kleiner als die Messschwankung von rund 5 %) |

### Geprüft (28.12.2026)
- **Umbau alt gegen neu:** 96 Beispiele in zwei Breiten mit Bedienung und 32 Minuten Zeitlauf, neun Störlagen (Ausfall, Einheiten, Rücksprung, Lücke …) und
  alle 724 Testkonfigurationen einzeln: 3.116 Aufnahmen, 395.576 Elemente mit allen berechneten Stilen. Übrig blieben die Punkte unter
  „Behoben“ und „Verbessert“ und Unterschiede ohne Wirkung (Abfragebeginn um Sekundenbruchteile versetzt, Rundung in der 13. Stelle).
- 155 Karten aus dem Betrieb in zwei Breiten: Werte, Texte und Bilder gleich, ebenso viele Abfragen (84).
- Modul-Pakete aus 1.4.1 laufen unverändert auf dem neuen Kern: gleiches Bild bei denselben 155 Karten.
- **Bild-Editor alt gegen neu:** 970 Konfigurationen, 224.258 Feldänderungen, 20.514 Knopfdrücke – dieselbe gemeldete Konfiguration.
- Modultypen, Vorgaben, Editor-Felder, Pflichtfelder und Startvorlagen unverändert.
- Mitgelieferte Tests: 3.989 von 3.989 Einzelprüfungen (19 Dateien, 105 neu). Gegen einen echten Home-Assistant-Recorder (2026.2.3): 10 von 10. Prüfbericht zu
  1.4.1 (EA01–EA05): 14 von 14.
- Rechenregeln: 96 Beispiele in elf Lagen ohne Verstoß. Aufräumen und Speicher: 86 Module ohne bleibende Card.
- Im echten Browser: 724 Konfigurationen in 17 Datenlagen, 12.308 Läufe – keine eingefrorene Seite, kein Absturz, keine Abfrage nach dem Entfernen. Dazu
  15.392 Läufe zu Zeitumstellung, Jahreswechsel, Schalttag, Mitternacht, Monatsende und in fremden Zeitzonen.
- Bild-Editor für sich: 719 Konfigurationen, rund 25.000 Feldänderungen und 7.200 Knopfdrücke ohne Befund. Statische Prüfung (ESLint) ohne Fehler.

### Beobachtet, nicht geändert
- Die Standard-Akzentfarbe (Dunkelblau) ist auf dunklem Grund schlecht zu lesen. Eine eigene Akzentfarbe im Kartenkopf behebt das.
- Scheitert das Nachladen, zeigen Strom, Wasser & Gas und Aquarium den alten Stand mit Hinweis, die übrigen Diagramme nur die Fehlermeldung.

### Tests
- Neu `tests/card_test18.js` (105 Prüfungen): Derselbe Zähler zeigt in Kachel, Tabelle, Graph, Heatmap, Kostenüberblick, Jahres- und Vertragsmodulen für
  Monat, Quartal, Jahr und gestern denselben Wert wie eine unabhängige Rechnung, auch über Zeitumstellung und Schalttag; dazu die neuen Bausteine des
  Kerns, die Anmeldung eigener Pakete auf altem und neuem Weg und die Zusage, dass kein öffentlicher Name wegfällt.
- Neu für künftige Umbauten in `tests/browser/`: `streng.js` (alt gegen neu: jedes Element, jeder berechnete Stil, Bedienung, Abfragen), `editor_streng.js`
  (dasselbe für den Bild-Editor), `messen.js` (Tempo, Speicher, Abfragen vorher/nachher) und `dunkel.js` (Lesbarkeit im dunklen Design).
- `beispiele.json`: Langzeitspeicher und Batterien haben jetzt erfundene Daten; vorher wurden diese Module nur leer gezeichnet.

## [1.4.2] – 2026-12-28

**Zwei Rechenfehler und drei Anzeigefehler.** Die fünf Befunde eines Prüfberichts zu 1.4.1 (EA01–EA05) sind nachgestellt und an der Ursache behoben.
Vorhandene Konfigurationen laufen unverändert. Ø-Werte können sich ändern, wo Abschnitte ungleich lang sind oder Daten fehlen.

### Behoben
- **Graph: Ø im Kopf** (EA01) zählte jeden Punkt gleich: Im Monatsraster wog der Februar so viel wie der Januar, der 23-Stunden-Tag der Zeitumstellung
  so viel wie jeder andere (100,00 statt 92,05 W). Jetzt zählt jeder Wert so lange, wie es zu ihm Daten gibt. Tages- und Monatswerte von Home
  Assistant verraten nicht, wie viele Stunden ihnen fehlen – ein Sensor, den es erst ab dem 15. gibt, liefert einen ganzen Monat. Bei
  abgeschlossenen Zeiträumen rechnet deshalb Home Assistant den Mittelwert selbst (eine kleine Abfrage). Stunden-, Tages- und Monatsraster zeigen
  damit denselben Ø, das **Gauge** mit Mittelwert über mehr als drei Tage auch.
- **Marstek: Speicherpark** (EA02): Fehlte einem Speicher die Kapazität, zählte seine Energie mit, seine Kapazität nicht: „8,00 von 5,00 kWh“, „160 %
  Gesamt-SoC“, „voll in 0:00 h“. Gesamtkapazität, Gesamt-SoC und Balken sind dann jetzt „–“, und da steht, bei wem sie fehlt. Das gilt auch für eine
  Kapazität von 0 und einen nicht erreichbaren Sensor. Fehlte umgekehrt die Energie eines Speichers, stand „4,00 von 10,0 kWh“ neben „80 %“; Text,
  Balken und Prozent nehmen jetzt dieselben Speicher. Die Restzeit rechnet nur mit Speichern, deren Leistung bekannt ist. Echte Werte über 100 %
  werden weiter gezeigt, nicht gekappt.
- **Strom: Wechselrichter + Zähler** (EA03): Der Laufstrich blieb nach dem Zurückscrollen oder Wiedereinblenden stehen, bis der nächste Messwert kam.
- **Kacheln** (EA04): Rot blinkende Kacheln blinkten außerhalb des Bildes weiter. Sie ruhen jetzt wie alle anderen Animationen.
- **Zeiträume genau um Mitternacht** (EA05): „Gestern“, „letzte Woche“, „letzter Monat“, „letztes Jahr“ und feste Tage, Monate und Jahre galten im Moment ihres
  Endes noch als laufend, der Graph zeigte den Live-Wert statt Ø. Endet ein fester Zeitraum, während man zuschaut, wechselt der Kopf sofort auf Ø, nicht
  erst eine Minute später.
- **Kachel, Tabelle und Gauge „gestern“** (beim Nachstellen von EA05 gefunden): Über Mitternacht geöffnet, fehlten bis 1 Uhr die letzten fünf Minuten des Tages. Wie der
  Graph laden sie jetzt eine Minute nach dem Ende noch einmal.
- **Marstek:** `capacity_kwh: "5"` (Zahl in Anführungszeichen) wurde bei zwei Speichern zu 55 kWh aneinandergehängt.

### Für eigene Modul-Pakete
- `util.mittelwert(hass, id, von, bis)`: Mittelwert nach der Zeit mit Daten, derselbe wie in Graph und Gauge.
- `onSichtbar()`: Die Card ruft es auf, wenn ein Modul wieder ins Bild kommt. Nötig nur für Zeichenschleifen in JavaScript; CSS-Animationen laufen von
  selbst weiter.
- Externe Datenquelle: Der Dienst nennt zu seinen Werten keine Dauer. Im Ø zählt jeder so lange, wie sein Abschnitt dauert; Abschnitte ohne Wert zählen nicht.

### Geprüft (28.12.2026)
- Mitgelieferte Tests: 3.884 von 3.884 Einzelprüfungen (18 Dateien, 71 neu).
- Prüfbericht zu 1.4.1: alle sieben Prüfungen bestehen im echten Browser, dazu sieben Prüfungen zur Abnahme. 1.4.1 fällt bei 12 der 14 durch.
- Rechenregeln: 95 Beispiele in elf Lagen ohne Verstoß. Aufräumen: 86 Fälle ohne Befund.
- Gegen einen echten Home-Assistant-Recorder (2026.2.3): 10 von 10, darin 108 angezeigte Mittelwerte ohne Abweichung.
- Alt gegen neu über 397 Konfigurationen (1.588 Läufe): Diagramme gleich; Texte verschieden nur beim Ø im Graphen und beim Speicherpark.
- Belastungslauf im echten Browser: 724 Konfigurationen in 17 Datenlagen, 12.308 Läufe – keine eingefrorene Seite, kein Absturz, keine
  Abfrage nach dem Entfernen.
- Besondere Zeitpunkte: 15.392 Läufe zu beiden Zeitumstellungen, Jahreswechsel, Schalttag, Mitternacht, Monatsende und in zwei fremden Zeitzonen
  ohne Befund.
- Bild-Editor: 719 Konfigurationen, rund 25.000 Feldänderungen und 7.200 Knopfdrücke ohne Befund.
- Speicher: 86 Module, keine entfernte Card bleibt dauerhaft im Speicher. Acht Diagramm-Module geben sie verzögert frei: Ein wartender Timer hält sie bis
  zu einer Minute, bei Farbverläufen räumt der Browser erst nach einer Weile auf.

### Tests
- Neu `tests/card_test17.js` (71 Prüfungen, 47 davon schlagen auf 1.4.1 an) und `tests/browser/review.cjs` (die sieben Prüfungen des Berichts unverändert, dazu
  sieben zur Abnahme). Gegenprobe: 19 absichtlich eingebaute Falschkorrekturen, alle erkannt.
- Neu `tests/recorder/test_mittel.py`: angezeigte Mittelwerte gegen einen echten Recorder.
- `beispiele.json` mit drei weiteren Beispielen (Ø je Tag, Ø im Gauge, Speicherpark ohne Kapazität).

## [1.4.1] – 2026-12-26

**Schnellerer Aufbau, weniger Dauerlast.** An Werten, Texten und Diagrammen ändert sich nichts, vorhandene Konfigurationen laufen unverändert.

### Schneller
- **Öffnen einer Ansicht:** Viele Module zeichneten sich beim Aufbau zweimal und ließen den Browser dafür jeweils das Layout durchrechnen. Jetzt
  zeichnen sie einmal, sobald ihre Breite feststeht. Zwölf nachgestellte Boards mit 71 Karten: bis zum ersten Bild rund 30 % weniger Rechenzeit,
  88 statt rund 240 Layout-Berechnungen (gebremste CPU, etwa wie ein Handy).
- **Animationen:** Akku-Füllung (Solar, Sigenergy, Marstek), Lauflicht und Statuspunkte (Netzwerk) und der Alarm-Rahmen (Klima) beschäftigten den
  Browser in jedem Bild. Sie laufen jetzt fast ohne Rechenzeit.
- **Was nicht im Bild ist, ruht:** Animationen halten an, solange ihr Modul außerhalb des sichtbaren Bereichs liegt.
- Heatmap und Kostenüberblick laden Monate mit Zähler-Rücksprung gleichzeitig statt nacheinander.

### Geprüft (26.12.2026)
- Mitgelieferte Tests (17 Dateien), neu `tests/card_test16.js` (8 Prüfungen).
- Rechenregeln: 92 Beispiele in elf Lagen ohne Verstoß. Im echten Browser 724 Konfigurationen in 17 Datenlagen, 12.308 Läufe: keine eingefrorene
  Seite, kein Absturz, keine Abfrage nach dem Entfernen. Bild-Editor: 719 Konfigurationen ohne Befund.
- In einem echten Home Assistant: 27 Ansichten je zweimal geöffnet, keine Fehlermeldung, kein leeres Modul.
- Alt gegen neu über 397 Konfigurationen (1.588 Läufe): Texte gleich, Diagramme gleich bis auf den Drehpunkt der Pumpe im Heizkreis.

## [1.4.0] – 2026-12-23

**Ein gemeinsamer Kern für alle Module.** Zahlen lesen und schreiben, Einheiten, Ausfälle, Statistikabfragen und Zählerverbrauch
hatte bisher jedes Paket selbst; derselbe Fehler war an bis zu 16 Stellen zu beheben, und derselbe Zähler zeigte je nach Modul
verschiedene Werte. Jetzt steht das einmal im Kern, mit sieben festen [Rechenregeln](README.md#rechenregeln) und einem Test, der jedes
Modul daran misst: 1.3.5 verstieß 482-mal dagegen, 1.4.0 nicht mehr. Vorhandene Konfigurationen laufen unverändert weiter.

### Geändert
- **Nicht erreichbare Sensoren** heißen in allen Modulen „nicht erreichbar“, „unbekannt“ oder „–“. Vorher standen je nach Modul
  „unavailable“, 0, „Ruhe“ oder „down“ da, z. B. bei Netzwerk: Switch, FRITZ! Geräte, Sigenergy, Marstek, Aquarium und Wetter.
- **Rücksprung eines Zählers** (Tausch, Korrektur, Import) zählt nirgends mehr als Verbrauch und wird überall mit Datum und Menge
  genannt. Vorher zeigte ein Zähler mit einem Rücksprung im Monat in der Kachel ein Minus, im Monatsdiagramm und in der Heatmap
  nichts und nur im Kostenüberblick den richtigen Wert. Ein Monat mit Rücksprung zählt jetzt seine übrigen Tage, statt ganz
  auszufallen.
- **Summen, denen etwas fehlt**, sagen das dazu: „ohne Filter“, „2 ohne Daten“, „bis 17.12. ohne Daten, im Wert danach enthalten“.
  Ein Tag, in dem der Verbrauch einer Lücke steckt, gilt nicht mehr als „bester Tag“ und zählt nicht in Durchschnitte.
- **Einheiten:** Leistung in W, kW oder MW und Energie in Wh, kWh oder MWh werden in allen Themen-Modulen gleich umgerechnet,
  ebenso Datenraten und -mengen (Netzwerk) und Volumen (Wasser & Gas).
- **Gerundete Veränderungen** heißen „±0 %“ statt mal „▲ 0 %“, mal „−0 %“.

### Behoben
- **Tabelle auf dem Handy** zeigte Werte ohne Einheit; bei automatischer Einheit stand „610“ (Wh) neben „5,22“ (kWh). Die Einheit steht
  jetzt im Spaltenkopf oder, wenn sie in einer Spalte wechselt, unter dem Wert. Passt eine Zahl nicht in ihre Spalte, wird sie nicht
  mehr abgeschnitten („1.5…“): Die Spalten richten sich nach dem Inhalt, notfalls rollt die Tabelle seitlich.
- **Klima: Etagen** auf dem Handy: „Schimmel!“ lag auf dem Batteriewert. **Gauges** (Balken) quetschten den Namen in schmalen Kacheln auf
  Buchstabenbreite. **Verbrauchs-Heatmap:** Zusätze zum gewählten Monat ragten aus der Karte. **Marstek B2500:** In schmalen Spalten lag
  der Plus-Knopf des Timers außerhalb der Karte. **Wechselrichter: Vergleich:** Spalten stehen auch bei großen Werten untereinander.
- **Gescheiterte Abfragen** sind überall sichtbar: Beim Aquarium verdeckte „Lade…“ die Fehlermeldung, beim Wetter fehlte einfach das
  Diagramm („Verlauf nicht geladen: …“), Kacheln zeigen ein Warnzeichen mit Grund.
- **Marstek und Speicherpark:** Fehlt einer der Eingänge, wird kein Akkuwert mehr aus dem Rest gerechnet.
- **Verträge:** Netto zählt nur Monate, zu denen Bezug und Einspeisung da sind. Monate ohne Daten stehen als „–“ da, nicht als 0.
- **Finanzen:** Eine nicht erreichbare Liste hieß „alles fristgerecht“. Vorgänge ohne Betrag zeigen „–“ statt „0,00 €“.
- **Graph:** Ein gerade abgelaufener Zeitraum („gestern“ kurz nach Mitternacht) wird eine Minute später noch einmal geladen; die letzten
  Minuten fehlten sonst bis zum Neuladen.
- **Tempo-Gauge:** Eine Version oder Uhrzeit gilt nicht mehr als Messwert.
- **Externe Datenquelle:** Fehlt im Kartenkopf der Dienst, steht das im Hinweis, nicht nur „extern nicht erreichbar“.

### Schneller
- Was mehrere Module im selben Moment brauchen, wird einmal abgefragt; öffnet man ein Board wieder, bevor es neue 5-Minuten-Werte gibt,
  kommt alles aus dem Speicher. Beim Öffnen von 29 echten Ansichten sind es zusammen 109 statt 247 Abfragen, die aufwendigste kommt
  auf 15 statt 51.
- Die Card rechnet beim Aufbau und im laufenden Betrieb rund 40 % weniger (JavaScript-Zeit, gemessen mit 152 echten Karten).

### Für eigene Modul-Pakete
- Die Rechenfunktionen stehen unter `window.energieAtlas.util` offen: `zahl`, `num`, `pw` (W), `kwh`, `fehlt`, `ztext`, `fmtN`, `vz`,
  `statistik`, `historie`, `verbrauch`, `monatswerte`, `staende`, `sauber`, `hinweise` u. a. Was sie zusagen, steht als Test in
  `tests/card_test14.js`. Alles, was Pakete bisher nutzten, gibt es weiter.
- Der Bild-Editor ist ein eigener Abschnitt der Datei (`energie-atlas-editor`) und darf getrennt geladen werden.

### Geprüft (23.12.2026)
- Rechenregeln: 92 Beispiele in elf Lagen (Ausfall, Einheiten, Rücksprung, Lücke, gescheiterte Abfragen, einzelne Sensoren weg …) ohne
  Verstoß; Aussehen derselben Beispiele von 360 bis 1.100 Pixel Breite.
- Mitgelieferte Tests (16 Dateien, 298 Prüfungen); statische Prüfung (ESLint) ohne undefinierte Namen.
- Zählerrechnung mit 2.100 zufällig erfundenen Zählern (Datenlücken, Rücksprünge, bis zu 26 Monate) gegen eine unabhängige Rechnung aus den
  Stundenwerten: 47.000 Vergleiche ohne Abweichung.
- Gegen einen echten Home-Assistant-Recorder (2026.2): Zeiträume des Graphen 5/5, Zählerrechnung mit 24 erfundenen Zählern (648 Vergleiche)
  ohne Abweichung.
- Im echten Browser: 724 Konfigurationen in 17 Datenlagen, 12.308 Läufe – keine eingefrorene Seite, keine Fehlermeldung, keine Abfrage
  nach dem Entfernen. Dazu 15.392 Läufe zu Zeitumstellung, Jahreswechsel, Schalttag, Monatsende, Mitternacht und in fremden Zeitzonen.
- 152 Karten aus dem Betrieb bei drei Breiten und zu fünf Zeitpunkten: 0 Fehler; Texte und Bilder alt gegen neu nur dort verschieden, wo
  sich etwas ändern soll. Alt gegen neu auch über alle Module (397 Konfigurationen, 1.588 Läufe).
- Bild-Editor: 719 Konfigurationen, rund 25.000 Feldänderungen und 7.200 Knopfdrücke ohne Befund. Aufräumen (86 Module) und Speicher
  ohne Befund.

### Beobachtet, nicht geändert
- Fehlen Tage über einen Monatswechsel hinweg, zählt ihr Verbrauch zum Monat danach – so liefert es Home Assistant. Gekennzeichnet wird
  das bisher nur, wenn ein ganzer Monat fehlt.
- Zählerstände über `pyscript.ltss_series` sind weiter auf 0,1 gerundet, wenn der Dienst nichts Genaueres liefert.

### Tests
- Neu `tests/card_test14.js` (71 Prüfungen: Zusagen des Kerns; ein Zähler mit Rücksprung zeigt in sechs Modulen denselben Wert) und
  `tests/card_test15.js` (Zufallstest der Zählerrechnung), dazu `tests/recorder/test_zaehler_kern.py` gegen den echten Recorder.
- Neu `tests/browser/regeln.js` mit `beispiele.json` (92 ausgefüllte Beispiele mit erfundenen Werten) und `regeln_auswerten.js`.

## [1.3.5] – 2026-12-23

Prüfung mit echten Werten: 152 Karten aus dem Betrieb nachgestellt, die angezeigten Zahlen gegen die Rohdaten gerechnet und alles
bei 366, 752 und 1384 Pixel Breite angesehen.

### Behoben
- **Kacheln: Text mit führender Ziffer** wurde zur Zahl: Aus der Version „0.1.22“ wurde „0,1“, aus einem Datum die Jahreszahl.
  Solche Werte bleiben jetzt Text, Wahr/falsch-Attribute heißen „ja/nein“ statt „true/false“ (Kacheln und Allrounder).
- **Graph: Rücksprung eines Zählers** (`total_increasing`, z. B. nach einem Zählertausch) zog als riesiger Minuswert die ganze
  Skala auf. Er ist jetzt eine Lücke mit Hinweis unter dem Graphen. Bei lauter positiven Werten beginnt die Achse nicht mehr
  unter 0.
- **Sigenergy: neue Zustände der Integration** (`on_grid`, `running`, `max_self_consumption` …) standen englisch da, und das Netz
  war orange statt grün. „Unknown Alarm“ – die Integration kann die Meldung nicht deuten – ist ein gelber Hinweis statt eines
  roten Alarms. Ruht der Akku, heißt der Strom aus dem Netz „Eigenbedarf“ statt „AC-Laden“.
- **Wechselrichter: Übersicht** zählte nach Sonnenuntergang den Eigenverbrauch als „aktiv“ (3 von 6 bei 0 W).
- **Hochrechnungen am Anfang des Abrechnungsjahrs** (Vertrag: Saldo, Abrechnungsjahre, Strom Jahr: Kennzahlen) sind als „noch
  unsicher“ gekennzeichnet, solange im Vorjahr bis zu diesem Tag unter 15 % der Menge anfielen; unter 1 % steht „–“. Gerechnet
  wird wie bisher.
- **Verbrauchs-Heatmap:** Nach einer Datenlücke enthält der nächste Monat auch den fehlenden Verbrauch. Er ist jetzt gestrichelt
  umrandet, der Tooltip nennt den fehlenden Monat, und er verzerrt die Farbskala nicht mehr.
- **Zähler: Jahreskurven:** In Schaltjahren lag der Stand zum Monatsende einen Tag zu früh.
- **Aquarium: Pumpe und Status:** „ab …“ nennt die nächste echte Änderung statt „ab 19:38 → 100 %“, wenn schon 100 % laufen. Ein
  Abschnitt „Stopp“ zeigt 0 %, und bei ausgeschaltetem Zeitplan steht die eingestellte Drehzahl da.
- **Wetter: Jetzt** zeigte in klaren Nächten „clear-night“. **Wetter: Vorhersage** zeigt bei Diensten ohne Regenwahrscheinlichkeit
  die Regenmenge; vorher fehlten die Balken trotz Regen.
- **Netzwerk: Topologie:** Paketfehler gelten erst ab 1.000 Stück oder 0,01 % der Pakete als Warnung – 2 Fehler unter Milliarden waren
  schon rot. Die übrigen stehen grau daneben.
- **Zahlen:** kein „-0“ mehr, Achsen „1k 1,5k 2k 2,5k“ statt „1k 2k 2k 3k“, bei Erzeugern ohne Tagessensor kein einzelnes „kWh“.
- **Editor:** Beim Verschieben oder Entfernen eines Moduls bleibt das geöffnete offen; vorher klappte ein anderes auf.
- **Handy und Tablet:** Lange Werte in Kacheln werden kleiner statt abgeschnitten, Namen in Kacheln, Gauges, Wechselrichter-Modulen
  und Topologie dürfen zwei Zeilen haben (vorher zweimal derselbe abgeschnittene Name). Heizkurve und Anlagen-Schema haben eine lesbare
  Schrift (vorher 5 bis 7 Pixel hoch). Klima: Haus stellt den Garten auf Tablets hochkant unter das Haus.

### Schneller
- **Zählerstände aus einer externen Datenbank** (`dienst`) werden gemeinsam genutzt: Fünf Wechselrichter-Module fragten dieselben
  Zähler einzeln ab. Beim Öffnen eines echten Boards sind es 28 statt 77 Abfragen, danach alle 5 Minuten 7. Die Werte sind
  dieselben, ein Fehler wird nicht gespeichert.

### Geprüft (23.12.2026)
- Mitgelieferte Tests (14 Dateien, 227 Prüfungen), statische Prüfung (ESLint) ohne undefinierte Namen oder doppelte Schlüssel.
- 152 Karten aus dem Betrieb bei drei Breiten: 0 Fehler, Texte alt gegen neu nur dort verschieden, wo eine Korrektur wirken soll;
  218 Kacheln mit einer unabhängigen Rechnung verglichen.
- Im echten Browser: 481 Konfigurationen mit 4 Datenlagen, 1.924 Läufe – keine eingefrorene Seite, keine Fehlermeldung, keine
  Abfrage nach dem Entfernen. Alt gegen neu bei stehender Uhr (397 Konfigurationen, 1.588 Läufe): gleich, außer wo eine
  Korrektur sichtbar wirken soll.
- Bild-Editor: 719 Konfigurationen, rund 25.000 Feldänderungen und 7.200 Knopfdrücke ohne Befund. Aufräumen (86 Module) und
  Speicher (9 geänderte Module) ohne Befund.

### Beobachtet, nicht geändert
- Zählerstände über `pyscript.ltss_series` sind auf 0,1 gerundet; kleine Tageswerte (unter etwa 1 kWh) sind entsprechend grob.

### Tests
- Neu `tests/card_test13.js` (45 Prüfungen), gegen 1.3.4: 9/45.

## [1.3.4] – 2026-12-22

Durchsicht des gesamten Codes in vier Runden, dazu ein Grenzwerttest, der jedes Feld jedes Moduls mit leeren, falschen und
unsinnigen Angaben füllt, und eine Sichtprüfung mit echten Nacht- und Winterwerten auf 340, 480 und 900 Pixel Breite.

### Behoben
- **Editor: Textfeld statt Entitäts-Auswahl.** Bei allen Solar- und Wetter-Modulen (75 Felder) und in den Listen der meisten
  Module (Wechselrichter, Speicher, Räume, Ports, Geräte, Heizer …) musste man die Entitäts-ID abtippen. Der Editor erkannte
  ein Entitätsfeld nur an seinem Vorgabewert, und der ist hier leer. Jetzt gibt es überall die Auswahl; Energielisten
  heißen „heute / 7 Tage / 14 Tage / Monat“ statt „1 bis 4“.
- **Nach einem Fehler neuer Versuch nach 1 Minute.** Schlug eine Abfrage fehl (z. B. weil Home Assistant gerade startet), blieb
  die Fehlermeldung bei 17 Modulen 5 bis 30 Minuten stehen. Umgekehrt fragten Verbrauchs-Heatmap, Kostenüberblick und die
  Finanz-Module bei dauerhaftem Fehler alle 5 bis 10 Sekunden nach, ein Graph mit gerade abgelaufenem festem Zeitraum sogar
  bei jeder Aktualisierung.
- **„Keine Daten“ ist nicht 0 und keine Störung.** „–“ statt 0 bei Sigenergy (PV gesamt, Strings, Letzte Tage), Solar:
  Tageserträge, Aquarium (Leistung, Energie), Netzwerk: Internet (Spitze). Nicht erreichbare Sensoren gelten bei Netzwerk:
  Topologie und FRITZ! Geräte nicht mehr als „down“ oder „Störung“, sondern als „keine Daten“. Wetter und Klima zeigen nach
  einer Datenlücke keine Tendenz gegen einen viel älteren Wert mehr. Umgekehrt meldete Aquarium: Status „Alles in Ordnung“,
  obwohl ein Heizer nicht erreichbar war, und Server: Backup-Laufwerke „Alle Backups aktuell“ bei leerer Laufwerksliste.
- **Zähler: neue Ablesung** erschien in Kennzahlen, Kurve und Quartalen erst nach 1 bis 1,5 Stunden, wenn es schon einen
  Statistikwert von heute gab. Jetzt sofort.
- **Zähler: Ablesung eintragen:** Die Rückfrage „kleiner als bisher – nochmal Enter“ stand nur im Tooltip, und die nächste
  Aktualisierung setzte das Feld zurück. Jetzt steht der Hinweis unter dem Feld und der Wert bleibt stehen. Auswahllisten
  und Grenzen erscheinen auch dann, wenn der Helfer beim Öffnen noch nicht verfügbar war (auch in der Eingabeliste).
- **Vertrag: Monate:** Bei einem Preiswechsel mitten im Monat galt der alte Preis bis zum Monatsende; der Monat wird jetzt am
  Wechseltag geteilt. Fehlt der alte Preis, steht „–“ statt mit 0 ct gerechnet zu werden. Das Ende des Abrechnungsjahrs lag
  in Jahren mit ungünstiger Zeitumstellung einen Tag daneben.
- **Finanzen: Journal:** Schlug das Speichern fehl, waren die Eingaben weg. Auch Suche, Filter und Aktionen an anderen Zeilen
  verwarfen ein offenes Formular.
- **Einheiten:** Solar: Tagesverlauf und die Tagesspitze rechnen Sensoren in kW um, Sigenergy: Live-Anlage den Tagesertrag in
  Wh oder MWh, Marstek die Grenzwerte in kW, das Barometer den Verlauf in hPa.
- **Zeitachsen über 24 Stunden** (Strom: Verlauf, Akku, Venus A, Ladestand, Internet): Die Uhrzeiten standen übereinander,
  ohne Datum. Ebenso die Beschriftung bei mehr als 14 Tagen, 12 Monaten oder 24 Vorhersage-Stunden.
- **Tage der Zeitumstellung:** Achse und Nachtschatten der Tagesverläufe lagen eine Stunde neben den Daten, im Herbst fehlte
  die letzte Stunde.
- **Linien ohne Farbe** (neue Kurve im Editor) waren unsichtbar, Balken schwarz. Strom: Verlauf mit einem Raster unter 5 Minuten
  zeichnete keine Linie.
- **Gauge „Balken“, „Ring“ und andere** standen still, solange die gerundete Zahl gleich blieb; bei Zeiträumen blieb der alte
  Monatsname stehen. Die Dot-Gauge behielt nach einem Einheitenwechsel die alte Einheit.
- **Solar: Sonnenbogen:** „Spitze heute“ zeigte nach Mitternacht die Spitze von gestern.
- **Wechselrichter: Ertragsvergleich:** Ohne Nennleistung standen kWh in der Spalte kWh/kWp und verdarben die Farbskala.
- **Wetter:** „Quelle met.no“ stand fest da; jetzt kommt der Name aus der Wetter-Entität. Vorhersage-Stunden ohne Temperatur
  galten als 0°. Traf nach dem Verlassen der Ansicht noch eine Vorhersage ein, blieb ein Abo dauerhaft offen.
- **Angaben im YAML:** Eine leere Liste („series:“), ein leerer Eintrag („- “), ein einzelner Eintrag ohne „-“ oder eine Zahl
  als Text ergab „Cannot read properties of null“ statt des Moduls. Zeiträume sind begrenzt (Stunden 1–744, Tage 1–92):
  „days: 1000000“ fror den Tab ein, „hours: 0“ ergab ein leeres Bild.
- **Text und Farben aus der Konfiguration als HTML** (Marstek: Speicherpark, Netzwerk: Topologie, Switch, FRITZ! Geräte,
  Sigenergy: Live-Anlage, Wechselrichter, Allrounder, Dot-Gauge) werden jetzt maskiert.
- **Marstek: B2500:** Die Knöpfe funktionieren auch mit `input_number` und `input_boolean`.
- **Allrounder im dunklen Design:** gezeichnete Teile waren schwarz auf dunkel.
- **Sigenergy: Tagesbilanz:** Bei kleinen Werten (nachts, im Winter) lagen die Beschriftungen übereinander und die unterste war
  abgeschnitten. Ein Sensor ohne Daten steht als „–“ da statt als 0,00 kWh.
- **Netzwerk: Switch:** Waren in der Liste Ports ausgelassen, stimmten alle Portnummern dahinter nicht. Die Nummer kommt jetzt aus
  dem Sensornamen (`…port_14…`) oder dem neuen Feld „Portnummer“, sonst wie bisher aus der Reihenfolge. Ausgelassene Ports bleiben
  im Bild frei.
- **Server: Backup-Laufwerke:** „SMART gesund“ blieb grün, auch wenn die Werte Wochen alt waren. Ab 7 Tagen
  (`max_alter_smart_h`) erscheint jetzt der Hinweis „SMART-Werte veraltet“.
- **Vollmond und Neumond:** Jeder dritte Termin stand einen Tag daneben (gerechnet mit dem mittleren Mondmonat). Jetzt auf wenige
  Minuten genau, auch die Mondphase im Sonnenbogen.
- **Strom: Verlauf:** Links neben der Achse stand immer eine gestrichelte Linie.
- **Schmale Karten (Handy):** Lange Hinweise wie die Liste der Paketfehler, tiefe Bäume in der Topologie, Zahlen in Gauges mit
  3 Spalten und einige Titel ragten über den Rand oder waren abgeschnitten. Die Achse der Zählerkurve schnitt Zahlen ab 10.000 ab,
  die Hochrechnung lag auf „Q4“.
- **Unsinnige Ladestände** (z. B. 65535 %) laufen nicht mehr über die Karte.

### Schneller
- Module bauen ihr Bild nur noch neu auf, wenn sich etwas geändert hat. Gemessen über 30 Minuten mit 78 Modulen bei
  gleichbleibenden Werten: rund 90 % weniger neu eingesetzte Elemente. Animationen und Tooltips springen dadurch nicht mehr.

### Geprüft (22.12.2026)
- Mitgelieferte Tests (13 Dateien, 182 Prüfungen), statische Prüfung (ESLint, 0 Fehler), Recorder-Tests gegen ein echtes
  Home Assistant 2026.2 (5/5).
- Grenzwerttest: jedes Feld jedes Moduls nacheinander leer, als falsche Form, als Unsinn und mit HTML, dazu Datenlücken, Tage
  der Zeitumstellung, Jahreswechsel und Schalttag (rund 6.000 Läufe). Übrig bleiben technische Meldungen bei Angaben, die der
  Editor nicht erzeugt.
- Im echten Browser: dieselben 724 Konfigurationen wie bei 1.3.3 mit 17 Datenlagen, 12.308 Läufe – keine eingefrorene Seite,
  kein ausgeführtes HTML, keine Abfrage nach dem Entfernen, keine technische Meldung eines Moduls.
- Zeitumstellung (29.03., 25.10.), Jahreswechsel, Schalttag, kurz nach Mitternacht, Monatsende, Browser in anderer
  Zeitzone als Home Assistant (UTC+14, UTC−8): keine datumsabhängigen Befunde.
- Bild-Editor: 719 Konfigurationen, rund 25.000 Feldänderungen und 7.200 Knopfdrücke ohne Befund. Aufräumen und Speicher:
  86 Module ohne Befund.
- Texte und Linien gegen den Kartenrand: 152 Karten aus dem Betrieb bei 340, 480 und 900 Pixel Breite mit echten und mit
  schiefen Werten (0, sehr klein, sehr groß).
- Alt gegen neu bei stehender Uhr: gleich, außer wo eine Korrektur sichtbar wirken soll.

### Beobachtet, nicht geändert
- Unter etwa 340 px Breite ragt bei rund zehn Modulen Inhalt 5 bis 60 px über den Rand.

### Tests
- Neu `tests/card_test12.js` (58 Prüfungen), gegen 1.3.3: 1/58 (die eine prüft, dass frische SMART-Werte grün bleiben).

## [1.3.3] – 2026-12-19

Prüfung 18./19.12.2026 (zwei volle Runden). Neu in dieser Prüfung: die Card läuft in einem **echten Browser** (Chromium, als
JavaScript-Modul geladen wie in Home Assistant) statt nur in der Nachbildung jsdom – erst dort gibt es Layout, eine
Seite, die wirklich einfrieren kann, und eine Speicherbereinigung, die sich messen lässt.

### Behoben
- **Ein einzelner Ausreißer im Verlauf fror den ganzen Browser-Tab ein (11 Diagramme):** Das Raster der Hochachse wurde in
  festen Schritten gezeichnet (je nach Diagramm höchstens 20 bis 2.000 je Linie). Liefert ein Gerät einmal einen
  unsinnigen Wert – etwa 4.294.967.295 W, wie ihn Modbus-Geräte als „kein Wert“ senden –, entstanden daraus Millionen
  Rasterlinien: Die Seite reagierte nicht mehr, und zwar bei jedem Öffnen,
  solange der Wert im angezeigten Zeitraum lag (gemessen: Marstek: Venus A nach über 20 Sekunden noch nicht fertig,
  jetzt 0,1 s; Netzwerk: Internet brachte den Tab durch vollen Speicher zum Absturz). Betroffen: Strom: Verlauf, Solar:
  Tagesverlauf und Tageserträge, Wechselrichter: Tagesverlauf, Sigenergy: Strings, Akku und Letzte Tage, Marstek:
  Venus A, Wetter: Innen & Außen, Netzwerk: Internet, Finanzen: Zahlungsplan. Jetzt wächst die Schrittweite mit der
  Spanne (höchstens etwa 12 Linien, nie mehr als 60); bei gewöhnlichen Werten sieht das Raster aus wie vorher.
- **Speicher: entfernte Cards blieben im Speicher (Kacheln, Tabelle, Gauges mit Zeitraum):** Zeigt eine Kachel, eine
  Tabellenspalte oder ein Gauge einen Wert über einen Zeitraum („heute“, „7 Tage“ …), meldet sich das Modul beim gemeinsamen
  Statistik-Zwischenspeicher an, damit es nach dem Laden neu zeichnet. Abgemeldet wurde es erst, wenn für denselben
  Zeitraum wieder geladen wurde. Bei jedem Verlassen der Ansicht (Dashboard gewechselt, Tab gewechselt) blieb so die ganze
  Card im Speicher – wurde die Ansicht nicht mehr geöffnet, für immer; bei einem Wandtablet, das zwischen Ansichten
  wechselt, sammelten sie sich bis zum nächsten Laden an. Gemessen: 12 von 12 entfernten Cards lebten nach 41 Minuten noch,
  jetzt 0. Das Modul trägt sich beim Entfernen der Card aus.
- **Kostenüberblick in einer schmalen Spalte abgeschnitten:** Das schmale Raster (ohne Balken) hing an der Breite des
  Browserfensters, nicht der Card. In einer schmalen Spalte auf einem breiten Bildschirm (mehrspaltiges Dashboard am PC
  oder Tablet, Card schmaler als etwa 440 px) blieb das breite Raster stehen: **Verbrauch und Kosten standen rechts
  außerhalb der Card und waren nicht zu sehen.** Jetzt richtet sich das Raster nach der Breite der Card; bei sehr
  schmalen Cards steht die Veränderung in einer zweiten Zeile. Browser ohne Container-Abfragen (Chrome vor 105, Safari
  vor 16, Firefox vor 110) verhalten sich wie bisher.
- **Kostenüberblick, Hinweis „· 3 Tage ohne Daten“:** Die letzte Spalte war fest 110 px breit; der Hinweis ragte bei jeder
  Breite rechts aus der Zeile und wurde am Rand der Card abgeschnitten. Die Spalte wächst jetzt mit ihrem Inhalt.
- **Liste als einzelner Wert im YAML:** `alarms` (Sigenergy: Live-Anlage und System & Lebenszeit), `mppt` (Marstek: Venus A)
  und `lan_total` (Netzwerk: Internet) erwarten eine Liste von Entitäten. Stand dort nur eine Entität als Text, zeigte das Modul
  „Fehler: (c.alarms || []).map is not a function“. Ein einzelner Wert gilt jetzt als Liste mit einem Eintrag.
- **Text aus der Konfiguration als HTML eingebaut (6 Stellen):** Der Name bei Netzwerk: Internet und Sigenergy: Live-Anlage,
  das Modell bei Netzwerk: Switch, die Spaltenüberschriften bei Sigenergy: Akku, Name und Untertitel der Strings in
  „Verteilung heute“ (Sigenergy: Strings) und die Speichernamen in der Summenzeile (Solar: Speicherpark) standen ungefiltert
  im HTML. Ein „&“ oder „<“ im Namen zerriss die Anzeige; HTML im Namen wurde ausgeführt. Betroffen war nur Text, den
  man selbst in die Konfiguration schreibt – Zustände und Namen aus Home Assistant waren überall gefiltert.
- **Wechselrichter: Ertragsvergleich und Übersicht, `energy` als einzelne Entität:** Erwartet wird die Liste heute/7 Tage/14
  Tage/Monat. Stand im YAML nur eine Entität, kam „Fehler: (u.energy || []).map is not a function“. Eine einzelne
  Entität gilt jetzt als „heute“.
- **Solar: Speicherpark mit falscher Listenform:** Stand bei `big` oder `small` ein Verzeichnis statt einer Liste (oder ein
  leerer Listeneintrag), warf der Verlaufsabruf bei jedem Durchgang einen Fehler, den niemand abfing (Meldung in der
  Browser-Konsole). Das Modul zeigt weiter seinen Hinweis, der Abruf überspringt solche Einträge.
- **Barometer, Skala min = max:** Bei gleicher oder verdrehter Skala (oder keiner Zahl) standen „NaN“ in den
  Zeichenbefehlen, Zeiger und Striche fehlten. Jetzt gilt dann die Standardskala 960–1060 hPa; eine versehentlich riesige
  Skala zeichnet höchstens 400 Striche.

### Geprüft (18./19.12.2026, zwei volle Runden: 1.3.2 unverändert, dann 1.3.3)
- Mitgelieferte Tests (12 Dateien, 115 Prüfungen), statische Prüfung (ESLint, 0 Fehler), Recorder-Tests gegen ein echtes
  Home Assistant 2026.2 und 2026.10 (je 5/5).
- Im echten Browser: alle 81 Themen-Module, die Basis-Module und die Dot-Gauge mit leerer, vorbelegter, voll ausgefüllter
  und unsinniger Konfiguration und mit HTML in jedem freien Text; jeweils mit normalen, fehlenden, leeren,
  nicht-numerischen, negativen, riesigen und HTML-haltigen Zuständen sowie normalen, leeren, lückenhaften und fehlerhaften
  Verlaufs- und Statistikdaten und einem einzelnen Geräte-Unsinnswert. 1.3.3: 12.308 Läufe – keine eingefrorene Seite,
  kein Absturz, kein ausgeführtes HTML, keine Abfrage nach dem Entfernen. 1.3.2: 24 eingefrorene Seiten in 8.912 Läufen,
  mit dem Unsinnswert 16 weitere Fälle, 8 Fälle mit ausgeführtem HTML aus der Konfiguration.
- Zeitumstellung (29.03., 25.10.), Jahreswechsel, Schalttag, kurz nach Mitternacht, Monatsende, Browser in anderer
  Zeitzone als Home Assistant (UTC+14, UTC−8): keine datumsabhängigen Befunde.
- Aufräumen mit gestellter Uhr: Nach dem Entfernen der Card kommt in 35 Minuten aus keinem Modul eine Abfrage, kein
  Dienstaufruf, kein neues Abo; Abos sind abgemeldet. Speicher: Nach dem Entfernen bleibt keine Card zurück (86 Module).
- Bild-Editor mit nachgebildetem `ha-form`: 719 Konfigurationen, 25.143 Feldänderungen, 7.190 Knopfdrücke – Öffnen
  ändert nichts, kein Wert geht verloren, jede Änderung trifft genau ihr Feld und lässt sich zurücknehmen.
- Alt gegen neu bei stehender Uhr (1.588 Vergleiche von Text und Diagrammen): gleich, außer wo eine Korrektur sichtbar
  wirken soll.

### Beobachtet, nicht geändert
- Unter etwa 340 px Breite ragt bei rund zehn Modulen Inhalt 5 bis 60 px über den Rand; bei den Gauges „Große Zahl“ und
  „Balken“ mit drei Spalten laufen lange Zahlen bis 400 px in die Nachbarkachel.
- Ein Verzeichnis oder ein leerer Eintrag, wo eine Liste erwartet wird, zeigt eine technische Meldung
  („… is not a function“); der Rest der Card läuft weiter.

### Tests
- `tests/card_test11.js` (21 Prüfungen), gegen 1.3.2: 1/21 (die eine prüft, dass das Raster ohne Ausreißer unverändert ist).
- `tests/card_test3.js`: Die Prüfungen 4 und 5 (Statistik-Kachel und -Gauge „heute“) schlugen zwischen 00:00 und 02:00
  fehl – ihre Testdaten lagen „vor zwei Stunden“ und damit im Vortag, die Card zeigte zu Recht „–“. Die Uhr steht dort
  jetzt auf 14:00. Kein Fehler der Card.
- Neu `tests/browser/`: die Prüfung im echten Browser samt Editor, Speicherprobe und Vergleich alt gegen neu (braucht
  Playwright mit Chromium; läuft nicht in `alle_tests.sh`).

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
