// Run with node studio-core-tests.cjs alongside physics.js and studio-core.js.
// All heights are learned from scratch. No stored trajectory or winner is read.
const assert=require('node:assert/strict');
const P=require('./physics.js'),S=require('./studio-core.js');
const shape=P.make('default'),locks=Array(512).fill(false);

for(const kind of ['input','output','lens','neural','flat']){
 for(const dir of [0,90,135,180,-90])for(const levels of [2,9,65]){
  const options={dir,levels,fill:.4,period:3.5,seed:1,depth:.62};
  const tile=S.pattern(kind,options);
  assert.equal(tile.length,16);
  assert.ok(tile.every(v=>v>=0&&v<=1&&Number.isInteger(v*(levels-1))));
  assert.deepEqual(tile,S.pattern(kind,{...options,phase:1}));
  assert.ok(S.pattern(kind,{...options,depth:0}).every(v=>v===0));
 }
}
assert.deepEqual(S.pattern('input').slice(0,4),[1,1,0,0]);
assert.deepEqual(S.pattern('input',{dir:90}),Array(8).fill(1).concat(Array(8).fill(0)));
assert.deepEqual(S.pattern('output',{levels:4}).slice(0,4),[0,1/3,2/3,1]);
assert.notDeepEqual(S.pattern('neural',{seed:0}),S.pattern('neural',{seed:1}));

function measure(m,c,h){
 const sim=P.simulate(c,h),j=S.judge(m,sim,c),fast=P.simulate(c,h,{fast:true});
 assert.equal(sim.stats.ok,j.ok);
 assert.equal(fast.stats.ok,j.ok);
 assert.equal(sim.rows.at(-1).dist,j.final);
 if(m.kind==='recover'){
  assert.deepEqual(S.judge(m,fast,c),j);
  assert.ok(sim.rows.some(r=>Math.abs(r.t-(c.duration-c.recoverHold))<1e-8));
  assert.equal(j.tailMax,sim.stats.tailMax);
 }
 for(const r of sim.rows){
  assert.ok(r.beam>=0&&r.beam<=c.watts+1e-8);
  assert.ok(P.len(r.F)<=2*(r.sun+r.beam)/299792458+1e-16);
  assert.ok(Math.abs(Math.hypot(...r.q)-1)<1e-10);
 }
 return j
}
console.log('id,training_seed,initial_tail_mm,coast_tail_mm,no_beam_tail_mm,learned_tail_mm,dt025_tail_mm,settled_s,final_mm,ok');
for(const m of S.missions){
 for(const seed of m.id==='limit'?[603,42]:[603]){
  // Hold the initial shape fixed when changing the optimiser's random seed.
  const c={...P.defaults,...m.params,seed},step=P.trainer(c,shape,locks);
  let result;
  for(let i=0;i<c.iterations;i++)result=step();
  assert.ok(result.loss<result.start);
  const h=result.best,original=measure(m,c,shape),trained=measure(m,c,h);
  const fine=measure(m,{...c,dt:.25},h);
  const coast=measure(m,{...c,beam:false,solar:false},h);
  const noBeam=measure(m,{...c,beam:false},h);
  assert.ok(!original.ok&&!noBeam.ok);
  assert.equal(trained.ok,m.id!=='limit'||seed===42);
  assert.equal(trained.ok,fine.ok);
  assert.ok(Math.abs(fine.tailMax-trained.tailMax)<.02);
  if(m.kind==='recover')assert.ok(!coast.ok&&trained.tailMax<coast.tailMax);
  if(m.id==='limit'&&seed===603){
   assert.ok(trained.final<c.tol&&trained.tailMax>c.tol);
   assert.ok(trained.settle>c.duration-c.recoverHold);
   assert.ok(P.simulate(c,h).rows.some(r=>r.shadowBy==='jupiter'));
  }
  console.log([m.id,seed,original.tailMax,coast.tailMax,noBeam.tailMax,trained.tailMax,fine.tailMax,trained.settle,trained.final,trained.ok].join(','));
 }
}
const m=S.missions.find(m=>m.id==='recover'),c={...P.defaults,...m.params,dt:7.3,recoverHold:121.2};
measure(m,c,shape);
for(const opts of [{alt:.01,dz:-20e3}, {recoverHold:c.duration+1}, {recoverHold:0}]){
 const cfg={...c,...opts},s=P.simulate(cfg,shape);
 assert.ok(!s.stats.ok&&!S.judge(m,s,cfg).ok);
}
console.log('PASS Studio tile recipes, recovery windows, controls, momentum bounds and time-step convergence.');
