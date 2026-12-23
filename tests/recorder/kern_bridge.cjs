/* Nur Transport und Uhr: lädt die Card, ruft Kernfunktionen auf und reicht jede Abfrage als JSON-Zeile an pytest weiter (kein Netz).
 * argv[2] = { now, aufrufe: [["monatswerte", id, jahr, monat0], ["verbrauch", id, vonMs, bisMs], …] } */
'use strict';
process.env.TZ = 'Europe/Berlin';
const {readFileSync} = require('node:fs'), {join} = require('node:path'), {createInterface} = require('node:readline');
const {JSDOM} = require(require.resolve('jsdom', {paths: [__dirname, join(__dirname, '..')]}));
const send = (v) => process.stdout.write(JSON.stringify(v) + '\n');
(async () => {
  const cfg = JSON.parse(process.argv[2]), src = readFileSync(process.env.EA_BUNDLE || join(__dirname, '..', '..', 'energie-atlas.js'), 'utf8');
  const dom = new JSDOM('<!doctype html><body></body>', {runScripts: 'outside-only', pretendToBeVisual: true}), w = dom.window, now = Date.parse(cfg.now), D = w.Date;
  w.Date = class extends D { constructor(...a) { super(...(a.length ? a : [now])); } static now() { return now; } };
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.eval(src); await w.customElements.whenDefined('energie-atlas'); await new Promise((r) => setTimeout(r, 50));
  const lines = createInterface({input: process.stdin, terminal: false}), reader = lines[Symbol.asyncIterator](), U = w.energieAtlas.util;
  const ids = [...new Set(cfg.aufrufe.map((a) => a[1]))], zustand = {state: '1', attributes: {unit_of_measurement: 'kWh', state_class: 'total_increasing', device_class: 'energy'}};
  let kette = Promise.resolve();   // eine Abfrage nach der anderen über die eine Leitung
  const h = {states: Object.fromEntries(ids.map((i) => [i, zustand])), config: {time_zone: 'Europe/Berlin'}, callWS: (msg) => (kette = kette.then(async () => { send({kind: 'request', msg}); const {value, done} = await reader.next(); if (done) throw Error('keine Antwort von pytest'); const e = JSON.parse(value); if (!e.success) throw Error(JSON.stringify(e.error)); return e.result; }))};
  const aus = await Promise.all(cfg.aufrufe.map(async ([f, id, a, b]) => (f === 'monatswerte' ? (await U.monatswerte(h, [id], a, b))[id] || {} : U.verbrauch(h, id, a, b, {}))));
  send({kind: 'ergebnis', aus}); lines.close(); dom.window.close();
})().catch((e) => { console.error(e); process.exitCode = 1; });
