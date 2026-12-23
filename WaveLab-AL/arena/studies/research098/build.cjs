'use strict';
const fs=require('node:fs'),path=require('node:path'),{flight,base,T}=require('./flight.cjs');
const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8');
const get=p=>JSON.parse(read(p+'.json'));
const genes=get('genes100');
const bodyView=read('../scales097/bodyview.js').replace('tilt=.77;spin=1.14;zoom=1;roll=1.015','tilt=.79;spin=2.79;zoom=1;roll=2.52');
const data={T,genes,p98:get('summary098'),p99:get('summary099'),p100:get('summary100'),p101:get('rigid101/closed'),s101:get('rigid101/summary'),p102:get('groups102/summary'),body:get('body103/summary'),mat:get('tolerance100').summary,flights:{}};
if(fs.existsSync(path.join(__dirname,'rigid101/balance.json')))data.balance=get('rigid101/balance');
const round=v=>Math.round(v*10000)/10000;
function demo(s,g){
  const f=flight(s,g,'view');
  return {peak:f.peak,speed:f.speed,pass:f.pass,at:f.speedAt,web:g.web,trace:f.samples.map(row=>row.map(round))};
}
for(const sign of [1,-1]){
 const offset=sign*2000;
 const replay=flight({offset},genes,true).events.map(e=>e.route);
 const s={offset,kicks:[[40,1,0]]};
 data.flights[sign]={
   original:demo(s,base),live:demo(s,genes),replay:demo({...s,replay},genes),
   frozen:demo({...s,replay:replay.map((x,i)=>i<40?x:replay[39])},genes)
 };
 for(const row of data.p100.controls.filter(r=>r.offset===offset)){
   const snap=data.flights[sign][row.mode];
   if(Math.abs(row.peak-snap.peak)>1e-6||Math.abs(row.speed-snap.speed)>1e-6)throw Error('reproduction');
 }
}
let html=read('report.in');
data.wave=get('body103/wave40');
data.trim=get('rigid101/trim');data.holdout=get('rigid101/holdout');
data.timing=get('rigid101/timing');
for(const [t,s] of Object.entries({BODY:bodyView,DATA:'const d='+JSON.stringify(data)+';',APP:read('report.js')})){
 new Function(s);
 if(s.toLowerCase().includes('</script'))throw Error(t);
 html=html.replace('/*'+t+'*/',()=>s);
}
if(html.includes('\uFFFD'))throw Error('encoding');
fs.writeFileSync(path.join(__dirname,'LUNA60-Research098-105.html'),html);
console.log('Offline viewer built',Buffer.byteLength(html));
