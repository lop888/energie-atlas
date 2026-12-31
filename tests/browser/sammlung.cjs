// Neue Testfälle aus der Testideen-Sammlung (28.12.2026), im echten Browser. Keine Verbindung zu HA.
//   node tests/browser/sammlung.cjs [Projektstamm]     (Playwright mit Chromium; EA_CHROME=1 = installiertes Chrome)
// Exitcode 1, sobald eine fehlschlägt. An 1.5.1 scheitern die mit „F“ gekennzeichneten.
const { chromium } = require('playwright');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict'), cp = require('node:child_process');
const root = path.resolve(process.argv[2] || '.');
const bundle = fs.readFileSync(path.join(root, 'energie-atlas.js')), bsp = require(path.join(root, 'tests/browser/beispiele.json'));
(async () => {
  const br = await chromium.launch(process.env.EA_CHROME ? { channel: 'chrome' } : {}); let gut = 0, schlecht = 0, offen = 0;
  const pruefe = async (id, fn, opt = {}) => {
    const p = await br.newPage({ viewport: { width: opt.w || 480, height: 900 }, timezoneId: 'Europe/Berlin', locale: 'de-DE', reducedMotion: opt.ruhig ? 'reduce' : 'no-preference' });
    const wurf = []; p.on('pageerror', (e) => wurf.push(e.message));
    try {
      await p.route('**/*', (r) => r.request().url().endsWith('/ea.js') ? r.fulfill({ body: bundle, contentType: 'text/javascript' })
        : r.fulfill({ body: '<!doctype html><html lang="de"><head><style>html,body{margin:0;font-family:Arial,sans-serif}</style></head><body><main></main><script type="module" src="/ea.js"></script></body></html>', contentType: 'text/html' }));
      for (const n of ['seite', 'regeln_seite']) await p.addInitScript({ path: path.join(root, 'tests/browser/' + n + '.js') });
      if (opt.uhr) await p.clock.install({ time: new Date(opt.uhr) });
      await p.goto('http://atlas.test/'); await p.waitForFunction(() => window.energieAtlas && Object.keys(window.energieAtlas.modules).length > 60);
      await p.evaluate((b) => {
        window.B = b; window.__zust = b.zustaende; window.__ws2 = []; window.h = __lage('normal');
        window.neu = (ms, hh) => { const e = document.createElement('energie-atlas'); e.setConfig({ modules: ms.map((m) => typeof m === 'string' ? B.module[m] : m) }); e.hass = hh || h; document.querySelector('main').appendChild(e); return e; };
        window.leer = () => document.querySelector('main').replaceChildren(); window.warte = (ms) => new Promise((r) => setTimeout(r, ms));
        window.txt = (n) => __lies(n).t.map((x) => x[0]).join(' ');
        window.z = (id, s, u, mehr) => { h.states[id] = { entity_id: id, state: String(s), attributes: { unit_of_measurement: u, ...mehr }, last_changed: new Date().toISOString(), last_updated: new Date().toISOString() }; };
        window.fokus = () => { let a = document.activeElement; while (a && a.shadowRoot && a.shadowRoot.activeElement) a = a.shadowRoot.activeElement; return a; };
        /* Stundenmittel der letzten n Stunden je Sensor */
        window.stunden = (R) => { const H = 36e5, n = Object.values(R)[0].length, t0 = Math.floor(Date.now() / H) * H - n * H;
          h.callWS = async (m) => { const r = {}; for (const id of m.statistic_ids || []) r[id] = (R[id] || []).map((v, i) => v == null ? null : { start: t0 + i * H, end: t0 + (i + 1) * H, mean: v, min: v, max: v })
            .filter((q) => q && q.start >= Date.parse(m.start_time) && q.end <= Date.parse(m.end_time)); return r; }; };
      }, bsp);
      await fn(p); assert.deepEqual(wurf, [], 'Fehler in der Seite'); gut++; console.log('OK  ', id);
    } catch (err) { schlecht++; console.error('FEHL', id, '–', String(err.message).slice(0, 700)); } finally { await p.close(); }
  };
  const KW = ['kWh', { state_class: 'total_increasing' }];

  await pruefe('F Ertragsvergleich: Summe je kWp nur aus Anlagen mit Nennleistung', async (p) => {
    const t = await p.evaluate(async () => { z('sensor.a1', 10, 'kWh'); z('sensor.a2', 20, 'kWh'); z('sensor.a3', 30, 'kWh');
      const e = neu([{ type: 'wr-compare', mode: 'spec', inverters: [{ name: 'A', kwp: 5, energy: ['sensor.a1'] }, { name: 'B', kwp: 10, energy: ['sensor.a2'] }, { name: 'C', energy: ['sensor.a3'] }] }]); await warte(250); return txt(e); });
    assert.match(t, /Summe 60,0 2,00\/kWp/); });
  await pruefe('F Übersicht: Auslastung ohne die Anlage ohne Nennleistung; eigene Gesamtleistung bleibt offen', async (p) => {
    const [a, b, c] = await p.evaluate(async () => { z('sensor.p1', 3000, 'W'); z('sensor.p3', 9000, 'W'); z('sensor.pg', 12000, 'W'); const I = [{ name: 'A', kwp: 5, power: 'sensor.p1' }, { name: 'C', power: 'sensor.p3' }];
      const e = [{ inverters: I }, { inverters: I, total_power: 'sensor.pg' }, { inverters: [I[0], { ...I[1], kwp: 15 }] }].map((x) => neu([{ type: 'wr-overview', ...x }])); await warte(250); return e.map(txt); });
    assert.match(a, /60 % von 5,0 kW Nennleistung \(1 ohne Angabe\)/); assert.match(b, /– % von 5,0 kW/); assert.match(c, /60 % von 20,0 kW Nennleistung ·/); });
  await pruefe('Speicherpark: 2 von 4 und 9 von 10 kWh sind 79 %', async (p) => {
    assert.match(await p.evaluate(async () => { z('sensor.b1', 2, 'kWh'); z('sensor.b2', 9, 'kWh'); const e = neu([{ type: 'mst-fleet', units: [{ name: 'A', capacity_kwh: 4, energy: 'sensor.b1' }, { name: 'B', capacity_kwh: 10, energy: 'sensor.b2' }] }]); await warte(200); return txt(e); }), /79 % Gesamt-SoC/); });
  await pruefe('F Tagesbilanz: Aus der Sonne nie mehr, als sie geliefert hat; bei stimmigen Zählern geht alles auf', async (p) => {
    const F = await p.evaluate(async () => { const o = []; for (const w of [[2, 1, 3, 10, 0, 0], [10, 2, 1, 6, 4, 3]]) { leer(); w.forEach((x, i) => z('sensor.f' + i, x, 'kWh')); const e = neu([{ type: 'sig-flow', pv: 'sensor.f0', discharge: 'sensor.f1', import: 'sensor.f2', load: 'sensor.f3', charge: 'sensor.f4', export: 'sensor.f5' }]); await warte(200);
      o.push({ w, t: txt(e), l: __suche(e, 'title').map((x) => /^(.+) → (.+): ([\d,]+) kWh/.exec(x.textContent)).map((m) => [m[1], m[2], parseFloat(m[3].replace(',', '.'))]) }); } return o; });
    const aus = (f, n) => f.l.filter((x) => x[0] === n).reduce((a, x) => a + x[2], 0), ein = (f, n) => f.l.filter((x) => x[1] === n).reduce((a, x) => a + x[2], 0);
    for (const f of F) ['Solar', 'Akku entladen', 'Netzbezug'].forEach((n, i) => assert.ok(aus(f, n) <= f.w[i] + 1e-6, `${n}: ${aus(f, n)} von ${f.w[i]}`));
    ['Solar', 'Akku entladen', 'Netzbezug'].forEach((n, i) => assert.equal(aus(F[1], n), F[1].w[i])); ['Verbrauch', 'Akku laden', 'Einspeisung'].forEach((n, i) => assert.equal(ein(F[1], n), F[1].w[3 + i]));
    assert.match(F[0].t, /4,00 kWh Verbrauch ohne bekannte Quelle/); assert.doesNotMatch(F[1].t, /ohne bekannte Quelle/); });
  for (const art of ['stack_bar', 'stack_area']) await pruefe(`F Gestapelt mit Minuswerten (${art}): nichts verdeckt sich, Minus liegt unter null`, async (p) => {
    const r = await p.evaluate(async (art) => { stunden({ 'sensor.x': [4, 4, 4, 4, 4], 'sensor.y': [-3, -3, 2, null, 2], 'sensor.w': [-1, 1, -1, -1, 1] }); for (const i of 'xyw') z('sensor.' + i, 1, 'kW', { state_class: 'measurement' });
      const e = neu([{ type: 'graph', name: 'x', hours: 6, period: 'hour', height: 100, style: art, show_scale: true, series: [{ entity: 'sensor.x', color: '#ff0000' }, { entity: 'sensor.y', color: '#0000ff' }, { entity: 'sensor.w', color: '#00ff00' }] }]); await warte(400);
      return { sk: __suche(e, '.sc').map((x) => parseFloat(x.textContent.replace(',', '.'))), k: __suche(e, 'svg.gs rect').map((q) => ['fill', 'x', 'y', 'height'].map((a) => q.getAttribute(a))), w: __suche(e, 'svg.gs path[stroke=none]').length }; }, art);
    assert.ok(r.sk[0] >= 7 && r.sk[1] <= -4, `Skala ${r.sk}`);
    if (art === 'stack_bar') { const je = {}; for (const [f, x, y, hh] of r.k) (je[x] = je[x] || []).push([+y, +y + +hh, f]);
      for (const L of Object.values(je)) { L.sort((a, b) => a[0] - b[0]); for (let i = 1; i < L.length; i++) assert.ok(L[i][0] >= L[i - 1][1] - 0.25, `Balken liegen aufeinander: ${JSON.stringify(L)}`); } assert.equal(r.k.length, 14); } });
  await pruefe('Zwei Achsen: jede Reihe nach ihrer Skala', async (p) => {
    const r = await p.evaluate(async () => { stunden({ 'sensor.x': [1000, 2000, 3000, 4000, 5000], 'sensor.y': [-1, -2, -3, -4, -5] }); z('sensor.x', 5000, 'W', { state_class: 'measurement' }); z('sensor.y', -5, '°C', { state_class: 'measurement' });
      const e = neu([{ type: 'graph', name: 'x', hours: 6, period: 'hour', height: 100, style: 'bar', series: [{ entity: 'sensor.x', color: '#f00' }, { entity: 'sensor.y', axis: 'right', color: '#00f' }] }]); await warte(400);
      return { sk: __suche(e, '.sc').map((x) => parseFloat(x.textContent.replace('.', '').replace(',', '.'))), k: __suche(e, 'svg.gs rect').map((q) => [q.getAttribute('fill'), +q.getAttribute('height')]) }; });
    const [lo, lu, ro, ru] = r.sk; for (const [f, soll, sp] of [['#f00', [1000, 2000, 3000, 4000, 5000], lo - lu], ['#00f', [1, 2, 3, 4, 5], ro - ru]]) r.k.filter((x) => x[0] === f).forEach((x, i) => assert.ok(Math.abs(x[1] - soll[i] / sp * 100) < 1.5, `${f} ${x[1]} statt ${soll[i] / sp * 100}`)); });
  await pruefe('F Alte Vorhersage: Vergangenes fällt weg, ganz alte wird als veraltet gemeldet', async (p) => {
    const o = await p.evaluate(async () => { const o = {}; z('weather.x', 'sunny', '', { friendly_name: 'Wetter' }); for (const [n, alt, schritt] of [['frisch', 0, 1], ['26', 26, 1], ['48', 48, 1], ['6h', 5, 6]]) { leer(); const ab = Date.now() - alt * 36e5 - 6e5;
      h.connection = { ...h.connection, subscribeMessage: (cb, m) => { const tag = m.forecast_type === 'daily'; setTimeout(() => cb({ forecast: Array.from({ length: tag ? 3 : 30 }, (_, i) => ({ datetime: new Date(ab + i * (tag ? 864e5 : schritt * 36e5)).toISOString(), temperature: 100 + i, templow: 1, condition: 'sunny' })) }), 5); return Promise.resolve(() => {}); } };
      const e = neu([{ type: 'wx-forecast', weather: 'weather.x', hours: 24, days: 3, sun: 'sun.sun' }]); await warte(200); o[n] = txt(e); } return o; });
    assert.match(o.frisch, /100° .*Heute .*Morgen/); assert.match(o['26'], /126°/); assert.doesNotMatch(o['26'], /10[0-9]° \d\dh/); assert.match(o['48'], /Vorhersage veraltet: Der letzte Eintrag ist vom/); assert.match(o['6h'], /100° \d\dh/); }, { uhr: '2026-12-28T11:20:00Z' });
  await pruefe('Windrose: 359° und 1° sind Nord', async (p) => {
    const r = await p.evaluate(async () => { const H = 36e5, j = Date.now(); z('sensor.s', 10, 'km/h', { state_class: 'measurement' }); z('sensor.d', 1, '°'); h.callWS = async (m) => /history/.test(m.type) ? { 'sensor.d': Array.from({ length: 48 }, (_, i) => ({ s: i % 2 ? '359' : '1', lu: (j - 24 * H + i * H / 2) / 1000 })) }
      : { 'sensor.s': Array.from({ length: 280 }, (_, i) => ({ start: j - 24 * H + i * 3e5, end: j - 24 * H + (i + 1) * 3e5, mean: 10 })) }; const e = neu([{ type: 'wx-wind', speed: 'sensor.s', dir: 'sensor.d' }]); await warte(300); return e._mods[0].m._rose; });
    assert.ok(r[0] > 0 && r.slice(1).every((x) => !x)); });
  await pruefe('F Attribut ohne Verlauf: steht so da und nicht als „unverändert“', async (p) => {
    const o = await p.evaluate(async () => { const j = Date.now() / 1000, o = {}; h.states['sensor.a'] = { state: '1', attributes: { wert: 7 } };
      for (const [n, L] of [['nie', [{ s: '1', lu: j - 86400, a: {} }]], ['leer', []], ['gleich', [{ s: '1', lu: j - 86400, a: { wert: 7 } }, { s: '2', lu: j - 60, a: { wert: 7 } }]], ['neu', [{ s: '1', lu: j - 86400 * 2, a: {} }, { s: '1', lu: j - 86400, a: { wert: 5 } }, { s: '1', lu: j - 60, a: { wert: 7 } }]]]) { leer(); h.callWS = async () => ({ 'sensor.a': L });
        const e = neu([{ type: 'tiles', tiles: [{ name: 'x', entity: 'sensor.a', format: 'attr', attribute: 'wert' }] }]); await warte(80); __suche(e, '.tile')[0].click(); await warte(120); o[n] = __suche(e, '.apg').map((x) => x.textContent).join(); } return o; });
    assert.match(o.nie, /Kein Verlauf/); assert.match(o.leer, /Kein Verlauf/); assert.match(o.gleich, /unverändert/); assert.match(o.neu, /min 5.*max 7/); });
  await pruefe('F Bewegung reduzieren: Nichts läuft mehr, die Werte schon', async (p) => {
    const r = await p.evaluate(async () => { const o = {}; for (const k of Object.keys(B.module)) { leer(); const e = neu([k]); await warte(150); const x = e._mods[0]; if (!x) continue; const L = new Set();
      const lauf = (n) => { for (const c of n.querySelectorAll('*')) { for (const a of c.getAnimations({ subtree: true })) if (a.playState === 'running') L.add(a.animationName || 'Übergang'); if (c.shadowRoot) lauf(c.shadowRoot); } }; lauf(e.shadowRoot); if (x.m._raf) L.add('Schleife'); if (__suche(e, '.err').some((q) => /Fehler/.test(q.textContent))) L.add('Fehler'); if (L.size) o[k] = [...L]; }
      leer(); const e = neu([{ type: 'tiles', tiles: [{ name: 'x', entity: 'sensor.demo_watt_0' }] }]); await warte(50); e.hass = { ...h, states: { ...h.states, 'sensor.demo_watt_0': { ...h.states['sensor.demo_watt_0'], state: '777' } } }; await warte(2300); return { o, t: txt(e) }; });
    assert.deepEqual(r.o, {}); assert.match(r.t, /777/); }, { ruhig: true });
  await pruefe('F Tastatur: Neue Werte nehmen keinem Knopf den Fokus', async (p) => {
    const r = await p.evaluate(async () => { const o = {}; let n = 0; for (const k of Object.keys(B.module)) { leer(); const e = neu([k]); await warte(150); if (!e._mods[0]) continue; const el = __suche(e, 'button,[tabindex]').find((q) => q.getClientRects().length && !q.disabled); if (!el) continue; n++;
      el.focus(); const sig = (q) => q ? q.tagName + '|' + JSON.stringify({ ...q.dataset }) : ''; const vor = sig(fokus()); const h2 = __lage('normal'); for (const id in h2.states) { const s = h2.states[id]; if (/^sensor/.test(id) && /^-?\d+(\.\d+)?$/.test(s.state)) h2.states[id] = { ...s, state: String(+(parseFloat(s.state) * 1.07 + 1).toFixed(3)), last_updated: new Date().toISOString() }; }
      e.hass = h2; await warte(2150); e.hass = { ...h2 }; await warte(200); if (sig(fokus()) !== vor) o[k] = vor + ' -> ' + sig(fokus()); } return { o, n }; });
    assert.ok(r.n > 20); assert.deepEqual(r.o, {}); });
  await pruefe('F Wieder im Vordergrund: sofort der aktuelle Wert, nach dem Entfernen nichts mehr', async (p) => {
    const r = await p.evaluate(async () => { let v = false; Object.defineProperty(document, 'hidden', { configurable: true, get: () => v }); z('sensor.w', 111, 'W'); const e = neu([{ type: 'tiles', tiles: [{ name: 'x', entity: 'sensor.w' }] }]); await warte(2100);
      v = true; document.dispatchEvent(new Event('visibilitychange')); e.hass = { ...h, states: { ...h.states, 'sensor.w': { ...h.states['sensor.w'], state: '222' } } }; await warte(50); const zu = txt(e); v = false; document.dispatchEvent(new Event('visibilitychange')); await warte(50); const auf = txt(e);
      let n = 0; const alt = e._vorn.bind(e); e._vorn = () => { n++; alt(); }; e.remove(); document.dispatchEvent(new Event('visibilitychange')); return { zu, auf, n }; });
    assert.match(r.zu, /111/); assert.match(r.auf, /222/); assert.equal(r.n, 0); });
  await pruefe('Verbindung weg und wieder da: jedes Modul hat danach seine Werte wieder', async (p) => {
    const r = await p.evaluate(async () => { const o = {}, zahlen = (s) => (s.match(/\d/g) || []).length; for (const k of Object.keys(B.module)) { leer(); energieAtlas.util.vergiss(); const e = neu([k], __lage('normal')); await warte(180); const M = e._mods[0]; if (!M) continue; const m = M.m, vor = txt(e), nok = () => Promise.reject({ code: 3, message: 'Connection lost' });
      const alt = () => { for (const t of ['at', '_hAt', '_at', '_xAt']) if (typeof m[t] === 'number') m[t] = 1; m.last = 0; m._last = 0; energieAtlas.util.vergiss(); }; const weg = __lage('normal'); weg.callWS = nok; weg.connection = { ...weg.connection, sendMessagePromise: nok }; alt(); e.hass = weg; await warte(100); alt(); e.hass = __lage('normal'); await warte(230);
      const nach = txt(e); if (zahlen(nach) < zahlen(vor) * 0.7 || /Connection lost|\bFehler:/.test(nach)) o[k] = nach.slice(0, 120); } return o; });
    assert.deepEqual(r, {}); });
  await pruefe('Falsch eingestelltes Modul: Es zeigt seinen Fehler, die Nachbarn laufen', async (p) => {
    const r = await p.evaluate(async () => { const o = []; await warte(4100);   /* v1.6.0: So lange nach dem Laden der Seite wartet die Card auf fehlende Pakete („Lade…“) */
      for (const f of [null, { type: null }, { type: 'gibtsnicht' }, { type: 'graph', series: 'quatsch' }, { type: 'tiles', tiles: 7 }, { type: 'gauges', gauges: { a: 1 } }, { type: 'batteries', exclude: '(' }]) { leer(); const e = neu(['tiles', f, 'strom-jahr-kpi']); await warte(300); const L = e._mods; o.push([JSON.stringify(f), txt(L[0].el).length > 20, txt(L[L.length - 1].el).length > 40, /batteries/.test(JSON.stringify(f)) || __suche(e, '.err').length > 0]); } return o; });
    for (const x of r) assert.deepEqual(x.slice(1), [true, true, true], x[0]); });
  await pruefe('Batterien: neue dazu, eine weg, zwei gleiche – Reihenfolge und Klickziel stimmen', async (p) => {
    const r = await p.evaluate(async () => { for (const k of Object.keys(h.states)) if ((h.states[k].attributes || {}).device_class === 'battery') delete h.states[k]; const b = (id, v) => z(id, v, '%', { device_class: 'battery', friendly_name: id }); b('sensor.a', 40); b('sensor.b', 20); b('sensor.c', 20); b('sensor.d', 'unavailable');
      const e = neu([{ type: 'batteries' }]); await warte(80); const l = () => __suche(e, '.bat').map((x) => x.dataset.e.slice(7)).join(''); const vor = l(), h2 = { ...h, states: { ...h.states } }; delete h2.states['sensor.a']; h2.states['sensor.n'] = { ...h.states['sensor.b'], entity_id: 'sensor.n', state: '5' }; e.hass = h2; await warte(5300);
      let ziel; document.addEventListener('hass-more-info', (x) => { ziel = x.detail.entityId; }); __suche(e, '.bat')[0].click(); return [vor, l(), ziel]; });
    assert.deepEqual(r, ['bcad', 'nbcd', 'sensor.n']); });
  await pruefe('F Batterien in zwei Spalten auf dem Handy: Vom Namen ist genug zu lesen', async (p) => {
    const r = await p.evaluate(async () => { for (const k of Object.keys(h.states)) if ((h.states[k].attributes || {}).device_class === 'battery') delete h.states[k]; z('sensor.a', 40, '%', { device_class: 'battery', friendly_name: 'Fenster Schlafzimmer' }); z('sensor.b', 20, '%', { device_class: 'battery', friendly_name: 'Thermostat Bad' });
      const e = neu([{ type: 'batteries', columns: 2 }]); await warte(100); const m = () => __suche(e, '.bn').map((x) => [x.clientWidth, x.scrollWidth, x.closest('.bat').getBoundingClientRect().height]); const schmal = m(), nr = __aussehen(e).filter((x) => /ragt|aufeinander/.test(x)); return { schmal, nr }; });
    for (const [da, soll, hoch] of r.schmal) { assert.ok(da >= Math.min(soll, 130), `${da} von ${soll} px`); assert.equal(hoch, 64); } assert.deepEqual(r.nr, []); }, { w: 366 });
  const FIN = `window.fin = (items, warteMs) => { window.ruf = []; let L = items; h.states['todo.x'] = { state: '1', attributes: {}, last_updated: '1' }; h.callWS = async (m) => { if (warteMs) await warte(warteMs); return m.type === 'todo/item/list' ? { items: L } : {}; };
    h.callService = async (d, s, x) => { if (warteMs) await warte(warteMs); ruf.push([s, x.item, x.due_date]); if (s === 'update_item') L = L.map((i) => i.uid === x.item ? { ...i, due: x.due_date, description: x.description } : i); }; };
    window.akte = (uid, name, due, mehr) => ({ uid, summary: name, status: 'needs_action', due, description: JSON.stringify({ typ: 'rechnung', betrag: 100, iv: 'monat', ...mehr }) });`;
  await pruefe('Fällig am 31.: Februar einmal am letzten Tag, danach wieder am 31.', async (p) => {
    await p.evaluate(FIN); const r = await p.evaluate(async () => { fin([akte('u1', 'Miete', '2027-01-31', { tag: 31 })]); const e = neu([{ type: 'fin-due', entity: 'todo.x', days: 400 }]); await warte(150); for (let i = 0; i < 5; i++) { __suche(e, '[data-act=book]')[0].click(); await warte(80); } return ruf.map((x) => x[2]); });
    assert.deepEqual(r, ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31', '2027-06-30']); }, { uhr: '2027-01-15T11:00:00Z' });
  await pruefe('Zwei Vorgänge heißen gleich: Gebucht wird genau der richtige', async (p) => {
    await p.evaluate(FIN); const r = await p.evaluate(async () => { const d = new Date(Date.now() + 5 * 864e5).toISOString().slice(0, 10); fin([akte('u1', 'Abschlag', d), akte('u2', 'Abschlag', d)]); const e = neu([{ type: 'fin-due', entity: 'todo.x', days: 60 }]); await warte(150); const b = __suche(e, '[data-act=book]')[1], uid = b.dataset.uid; b.click(); await warte(100); return [uid, ruf.map((x) => x[1])]; });
    assert.deepEqual(r[1], [r[0]]); });
  await pruefe('Viermal schnell auf „Bezahlt“ getippt: einmal gebucht', async (p) => {
    await p.evaluate(FIN); const r = await p.evaluate(async () => { fin([akte('u1', 'A', new Date(Date.now() + 864e5).toISOString().slice(0, 10))], 300); const e = neu([{ type: 'fin-due', entity: 'todo.x', days: 60 }]); await warte(500); for (let i = 0; i < 4; i++) { const b = __suche(e, '[data-act=book]')[0]; if (b) b.click(); await warte(120); } await warte(1200); return ruf.length; });
    assert.equal(r, 1); });
  await pruefe('F Unbrauchbare Auswahl aus dem Browserspeicher: Vorgabe, kein Fehler', async (p) => {
    const r = await p.evaluate(async () => { const c = { type: 'graph', name: 'G', hours: 6, series: [{ entity: 'sensor.demo_watt_0' }, { entity: 'sensor.demo_watt_1' }] }; let e = neu([c]); await warte(120); const k = e._mods[0].m._legK, o = {}; for (const w of ['[5,9]', '{"a":1}', 'kaputt{', '["0"]', '[0,1]', '[-1,null]', 'null', '[0.5]']) { localStorage.setItem(k, w); leer(); e = neu([c]); await warte(80); o[w] = [...e._mods[0].m._leg].length + __suche(e, '.err').length; } return o; });
    for (const [w, n] of Object.entries(r)) assert.equal(n, 0, w); });
  await pruefe('Alle Module zugleich auf einer Seite: keins stört ein anderes', async (p) => {
    const r = await p.evaluate(async () => { const es = Object.keys(B.module).map((k) => [k, neu([k])]); await warte(2500); return { f: __fehler, leer: es.filter(([, e]) => e._mods[0] && txt(e).length < 3).map((x) => x[0]), err: es.flatMap(([k, e]) => __suche(e, '.err').map((x) => k + ': ' + x.textContent)).filter((x) => /Modulfehler|not a|undefined/.test(x)) }; });
    assert.deepEqual(r, { f: [], leer: [], err: [] }); });
  await pruefe('Handy mit 320 px: Nichts ragt weit hinaus', async (p) => {
    const r = await p.evaluate(async () => { const o = {}; for (const k of Object.keys(B.module)) { leer(); const e = neu([k]); await warte(120); const a = __aussehen(e).filter((x) => /^ragt hinaus/.test(x) && +/\[(\d+) px\]/.exec(x)[1] > 10); if (a.length) o[k] = a.slice(0, 2); } return o; });
    assert.deepEqual(r, {}); }, { w: 320 });
  const y = [...fs.readFileSync(path.join(root, 'README.md'), 'utf8').matchAll(/```yaml\n([\s\S]*?)```/g)].map((x) => x[1]); let cfg = null;
  try { cfg = y.map((x) => JSON.parse(cp.execFileSync('python3', ['-c', 'import yaml,sys,json;print(json.dumps(yaml.safe_load(sys.stdin.read())))'], { input: x }))); } catch (e) { offen++; console.log('--   Beispiele aus der README: übersprungen (python3 mit PyYAML fehlt)'); }
  if (cfg) await pruefe('Beispiele aus der README laufen', async (p) => {
    const r = await p.evaluate(async (cfg) => { for (const [i, u] of [['hausverbrauch', 'W'], ['akku_soc', '%'], ['pv_leistung', 'W']]) z('sensor.' + i, 55, u, { state_class: 'measurement' }); const e = document.createElement('energie-atlas'); e.setConfig(Object.assign({}, ...cfg)); e.hass = h; document.querySelector('main').appendChild(e); await warte(300); return [e._mods.length, __suche(e, '.err').length, txt(e)]; }, cfg);
    assert.equal(r[0], cfg[0].modules.length); assert.equal(r[1], 0); assert.match(r[2], /Hausverbrauch 55 W/); });
  await br.close(); console.log(`${gut}/${gut + schlecht} bestanden${offen ? `, ${offen} übersprungen` : ''}`); process.exitCode = schlecht ? 1 : 0;
})();
