'use strict';
const {run,output,authority,T}=require('./movingSun.cjs');
const {run:prior}=require('./moonLoop.cjs');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const params={common:2000,mode:'corrected',steps:1024};
for(const mode of ['off','corrected']){
 const base=prior({...params,mode}),a=run({...params,mode,sunMotion:0});
 assert(Math.abs(base.targetRmsM-a.targetRmsM)<.1);
}
for(const common of [-2000,2000]){
 const a=run({mode:'off',common,ripple:0,noise:0,light:0,steps:2048,trace:true,laps:12});
 assert(Math.abs(a.series.at(-1).measuredM-common)<.02);assert(Math.abs(a.commonRmsM-2000)<.02);
}
console.log('Moving Sun parity and signed shadow times pass.');
const configs={
 fixed:{mode:'off'},peerOnly:{mode:'meanRange'},shadowOnly:{mode:'shadow'},uncorrected:{mode:'averaged'},
 corrected:{},fast:{responseS:600},medium:{responseS:1800},slow:{responseS:3600},
 bias1s:{clock:1},biasPoint1:{clock:.1},noisy:{noise:1,rangeSigma:10},coherent:{rangeBias:10},
 lag3:{lag:4},quiet:{rangeSigma:0,noise:0},halfSignal:{light:.5},
 drift:{dv:.001},driftFast:{dv:.01},misfold:{ripple:2000},zero:{ripple:0},
 coarse:{steps:1024},finer:{steps:4096}
};
const list=[],trace=[];
const jobs=[];
for(const [tag,over] of Object.entries(configs))for(const common of [-2000,2000])for(const seed of [2301,2391,2917,3889]){
 jobs.push({tag,spec:{steps:2048,common,seed,mode:'corrected',lag:2,...over,trace:seed===2301}});
}
const stop=()=>Date.now()>=Date.parse('2026-12-23T11:55:00+09:00')||['../noon-20261223/STOP','STOP'].some(p=>fs.existsSync(path.join(output,p)));
if(stop())throw Error('stop');
fs.mkdirSync(output);
function save(file,obj){fs.writeFileSync(path.join(output,file),typeof obj==='string'?obj:JSON.stringify(obj,null,2)+'\n',{flag:'wx'})}
save('conditions.json',{T,authority,jobs});
for(const {tag,spec} of jobs){
 if(stop())break;
 const {series,...data}=run(spec);list.push({tag,...data});
 if(series)trace.push({tag,common:spec.common,seed:spec.seed,series});
 if(list.length%40===0)console.log(list.length,new Date().toISOString());
}
const keys=Object.keys(list[0]);
save('results.json',list);save('results.csv',[keys,...list.map(d=>keys.map(k=>d[k]))].map(r=>r.join(',')).join('\r\n')+'\r\n');
save('traces.json',trace);console.log('Finished',list.length);