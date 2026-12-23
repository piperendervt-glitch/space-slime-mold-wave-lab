'use strict';
const {Worker,isMainThread,parentPort}=require('node:worker_threads');
const {run,output,N,T,V,authority}=require('./forward.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const stop=()=>Date.now()>=Date.parse('2026-12-23T11:55:00+09:00')||['../noon-20261223/STOP','STOP'].some(p=>fs.existsSync(path.join(output,p)));
const batch=[];
const options={
 clean:{rounds:16,loss:0,resolution:0},
 realisticTest:{rounds:24,loss:.05},lowBudget:{rounds:16,loss:.05},
 frequentLoss:{rounds:24,loss:.3},coarse:{rounds:24,loss:.05,resolution:10},
 cutOne:{rounds:40,loss:.05,broken:[0]},cutTwo:{rounds:40,loss:.05,broken:[0,16]},
 cutTwoOff:{rounds:40,loss:.05,broken:[0,16],miss:'off'}
};
for(const earthStrength of [0,1])for(const [name,network] of Object.entries(options))for(const common of [-2000,2000])
 for(const seed of [61931,62231,62323,62567]){
  batch.push({name,spec:{mode:'corrected',earthStrength,network,common,lag:2,steps:2048,laps:540,seed,absorb:.001,trace:seed===61931}});
 }
function save(file,obj){
 const tmp=path.join(output,file+'.tmp');fs.writeFileSync(tmp,typeof obj==='string'?obj:JSON.stringify(obj)+'\n');fs.renameSync(tmp,path.join(output,file));
}
async function main(){
 const compare={earthStrength:0,mode:'corrected',common:-2000,laps:20,steps:2048};
 const a=require('./movingSun.cjs').run(compare),b=run({...compare,absorb:null});
 assert(Math.abs(a.targetRmsM-b.targetRmsM)<.01);
 assert.throws(()=>run({absorb:.9,rhoMax:.3,laps:1}));
 const dark=run({earthStrength:0,mode:'off',absorb:0,common:0,ripple:0,laps:30,steps:2048});
 assert(dark.targetRmsM<.01&&dark.maxVelLast<.0001);
 const no=run({earthStrength:0,mode:'off',absorb:0,common:-2000,ripple:0,laps:30,steps:2048});
 assert(Math.abs(no.commonRmsM-2000)<.01);
 console.log('PASS optical constraints, opaque equivalence, drifting and aligned transparent controls');
 const {makeNetwork}=require('./flood.cjs');
 for(const [broken,rounds,expected] of [[[],15,0],[[],16,32],[[0],31,32],[[0,16],40,0]]){
  const net=makeNetwork({rounds,broken,loss:0,resolution:0});
  net.apply(Array.from({length:32},(_,i)=>[i,1,0]));
  assert.equal(net.metrics().fresh,expected);
 }
 const target={mode:'corrected',steps:1024,laps:60,lag:2,absorb:.001,common:-2000};
 assert(Math.abs(run(target).targetRmsM-run({...target,network:options.clean}).targetRmsM)<1e-5);
 console.log('Multi-hop connected, single/double break, no-loss equivalence PASS');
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
    if(count%50===0)console.log('Peer forwarding',count,'/',batch.length);
   }
  }));
 }finally{await Promise.all(pool.map(w=>w.terminate()))}
 save('results.json',data.filter(Boolean));save('traces.json',series.sort((a,b)=>a.key-b.key));
 const cols=Object.keys(data[0]);save('results.csv',[cols,...data.filter(Boolean).map(r=>cols.map(k=>r[k]))].map(a=>a.join(',')).join('\r\n')+'\r\n');
 save('progress.json',{count,of:batch.length,at:Date.now()});console.log('Saved',count);
}
if(!isMainThread)parentPort.on('message',spec=>parentPort.postMessage(run(spec)));
else main().catch(e=>{console.error(e);process.exitCode=1});