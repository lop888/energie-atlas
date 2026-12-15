"""One-sided peaks either side of the same :30 boundary. No remote HA or DB."""
from datetime import timedelta, UTC
import json
import sqlite3
from pathlib import Path

import pytest
from homeassistant.components.recorder.db_schema import StatisticsShortTerm
from homeassistant.components.recorder.models import StatisticMeanType
from homeassistant.components.recorder.statistics import _compile_hourly_statistics
from homeassistant.helpers.recorder import session_scope
from pytest_homeassistant_custom_component.components.recorder.common import async_recorder_block_till_done
from sqlalchemy.engine import make_url

from test_recorder_window import (Q, ID, T, HOUR, INPUT_SHA, BUNDLE, local, stamp, sha256, version,
                                  exchange, from_card, fixture_annotations, persistent_database, hass_config_dir)

STEP = timedelta(minutes=5)
A, B = '2026-12-13T19:30', '2026-12-14T19:30'


def finish_hours(hass, first, last):
    # Native Core 2026.10.4 rollup: use the real last 5-minute sum of each completed hour.
    with session_scope(hass=hass) as session:
        t = first
        while t + HOUR <= last:
            _compile_hourly_statistics(session, t)
            t += HOUR


@pytest.mark.parametrize('minute,expected', [(25, 0), (30, 8)], ids=['outside-left','inside-left'])
async def test_peak(recorder_mock, hass, hass_ws_client, recorder_db_url, minute, expected):
    pass
    await hass.config.async_set_time_zone('Europe/Berlin')
    url = make_url(recorder_db_url)
    db = Path(url.database).resolve()
    assert url.drivername == 'sqlite' and db.is_relative_to(Q) and db.is_file()
    left, right = local(A).astimezone(UTC), local(B).astimezone(UTC)
    peak = left.replace(minute=minute)
    first = local('2026-12-12T23:00').astimezone(UTC)  # includes baseline hour of preceding day
    meta = dict(mean_type=StatisticMeanType.NONE, has_sum=True, name=None, source='recorder',
                statistic_id=ID, unit_class='energy', unit_of_measurement='kWh')
    total, t, rows = 1000.0, first, []
    while t < right:
        if t == peak:
            total += 8.0  # ALL consumption in this single 5-min interval [t,t+5min)
        rows.append(dict(start=t, sum=total, state=total))
        t += STEP
    assert total == 1008
    recorder_mock.async_import_statistics(meta, rows, StatisticsShortTerm)
    await async_recorder_block_till_done(hass)
    await recorder_mock.async_add_executor_job(finish_hours, hass, first, right)
    # Confirm persisted row counts for this statistic, independently of the read API.
    def counts():
        with sqlite3.connect(db.as_uri()+'?mode=ro', uri=True) as con:
            return {name:con.execute(f'SELECT count(*) FROM {name} s JOIN statistics_meta m ON m.id=s.metadata_id WHERE m.statistic_id=?',(ID,)).fetchone()[0]
                    for name in ('statistics','statistics_short_term')}
    n = await hass.async_add_executor_job(counts)
    assert n == {'statistics':(right-first)//HOUR, 'statistics_short_term':len(rows)}
    ws = await hass_ws_client(hass)
    try:
        day = await from_card(ws, B, 'last:24h', 'day')
        hour = await from_card(ws, B, 'last:24h', 'hour')
        control = await exchange(ws, dict(type=T, start_time=stamp(A), end_time=stamp(B),
                                         statistic_ids=[ID], period='5minute', types=['change']))
        assert all(x['request']['start_time'] == stamp(A) and x['request']['end_time'] == stamp(B) for x in [day,hour,control])
        # Soll 1.1.7: Spitze nur, wenn sie im Fenster liegt – im Tages- wie im Stundenraster
        assert day['graph']['buckets'] == [expected, 0] and day['graph']['header_number'] == f'{expected},0'
        assert hour['graph']['header_number'] == f'{expected},0'
        fine = control['response']['result'][ID]
        assert len(fine) == 288 and fine[0]['start'] == int(left.timestamp()*1000) and fine[-1]['end'] == int(right.timestamp()*1000)
        assert sum(r['change'] for r in fine) == expected
        assert [r['start'] for r in fine if r['change']] == ([int(peak.timestamp()*1000)] if expected else [])
        summary = {'intervals':len(fine), 'change_sum_kWh':sum(r['change'] for r in fine), 'nonzero':[r for r in fine if r['change']]}
    finally:
        await ws.close()
    side = 'outside' if not expected else 'inside'
    out = dict(case=side, HA=version('homeassistant'), card_sha256=sha256(BUNDLE.read_bytes()).hexdigest(),
               timezone='Europe/Berlin', fixture='file SQLite; injected 5-minute cumulative rows, native HA hourly rollup',
               db_counts=n, single_peak=dict(start=peak.astimezone(local(A).tzinfo).isoformat(),
               end=(peak+STEP).astimezone(local(A).tzinfo).isoformat(), change_kWh=8, otherwise_kWh=0),
               expected_window_kWh=expected, five_minute_summary=summary, day=day, hour=hour, five_minute=control)
    (Q/'.scratch'/f'peak_{side}.json').write_text(json.dumps(out,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
