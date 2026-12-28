"""1.4.2: Der Ø über einen Zeitraum gegen einen echten Home-Assistant-Recorder.

Erfundene Leistungswerte (Stunden, mit Datenlücken von Stunden bis Wochen, Beginn mitten im Monat, Schaltjahr, beide Zeitumstellungen)
werden in den Recorder importiert. Verglichen wird, was Graph und Gauge anzeigen, mit dem Mittel aller Stunden, zu denen es Daten gibt.
Tages- und Monatszeilen des Recorders verschweigen fehlende Stunden: Nur nach Zeilenlänge gewichtet stimmt der Wert dort nicht.
"""
import asyncio
from datetime import UTC, datetime
import json
import os
from random import Random

import pytest
from homeassistant.components.recorder.models import StatisticMeanType
from homeassistant.components.recorder.statistics import async_import_statistics
from homeassistant.setup import async_setup_component
from pytest_homeassistant_custom_component.components.recorder.common import async_recorder_block_till_done

from test_recorder_window import BERLIN, HOUR, Q, T, fixture_annotations, hass_config_dir, local, persistent_database, stamp

NOW, SID = '2026-12-27T12:00', 'sensor.qa_leistung'
EINZEL = 'recorder/statistic_during_period'
FAELLE = [('y:2024', '2024-01-01', '2025-01-01'), ('y:2025', '2025-01-01', '2026-01-01'), ('lastyear', '2025-01-01', '2026-01-01'), ('m:2024-02', '2024-02-01', '2024-03-01'),
          ('m:2025-03', '2025-03-01', '2025-04-01'), ('m:2025-10', '2025-10-01', '2025-11-01'), ('lastmonth', '2026-11-01', '2026-12-01'), ('d:2025-03-30', '2025-03-30', '2025-03-31')]
LAUFEND = [('year', '2026-01-01'), ('month', '2026-12-01'), ('last:30d', '2026-11-27T12:00'), ('last:12mo', '2025-12-27T12:00')]   # bis jetzt: nur im Gauge, der Graph zeigt den Live-Wert

def erfinde(rnd, von, bis):
    """{Stundenbeginn UTC: Watt}; Tagesgang, Jahresgang, Lücken"""
    n = (bis - von) // HOUR
    luecken = [(a, a + rnd.choice([rnd.randint(1, 20), rnd.randint(20, 90), rnd.randint(24 * 5, 24 * 25)])) for a in (rnd.randint(0, n) for _ in range(60))]
    aus = {}
    for i in range(n):
        if any(a <= i < b for a, b in luecken):
            continue
        o = (von + i * HOUR).astimezone(BERLIN)
        aus[von + i * HOUR] = round(max(0, 13 - abs(o.hour - 13)) * (90 - 12 * abs(o.month - 6.5)) * (0.4 + rnd.random()), 3)
    return aus

@pytest.mark.parametrize('startwert', [1, 2, 3])
async def test_mittel(recorder_mock, hass, hass_ws_client, startwert):
    await hass.config.async_set_time_zone('Europe/Berlin')
    assert await async_setup_component(hass, 'history', {})   # ohne Statistik fragt der Graph den Verlauf
    rnd = Random(startwert)
    beginn = local(['2024-02-17T09:00', '2024-01-01T00:00', '2024-06-20T15:00'][startwert - 1]).astimezone(UTC)
    werte = erfinde(rnd, beginn, local(NOW).astimezone(UTC))
    async_import_statistics(hass, dict(mean_type=StatisticMeanType.ARITHMETIC, has_sum=False, name=None, source='recorder', statistic_id=SID, unit_class='power', unit_of_measurement='W'),
                            [dict(start=t, mean=v, min=v, max=v) for t, v in werte.items()])
    await async_recorder_block_till_done(hass)
    faelle, soll = [], []
    for spec, a, b in FAELLE:
        von, bis = datetime.fromisoformat(a).replace(tzinfo=BERLIN), datetime.fromisoformat(b).replace(tzinfo=BERLIN)
        w = [v for t, v in werte.items() if von <= t < bis]
        for f in [['graph', spec, p] for p in ('hour', 'day', 'month')] + [['gauge', spec]]:
            faelle.append(f); soll.append(sum(w) / len(w) if w else None)
    for spec, a in LAUFEND:
        w = [v for t, v in werte.items() if datetime.fromisoformat(a).replace(tzinfo=BERLIN) <= t < local(NOW)]
        faelle.append(['gauge', spec]); soll.append(sum(w) / len(w) if w else None)
    ws = await hass_ws_client(hass)
    proc = await asyncio.create_subprocess_exec('node', str(Q / 'mittel_bridge.cjs'), json.dumps(dict(now=stamp(NOW), id=SID, faelle=faelle)), cwd=Q, env=dict(os.environ, TZ='Europe/Berlin'),
                                                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, limit=2**26)
    zahl = {}
    while True:
        zeile = await asyncio.wait_for(proc.stdout.readline(), 60)
        assert zeile, (await proc.stderr.read()).decode()
        m = json.loads(zeile)
        if m['kind'] != 'request':
            break
        t = m['msg']['type']; zahl[t] = zahl.get(t, 0) + 1
        assert t in (T, EINZEL, 'history/history_during_period'), t
        await ws.send_json_auto_id(dict(m['msg'])); rsp = await asyncio.wait_for(ws.receive_json(), 60)
        assert rsp['success'], rsp
        proc.stdin.write((json.dumps(rsp) + '\n').encode()); await proc.stdin.drain()
    proc.stdin.close(); await asyncio.wait_for(proc.wait(), 20)
    falsch = []
    for f, s, ist in zip(faelle, soll, m['aus']):
        t = ist.replace('Ø', '').replace('W', '').strip()
        x = None if t in ('–', '') else float(t.replace('.', '').replace(',', '.'))
        if (x is None) != (s is None) or (x is not None and abs(x - s) > 1e-4) or (f[0] == 'graph' and s is not None and 'Ø' not in ist):
            falsch.append((f, 'soll', s, 'zeigt', ist))
    print(f'{len(faelle)} Anzeigen, {len(werte)} Stunden, Abfragen {zahl}')
    assert not falsch, falsch
