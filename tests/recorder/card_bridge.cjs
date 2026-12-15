/* Only transport + clock fixtures for the actual 1.1.6 graph. No recording
 * algorithm or UI assertion is reimplemented. JSON lines on stdio; no network. */
'use strict';
process.env.TZ = 'Europe/Berlin';
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createInterface} = require('node:readline');
const {createHash} = require('node:crypto');
const {JSDOM} = require(require.resolve('jsdom', {paths: [__dirname, join(__dirname, '..')]}));
const send = value => process.stdout.write(JSON.stringify(value) + '\n');

(async () => {
  const cfg = JSON.parse(process.argv[2]);
  const source = readFileSync(process.env.EA_BUNDLE || join(__dirname, '..', '..', 'energie-atlas.js'));
  const dom = new JSDOM('<!doctype html><body></body>', {runScripts: 'outside-only', pretendToBeVisual: true});
  const w = dom.window;
  const now = Date.parse(cfg.now), RealDate = w.Date;
  w.Date = class extends RealDate {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  };
  w.ResizeObserver = class { observe() {} disconnect() {} };
  if (new w.Intl.DateTimeFormat().resolvedOptions().timeZone !== 'Europe/Berlin') throw Error('Unexpected JS timezone');
  w.eval(source.toString('utf8'));
  const el = w.document.createElement('energie-atlas');
  w.document.body.appendChild(el);
  const module = {type:'graph', ...cfg.graph, series:[{entity:cfg.entity, change:true}]};
  el.setConfig({modules:[module]});
  const g = el._mods.find(entry => entry.t === 'graph').m;
  // Await completion of the ORIGINAL draw() (not a substitute for fetch/draw).
  const drawn = Promise.withResolvers(), draw = g.draw.bind(g);
  g.draw = function () { try { draw(); drawn.resolve(); } catch (e) { drawn.reject(e); } };
  const lines = createInterface({input:process.stdin, terminal:false});
  const reader = lines[Symbol.asyncIterator]();
  try {
    el.hass = { states:{[cfg.entity]:{state:'0', attributes:{unit_of_measurement:'kWh'}}}, connection:{}, async callWS(msg) {
      send({kind:'request', msg});
      const {value, done} = await reader.next();
      if (done) throw Error('Missing response from pytest');
      const envelope = JSON.parse(value);
      if (!envelope.success) throw Error(JSON.stringify(envelope.error));
      return envelope.result;  // callWS normally resolves to result, not the envelope
    }};
    await drawn.promise;
    if (g.errMsg) throw Error(g.errMsg);
    send({kind:'graph', sha256:createHash('sha256').update(source).digest('hex'),
      graph: {period:g.data.period, edges_ms:g.data.edges, buckets:g.data.series[0].v,
              header:g.gv.textContent.trim(), header_number:g.gv.querySelector('.num')?.textContent ?? null}});
  } finally { lines.close(); dom.window.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
