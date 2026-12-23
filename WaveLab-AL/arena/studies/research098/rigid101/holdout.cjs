'use strict';
const {trial}=require('./closed.cjs'),{build}=require('./balance.cjs'),{T}=require('./rigid.cjs');
const {Worker,parentPort,isMainThread,workerData}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path');
function scenarios(){
 let s=323104;
 const rand=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
 const signed=()=>2*rand()-1;
 return Array.from({length:16},(_,index)=>{
  // Half orbits exactly represented on both grids. Perturbations on the unit sphere.
  const at=12+Math.floor(rand()*69)/2,theta=rand()*2*Math.PI,z=signed(),h=Math.sqrt(1-z*z);
  const pulse={at,along:h*Math.cos(theta),radial:h*Math.sin(theta),normal:z};
  return {index,offset:index%2===0?2000:-2000,pulse,deltaUm:signed(),armUm:signed(),
    tiltDeg:[signed()*.1,signed()*.1,signed()*.1],spinDegS:[signed()*1e-6,signed()*1e-6,signed()*1e-6],
    lengthToleranceMm:signed()};
 });
}
const sets=['zero','exact24','near24','near4','largerError'];
function evaluate({p,key,step}){
 const shift=({zero:0,exact24:24,near24:24+p.lengthToleranceMm,near4:4+p.lengthToleranceMm,largerError:24+p.lengthToleranceMm})[key];
 const scale=key==='largerError'?10:1;
 const hardware={...build({...p,armUm:p.armUm*scale,deltaUm:p.deltaUm*scale}),webOffsetM:shift*.001};
 const r=trial({mode:'free',hardware,offset:p.offset,pulse:p.pulse,step});
 return {id:p.index,key,step,shift,offset:p.offset,...p.pulse,peakM:r.peak,speedMMs:r.speed,angleDeg:r.peakAxisDeg,normalM:r.peakNormalM,pass:r.pass};
}
async function run(){
 const inputs=scenarios(),all=inputs.flatMap(p=>sets.map(key=>({key,p,step:2})).concat([{key:'near24',p,step:1}]));
 const groups=await Promise.all([0,1,2,3].map(i=>new Promise((resolve,reject)=>{
  const w=new Worker(__filename,{workerData:all.filter((q,k)=>k%4===i)});
  w.once('message',resolve);w.once('error',reject);w.once('exit',code=>{if(code)reject(Error('worker '+code))});
 })));
 const rows=groups.flat().sort((a,b)=>a.id-b.id||sets.indexOf(a.key)-sets.indexOf(b.key)||b.step-a.step);
 const summary=sets.map(key=>{const sel=rows.filter(r=>r.key===key&&r.step===2);
  return {key,n:sel.length,pass:sel.filter(v=>v.pass).length,peakM:Math.max(...sel.map(v=>v.peakM)),
    speed:Math.max(...sel.map(v=>v.speedMMs)),angle:Math.max(...sel.map(v=>v.angleDeg))}});
 const checks=rows.filter(r=>r.step===1).map(r=>{const q=rows.find(x=>x.id===r.id&&x.key===r.key&&x.step===2);
   return {id:r.id,unchanged:r.pass===q.pass,dd:Math.abs(q.peakM-r.peakM),dv:Math.abs(q.speedMMs-r.speedMMs)}});
 fs.writeFileSync(path.join(__dirname,'holdout.csv'),[Object.keys(rows[0]),...rows.map(Object.values)].map(r=>r.join(',')).join('\n')+'\n');
 fs.writeFileSync(path.join(__dirname,'holdout.json'),JSON.stringify({inputs,summary,checks},null,2)+'\n');
 console.log(JSON.stringify({summary,changed:checks.filter(v=>!v.unchanged)}));
}
if(require.main===module){
 if(isMainThread)run().catch(e=>{console.error(e);process.exitCode=1});
 else parentPort.postMessage(workerData.map(evaluate));
}
module.exports={scenarios,evaluate};
