/* A generation is a set of new bench tests, never a mid-flight velocity reset.
   Neighbours exchange immutable two-layer masks at the launch plane in parallel. */
const School=(()=>{
'use strict';
const M=typeof ArenaModel==='undefined'?require('./model.js'):ArenaModel;
const range=106, attempts=4;
const valid=h=>Array.isArray(h)&&h.length===512&&h.every(v=>Number.isFinite(v)&&0<=v&&v<=1);
const better=(a,b)=>a.reached!==b.reached?a.reached:a.error<b.error-1e-9;
function neighbours(units){
 const pairs=[];
 for(const a of units)if(a.kind===2)for(const b of units){
  if(b.kind!==2||a.id>=b.id)continue;
  if(Math.hypot(a.p[0]-b.p[0],a.p[1]-b.p[1])<=range)pairs.push([a.id,b.id]);
 }
 return pairs;
}
function evolve({missionId,units,radio=true}){
 const m=M.missions.find(q=>q.id===missionId);
 const population=new Map(),changes=[];
 for(const a of units){
  const step=a.generation*attempts;
  const r=a.active?M.train(a.h,m,a.id+a.generation*10007,attempts,step,a.locks||0).after:M.solve(a.h,m);
  population.set(a.id,r);
 }
 // Synchronous, one hop. Neither omniscient scoring nor chain propagation.
 const pairs=radio?neighbours(units):[];
 for(const a of units)if(a.active){
  let best=population.get(a.id),source=null;
  for(const [i,j] of pairs){
   if(i!==a.id&&j!==a.id)continue;
   const other=i===a.id?j:i;
   const received=population.get(other).h;
   const trial=M.solve(a.locks?received.map((v,k)=>a.locks&(1<<(k>>8))?a.h[k]:v):received,m,a.p);
   if(better(trial,best)){source=other;best=trial}
  }
  changes.push({id:a.id,h:best.h,source});
 }
 return changes;
}
return {valid,neighbours,evolve,attempts,range};
})();
if(typeof module!=='undefined')module.exports=School;
