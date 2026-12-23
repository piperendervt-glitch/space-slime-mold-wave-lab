'use strict';
const assert=require('node:assert/strict');
const {compile,make,step,refresh}=require('./body.cjs');
const base=require('../../sunFlight.js');
const extended=require('../return097/flight.cjs');
const g=require('../../sunFinals.json').board[0].g;
const model=compile(g,720,4);
const degree=2*Math.PI/360;
const near=(a,b,eps=1e-13)=>assert.ok(Math.abs(a-b)<=eps*Math.max(1,Math.abs(a),Math.abs(b)),a+' != '+b);
for(const mode of ['free','frozen','gravity','memoryOff']){
 for(const dt of [7.5,15,30,60,120]){
  for(const outwardKm of [0,-2000]){
   const scenario={dv:-.4,radial:.001,offset:2000,outwardKm,pitch:3,spin:-.001,light:.999};
   const p=make({g,model,mode,x:scenario.offset*1000,z:outwardKm*1000,vx:scenario.dv,
                 vz:scenario.radial,pitch:scenario.pitch,spin:scenario.spin,light:scenario.light});
   const ref=(outwardKm===0?base:extended).run(g,{scenario,days:3,mode,dt,record:true,model});
   assert(!ref.cut);
   for(const row of ref.rows){
    while(p.t<row.t)step(p,dt);
    assert.equal(p.t,row.t);
    assert.equal(p.x,row.p[0]);assert.equal(p.z,row.p[2]);
    assert.equal(p.vx,row.v[0]);assert.equal(p.vz,row.v[2]);
    assert.equal(p.theta/degree,row.angle);assert.equal(p.omega/degree,row.spin);
    assert.equal(p.action,row.action);assert.equal(p.heat,row.heat);
    assert(p.torque===row.torque[1]); // 0 and -0 are identical torque.
    assert.equal(p.irr*1361,row.flux);
   }
  }
 }
}
// A force-free cable mass load halves the translational optical contribution
// when the central point mass is doubled. It does not change pitch inertia.
const cell=make({g,model}),heavy=make({g,model,extraMass:model.body.mass});
assert.equal(cell.mass*2,heavy.mass);
assert.equal(cell.ax/2,heavy.ax);assert.equal(cell.az/2,heavy.az);
assert.equal(cell.alpha,heavy.alpha);
const p=make({g,model,mode:'frozen'}),initial=p.action;
p.x+=1e6;refresh(p);assert.equal(p.action,initial);assert.equal(p.t,0);
step(p,30);const {heat,theta,omega,ax}=p;
p.x+=1e6;p.z+=1e6;refresh(p);
assert.notEqual(ax,p.ax);assert.equal(p.heat,heat);assert.equal(p.theta,theta);
assert.equal(p.omega,omega);assert.equal(p.t,30);assert.equal(p.action,initial);
assert.throws(()=>step(p,0));assert.throws(()=>step(p,121));
assert.throws(()=>make({g,model,extraMass:-1}));assert.throws(()=>make({g,model,mode:'bad'}));
const center=make({g,model,mode:'gravity'});
for(let i=0;i<200;i++)step(center,60);
near(center.x,0);near(center.z,0);near(center.vx,0);near(center.vz,0);
console.log('PASS 40 single-cell parity runs: free/frozen/gravity/memoryOff, 7.5/15/30/60/120 s, x/z offsets. Mass, refresh, validation and gravity tests passed.');