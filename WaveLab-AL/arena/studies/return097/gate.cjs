'use strict';
const fs=require('node:fs'),path=require('node:path');
const project=path.resolve(__dirname,'../../../..');
const input=path.join(project,'verify-sun097','20261223');
const out=path.join(project,'verify-sun097','return-20261223');
const prior=path.join(project,'verify-spatial','night-pilot01');
const json=p=>JSON.parse(fs.readFileSync(p,'utf8').replace(/^\uFEFF/,''));
function state(p){
 const s=json(path.join(p,'status.json'));
 if(s.status!=='finished'||fs.existsSync(path.join(p,'STOP'))||fs.existsSync(path.join(p,'night.lock')))throw Error('Not finished or manually stopped: '+p);
 return s;
}
function ready(){
 const s=state(input);
 if(s.started!==1797954692338||s.seed!==971223||s.size!==48||s.errors!==0||
    s.until!==Date.parse('2026-12-23T09:00:00+09:00')||!Number.isSafeInteger(s.pid)||s.pid<=0)throw Error('Unexpected run or errors');
 if(Date.now()<s.until)throw Error('Still inside the search window');
 try{process.kill(s.pid,0);throw Error('Search process still present')}catch(e){if(e.code!=='ESRCH')throw e}
 state(prior);
 if(fs.existsSync(path.join(out,'STOP')))throw Error('Return study stopped');
 const best=json(path.join(input,'best.json'));
 if(best.generation!==s.generation||best.entries[0].id!==s.hall[0].id)throw Error('Inconsistent final best');
 const fetch=(gen,id)=>{
  const d=json(path.join(input,'generations',String(gen).padStart(6,'0')+'.json'));
  const e=d.entries.find(t=>t.id===id);
  if(d.generation!==gen||!e||e.gen!==gen||e.stage!==4||d.seed!==s.seed)throw Error('Missing completed finalist '+id);
  return e;
 };
 const top=best.entries[0];
 const candidates=[fetch(198,'N0009472')];
 if(top.id!==candidates[0].id)candidates.push(fetch(top.gen,top.id));
 require('node:assert/strict').deepEqual(candidates.at(-1).g,top.g);
 return {s,candidates};
}
module.exports={ready,project,input,out,json};