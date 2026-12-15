# Echter HA-Recorder (Nachtest Astra 14.12.2026, für 1.1.7 auf Sollwerte umgestellt)

Echtes Home Assistant (pytest-homeassistant-custom-component) mit SQLite-Recorder, die Card läuft
unverändert in jsdom und stellt ihre Abfragen über den lokalen Test-WebSocket. Keine Verbindung zu
einem laufenden HA.

    cd tests && npm ci
    cd recorder && EA_BUNDLE=../../energie-atlas.js python3 -m pytest -q --basetemp=.scratch test_recorder_window.py test_peak_window.py

1.1.7: 5/5 (HA 2026.2, Python 3.13). 1.1.6: 0/5 (720 statt 24 kWh, 43 statt 24, Spitze vor 19:30 mitgezählt).
Soll bei „letzte 24 h“ ohne 5-min-Statistik: nur die vollen Stunden 20:00–19:00 (Ränder bleiben Lücke).
