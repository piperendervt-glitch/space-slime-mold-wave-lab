'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {trajectory,infer,configs,scenario,T,v,spacing}=require('./run.cjs');
test('No shared range observation can set the common offset',()=>{
 const a=trajectory(-2000,{kick:false,laps:1}).frames[0],b=trajectory(2000,{kick:false,laps:1}).frames[0];
 for(let i=0;i<8;i++)assert.ok(Math.abs(a.distances[i]-b.distances[i])<1e-6);
 for(let i=0;i<9;i++){
  assert.ok(Math.abs(b.truth[i]-a.truth[i]-4000)<1e-6);
  assert.ok(Math.abs(-(b.events[i]-T)*v-(i-4)*spacing-2000)<.001);
 }
 assert.deepEqual(infer([null,null],[{d:17,var:1}]),[null,null]);
});
test('Messages preserve orientation, separate components and leave a failed node unknown',()=>{
 const obs=[{mean:2,var:1},null,null,null,{mean:6,var:1}];
 const edge={d:1,var:1};
 assert.deepEqual(infer(obs,[edge,null,null,edge]),[2,3,null,5,6]);
 assert.deepEqual(infer([{mean:0,var:1},{mean:3,var:1}],[{d:0,var:1}]),[1,2]);
});
test('Shared clock bias affects common phase, not pairwise displacement',()=>{
 const tracks=[trajectory(2000,{laps:2})];
 const get=id=>scenario(configs.find(c=>c.id===id),tracks,3);
 assert.ok(get('sharedClockError').absoluteRMSE_m>150);
 assert.ok(Math.abs(get('sharedClockError').relativeRMSE_m-get('radio').relativeRMSE_m)<.01);
 assert.equal(get('relative').absoluteRMSE_m,null);
 assert.ok(get('relayLoss').absoluteCoverage<=8/9);
 assert.ok(get('sensorLoss').absoluteCoverage>8/9);
});
test('Cable constraint respected; trajectory uncertainty must remain visible',()=>{
 for(const step of [2,1,.5]){
  const control=trajectory(2000,{step,tether:true,kick:false});
  assert.equal(control.peakN,0);
  assert.ok(scenario({},[control],1).trueSpacingRMSE_m<1e-6);
  const tr=trajectory(2000,{step,tether:true,laps:3});
  assert.ok(tr.maxViolationM<1e-6);
  assert.ok(tr.frames.every(f=>Math.max(...f.distances)<spacing+.10001));
  const measured=scenario({link:'radio'},[tr],3);
  const bearings=scenario({link:'radio',bearing:true},[tr],3);
  assert.ok(measured.reversedPairFraction>0);
  assert.ok(bearings.relativeRMSE_m<measured.relativeRMSE_m);
 }
});
