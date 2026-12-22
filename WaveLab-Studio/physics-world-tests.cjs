// Run from a checkout with Node. Does not write over the flight or its benchmarks.
'use strict';
const P=require('./physics.js'),a=require('node:assert/strict');
const D=require('./checks/benchmark.json'),C=299792458,pi=Math.PI;
const h=P.make('default'),trained=D.best;
function near(x,y,tol=1e-12){a.ok(Number.isFinite(x)&&Math.abs(x-y)<=tol,x+' vs '+y+' ± '+tol)}
const mag=P.len;
function ledger(c,row){
 for(let j=0;j<3;j++){
  near(row.F[j],row.Fbeam[j]+row.Fsolar[j]+row.Fdrag[j],1e-20);
  near(row.Fsolar[j]+row.outSun[j],-row.sunDir[j]*row.sun/C,1e-21);
  near(row.Fbeam[j]+row.outBeam[j],row.beamDir[j]*row.beam/C,1e-21);
 }
 near(mag(row.sunDir),1);near(mag(row.beamDir),1);
 near(row.abs,row.sun*c.sAbs+row.beam*c.absorb,1e-12);
 near(row.irradiance,c.solar&&!row.shade?c.irr/(row.au*row.au):0,1e-9);
 a.ok(row.beam<=c.watts+1e-12);
 a.ok(mag(row.outSun)*C <= row.sun*(1-c.sAbs)+1e-11);
 a.ok(mag(row.outBeam)*C+row.scattered <= row.beam*(1-c.absorb)+1e-11);
 a.ok(mag(row.Fsolar)*C <= 2*row.sun+1e-11);
 a.ok(mag(row.Fbeam)*C <= 2*row.beam+1e-11);
}
a.deepEqual(P.defaults,D.c);a.deepEqual(h,D.h);
for(const [name,z] of Object.entries(D.cases)){
 const body=(name==='before'||name==='reentry')?h:name==='flat'?P.make('flat'):trained;
 const res=P.simulate({...D.c,...z.set},body);
 a.deepEqual(res.stats,z.stats,name);
}
const train=P.trainer(D.c,h,h.map(()=>false));
for(const v of D.history){
 const r=train();
 a.equal(r.loss,v);
 if(r.iter===D.iter)a.deepEqual(r.best,D.best)
}
console.log('PASS '+Object.keys(D.cases).length+' historical cases + '+D.history.length+' generations, identical to checks/benchmark.json');
console.log('body,au,flux_W_m2,period_s,initial_max_mm,initial_exit_s,trained_max_mm,trained_exit_s,initial_solar_only_max_mm,first_eclipse_s_4500s,occluder');
for(const k of Object.keys(P.planets)){
 const c=P.world(k),e=P.env(c,h),test=P.simulate(c,h),opt=P.simulate(c,trained);
 const pure=P.simulate({...c,beam:false},h);
 const rows=P.simulate({...c,duration:4500},h).rows,sh=rows.find(r=>r.shade);
 const blank=P.simulate({...c,solar:false,beam:false,duration:6000},h,{fast:true});
 a.ok(blank.stats.max<.001);
 for(const r of rows)ledger(c,r);
 const resumed=P.simulate(c,h,{state:rows[900],end:4500});
 a.deepEqual(resumed.rows.at(-1).q,rows.at(-1).q);
 a.deepEqual(resumed.rows.at(-1).d,rows.at(-1).d);
 if(k==='sun'){
  a.equal(sh,undefined);
  for(const r of rows)near(mag(P.cross(r.sunDir,r.x))/e.r,0,5e-16);
  near(rows[0].au,1);
  a.ok(rows.at(-1).au>rows[0].au)
 }
 if(k==='earth'||k==='europa'){
  a.equal(sh.shadowBy,k==='earth'?'primary':'jupiter');
  a.equal(sh.sun,0);near(mag(sh.Fsolar),0,0);
  const lit=P.simulate({...c,eclipse:false,duration:sh.t},h).rows.at(-1);
  a.ok(lit.sun>0&&!lit.shade);
 }
 console.log([k,c.au,rows[0].irradiance,2*pi/e.n,test.stats.max,test.stats.first,opt.stats.max,opt.stats.first,pure.stats.max,sh?.t,sh?.shadowBy].join(','))
}
const shape={...P.world('sun'),beam:false,roll:0,pitch:0,yaw:0,free:false,duration:2,reflect:0,sAbs:1};
let expected=1361*(shape.side/1000)**2/C;
for(let au of [.25,.5,1,2,5]){
 let alt=149597870.7*au-P.planets.sun.R/1000;
 let s=P.simulate({...shape,alt},h).rows[0],mirror=P.simulate({...shape,alt,sAbs:0,reflect:1},h).rows[0];
 near(s.Fsolar[2],expected/(au*au),1e-20);near(mirror.Fsolar[2],2*expected/(au*au),1e-20);
 near(mag(s.outSun),0,1e-20);
}
let e=P.env(shape,h);
const q=[0,0,0,1],zero=[0,0,0];
for(const i of [0,1,2]){
 const d=[0,0,0];d[i]=.001;
 let raw=P.loads({...e,c:{...shape,solar:false}},0,d,zero,q,zero);
 near(raw.a[i],(i===2?2:-1)*.001*e.n*e.n,1e-28)
}
const drag={...P.defaults,drag:true,rho:2e-11,blink:true,kick:true};
for(const r of P.simulate(drag,h).rows)ledger(drag,r);
a.throws(()=>P.world('invalid'));
console.log('PASS inertial force, power and momentum balances, eclipses, continuation, 1/r^2, absorption and perfect reflection, 1 mm differential gravity at 1 au');
