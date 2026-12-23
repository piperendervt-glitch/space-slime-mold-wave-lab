'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {fly}=require('./longFlight.cjs');
const {build,dirs,primary,ids}=require('./plan.cjs');
const root=path.resolve(__dirname,'../../../../verify-sun097/noon-chain-20261223');
const stopped=()=>fs.existsSync(path.join(root,'STOP'))||fs.existsSync(path.join(root,'..','noon-20261223','STOP'));
const names=ids.slice(1);
const deadline=Date.parse('2026-12-23T11:58:00+09:00');
const settings={off:{gain:0,damping:0},pull:{gain:1,damping:.25},push:{gain:-1,damping:-.25},strong:{gain:5,damping:2},rev:{gain:-5,damping:-2},rate:{gain:0,damping:2},rateRev:{gain:0,damping:-2},range:{gain:3,damping:0},rangeRev:{gain:-3,damping:0}};
const cfgFor=(l,L=10000)=>l.includes('train')?{...build('pairr',L),layout:l,lineMg:l.startsWith('u')?0:.01}:build(l,L);
if(!isMainThread)parentPort.on('message',job=>{try{parentPort.postMessage(fly(job,new Int32Array(workerData)))}catch(e){parentPort.postMessage({error:e.stack})}});
async function run(){
 if(stopped()||Date.now()>=deadline)throw Error('stopped');
 fs.mkdirSync(root);const pool=[],flag=new Int32Array(new SharedArrayBuffer(4));let count=0;
 const save=(file,v)=>{const p=path.join(root,file);fs.writeFileSync(p+'.tmp',JSON.stringify(v));fs.renameSync(p+'.tmp',p)};
 const check=()=>{if(stopped()||Date.now()>=deadline)Atomics.store(flag,0,1)};
 const timer=setInterval(check,3000);
 async function batch(tag,jobs){
  let ix=0;const rows=[];
  console.log(tag,jobs.length);
  await Promise.all(pool.map(async w=>{
   while(ix<jobs.length){
    check();if(Atomics.load(flag,0))throw Error('stop');
    const i=ix++,job=jobs[i];
    const r=await new Promise((ok,no)=>{
     function fail(e){w.off('message',got);no(e)}
     function got(r){w.off('error',fail);ok(r)}
     w.once('message',got);w.once('error',fail);w.postMessage(job);
    });
    if(r.error)throw Error(r.error);
    const {cfg,label,peer}=job;
    rows[i]={tag,layout:cfg.layout,spacingM:cfg.spacingM,lineMg:cfg.lineMg,label,peer,...r};
    count++;
    if(count%10===0)save('progress.json',{tag,count,at:Date.now()});
   }
  }));
  save(tag+'.json',rows);return rows;
 }
 try{
  for(let i=0;i<2;i++)pool.push(new Worker(__filename,{workerData:flag.buffer}));
  const base=JSON.parse(fs.readFileSync(path.join(root,'..','noon-peer-20261223','scale.json'),'utf8'));
  const cases=base.filter(r=>!r.layout.startsWith('u')).map(({layout,label,peer,dir,dv,dt,days})=>({cfg:cfgFor(layout),label,peer,dir,dv,dt,days}));
  assert.equal(cases.length,96);
  const corrected=await batch('solver',cases);
  const other=await batch('smaller',cases.map(q=>({...q,dt:15,res:1440,levels:8})));
  console.log('convergence check',corrected.filter(r=>r.cut==='projection').length,other.filter(r=>r.cut==='projection').length);
  const stress=cases.filter(q=>q.dv===0).map(q=>({...q,dt:15,res:1440,levels:8,dv:.4}));
  await batch('opposite',stress);
  save('progress.json',{tag:'finished',count,at:Date.now()});console.log('done',count);
 }finally{clearInterval(timer);await Promise.all(pool.map(w=>w.terminate()))}
}
if(isMainThread&&require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});