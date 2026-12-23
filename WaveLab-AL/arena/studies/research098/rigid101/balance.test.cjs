'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const B=require('../../scales097/model.js'),M=require('./rigid.cjs');
const {trial}=require('./closed.cjs'),{distance,inertia,build,specs}=require('./balance.cjs');
test('half plate plus two quarter masses gives equal inertia',()=>{
  const J=M.I[1],m=B.mass;
  assert.ok(Math.abs(J-(J/2+m/2*distance**2))<1e-19);
  const [x,y,z]=inertia();
  assert.equal(x,y);assert.equal(x,z);assert.ok(Math.abs(x-J)<1e-19);
  assert.ok(inertia(1)[1]>J&&inertia(-1)[1]<J);
  assert.equal(build(specs.original).armFraction,1);
  assert.equal(build(specs.centreOnly).armFraction,0);
  assert.ok(Math.abs(build(specs.armPlus1um).armFraction*.0128-1e-6)<1e-18);
});
test('default and original arm free flight are identical, lock matches neutral orientation',()=>{
  const run=(id)=>trial({mode:'free',offset:-2000,laps:12,hardware:build(specs[id])});
  assert.deepEqual(run('original'),trial({mode:'free',offset:-2000,laps:12}));
  const q=trial({mode:'lock',offset:-2000,laps:12}),r=run('both');
  assert.ok(Math.abs(q.peak-r.peak)<1e-6&&Math.abs(q.speed-r.speed)<1e-6);
  assert.ok(r.peakAxisDeg<1e-5);
  const tipped=run('tilt01deg');
  assert.ok(Math.abs(tipped.peakAxisDeg-.1)<1e-8);
});
test('a spin around transverse Z in a neutral design accumulates linearly',()=>{
  const r=trial({mode:'free',offset:2000,laps:10,hardware:build(specs.rateSmall)});
  assert.ok(Math.abs(r.peakAxisDeg-M.T*10*1e-5)<1e-6);
});
