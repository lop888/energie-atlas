# Echter HA-Recorder (Nachtest Astra 14.12.2026, für 1.1.7 auf Sollwerte umgestellt)

Echtes Home Assistant (pytest-homeassistant-custom-component) mit SQLite-Recorder, die Card läuft
unverändert in jsdom und stellt ihre Abfragen über den lokalen Test-WebSocket. Keine Verbindung zu
einem laufenden HA.

    cd tests && npm ci
    cd recorder && EA_BUNDLE=../../energie-atlas.js python3 -m pytest -q --basetemp=.scratch test_recorder_window.py test_peak_window.py test_zaehler_kern.py test_mittel.py

1.1.7: 5/5 (HA 2026.2, Python 3.13). 1.1.6: 0/5 (720 statt 24 kWh, 43 statt 24, Spitze vor 19:30 mitgezählt).
Soll bei „letzte 24 h“ ohne 5-min-Statistik: nur die vollen Stunden 20:00–19:00 (Ränder bleiben Lücke).

`test_zaehler_kern.py` (1.4.0) importiert erfundene Zähler mit Datenlücken, Rücksprüngen und beiden Zeitumstellungen in den Recorder und
vergleicht `monatswerte` und `verbrauch` des Kerns mit einer unabhängigen Rechnung aus den Stundenwerten (`ZAEHLER=12` für mehr).

1.4.0 (23.12.2026, HA 2026.2.3, Python 3.13): 5/5, dazu 24 Zähler mit 648 Vergleichen ohne Abweichung.

`test_mittel.py` (1.4.2) importiert erfundene Leistungswerte mit Lücken von Stunden bis Wochen, Beginn mitten im Monat, Schaltjahr und beiden
Zeitumstellungen und vergleicht den angezeigten Ø von Graph (Stunden-, Tages-, Monatsraster) und Gauge mit dem Mittel aller Stunden, zu denen es
Daten gibt. Grund: Eine Tages- oder Monatszeile des Recorders sagt nicht, wie viele Stunden ihr fehlen – ein Sensor ab dem 15. Februar liefert einen
ganzen Februar. Nur nach Zeilenlänge gewichtet zeigte das Monatsraster 101,51 W statt 53,52 W.

1.4.2 (28.12.2026, HA 2026.2.3, Python 3.13): 10/10, darin 108 angezeigte Mittelwerte ohne Abweichung. 1.4.1: `test_mittel.py` 0/3. 1.5.0: 10/10.
