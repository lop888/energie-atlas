"""Acceptance probe for Energie-Atlas 1.1.6; run with run.ps1 in this directory.

All database rows are synthetic. HA's import, read, reduction, websocket server
and JSON serialization are real. Do not point the test at a running HA or DB.
"""
import asyncio
from datetime import UTC, datetime, timedelta
from hashlib import sha256
from importlib.metadata import version
import json
import os
from pathlib import Path
import platform
import sqlite3
import subprocess
from zoneinfo import ZoneInfo

import pytest
from homeassistant.components.recorder.models import StatisticMeanType
from homeassistant.components.recorder.statistics import async_import_statistics
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.components.recorder.common import async_recorder_block_till_done
from sqlalchemy.engine import make_url

Q = Path(__file__).resolve().parent
BERLIN = ZoneInfo('Europe/Berlin')
ID = 'sensor.qa_energy'
HOUR = timedelta(hours=1)
BUNDLE = Path(os.environ.get('EA_BUNDLE', Q.parent.parent / 'energie-atlas.js')).resolve()
INPUT_SHA = None  # v1.1.8: der echte Hash kommt aus der Bridge (sha256 des geladenen Bundles)
T = 'recorder/statistics_during_period'

def local(s):
    return datetime.fromisoformat(s).replace(tzinfo=BERLIN)

def stamp(s):
    return local(s).astimezone(UTC).isoformat(timespec='milliseconds').replace('+00:00', 'Z')

def fenster(req, a, b):
    """1.4.0: a request that runs to "now" ends at the next 5-minute mark, so modules asking in the same moment share it.
    The recorder returns the same rows for it; everything else is requested exactly."""
    ende = datetime.fromisoformat(req['end_time'].replace('Z', '+00:00')) - datetime.fromisoformat(stamp(b).replace('Z', '+00:00'))
    return req['start_time'] == stamp(a) and timedelta(0) <= ende <= timedelta(minutes=5)

@pytest.fixture(autouse=True)
def fixture_annotations(monkeypatch):
    # Python 3.14.2 unittest.mock.autospec evaluates annotations on the upstream
    # fixture's migration/session wrappers. Resolve their TYPE_CHECKING-only names.
    # No change to recorder statistics, SQL, websocket handling or their results.
    from homeassistant.components.recorder import Recorder, migration
    from homeassistant.helpers import recorder as recorder_helper
    from sqlalchemy.orm import Session
    monkeypatch.setattr(migration, 'Recorder', Recorder, raising=False)
    monkeypatch.setattr(recorder_helper, 'Session', Session, raising=False)

@pytest.fixture
def hass_config_dir(tmp_path):
    assert tmp_path.resolve().is_relative_to(Q)
    return str(tmp_path)

@pytest.fixture
def persistent_database():
    return True  # upstream recorder_db_url creates a unique file in pytest's basetemp

def seed(hass, first, end):
    """Import complete hour rows at +1 kWh per hour and one pre-period baseline."""
    first, end = local(first).astimezone(UTC), local(end).astimezone(UTC)
    assert first < end and not (end-first) % HOUR
    n = (end-first)//HOUR
    # sum/state are the cumulative reading at the end of each hour, not deltas.
    rows = [dict(start=first + i*HOUR, state=1001.0+i, sum=1001.0+i) for i in range(-1, n)]
    assert rows[0]['sum'] == 1000 and rows[-1]['start'] + HOUR == end
    async_import_statistics(hass, dict(mean_type=StatisticMeanType.NONE, has_sum=True,
                            name=None, source='recorder', statistic_id=ID,
                            unit_class='energy', unit_of_measurement='kWh'), rows)
    return len(rows)

def db_summary(path):
    with sqlite3.connect(path.as_uri()+'?mode=ro', uri=True) as db:
        row = db.execute('''SELECT COUNT(*), MIN(start_ts), MAX(start_ts), MIN(sum), MAX(sum)
                             FROM statistics JOIN statistics_meta ON metadata_id = statistics_meta.id
                             WHERE statistic_id = ?''', (ID,)).fetchone()
    count, first, last, lo, hi = row
    return dict(rows=count, first_start_utc=datetime.fromtimestamp(first, UTC).isoformat(),
                last_start_utc=datetime.fromtimestamp(last, UTC).isoformat(), first_sum=lo, last_sum=hi)

