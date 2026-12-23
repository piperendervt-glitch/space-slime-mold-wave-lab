'use strict';
const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const {fly}=require('./peerFlight.cjs');
const {build,dirs,primary,ids}=require('./plan.cjs');
const root=path.resolve(__dirname,'../../../../verify-sun097/noon-peer-20261223');
const stopped=()=>fs.existsSync(path.join(root,'STOP'))||fs.existsSync(path.join(root,'..','noon-20261223','STOP'));
const names=ids.slice(1);
const deadline=Date.parse('2026-12-23T11:58:00+09:00');
const settings={off:{gain:0,damping:0},pull:{gain:1,damping:.25},push:{gain:-1,damping:-.25},strong:{gain:5,damping:2},rev:{gain:-5,damping:-2},rate:{gain:0,damping:2},rateRev:{gain:0,damping:-2},range:{gain:3,damping:0},rangeRev:{gain:-3,damping:0}};
const cfgFor=(l,L=10000)=>l.includes('train')?{...build('pairr',L),layout:l,lineMg:l.startsWith('u')?0:.01}:build(l,L);
function parity(){
 const baseline=require('./sim.cjs');
 for(const layout of ['pairx','upairr','star5','uchain3']){
  const job={dir:'behind',cfg:cfgFor(layout),days:5,dt:30,dv:-.4,track:true},a=baseline.fly(job),b=fly({...job,peer:settings.off});
  for(const k of Object.keys(a))assert.deepEqual(b[k],a[k],k);
 }
 const {newSensor}=require('./peer.cjs'),{make,compile}=require('./body.cjs'),cfg=cfgFor('upairr'),g=cfg.genomes[0],model=compile(g,720,4);
 const f=(x,z,vx,vz)=>{
  const a=make({g,model,x,z,vx,vz}),b=make({g,model,x:x+500,z:z+12000,vx:vx+.01,vz:vz+.1});
  const m=newSensor([a,b],cfg,settings.pull);m.tick();m.tick();return [a.bias,b.bias];
 };
 const base=f(0,0,0,0),common=f(2e6,-1e6,.1,.2);
 assert.notEqual(base[0],base[1]);for(let i=0;i<2;i++)assert(Math.abs(base[i]-common[i])<1e-10);
 console.log('Peer OFF parity and common offset invariance pass.');
}
if(!isMainThread)parentPort.on('message',job=>{try{parentPort.postMessage(fly(job,new Int32Array(workerData)))}catch(e){parentPort.postMessage({error:e.stack})}});
async function run(){
 parity();if(stopped()||Date.now()>=deadline)throw Error('stopped');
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
  const train=[];
  for(const l of names)for(const [label,peer] of Object.entries(settings))
   for(const [dir,dv] of [['center',0],['ahead',-.4],['behind',.4]])train.push({cfg:cfgFor(l),dir,dv,days:180,dt:30,label,peer});
  const rows=await batch('calibration',train),winners={};
  for(const l of names){
   const score=Object.keys(settings).map(name=>{
    const rr=rows.filter(r=>r.layout===l&&r.label===name);
    return {name,complete:rr.every(r=>!r.cut),rms:Math.sqrt(rr.reduce((s,r)=>s+r.rmseGapM**2,0)/rr.length)};
   });
   winners[l]=score.filter(s=>s.complete&&s.name!=='off').sort((a,b)=>a.rms-b.rms)[0]?.name||null;
  }
  save('settings.json',{settings,winners,primary});
  const holdout=[];
  for(const l of names){
   const label=winners[l];if(!label)continue;
   const active=settings[label];
   for(const [name,peer] of Object.entries({off:settings.off,ideal:active,noisy:{...active,sigmaM:1,sigmaV:.002,loss:.05},delayed:{...active,sigmaM:1,sigmaV:.002,loss:.05,delay:6}}))
    for(const [i,dir] of dirs.entries())for(const dv of [0,-.4,.4])
     holdout.push({cfg:cfgFor(l),dir,dv,days:365,dt:15,res:1440,levels:8,label:name,peer:{...peer,seed:3457+i*5+Math.round(dv*10)}});
  }
  await batch('check',holdout);
  const extra=[];
  for(const n of [8,16,32])for(const axis of ['x','r'])for(const prefix of ['u','']){
   const l=prefix+'train'+n+axis,ctrl=winners[prefix+(axis==='x'?'pairx':'chain3')];
   for(const [label,peer] of Object.entries({off:settings.off,transfer:{...settings[ctrl||'pull'],sigmaM:1,sigmaV:.002,loss:.05}}))
    for(const dir of dirs)for(const dv of [0,-.4])extra.push({cfg:cfgFor(l),dir,dv,label,peer,days:90,dt:30});
  }
  await batch('scale',extra);
  const fine=[];
  for(const l of names){
   const active=settings[winners[l]];if(!active)continue;
   for(const [name,peer] of Object.entries({off:settings.off,noisy:{...active,sigmaM:1,sigmaV:.002,loss:.05}}))
    for(const [i,dir] of dirs.entries())for(const dv of [0,-.4,.4])
     fine.push({cfg:cfgFor(l),dir,dv,label:name,peer:{...peer,seed:3457+i*5+Math.round(dv*10)},days:365,dt:7.5,res:2880,levels:12});
  }
  await batch('fine',fine);
  save('progress.json',{tag:'finished',count,at:Date.now()});console.log('done',count);
 }finally{clearInterval(timer);await Promise.all(pool.map(w=>w.terminate()))}
}
if(isMainThread&&require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});