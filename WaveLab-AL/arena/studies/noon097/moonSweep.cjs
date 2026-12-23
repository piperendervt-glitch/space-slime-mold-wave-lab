'use strict';
const {run,N,R,T,V,authority,output}=require('./moonLoop.cjs');
const fs=require('node:fs'),path=require('node:path');
const modes=['off','range','meanRange','shadow','shared','averaged','corrected'];
const batch=[];
for(const common of [2000,-2000]){
 for(const mode of modes)for(let k=0;k<8;k++)batch.push({tag:'nominal',mode,common,seed:551+173*k,steps:2048,trace:k===0});
 for(const steps of [1024,4096])for(const mode of ['off','shared','averaged','corrected'])batch.push({tag:'resolution',steps,mode,common});
 for(const [tag,change] of Object.entries({bias:{clock:1},timeNoise:{noise:1},rangeNoise:{rangeSigma:10},injection:{dv:.001},
    lag:{lag:3},largeDrift:{dv:.01},spread:{ripple:1000},weakLight:{light:.8},brightLight:{light:1.2}})){
  for(const mode of ['off','corrected'])for(let k=0;k<3;k++)batch.push({tag,mode,common,steps:2048,seed:1907+109*k,...change});
 }
}
if(Date.now()>=Date.parse('2026-12-23T11:55:00+09:00'))throw Error('End');
fs.mkdirSync(output);
const save=(k,obj)=>fs.writeFileSync(path.join(output,k),typeof obj==='string'?obj:JSON.stringify(obj,null,2)+'\n',{flag:'wx'});
save('manifest.json',{N,R,T,V,authority,batch});
const data=[],series=[];
for(const {tag,...args} of batch){
 if(Date.now()>=Date.parse('2026-12-23T11:55:00+09:00')||['../noon-20261223/STOP','STOP'].some(p=>fs.existsSync(path.join(output,p))))break;
 const {series:trace,...row}=run(args);data.push({tag,...row});
 if(trace)series.push({mode:args.mode,common:args.common,trace});
 if(data.length%50===0)console.log(data.length,'/',batch.length,new Date().toISOString());
}
save('results.json',data);save('traces.json',series);
const cols=Object.keys(data[0]);save('results.csv',[cols,...data.map(d=>cols.map(k=>d[k]))].map(a=>a.join(',')).join('\r\n')+'\r\n');
console.log('finished',data.length);