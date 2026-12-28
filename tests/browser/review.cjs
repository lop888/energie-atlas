// Prüfbericht zu 1.4.1 (27.12.2026), im echten Browser. Keine Verbindung zu HA.
//   node tests/browser/review.cjs            aus dem Projektstamm (Playwright mit Chromium; EA_CHROME=1 = installiertes Chrome)
// Teil 1: die sieben Prüfungen des Berichts, unverändert. Teil 2: Abnahme 1.4.2 mit den dort genannten Zusatzfällen.
// Exitcode 1, sobald eine fehlschlägt. 1.4.1: 6 von 7 in Teil 1. Ohne Browser, mit mehr Randfällen: tests/card_test17.js.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(process.argv[2] || '.');
const bundle = fs.readFileSync(path.join(root, 'energie-atlas.js'));
const bsp = require(path.join(root, 'tests/browser/beispiele.json'));
(async () => {
  const br = await chromium.launch(process.env.EA_CHROME ? {channel:'chrome'} : {});
  let failures = 0;
  async function check(id, fn) {
    const p = await br.newPage({viewport:{width:360,height:720}, timezoneId:'Europe/Berlin',locale:'de-DE'});
    try {
      await p.route('**/*', r => r.request().url().endsWith('/ea.js') ?
        r.fulfill({body:bundle,contentType:'text/javascript'}) :
        r.fulfill({body:'<!doctype html><html lang="de"><body style="height:4000px"><main></main><script type="module" src="/ea.js"></script></body></html>',contentType:'text/html'}));
      for (const n of ['seite','regeln_seite']) await p.addInitScript({path:path.join(root, 'tests/browser/'+n+'.js')});
      await p.goto('http://atlas.test/');
      await p.waitForFunction(()=>window.energieAtlas && Object.keys(window.energieAtlas.modules).length>60);
      await p.evaluate(b=>{
        window.__zust=b.zustaende; window.__ws2=[]; window.h=__lage('normal');
        window.add=m=>{
          document.querySelector('main').replaceChildren();
          window.e=document.createElement('energie-atlas');
          e.setConfig({modules:[typeof m==='string'?b.module[m]:m]});
          e.hass=h; document.querySelector('main').appendChild(e); window.o=e._mods[0].m;
        };
      },bsp);
      await fn(p); console.log('OK',id);
    } catch (err) { failures++; console.error('FEHLER',id,err.message); }
    finally { await p.close(); }
  }
  try {
    for (const march of [false,true]) await check('EA01 '+(march?'März':'Jahr'),async p=>{
      await p.evaluate(m=>{
        Date.now=()=>Date.parse('2026-12-01T12:00:00Z');
        h.states['sensor.w']={state:'12',attributes:{unit_of_measurement:'W',state_class:'measurement'}};
        h.callWS=async()=>({'sensor.w':Array.from({length:m?31:12},(_,i)=>({
          start:m?+new Date(2026,2,i+1):+new Date(2025,i,1),
          end:m?+new Date(2026,2,i+2):+new Date(2025,i+1,1),
          mean:m?(i===28?3100:0):(i===1?1200:0)
        }))});
        add({type:'graph',range:m?'m:2026-03':'y:2025',period:m?'day':'month',decimals:2,series:[{entity:'sensor.w'}]});
      },march);
      await p.waitForFunction(()=>o.data && !o.loading);
      const text=await p.evaluate(()=>o.gv.innerText);
      assert.ok(text.includes(march?'95,96':'92,05'),text);
    });
    for(const cap of [false,true]) await check('EA02 '+(cap?'Kontrolle':'fehlende Kapazität'), async p=>{
      await p.evaluate(cap=>{
        for(const i of [1,2])h.states['sensor.b'+i]={state:'4',attributes:{unit_of_measurement:'kWh'}};
        add({type:'mst-fleet',units:[{name:'A',capacity_kwh:5,energy:'sensor.b1'},{name:'B',energy:'sensor.b2',...(cap?{capacity_kwh:5}:{})}]});
      },cap);
      await p.waitForFunction(()=>__lies(e).t.some(([s])=>s.includes('Gespeichert gesamt')));
      const t=await p.evaluate(()=>__lies(e).t.map(x=>x[0]).join(' '));
      if(cap)assert.match(t,/80 % Gesamt-SoC/);
      else assert.doesNotMatch(t,/160 % Gesamt-SoC|8,00 von 5,00 kWh/);
    });
    await check('EA03 Rückkehr ins Bild',async p=>{
      await p.evaluate(()=>add('energie-wr'));
      await p.waitForFunction(()=>o._raf && o._fl.some(x=>x.v));
      await p.waitForTimeout(600);
      await p.evaluate(()=>scrollTo(0,2000));
      await p.waitForFunction(()=>o.el.classList.contains('ea-ruht')&&!o._raf);
      const pos=()=>p.evaluate(()=>o._fl.find(x=>x.v).b.style.transform);
      const a=await pos(); await p.evaluate(()=>scrollTo(0,0));
      await p.waitForFunction(()=>!o.el.classList.contains('ea-ruht'));
      await p.waitForTimeout(700); assert.notEqual(await pos(),a);
    });
    await check('EA04 Kachel außerhalb des Bildes',async p=>{
      await p.evaluate(()=>{
        h.states['binary_sensor.test']={state:'off',attributes:{}};
        add({type:'tiles',tiles:[{entity:'binary_sensor.test',color:'onoff',format:'onoff'}]});
      });
      await p.waitForFunction(()=>e.shadowRoot.querySelector('.tile.blink'));
      await p.evaluate(()=>scrollTo(0,2000));
      await p.waitForFunction(()=>e.shadowRoot.querySelector('.mod.ea-ruht'));
      await p.waitForTimeout(300);
      assert.equal(await p.evaluate(()=>getComputedStyle(e.shadowRoot.querySelector('.tile')).animationPlayState),'paused');
    });
    await check('EA05 exakt um Mitternacht',async p=>{
      await p.evaluate(()=>{
        Date.now=()=>Date.parse('2026-12-31T23:00:00Z');
        add({type:'graph',range:'yesterday',period:'hour',series:[{entity:'sensor.demo_watt_0'}]});
      });
      await p.waitForFunction(()=>o.data && !o.loading);
      const x=await p.evaluate(()=>({header:o.gv.innerText,live:o.data.live,today:energieAtlas.resolveRange('today').live}));
      assert.ok(!x.live && x.header.includes('Ø') && x.today,JSON.stringify(x));
    });

    /* ---------- Teil 2: Abnahme 1.4.2 ---------- */
    /* offene Bild-Aufträge der Seite: eine Zeichenschleife hält genau einen */
    const zaehler=p=>p.evaluate(()=>{const r=window.requestAnimationFrame.bind(window);window.__offen=0;window.__hoch=0;
      window.requestAnimationFrame=f=>{__offen++;__hoch=Math.max(__hoch,__offen);return r(t=>{__offen--;f(t);});};});
    /* Laufstrich zeichnen und die Trend-Abfrage abwarten: Ihr Ergebnis würde die Schleife auch ohne Korrektur wieder anstoßen */
    const wr=async p=>{await p.evaluate(()=>add('energie-wr'));await p.waitForFunction(()=>o._raf && o._fl.some(x=>x.v));await p.waitForTimeout(600);};
    const strich=p=>p.evaluate(()=>o._fl.find(x=>x.v).b.style.transform);
    const weg=async p=>{await p.evaluate(()=>scrollTo(0,2000));await p.waitForFunction(()=>o.el.classList.contains('ea-ruht')&&!o._raf);};
    const leistung=(p,w)=>p.evaluate(([ids,w])=>{for(const id of ids)h.states[id]={state:w,attributes:{unit_of_measurement:'W'}};add('energie-wr');},[bsp.module['energie-wr'].meters.map(m=>m.power).filter(Boolean),w]);
    const da=async p=>{await p.evaluate(()=>scrollTo(0,0));await p.waitForFunction(()=>!o.el.classList.contains('ea-ruht'));};
    await check('EA03 zehnmal scrollen: genau eine Schleife, außerhalb keine',async p=>{
      await zaehler(p); await wr(p);
      for(let i=0;i<10;i++){await weg(p);assert.equal(await p.evaluate(()=>__offen),0);await da(p);}
      await p.waitForTimeout(300); const a=await strich(p); await p.waitForTimeout(300);
      assert.notEqual(await strich(p),a); assert.deepEqual(await p.evaluate(()=>[__offen,__hoch]),[1,1]);
    });
    await check('EA03 schnelles Hin und Her ohne Warten',async p=>{
      await zaehler(p); await wr(p);
      await p.evaluate(async()=>{for(let i=0;i<40;i++){scrollTo(0,i%2?0:2000);await new Promise(r=>setTimeout(r,i%7*6));}scrollTo(0,0);});
      await p.waitForTimeout(400); const a=await strich(p); await p.waitForTimeout(300);
      assert.notEqual(await strich(p),a); assert.deepEqual(await p.evaluate(()=>[__offen,__hoch]),[1,1]);
    });
    await check('EA03 aus- und wieder eingeblendet (display)',async p=>{
      await wr(p);
      await p.evaluate(()=>{e.style.display='none';}); await p.waitForFunction(()=>o.el.classList.contains('ea-ruht')&&!o._raf);
      const a=await strich(p); await p.evaluate(()=>{e.style.display='';}); await p.waitForFunction(()=>!o.el.classList.contains('ea-ruht'));
      await p.waitForTimeout(500); assert.notEqual(await strich(p),a);
    });
    await check('EA03 ohne Leistung und nach dem Entfernen: keine Schleife',async p=>{
      await zaehler(p); await leistung(p,'0');
      await p.waitForFunction(()=>o._fl && o._fl.length); await p.evaluate(()=>scrollTo(0,2000)); await p.waitForFunction(()=>o.el.classList.contains('ea-ruht'));
      await da(p); await p.waitForTimeout(200); assert.equal(await p.evaluate(()=>__offen),0);
      await leistung(p,'900');
      await p.waitForFunction(()=>o._raf); await weg(p); await p.evaluate(()=>{e.remove();scrollTo(0,0);}); await p.waitForTimeout(300); assert.equal(await p.evaluate(()=>__offen),0);
    });
    await check('EA04 Animation steht außerhalb wirklich, läuft danach weiter; das sichtbare Modul läuft durch',async p=>{
      await p.evaluate(()=>{
        h.states['binary_sensor.test']={state:'off',attributes:{}}; const T={type:'tiles',tiles:[{entity:'binary_sensor.test',color:'onoff',format:'onoff'}]};
        document.querySelector('main').replaceChildren(); window.e=document.createElement('energie-atlas'); e.setConfig({modules:[T,T]}); e.hass=h; document.querySelector('main').appendChild(e);
        e._mods[1].el.style.marginTop='2500px'; window.anim=i=>{const a=e._mods[i].el.querySelector('.tile.blink').getAnimations()[0];return [a.playState,a.currentTime];};
      });
      await p.waitForFunction(()=>e._mods[1].el.classList.contains('ea-ruht')&&e._mods[1].el.querySelector('.tile.blink'));
      const lauf=async i=>{const [s,a]=await p.evaluate(i=>anim(i),i);await p.waitForTimeout(250);return [s,(await p.evaluate(i=>anim(i),i))[1]-a];};
      const [s1,d1]=await lauf(1),[s0,d0]=await lauf(0); assert.equal(s1,'paused'); assert.equal(d1,0); assert.equal(s0,'running'); assert.ok(d0>100,d0);
      await p.evaluate(()=>scrollTo(0,2500)); await p.waitForFunction(()=>!e._mods[1].el.classList.contains('ea-ruht')&&e._mods[0].el.classList.contains('ea-ruht'));
      const [t1,f1]=await lauf(1),[t0,f0]=await lauf(0); assert.equal(t1,'running'); assert.ok(f1>100,f1); assert.equal(t0,'paused'); assert.equal(f0,0);
    });
    await check('EA02 Fehlanzeige: Summe bekannt, Gesamt „–“, Speicher genannt, Balken ohne Füllung',async p=>{
      await p.evaluate(()=>{for(const i of [1,2])h.states['sensor.b'+i]={state:'4',attributes:{unit_of_measurement:'kWh'}};
        add({type:'mst-fleet',units:[{name:'A',capacity_kwh:5,energy:'sensor.b1'},{name:'B',energy:'sensor.b2'}]});});
      await p.waitForFunction(()=>__lies(e).t.some(([s])=>s.includes('Gespeichert gesamt')));
      const x=await p.evaluate(()=>{const s=o.shadowRoot.querySelector('.stack');return {t:__lies(e).t.map(x=>x[0]).join(' '),voll:[...s.children].reduce((a,i)=>a+i.getBoundingClientRect().width,0),bild:getComputedStyle(s).backgroundImage};});
      assert.match(x.t,/8,00 von – kWh/); assert.match(x.t,/– % Gesamt-SoC · Kapazität fehlt: B/); assert.equal(x.voll,0); assert.match(x.bild,/repeating-linear-gradient/);
    });
    await check('EA05 fester Tag geht auf der Anzeige zu Ende: Kopf wechselt um Mitternacht auf Ø',async p=>{
      await p.evaluate(()=>{window.uhr=Date.parse('2026-12-31T22:59:50Z');Date.now=()=>uhr;add({type:'graph',range:'d:2026-12-31',period:'hour',series:[{entity:'sensor.demo_watt_0'}]});});
      await p.waitForFunction(()=>o.data && !o.loading); const kopf=()=>p.evaluate(()=>o.gv.innerText);
      assert.doesNotMatch(await kopf(),/Ø/); await p.evaluate(()=>{uhr+=10000;e.hass=h;}); assert.match(await kopf(),/Ø/);
    });
  } finally { await br.close(); }
  console.log('Fehlgeschlagene Prüfungen:',failures); if(failures) process.exitCode=1;
})().catch(err=>{console.error(err);process.exitCode=2});
