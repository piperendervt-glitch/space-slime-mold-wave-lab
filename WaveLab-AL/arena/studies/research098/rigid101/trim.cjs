'use strict';
const {trial}=require('./closed.cjs'),{build}=require('./balance.cjs');
const fs=require('node:fs'),path=require('node:path');
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
// Only the application point of the existing web force changes. Optical and mass overhead unknown.
const cases={
  tilt:{tiltDeg:[0,0,.1]},plus:{armUm:1},minus:{armUm:-1},
  mixP:{armUm:1,deltaUm:1,tiltDeg:[0,0,.1],spinDegS:[0,0,1e-6]},
  mixN:{armUm:-1,deltaUm:-1,tiltDeg:[0,0,-.1],spinDegS:[0,0,-1e-6]},
  transverse:{armUm:1,deltaUm:1,tiltDeg:[.1,.1,.1],spinDegS:[1e-6,1e-6,1e-6]}
};
const raw=[-2,0,1,2,4,8,12,16,20,24];
function solve({id,shift,offset,step}){
 const hardware={...build(cases[id]),webOffsetM:shift/1000};
 const r=trial({mode:'free',hardware,dv:1,offset,step,capture:'attitude'});
 const near=r.shots.filter(q=>q.lap>=70);
 return {id,shift_mm:shift,offset,step,peak:r.peak,speed:r.speed,pass:r.pass,axisPeak:r.peakAxisDeg,
  sampledTailAxis:Math.max(...near.map(q=>q.axisDeg)),endAxis:near.at(-1).axisDeg};
}
async function batch(inputs){
 const k=4;
 const group=await Promise.all(Array.from({length:k},(_,j)=>new Promise((resolve,reject)=>{
   const w=new Worker(__filename,{workerData:inputs.filter((q,i)=>i%k===j)});
   w.once('message',resolve);w.once('error',reject);w.once('exit',code=>{if(code)reject(Error('trim worker '+code))});
 })));
 return group.flat().sort((a,b)=>a.shift_mm-b.shift_mm||a.id.localeCompare(b.id)||b.offset-a.offset);
}
function jobs(names,shifts,step){return shifts.flatMap(shift=>names.flatMap(id=>[2000,-2000].map(offset=>({id,shift,offset,step}))))}
function totals(rows,shift){
 const r=rows.filter(q=>q.shift_mm===shift);
 return {shift,n:r.length,passing:r.filter(v=>v.pass).length,worstM:Math.max(...r.map(x=>x.peak)),worstMMs:Math.max(...r.map(x=>x.speed)),peakAngle:Math.max(...r.map(x=>x.axisPeak))};
}
async function run(){
 const train=await batch(jobs(['tilt','plus','minus'],raw,2));
 const series=raw.map(x=>totals(train,x));
 const best=series.slice().sort((a,b)=>b.passing-a.passing||a.worstMMs-b.worstMMs)[0].shift;
 const shifts=[...new Set([0,best])];
 const verify=await batch(jobs(['mixP','mixN','transverse'],shifts,2));
 const check=await batch(jobs(Object.keys(cases),[best],1));
 const rows=[...train,...verify];
 const changes=check.map(x=>{
   const q=rows.find(y=>x.id===y.id&&x.shift_mm===y.shift_mm&&x.offset===y.offset);
   return {id:q.id,offset:q.offset,same:q.pass===x.pass,dM:Math.abs(q.peak-x.peak),dV:Math.abs(q.speed-x.speed)}
 });
 const validation=shifts.map(x=>totals(verify,x));
 const all=[...rows,...check];
 fs.writeFileSync(path.join(__dirname,'trim.csv'),[Object.keys(all[0]),...all.map(Object.values)].map(x=>x.join(',')).join('\n')+'\n');
 fs.writeFileSync(path.join(__dirname,'trim.json'),JSON.stringify({series,best,cases,validation,changes},null,2)+'\n');
 console.log(JSON.stringify({series,best,validation,changed:changes.filter(q=>!q.same)}));
}
if(require.main===module){
 if(isMainThread)run().catch(e=>{console.error(e);process.exitCode=1});
 else parentPort.postMessage(workerData.map(solve));
}
module.exports={solve};
