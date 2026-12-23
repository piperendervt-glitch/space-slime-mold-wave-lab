'use strict';
const {Worker,isMainThread,parentPort}=require('node:worker_threads');
const {trial}=require('./trial.cjs');
const fs=require('node:fs'),path=require('node:path');
const save=(name,x)=>fs.writeFileSync(path.join(__dirname,name+'.json'),JSON.stringify(x)+'\n');
function csv(name,rows){
 const cols=[...new Set(rows.flatMap(x=>Object.keys(x)))];
 const q=v=>v==null?'':typeof v==='object'?'"'+JSON.stringify(v).replace(/"/g,'""')+'"':v;
 fs.writeFileSync(path.join(__dirname,name+'.csv'),[cols.join(','),...rows.map(r=>cols.map(c=>q(r[c])).join(','))].join('\n')+'\n');
}
if(!isMainThread)parentPort.on('message',([i,opt])=>parentPort.postMessage([i,trial(opt)]));
async function pool(tasks,n=6){
 const workers=Array.from({length:minJobs(n,tasks.length)},()=>new Worker(__filename));
 try{return await new Promise((yes,no)=>{
  const out=Array(tasks.length);let count=0,index=0;
  function give(w){if(index<tasks.length){let i=index++;w.postMessage([i,tasks[i]])}}
  for(const w of workers){
   w.on('error',no);
   w.on('message',([i,q])=>{out[i]={...tasks[i],...q};if(++count===tasks.length)yes(out);else give(w)});
   give(w);
  }
 })}finally{await Promise.all(workers.map(w=>w.terminate()))}
}
function minJobs(n,l){if(!l)throw Error('tasks');return Math.min(8,n,l)}
module.exports={pool,save,csv};
