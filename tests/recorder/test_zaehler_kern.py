"""1.4.0: Zählerrechnung des Kerns gegen einen echten Home-Assistant-Recorder.

Erfundene Zähler (Stundenwerte mit Datenlücken und Rücksprüngen, über beide Zeitumstellungen) werden in den Recorder importiert.
Die Card fragt ihn über den WebSocket ab; verglichen wird mit einer unabhängigen Rechnung aus den Stundenwerten.
"""
import asyncio
from datetime import UTC, datetime, timedelta
import json
import os
from random import Random

import pytest
from homeassistant.components.recorder.models import StatisticMeanType
from homeassistant.components.recorder.statistics import async_import_statistics
from pytest_homeassistant_custom_component.components.recorder.common import async_recorder_block_till_done

from test_recorder_window import BERLIN, HOUR, Q, T, fixture_annotations, hass_config_dir, local, persistent_database, stamp

NOW, MONATE = '2026-12-23T19:00', 15
ZAEHLER = int(os.environ.get('ZAEHLER', 5))   # 12 dauern rund 100 s

def erfinde(rnd, von, bis):
    """[(Beginn UTC, Verbrauch, Rücksprung, fehlt?)] je Stunde"""
    n, rate = (bis - von) // HOUR, rnd.choice([0.05, 0.4, 3])
    luecken = [(a, a + rnd.choice([rnd.randint(2, 20), rnd.randint(24, 24 * 12), rnd.randint(24 * 20, 24 * 45)])) for a in (rnd.randint(200, n - 200) for _ in range(rnd.randint(0, 4)))]
    sprung = {rnd.randint(500, n - 100): rate * 24 * rnd.randint(60, 4000) for _ in range(rnd.randint(0, 2))}
    return [(von + i * HOUR, rate * (0 if rnd.random() < 0.2 else 0.5 + rnd.random()), sprung.get(i, 0), any(a <= i < b for a, b in luecken) and i < n - 2) for i in range(n)]

def gruppen(stunden, schluessel):
    """Verbrauch je Tag bzw. Stunde mit Daten; was in einer Lücke anfiel, zählt zur ersten Zeile danach, ein Rücksprung fällt heraus"""
    g, v, sp = {}, 0.0, 0.0
    for t, verbrauch, sprung, fehlt in stunden:
        v += verbrauch; sp += sprung
        if fehlt:
            continue
        a = g.setdefault(schluessel(t), [0.0, 0.0]); a[0] += v; a[1] += sp; v = sp = 0.0
    return {k: x[0] for k, x in g.items() if not x[1]}

@pytest.mark.parametrize('startwert', [1, 2])
async def test_zaehler_kern(recorder_mock, hass, hass_ws_client, startwert):
    await hass.config.async_set_time_zone('Europe/Berlin')
    rnd, bis = Random(startwert), local(NOW).astimezone(UTC)
    von = datetime(2026 - (MONATE + 0) // 12, (12 - MONATE % 12), 1, tzinfo=BERLIN).astimezone(UTC)
    alle, aufrufe, soll = {}, [], []
    for i in range(ZAEHLER):
        sid = f'sensor.qa_zaehler_{i}'; stunden = alle[sid] = erfinde(rnd, von, bis); s, zeilen = 0.0 if i % 2 else 500 * rnd.random(), []
        for t, v, sp, fehlt in stunden:
            s += v - sp
            if not fehlt:
                zeilen.append(dict(start=t, state=s, sum=s))
        async_import_statistics(hass, dict(mean_type=StatisticMeanType.NONE, has_sum=True, name=None, source='recorder', statistic_id=sid, unit_class='energy', unit_of_measurement='kWh'), zeilen)
        tage = gruppen(stunden, lambda t: t.astimezone(BERLIN).date()); std = gruppen(stunden, lambda t: t)
        aufrufe.append(['monatswerte', sid, von.astimezone(BERLIN).year, von.astimezone(BERLIN).month - 1]); je = {}
        for d, v in tage.items():
            je[f'{d.year}-{d.month - 1}'] = je.get(f'{d.year}-{d.month - 1}', 0.0) + v
        soll.append((sid, 'Monate', je, f'{von.astimezone(BERLIN).year}-{von.astimezone(BERLIN).month - 1}'))
        for _ in range(6):   # ganze Tage
            b = (local(NOW) - timedelta(days=rnd.randint(0, 60))).replace(hour=0); a = (b.replace(tzinfo=None) - timedelta(days=rnd.randint(4, 300))).replace(tzinfo=BERLIN)
            aufrufe.append(['verbrauch', sid, int(a.timestamp() * 1000), int(b.timestamp() * 1000)]); w = [v for d, v in tage.items() if a.date() <= d < b.date()]; soll.append((sid, f'{a} – {b}', sum(w) if w else None, None))
        for _ in range(6):   # bis 3 Tage, volle Stunden
            b = bis - rnd.randint(0, 24 * 300) * HOUR; a = b - rnd.randint(2, 72) * HOUR
            aufrufe.append(['verbrauch', sid, int(a.timestamp() * 1000), int(b.timestamp() * 1000)]); w = [v for t, v in std.items() if a <= t and t + HOUR <= b]; soll.append((sid, f'{a} – {b} (Stunden)', sum(w) if w else None, None))
    await async_recorder_block_till_done(hass)
    ws = await hass_ws_client(hass)
    proc = await asyncio.create_subprocess_exec('node', str(Q / 'kern_bridge.cjs'), json.dumps(dict(now=stamp(NOW), aufrufe=aufrufe)), cwd=Q, env=dict(os.environ, TZ='Europe/Berlin'),
                                                stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE, limit=2**26)
    abfragen = 0
    while True:
        zeile = await asyncio.wait_for(proc.stdout.readline(), 60)
        assert zeile, (await proc.stderr.read()).decode()
        m = json.loads(zeile)
        if m['kind'] != 'request':
            break
        assert m['msg']['type'] == T; abfragen += 1
        await ws.send_json_auto_id(dict(m['msg'])); rsp = await asyncio.wait_for(ws.receive_json(), 60)
        assert rsp['success'], rsp
        proc.stdin.write((json.dumps(rsp) + '\n').encode()); await proc.stdin.drain()
    proc.stdin.close(); await asyncio.wait_for(proc.wait(), 20)
    falsch, n = [], 0
    for (sid, was, erwartet, erster), ist in zip(soll, m['aus']):
        if was == 'Monate':
            for k, v in erwartet.items():
                if k == erster:      # der erste Monat enthält den Anfangsstand
                    continue
                n += 1; x = (ist.get(k) or {}).get('v')
                if x is None or abs(x - v) > 1e-6 * max(1, v) + 1e-6:
                    falsch.append((sid, k, v, ist.get(k)))
        else:
            n += 1; x = ist.get('v')
            if (x is None) != (erwartet is None) or (x is not None and abs(x - erwartet) > 1e-6 * max(1, erwartet) + 1e-6):
                falsch.append((sid, was, erwartet, ist))
    print(f'{ZAEHLER} Zähler, {n} Vergleiche, {abfragen} Abfragen')
    assert not falsch, falsch[:5]
