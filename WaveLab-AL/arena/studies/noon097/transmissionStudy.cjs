'use strict';
const {Worker,isMainThread,parentPort}=require('node:worker_threads');
const {run,output,N,T,V,authority}=require('./transmission.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stop=()=>Date.now()>=Date.parse('2026-12-23T11:55:00+09:00')||['../noon-20261223/STOP','STOP'].some(p=>fs.existsSync(path.join(output,p)));
const cases={transparent:{absorb:0},loss001:{absorb:.001},loss005:{absorb:.005},loss01:{absorb:.01},loss05:{absorb:.05},
 loss10:{absorb:.10},loss30:{absorb:.3},opaque:{absorb:null},noControl:{mode:'off'},neighborOnly:{mode:'meanRange'},
 ownShadow:{mode:'shadow'},unadjusted:{mode:'averaged'},slow10m:{responseS:600},slow30m:{responseS:1800},slow60m:{responseS:3600},
 clock01:{clock:.1},clock1:{clock:1},noisy:{noise:1,rangeSigma:10},sharedErrors:{rangeBias:10},lowReflect:{rhoMax:.08},
 delay:{lag:4},diffSpeed:{dv:.001},highDiff:{dv:.01},largerSpread:{ripple:1500},lowerLight:{light:.8},upperLight:{light:1.2},
 fine:{steps:4096},coarse:{steps:1024}};
const batch=[];
for(const [name,params] of Object.entries(cases)){
 for(const common of [-2000,2000])for(const seed of [61931,62231,62323,62567]){
  batch.push({name,spec:{mode:'corrected',lag:2,steps:2048,laps:540,seed,common,absorb:.001,trace:seed===61931,...params}});
 }
}
for(const seed of [61931,62323])for(const mode of ['corrected','off'])for(const sign of [-1,1]){
 for(const [name,options] of Object.entries({radial:{radiusM:2000*sign},radial10:{radiusM:10*sign},tangential:{kick:.01*sign},
      ejection:{release:sign*.01},initial5km:{common:5000*sign},initial10km:{common:10000*sign}})){
  batch.push({name:name+'_'+mode,spec:{mode,common:0,lag:2,laps:540,seed,steps:2048,absorb:.001,...options}});
 }
}
function save(file,obj){
 const tmp=path.join(output,file+'.tmp');fs.writeFileSync(tmp,typeof obj==='string'?obj:JSON.stringify(obj)+'\n');fs.renameSync(tmp,path.join(output,file));
}
async function main(){
 const compare={mode:'corrected',common:-2000,laps:20,steps:2048};
 const a=require('./movingSun.cjs').run(compare),b=run({...compare,absorb:null});
 assert(Math.abs(a.targetRmsM-b.targetRmsM)<.01);
 assert.throws(()=>run({absorb:.9,rhoMax:.3,laps:1}));
 const dark=run({mode:'off',absorb:0,common:0,ripple:0,laps:30,steps:2048});
 assert(dark.targetRmsM<.01&&dark.maxVelLast<.0001);
 const no=run({mode:'off',absorb:0,common:-2000,ripple:0,laps:30,steps:2048});
 assert(Math.abs(no.commonRmsM-2000)<.01);
 console.log('PASS optical constraints, opaque equivalence, drifting and aligned transparent controls');
 if(stop())throw Error('stop');
 fs.mkdirSync(output);save('manifest.json',{N,T,V,authority,batch});
 const pool=[],data=[],series=[];let next=0,count=0;
 try{
  for(let i=0;i<2;i++)pool.push(new Worker(__filename));
  await Promise.all(pool.map(async w=>{
   while(next<batch.length&&!stop()){
    const key=next++,job=batch[key];
    const result=await new Promise((ok,no)=>{
     function error(e){w.off('message',receive);no(e)}
     function receive(r){w.off('error',error);ok(r)}
     w.once('message',receive);w.once('error',error);w.postMessage(job.spec);
    });
    const {series:trace,...r}=result;
    data[key]={key,name:job.name,...r};
    if(trace)series.push({key,name:job.name,common:job.spec.common,trace});
    count++;
    if(count%10===0){save('progress.json',{count,of:batch.length,at:Date.now()});save('snapshot.json',data.filter(Boolean))}
    if(count%50===0)console.log('Transmission',count,'/',batch.length);
   }
  }));
 }finally{await Promise.all(pool.map(w=>w.terminate()))}
 save('results.json',data.filter(Boolean));save('traces.json',series.sort((a,b)=>a.key-b.key));
 const cols=Object.keys(data[0]);save('results.csv',[cols,...data.filter(Boolean).map(r=>cols.map(k=>r[k]))].map(a=>a.join(',')).join('\r\n')+'\r\n');
 save('progress.json',{count,of:batch.length,at:Date.now()});console.log('Saved',count);
}
if(!isMainThread)parentPort.on('message',spec=>parentPort.postMessage(run(spec)));
else main().catch(e=>{console.error(e);process.exitCode=1});