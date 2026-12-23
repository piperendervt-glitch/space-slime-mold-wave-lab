'use strict';
const fs=require('node:fs'),path=require('node:path');
const {isMainThread,Worker,parentPort}=require('node:worker_threads');
const {flight,base}=require('./flight.cjs');
const out=(p)=>path.join(__dirname,p);
const save=(name,res)=>fs.writeFileSync(out(name+'.json'),JSON.stringify(res,null,2)+'\n');
const csv=(name,rows)=>{
 const fields=Object.keys(rows[0]);
 const quote=x=>typeof x==='string'?'"'+x.replace(/"/g,'""')+'"':x;
 fs.writeFileSync(out(name+'.csv'),fields.join(',')+'\n'+rows.map(r=>fields.map(k=>quote(r[k])).join(',')).join('\n')+'\n');
};
function spec(id,offset,kicks=[],laps=80,rest={}){return {id:id+(offset>0?'+':'-')+Math.abs(offset),offset,kicks,laps,...rest}}
const both=fn=>[fn(2000),fn(-2000)];
const train=both(o=>[spec('clean',o),spec('plus',o,[[40,1,0]]),spec('minus',o,[[40,-1,0]]),spec('long',o,[],160)]).flat();
const test=both(o=>[
 spec('in',o,[[40,0,-1]]),spec('out',o,[[40,0,1]]),
 spec('early',o,[[21.125,1,0]]),spec('late',o,[[51.8125,-1,0]]),
 spec('diagonal',o,[[30.375,.6,.8]]),spec('repeat',o,[[17.2,-.6,.3],[34.9,.7,-.7],[46,.6,-.4]]),
 spec('smallBoost',o,[[40,.1,0]]),spec('smallBrake',o,[[40,-.1,0]]),
 spec('largeBoost',o,[[40,10,0]]),spec('largeBrake',o,[[40,-10,0]]),
 spec('near',o*.45,[[25.25,.8,-.6]]),spec('far',o*1.65,[[43.75,-.8,.6]]),
 spec('extended',o,[],240)]).flat();
const jobs=Number(process.env.LUNA_WORKERS||6);
if(!isMainThread)parentPort.on('message',([j,a])=>{
 let results=a.cases.map(s=>flight({...s,step:a.step},a.genes));
 parentPort.postMessage([j,results]);
});
async function pool(work){
 if(!(Number.isInteger(jobs)&&jobs>=1&&jobs<=8))throw Error('workers');
 const workers=Array.from({length:Math.min(jobs,work.length)},()=>new Worker(__filename));
 try{return await new Promise((resolve,reject)=>{
  let index=0,cnt=0;const result=new Array(work.length);
  function give(w){if(index<work.length){const i=index++;w.postMessage([i,work[i]])}}
  for(const w of workers){
   w.on('error',reject);
   w.on('message',([j,res])=>{result[j]=res;if(++cnt===work.length)resolve(result);else give(w)});
   give(w);
  }
 })}finally{await Promise.all(workers.map(w=>w.terminate()))}
}
function score(rows){
 const loss=rows.map(r=>Math.max(r.peak/1000,r.speed/50));
 return .72*Math.max(...loss)+.28*loss.reduce((a,b)=>a+b,0)/rows.length;
}
const round=x=>Math.round(x*1e7)/1e7;
async function evolve(name,pop,mutation,scenarios,rounds=4){
 let history=[],seed=382197;
 const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 const size=pop.length;
 for(let i=0;i<rounds;i++){
   const response=await pool(pop.map(genes=>({cases:scenarios,step:i===rounds-1?2:6,genes})));
   let rank=pop.map((genes,j)=>({genes,score:score(response[j]),passes:response[j].filter(v=>v.pass).length})).sort((a,b)=>a.score-b.score);
   console.log(name,i,rank[0]);
   history.push({round:i+1,step:i===rounds-1?2:6,rank});
   if(i===rounds-1)break;
   pop=rank.slice(0,6).map(v=>v.genes);
   if(i<rounds-2)while(pop.length<size)pop.push(mutation(rank[Math.floor(rand()*6)].genes,()=>2*rand()-1,i));
 }
 save(name+'-search',history);
 return history.at(-1).rank[0].genes;
}
function metrics(rows){return {n:rows.length,pass:rows.filter(r=>r.pass).length,maxM:Math.max(...rows.map(r=>r.peak)),maxMMs:Math.max(...rows.map(r=>r.speed))}}
function one(phase,controller,s,g,step,res){
 return {phase,controller,scenario:s.id,offset_m:s.offset,kicks_lap_tangent_radial_mm_s:JSON.stringify(s.kicks),laps:s.laps,step_s:res.dt,ppm:s.ppm||0,clock_s:s.clock||0,jitter_s:s.jitter||0,seed:s.seed||8043,cal:s.cal||false,peak_m:res.peak,peak_mm_s:res.speed,passed:res.pass,radial_at_speed_peak_mm_s:res.vr,along_at_speed_peak_mm_s:res.vt,peak_speed_lap:res.speedAt,last_violation_lap:res.lastBad,estimated_ppm:res.driftEstimate};
}
async function compare(phase,methods,sets,step=2){
 let tasks=[],meta=[];
 for(const [label,make] of Object.entries(methods))for(const [group,scenarios] of Object.entries(sets)){
  for(const c of scenarios){
   const {s,genes}=make(c);
   meta.push({label,group,s,genes});tasks.push({cases:[s],step,genes});
  }
 }
 const rows=await pool(tasks),summary={};const all=[];
 for(const [key] of Object.entries(methods)){
  summary[key]={};
  for(const group of Object.keys(sets)){
   const filtered=rows.filter((r,j)=>meta[j].label===key&&meta[j].group===group).flat();
   summary[key][group]=metrics(filtered);
  }
 }
 meta.forEach(({label,group,s,genes},i)=>all.push({group,...one(phase,label,s,genes,step,rows[i][0])}));
 csv('phase'+phase,all);
 return {summary,all};
}
const fixed=genes=>s=>({s,genes});
async function p98(){
 let pop=[base];
 for(const gain of [.024,.042,.075])for(const damp of [.24,.46,.7,1.02])for(const span of [31,46])pop.push({...base,gain,damp,span});
 const clamp=(v,a,b)=>round(Math.min(b,Math.max(a,v)));
 const top=await evolve('phase098',pop,(g,r,i)=>({...g,bias:clamp(g.bias+r()*.33/(i+1),50,54),gain:clamp(g.gain*(1+.6*r()),.008,.2),damp:clamp(g.damp*(1+.45*r()),.1,1.6),span:clamp(g.span+r()*6,16,46)}),train,5);
 save('genes098',top);
 const sets={training:train,unseen:test.filter(s=>!s.id.startsWith('large')&&s.laps===80),large:test.filter(s=>s.id.startsWith('large')),extended:test.filter(s=>s.laps>80)};
 const result=await compare('098',{original:fixed(base),evolved:fixed(top)},sets);
 const verify=await compare('098-step1',{original:fixed(base),evolved:fixed(top)},{training:train,unseen:sets.unseen},1);
 const checks=verify.all.map(row=>{
  const a=result.all.find(v=>v.controller===row.controller&&v.scenario===row.scenario);
  return {name:row.scenario,same:a.passed===row.passed,dd:Math.abs(a.peak_m-row.peak_m),dv:Math.abs(a.peak_mm_s-row.peak_mm_s)}
 });
 const stability={n:checks.length,changed:checks.filter(x=>!x.same),maxDiffM:Math.max(...checks.map(x=>x.dd)),maxDiffMMs:Math.max(...checks.map(x=>x.dv))};
 const report={base,top,summary:result.summary,stability};
 save('summary098',report);
 console.log(JSON.stringify(report));
}
module.exports={train,test,one,both,compare,fixed,evolve,pool,spec,save,csv,metrics};
if(isMainThread&&require.main===module)p98().catch(e=>{console.error(e);process.exitCode=1});
