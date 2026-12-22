// Extend the selected passive descendants under training case 0. No reranking.
'use strict';
const assert=require('node:assert/strict');
const {pool,base,store,cases}=require('./sunSearch.cjs');
const {board}=require('./sunFinals.json');
const twin=board.find(a=>a.id==='D0805'),hex=board.find(a=>a.id==='D0310');
assert.equal(cases[0].dv,-.4);
const settings=[{dt:30,res:720,levels:4},{dt:15,res:1440,levels:8},{dt:7.5,res:2880,levels:12}];
async function main(){
 const queue=[];
 function add(entry,grid=1,mode='free',u=null){
  if(u!==null){
   const bias=Math.atanh(Math.max(-.999999999999,Math.min(.999999999999,u)));
   entry={...entry,g:{...entry.g,w:[0,0,0,bias]}};
  }
  queue.push({entry,days:3653,...settings[grid],ids:[0],which:[mode],u});
 }
 for(const grid of [2,1,0])for(const entry of [twin,base])add(entry,grid);
 add(twin,1,'memoryOff');add(twin,1,'frozen');add(hex);
 for(let i=-5;i<=5;i++)add(twin,1,'free',i/5);
 const workers=pool(6);
 try{
  const rows=(await workers.map(queue)).flat();
  const csv=['id,caseIndex,mode,constant_u,dt_s,angles,levels,days,cut,exit_10000km_d,exit_1000km_d,max_km,final_km,rms_km,inside_fraction,returns,max_deg_s,action_min,action_max'];
  rows.forEach((r,i)=>{
   const {dt,res,levels,u}=queue[i];
   assert.equal(r.id,queue[i].entry.id);
   assert.ok(r.cut||r.days===3653);
   if(u!==null)assert.ok(Math.abs(r.actionMin-u)<1e-7&&Math.abs(r.actionMax-u)<1e-7);
   csv.push([r.id,r.caseIndex,u===null?r.mode:'static',u,dt,res,levels,r.days,+r.cut,r.first,r.tight,r.max,r.end,r.rms,r.inside,r.returns,r.rate,r.actionMin,r.actionMax].join(','));
  });
  const out=csv.join('\n')+'\n';
  store('sunLong.csv',out);
  console.log(out);
 }finally{workers.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
