'use strict';
const {compare,fixed,train,both,spec,save}=require('./study.cjs');
const {base}=require('./flight.cjs');
const core=require('./genes100.json');
// Same net, launch split and routing loss as the evolved structure.
// Maintain thermal energy bookkeeping by sending unused power to the frame.
async function main(){
 const simple={...base,web:core.web,bias:core.bias};
 const sameLoss=s=>({s:{...s,material:{...s.material,efficiency:78*(1-core.physical.loss)}},genes:simple});
 const withoutMemory={...core,physical:{...core.physical,keep:0}};
 const withoutChange={...core,physical:{...core.physical,mix:1}};
 const groups={design:train};
 for(const [name,v,frac] of [['web',core.web,.1],['h',6,.1],['alpha',15,.1],['capacity',20,.1],['lag',8,.1],['rho',86,3/86]]){
   groups[name]=[-1,1].flatMap(sign=>both(o=>[0,1].map(j=>spec(name+(sign>0?'_high':'_low')+j,o,j?[[40,1,0]]:[],80,{material:{[name]:v*(1+sign*frac)}}))).flat());
 }
 for(const [id,d] of [['web_1pct',.01],['web_0.1pct',.001]])groups[id]=[-1,1].flatMap(sign=>both(o=>[0,1].map(j=>spec(id+(sign>0?'_high':'_low')+j,o,j?[[40,1,0]]:[],80,{material:{web:core.web*(1+sign*d)}}))).flat());
 const {summary}=await compare('103-flight',{twoChannel:fixed(core),oldSameEfficiency:sameLoss,noRetention:fixed(withoutMemory),noDelta:fixed(withoutChange)},groups);
 save('tolerance100',{summary,groups});
 console.log(JSON.stringify(Object.fromEntries(Object.entries(summary).map(([name,rec])=>[name,Object.values(rec).map(q=>q.pass)]))));
}
main().catch(e=>{console.error(e);process.exitCode=1});