async def exchange(ws, msg):
    assert msg['type'] == T and msg['statistic_ids'] == [ID]  # no other command proxied
    req = dict(msg)
    await ws.send_json_auto_id(req)  # actual aiohttp WS fixture assigns a message ID
    rsp = await asyncio.wait_for(ws.receive_json(), 20)
    assert rsp['id'] == req['id'] and rsp['type'] == 'result' and rsp['success'], rsp
    return {'request': req, 'response': rsp}

async def from_card(ws, now, spec, period):
    """One real request from actual bundle -> local WS -> same waiting JS graph."""
    cfg = dict(entity=ID, now=stamp(now), graph=dict(range=spec, period=period))
    env = dict(os.environ, TZ='Europe/Berlin', NODE_DISABLE_COMPILE_CACHE='1')
    proc = await asyncio.create_subprocess_exec('node', str(Q/'card_bridge.cjs'), json.dumps(cfg),
               cwd=Q, env=env, stdin=asyncio.subprocess.PIPE, stdout=asyncio.subprocess.PIPE,
               stderr=asyncio.subprocess.PIPE)
    async def line():
        data = await asyncio.wait_for(proc.stdout.readline(), 20)
        if not data:
            raise RuntimeError('card_bridge ended: '+ (await proc.stderr.read()).decode('utf8', 'replace'))
        return json.loads(data)
    try:
        reqs = []
        while True:
            m = await line()
            if m['kind'] != 'request':
                break
            transcript = await exchange(ws, m['msg'])
            reqs.append(transcript)
            proc.stdin.write((json.dumps(transcript['response'])+'\n').encode())
            await proc.stdin.drain()
        proc.stdin.close()
        g = m
        assert g['kind'] == 'graph', g
        transcript = dict(request=reqs[0]['request'], response=reqs[0]['response'], alle=reqs, card_sha256=g['sha256'])
        assert g['sha256'] == sha256(BUNDLE.read_bytes()).hexdigest(), 'Bridge hat ein anderes Bundle geladen'
        assert await asyncio.wait_for(proc.wait(), 10) == 0, (await proc.stderr.read()).decode()
        return dict(origin='original graph callWS (JSDOM) -> local HA WS -> original graph',
                    config=cfg, **transcript, graph=g['graph'])
    finally:
        if proc.returncode is None:
            proc.kill()
            await proc.wait()

JUNE = ('2026-06-01T00:00', '2026-07-02T00:00')
DEC_LIVE = ('2026-12-13T00:00', '2026-12-14T19:00')  # only completed hours by 19:30
DEC_FULL = ('2026-12-13T00:00', '2026-12-15T00:00')  # historical replay of the same window

