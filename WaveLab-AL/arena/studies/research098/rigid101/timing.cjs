'use strict';
const {scenarios,evaluate}=require('./holdout.cjs'),{T}=require('./rigid.cjs');
const {Worker,parentPort,isMainThread,workerData}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path');
function inputs(){
 const N=Math.ceil(T/2);
 if(2*N!==Math.ceil(T))throw Error('noncommensurate grids');
 const all=[];
 for(const p of scenarios()){
   const phase=Math.round(((p.index*7)%16+.5)*N/16)/N;
   for(const window of ['earlier','late']){
     const at=(window==='earlier'?Math.floor(p.pulse.at):55)+phase;
     const item={...p,pulse:{...p.pulse,at}};
     for(const key of ['near4','near24'])all.push({window,p:item,key,step:2});
     all.push({window,p:item,key:'near24',step:1});
   }
 }
 return all;
}
async function run(){
 const all=inputs();
 const result=await Promise.all([0,1,2,3].map(i=>new Promise((resolve,reject)=>{
  const w=new Worker(__filename,{workerData:all.filter((q,k)=>k%4===i)});
  w.once('message',resolve);w.once('error',reject);w.once('exit',code=>{if(code)reject(Error('worker '+code))});
 })));
 const rows=result.flat().sort((a,b)=>a.id-b.id||a.at-b.at||a.shift-b.shift||b.step-a.step);
 const summary=[];
 for(const window of ['earlier','late'])for(const key of ['near4','near24']){
    const sel=rows.filter(r=>r.key===key&&r.window===window&&r.step===2);
    summary.push({window,key,n:sel.length,pass:sel.filter(v=>v.pass).length,
       peakM:Math.max(...sel.map(v=>v.peakM)),speed:Math.max(...sel.map(v=>v.speedMMs)),angle:Math.max(...sel.map(v=>v.angleDeg))});
 }
 const checks=rows.filter(r=>r.step===1).map(r=>{const q=rows.find(x=>x.id===r.id&&x.window===r.window&&x.key===r.key&&x.step===2);
   return {id:r.id,window:r.window,unchanged:r.pass===q.pass,dd:Math.abs(q.peakM-r.peakM),dv:Math.abs(q.speedMMs-r.speedMMs)}});
 fs.writeFileSync(path.join(__dirname,'timing.csv'),[Object.keys(rows[0]),...rows.map(Object.values)].map(r=>r.join(',')).join('\n')+'\n');
 fs.writeFileSync(path.join(__dirname,'timing.json'),JSON.stringify({summary,checks},null,2)+'\n');
 console.log(JSON.stringify({summary,changed:checks.filter(v=>!v.unchanged)}));
}
if(require.main===module){
 if(isMainThread)run().catch(e=>{console.error(e);process.exitCode=1});
 else parentPort.postMessage(workerData.map(q=>({window:q.window,...evaluate(q)})));
}
module.exports={inputs};
