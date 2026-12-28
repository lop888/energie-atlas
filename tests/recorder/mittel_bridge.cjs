/* Nur Transport und Uhr: zeichnet Graph und Gauge der unveränderten Card und reicht jede Abfrage als JSON-Zeile an pytest weiter (kein Netz).
 * argv[2] = { now, id, faelle: [["graph", zeitraum, raster] | ["gauge", zeitraum], …] } -> je Fall der angezeigte Text */
'use strict';
process.env.TZ = 'Europe/Berlin';
const {readFileSync} = require('node:fs'), {join} = require('node:path'), {createInterface} = require('node:readline');
const {JSDOM} = require(require.resolve('jsdom', {paths: [__dirname, join(__dirname, '..')]}));
const send = (v) => process.stdout.write(JSON.stringify(v) + '\n'), warte = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const cfg = JSON.parse(process.argv[2]), src = readFileSync(process.env.EA_BUNDLE || join(__dirname, '..', '..', 'energie-atlas.js'), 'utf8');
  const dom = new JSDOM('<!doctype html><body></body>', {runScripts: 'outside-only', pretendToBeVisual: true}), w = dom.window, now = Date.parse(cfg.now), D = w.Date;
  w.Date = class extends D { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.eval(src); await w.customElements.whenDefined('energie-atlas');
  const lines = createInterface({input: process.stdin, terminal: false}), reader = lines[Symbol.asyncIterator]();
  let kette = Promise.resolve(), offen = 0;   // eine Abfrage nach der anderen über die eine Leitung
  const hass = {states: {[cfg.id]: {state: '7', attributes: {unit_of_measurement: 'W', state_class: 'measurement'}}}, config: {time_zone: 'Europe/Berlin'}, connection: {},
    callWS: (msg) => { offen++; return (kette = kette.catch(() => {}).then(async () => { send({kind: 'request', msg}); const {value, done} = await reader.next(); offen--; if (done) throw Error('keine Antwort von pytest'); const e = JSON.parse(value); if (!e.success) throw Error(JSON.stringify(e.error)); return e.result; })); }};
  const aus = [];
  for (const [art, range, period] of cfg.faelle) {
    const el = w.document.createElement('energie-atlas'); w.document.body.appendChild(el);
    el.setConfig({modules: [art === 'graph' ? {type: 'graph', range, period, decimals: 4, series: [{entity: cfg.id}]} : {type: 'gauges', gauges: [{entity: cfg.id, style: 'value', range, agg: 'mean', decimals: 4}]}]});
    el.hass = hass; const m = el._mods[0].m, sel = art === 'graph' ? '.gv' : '.ngv';
    for (let still = 0; still < 8;) { await warte(15); still = offen || (art === 'graph' && (m.loading || !m.data) && !m.errMsg) ? 0 : still + 1; }
    const x = el.shadowRoot.querySelector(sel); aus.push(m.errMsg ? `Fehler: ${m.errMsg}` : x ? x.textContent.trim() : ''); el.remove();
  }
  send({kind: 'ergebnis', aus}); lines.close(); dom.window.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
