/* In tests/ ausführen mit node vertrag.cjs ../energie-atlas.js */
process.env.TZ='Europe/Berlin';
const {JSDOM}=require('jsdom'), fs=require('node:fs');
const dom=new JSDOM('<body>',{runScripts:'outside-only',url:'http://localhost/',pretendToBeVisual:true});
const w=dom.window;
w.ResizeObserver=class {observe(){} disconnect(){}};
w.eval(fs.readFileSync(process.argv[2],'utf8'));
setTimeout(()=>{const v=Object.create(w.energieAtlas.modules['vertrag-monate'].prototype);
const D=s=>new Date(s+(s.includes('T')?'':'T00:00:00'));
let failures=0;
function test(name,actual,expected){
 const ok=Object.is(actual,expected);
 console.log(ok?'OK':'FEHLER',name,actual,'Soll',expected);
 if(!ok) failures++;
}
function rows(start,now,pts=[]){
 const c={bStart:D(start),t0:D(now),now:+D(now),ap:30,gp:0,v:10};
 const box=w.document.createElement('div');
 box.innerHTML=v.part({b:pts,e:pts},c,true);
 return [...box.querySelectorAll('tr:not(.sum)')].slice(1);
}
test('Laufendes Vertragsjahr',rows('2025-01-01','2025-03-15').length,3);
test('Abgeschlossenes Vertragsjahr',rows('2025-01-01','2026-03-15').length,12);
test('Untermonatiger Beginn',rows('2025-01-15','2026-03-15').length,13);
const pts=['2023-02-01','2023-03-01','2023-03-02','2024-02-01','2024-03-01'].map((t,i)=>({t:+D(t),s:[0,28,29,365,394][i]}));
test('Februar 2024 vs. Februar 2023',rows('2024-02-01','2024-03-15',pts)[0].querySelector('.d').textContent,'+4 %');
for(const [ziel,now,exp] of [['2026-03-29','2026-03-30T00:30','ist'],['2026-10-25','2026-10-25T23:30','linear'],['2026-10-26','2026-10-27T00:00','ist']])
 test('Ziel '+ziel+' um '+now,v._factor([],D('2026-01-01'),D(ziel),+D(now)).how,exp);
v._config={helfer:{b_start:'sensor.start'}};
for(const [state,expected] of [['2024-02-29',true],['2025-02-29',false],['2026-04-31',false],['2026-13-01',false],['2026-12-01 00:00:00',true]]){
 v._hass={states:{'sensor.start':{state}}};
 test('Datum '+state,!!v._ctx(),expected);
}
const values={s_b_kwh:100,s_b_kosten:30,b_ab:50,b_ab_int:'monatlich',b_ab_tag:31};
v._config={helfer:Object.fromEntries(Object.keys(values).map(k=>[k,'sensor.'+k]))};
v._hass={states:Object.fromEntries(Object.entries(values).map(([k,x])=>['sensor.'+k,{state:String(x),attributes:{}}]))};
const start=D('2026-01-01');
for(const [end,expected] of [['2026-01-31',50],['2026-02-28',100],['2026-03-31',150]]){
 const c={bStart:start,t0:start,now:+start,ap:30,gp:0};
 test('Abschlag am 31. bis '+end,v._forecast({b:[],e:[]},c,D(end)).bez.ab,expected);
}
for(let y=2023;y<=2030;y++){
 for(let m=0;m<12;m++){
  const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const end=new Date(y,m+1,0);
  const c={bStart:new Date(y,m,1),t0:new Date(y,m,1),now:+new Date(y,m,1),ap:30,gp:0};
  test('Monatsende '+iso(end),v._forecast({b:[],e:[]},c,end).bez.ab,50);
  test('Vertragsende '+iso(c.bStart),rows(iso(c.bStart),iso(new Date(y+1,m,1))).length,12);
 }
}

dom.window.close();
process.exitCode=failures?1:0;
},50);