@pytest.mark.parametrize('case,extent', [
    ('june', JUNE), ('rolling_live', DEC_LIVE), ('rolling_archive', DEC_FULL)
], ids=['fixed-day-month-and-hour-controls','rolling-live-last-completed-hour','rolling-both-days-complete'])
async def test_recorder_window(recorder_mock, hass, hass_ws_client, recorder_db_url, case, extent):
    assert dt_util.get_default_time_zone() is not None
    await hass.config.async_set_time_zone('Europe/Berlin')
    assert dt_util.get_default_time_zone().key == 'Europe/Berlin'
    url = make_url(recorder_db_url)
    assert url.drivername == 'sqlite' and url.database not in (None, '', ':memory:')
    db = Path(url.database).resolve()
    assert db.is_relative_to(Q) and db.is_file(), db
    n = seed(hass, *extent)
    await async_recorder_block_till_done(hass)
    stored = await hass.async_add_executor_job(db_summary, db)
    assert stored['rows'] == n
    ws = await hass_ws_client(hass)  # upstream fixture uses localhost aiohttp TestServer
    events = {}
    async def graph(key, now, spec, per, a, b, expected_rows, bins, truth):
        entry = await from_card(ws, now, spec, per)
        assert fenster(entry['request'], a, b), entry['request']
        assert entry['graph']['buckets'] == bins, entry['graph']
        assert float(entry['graph']['header_number'].replace('.', '').replace(',', '.')) == sum(x for x in bins if x is not None)
        entry['expected_exact_kWh_at_uniform_1_kW'] = truth
        events[key] = entry
    async def query(key, per, a, b, expected_rows, truth):
        entry = await exchange(ws, dict(type=T, statistic_ids=[ID], types=['change'], period=per,
                                       start_time=stamp(a), end_time=stamp(b)))
        assert [r['change'] for r in entry['response']['result'].get(ID, [])] == expected_rows, entry
        if per == 'hour':
            # Independent expectation: select by ROW START, not elapsed overlap.
            first = local(a).astimezone(UTC).replace(minute=0, second=0, microsecond=0)
            if first < local(a).astimezone(UTC):
                first += HOUR
            stop = min(local(b).astimezone(UTC), local(extent[1]).astimezone(UTC))
            bounds = []
            while first < stop:
                bounds.append((int(first.timestamp()*1000), int((first+HOUR).timestamp()*1000)))
                first += HOUR
            assert [(r['start'], r['end']) for r in entry['response']['result'].get(ID, [])] == bounds
            if not expected_rows:
                assert entry['response']['result'] == {}
        entry.update(origin='backend control (direct local WS, no graph)', expected_exact_kWh_at_uniform_1_kW=truth)
        events[key] = entry
    try:
        if case == 'june':
            day, next_day, now = '2026-06-15T00:00', '2026-06-16T00:00', '2026-07-10T12:00'
            await graph('day_in_month', now, 'd:2026-06-15', 'month', day, next_day, None, [24], 24)
            await graph('aligned_day_in_day', now, 'd:2026-06-15', 'day', day, next_day, [24,24], [24], 24)
            await query('aligned_day_in_hour', 'hour', day, next_day, [1]*24, 24)
            await query('month_end_on_boundary', 'month', '2026-06-30T00:00', '2026-07-01T00:00', [720,24], 24)
            await query('hour_both_bounds_partial', 'hour', '2026-06-15T10:30', '2026-06-15T12:15', [1,1], 1.75)
            await query('hour_no_row_start_inside', 'hour', '2026-06-15T10:15', '2026-06-15T10:45', [], .5)
        else:
            now, a = '2026-12-14T19:30', '2026-12-13T19:30'
            full = case == 'rolling_archive'
            # Labels a,b cover 24 hours; full replay intentionally has rows later than the simulated card clock.
            # Soll 1.1.7: nur volle Stunden 20:00-19:00 (Raender ohne 5-min-Statistik bleiben Luecke) -> [4, 19]
            await graph('last_24h_in_day', now, 'last:24h', 'day', a, now, None, [4, 19], 24)
            await query('same_window_hour', 'hour', a, now, [1]*(24 if full else 23), 24)
    finally:
        await ws.close()
    env = {n:version(n) for n in ('homeassistant','pytest-homeassistant-custom-component','pytest','SQLAlchemy')}
    env.update(python=platform.python_version(), sqlite=sqlite3.sqlite_version, timezone=BERLIN.key,
               node=subprocess.check_output(['node','--version'], text=True).strip(), card_sha256=sha256(BUNDLE.read_bytes()).hexdigest())
    output = dict(case=case, environment=env, fixture_db_relative_to_qarecorder=db.relative_to(Q).as_posix(),
                  fixture='recorder_mock with persistent_database=True; known energy 1 kWh/h; baseline 1000 kWh',
                  import_interval_local=list(extent), stored=stored, exchanges=events)
    (Q/'.scratch'/(case+'.json')).write_text(json.dumps(output, ensure_ascii=False, indent=2)+'\n', encoding='utf8')
