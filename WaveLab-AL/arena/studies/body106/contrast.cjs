'use strict';
// Follow-up after viewing the 16 conditions. Same seed, no re-tuning or new independent sample.
const {pool,csv,save}=require('./pool.cjs');
const {cases,validate}=require('./study.cjs');
const {trial}=require('./trial.cjs');
function replayFor(t){
  return trial({...t,trace:true,dv:0,normal:0,kickSpin:[0,0,0]}).events.map(x=>x.route);
}
async function main(){
 const rows=[];
 for(const q of validate().filter(t=>t.name==='hold_active')){
   for(const rail of [.02,.12])rows.push({...q,rail,name:'gain'+rail,caseId:q.caseId+'_g'+rail});
   for(const [name,edit] of Object.entries({locked:{centerLock:true},silent:{mode:'sham'},quick:{railTau:30}})){
     rows.push({...q,...edit,name,caseId:q.caseId+'_'+name});
   }
 }
 const active=cases().filter(t=>['spinKick','lateKick','bigPulse'].includes(t.name));
 const replays=active.map(q=>({...q,name:q.name+'_replay',caseId:q.caseId+'_replay',replay:replayFor(q)}));
 csv('schedule',replays.flatMap(t=>t.replay.map((route,i)=>({caseId:t.caseId,turn:i+1,route}))));
 const flights=await pool([...rows,...active,...replays]);
 csv('contrast',flights.map(({replay,...row})=>row));
 let stats={};
 for(const L of [4,24]){
   const ss=flights.filter(r=>r.L_mm===L);
   const base=ss.filter(r=>r.name==='gain'+(L===4?.02:.12));
   const group=stats[L]={};
   for(const name of new Set(ss.map(r=>r.name))){
     const cases=ss.filter(r=>r.name===name);
     const worst=k=>Math.max(...cases.map(r=>r[k]));
     group[name]={n:cases.length,both:cases.filter(r=>r.both).length,aligned:cases.filter(r=>r.aligned).length,orbit:cases.filter(r=>r.orbit).length,
        peakM:worst('peakM'),peakV:worst('peakV'),tailAxis:worst('tailAxis'),tailRate:worst('tailRate')};
     if(cases.length===16)Object.assign(group[name],{changed:cases.filter((r,i)=>r.both!==base[i].both).length,
       faster:cases.filter((r,i)=>r.peakV<base[i].peakV).length,avgV:cases.reduce((a,b)=>a+b.peakV,0)/16});
     console.log(L,name,...Object.values(group[name]).map(x=>+x.toFixed(5)));
   }
 }
 save('contrast',stats);
}
module.exports={replayFor};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
