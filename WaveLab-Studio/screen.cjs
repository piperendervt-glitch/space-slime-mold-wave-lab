// Negative controls: count raw successes without ever selecting or learning a shape.
// Exactly one grating and one unconstrained 4x4 tile per optical path.
'use strict';
const P=require('./physics.js'),S=require('./studio-core.js'),fs=require('node:fs'),assert=require('node:assert/strict');
const csv=['mission,shape_seed,ok,hold_max_mm,final_mm,settled_s'];
for(let m of S.missions){
 let count=0,loss=[];
 const c={...P.defaults,...m.params};
 for(let seed=1;seed<=100;seed++){
  const h=Array(512);
  let v=P.make('random',seed,65537);
  for(let i=0;i<16;i++){
   let lower=(i%4+(i>>2))%2===0;
   for(let l of [0,1]){
    const kind=l===+!lower?(lower?'input':'output'):'neural';
    let tile=S.pattern(kind,{dir:Math.floor(v[i]*8)*45,period:2+Math.floor(v[16+i]*3),phase:Math.floor(v[32+i]*4)/4,depth:.5+.5*v[48+i],seed:seed*32+i,levels:c.levels});
    h.splice(256*l+16*i,16,...tile)
   }
  }
  const sim=P.simulate(c,h),j=S.judge(m,sim,c);
  assert.equal(sim.stats.ok,j.ok);count+=Number(j.ok);loss.push(j.tailMax);
  csv.push([m.id,seed,+j.ok,j.tailMax,j.final,j.settle].join(','))
 }
 loss.sort((a,b)=>a-b);
 console.log(m.id,count+'/100', 'min',loss[0],'median',.5*(loss[49]+loss[50]),'max',loss.at(-1));
}
fs.writeFileSync('checks/studio-random.csv',csv.join('\n')+'\n')

