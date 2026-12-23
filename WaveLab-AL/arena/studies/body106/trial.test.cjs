'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {trial}=require('./trial.cjs');
const {make,initial,radiation,deriv,size,D}=require('./plant.cjs');
const {cases,validate}=require('./study.cjs');
const {replayFor}=require('./contrast.cjs');
const item=name=>cases().find(o=>o.caseId===name+'_24_2000');
const close=(a,b,abs)=>assert.ok(Math.abs(a-b)<abs,a+' <> '+b);
test('legacy ideal limit agrees with independent Phase 101 lock integration',()=>{
 const a=trial({model:'ideal',mode:'digital',offset:2000,dv:1});
 const b=require('../research098/rigid101/closed.cjs').trial({mode:'lock',offset:2000,dv:1});
 close(a.peakM,b.peak,.002);close(a.peakV,b.speed,.002);assert.equal(a.maxAxis,0);
});
test('restoring moment on oppositely tilted nets, zero force and moment in eclipse',()=>{
 const m=make(item('design')),s=initial(m),q=m.flux;
 for(const dir of [-1,1]){
   radiation(s,m,1,Math.cos(D),-dir*Math.sin(D),0,q);
   assert.ok(q[5]*dir<0);
 }
 s[29]=m.readJ;
 radiation(s,m,0,Math.cos(D),-Math.sin(D),0,q);
 for(let i=0;i<11;i++)close(q[i],0,1e-28);
});
test('pressure centroid changes torque only, with matched write power',()=>{
 const a=make(item('design')),b=make({...item('design'),centerLock:true});
 const u=initial(a),v=initial(b);
 u[29]=v[29]=a.readJ*.5;u[32]=v[32]=a.readJ*.8;
 const d=new Float64Array(size),e=new Float64Array(size);
 deriv(u,a,1,d);deriv(v,b,1,e);
 for(let i=0;i<size;i++)if(i<10||i>12)assert.equal(d[i],e[i]);
 assert.notEqual(d[12],e[12]);assert.notEqual(d[11],e[11]);
});
test('80 orbits, impulse, energy accounting, and no lock masquerading as recovery',()=>{
 const c=item('spinKick'),q=trial({...c,trace:true}),u=trial({...c,centerLock:true});
 assert.equal(q.events.length,80);assert.equal(q.profile.length,80);
 assert.ok(q.trace.some(t=>t[0]===40));
 assert.ok(q.q.both&&q.q.lastBad>41&&q.q.lastBad<42&&q.q.shiftAfter>.1&&q.q.shiftMax<.3);
 assert.ok(u.first<1&&u.lastBad===80&&!u.aligned&&u.tailAxis>5);
 close(q.q.memoryJ,q.q.webJ*.01,1e-8);
 close(q.q.thermalResidual,0,1e-6);close(q.q.opticalResidual,0,2e-5);
});
test('replay matches clean reference before the pulse and misses the speed threshold after it',()=>{
 const c=item('spinKick'),pre=replayFor(c),f=trial({...c,trace:true,replay:pre});
 assert.equal(f.events.length,80);assert.deepEqual(f.events.map(x=>x.route),pre);
 assert.equal(f.q.aligned,true);assert.ok(!f.q.orbit&&f.q.peakV>700);
 const a=trial({...c,trace:true});assert.deepEqual(a.events.slice(0,40).map(x=>x.route),pre.slice(0,40));
 assert.notDeepEqual(a.events.slice(40).map(x=>x.route),pre.slice(40));
});
test('rotation about the light axis is excluded from pointing criteria',()=>{
 const r=trial(item('roll'));assert.ok(r.aligned);close(r.tailRoll,1,1e-6);
});
test('paired perturbations with independent split and identical setup for opposing lengths',()=>{
 const x=validate(3506118,32);assert.equal(x.length,192);assert.notEqual(x[0].at,validate()[0].at);
 for(let i=0;i<x.length;i+=6){
  for(const k of ['tilt','spin','kickSpin','at','offset','dv','arm_um','err_um','normal'])
   for(let j=1;j<6;j++)assert.deepEqual(x[i][k],x[i+j][k]);
 }
});
