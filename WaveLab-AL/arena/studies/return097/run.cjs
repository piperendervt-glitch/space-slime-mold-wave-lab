'use strict';
// One post-search batch, invoked once after the parent process has exited.
// No files are written to the search directory; no watchdog or new search.
const {Worker,isMainThread,parentPort}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {ready,input,out,json}=require('./gate.cjs');
const {monitor,pair,days,day,directions,radius,stayDays}=require('./measure.cjs');
const E=require('./flight.cjs');
const orig=require('../../sunFlight.js');
const scenarios=[0,-0.4];
const modes=['free','frozen','gravity','memoryOff'];
const grids=[{dt:15,res:1440,levels:8},{dt:7.5,res:2880,levels:12}];
const written=f=>path.join(out,f);
function cancelled(){return [input,out].some(p=>fs.existsSync(path.join(p,'STOP')))}
function checkSolver(g){
 const model=orig.compile(g,720,4),o={model,dt:15,days:2,scenario:{dv:-.4,offset:50}};
 const m=monitor();
 assert.deepEqual(E.run(g,{...o,observer:m.visit}),orig.run(g,o),'Unshifted engine drift');
 for(const [,x,z] of directions){
  const s={dv:0,radial:0,offset:x,outwardKm:z};
  const t=E.run(g,{scenario:s,dt:15,days:1/24,model}).rows[0];
  assert.equal(t.p[0],x*1000);assert.equal(t.p[2],z*1000);
  assert.equal(t.v[0],0);assert.equal(t.v[2],0);
 }
}
let cache,cacheKey;
function solve(job){
 const {id,g,mode,dv,dt,res,levels,direction,offset,outwardKm}=job;
 const key=id+'|'+dt;
 if(key!==cacheKey){cache=E.compile(g,res,levels);cacheKey=key}
 const m=monitor();
 const r=E.run(g,{scenario:{dv,radial:0,offset,outwardKm},model:cache,mode,
  days,dt,limit:radius,observer:m.visit,record:false,stop:false});
 const data=m.result(r.cut);
 assert.equal(data.daily[0][0],offset);
 assert.equal(data.daily[0][1],outwardKm);
 assert.equal(data.daily[0][2],dv);
 assert.equal(data.daily[0][3],0);
 if(!r.cut){assert.equal(r.days,days);assert.equal(data.daily.length,days+1)}
 assert(Math.abs(data.endKm-r.end)<1e-7);
 return {id,mode,dv,dt,res,levels,direction,offset,outwardKm,cut:r.cut,maxKm:r.max,rmsKm:r.rms,...data};
}
if(!isMainThread)parentPort.on('message',job=>parentPort.postMessage(solve(job)));
function save(f,obj){
 const file=written(f);
 const tmp=file+'.'+process.pid+'.tmp';
 fs.writeFileSync(tmp,typeof obj==='string'?obj:JSON.stringify(obj,null,2)+'\n');
 fs.renameSync(tmp,file);
}
function finalize(rows){
 const same=(r,q)=>r.id===q.id&&r.mode===q.mode&&r.dv===q.dv;
 const main=rows.map(r=>{
  const b=rows.find(q=>same(r,q)&&q.dt===r.dt&&q.direction==='center');
  const other=rows.find(q=>same(r,q)&&q.dt!==r.dt&&q.direction===r.direction);
  const {daily,...reduced}=r;
  const agree=r.complete&&other.complete&&r.held30===other.held30&&r.final30===other.final30&&
    (r.firstEntryD===null)===(other.firstEntryD===null);
  return {...reduced,...pair(r,b),agree};
 });
 save('metrics.json',main);
 const keys=Object.keys(main[0]);
 save('metrics.csv',[keys,...main.map(r=>keys.map(k=>r[k]??''))].map(row=>row.join(',')).join('\r\n')+'\r\n');
 save('daily.json',JSON.stringify({columns:['xKm','zKm','vxMps','vzMps'],dayStep:1,
  rows:rows.map(({id,mode,dv,dt,direction,daily})=>({id,mode,dv,dt,direction,daily}))}));
 return main;
}
async function run(){
 const {s,candidates}=ready();
 const workers=6;
 const started=new Date().toISOString();
 const jobs=[];
 for(const {id,g} of candidates)for(const grid of grids)for(const dv of scenarios)
  for(const mode of modes)for(const [direction,offset,outwardKm] of directions)
   jobs.push({id,g,mode,dv,...grid,direction,offset,outwardKm});
 const manifest={started,search:{generation:s.generation,flights:s.flights,errors:s.errors,
  status:s.status,updated:s.updated,id:s.hall[0].id,source:s.fingerprint},cases:candidates.map(({id,g,gen})=>({id,g,gen})),
  days,radius,stayDays,directions,grids,modes,scenarios,workers,node:process.version,total:jobs.length};
 // An existing output directory is never reused, even on failure.
 fs.mkdirSync(out);
 let count=0;
 function progress(status,extra={}){save('progress.json',{status,started,updated:new Date().toISOString(),count,total:jobs.length,...extra})}
 const team=[];
 try{
  save('manifest.json',manifest);progress('checking');
  for(const c of candidates)checkSolver(c.g);
  ready();
  console.log('Source finished. Model parity and all direction checks passed.',JSON.stringify(manifest.search),jobs.length,'trials');
  let head=0;const rows=[];
  progress('running');
  for(let i=0;i<workers;i++)team.push(new Worker(__filename));
  await Promise.all(team.map(async w=>{
   while(head<jobs.length){
    if(cancelled())throw Error('STOP');
    const i=head++,job=jobs[i];
    const r=await new Promise((resolve,reject)=>{
     function fail(err){w.off('message',receive);reject(err)}
     function receive(v){w.off('error',fail);resolve(v)}
     w.once('message',receive);w.once('error',fail);w.postMessage(job);
    });
    rows[i]=r;
    count++;progress('running');
    if(count%10===0)console.log(new Date().toISOString(),count,'/',jobs.length);
   }
  }));
  if(cancelled())throw Error('STOP');
  assert.equal(count,jobs.length);
  const result=finalize(rows);
  const flags=result.filter(r=>!r.agree||!r.complete).length;
  progress('finished',{flags,cut:result.filter(r=>r.cut).length});
  console.log('Complete',count,'flags',flags);
 }catch(e){
  progress(e.message==='STOP'?'stopped':'error',{error:e.message});throw e;
 }finally{await Promise.all(team.map(w=>w.terminate()))}
}
if(isMainThread&&require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});