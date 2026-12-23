'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const H=require('./network.cjs'),P=require('./plant.cjs'),{trial}=require('./trial.cjs');
const {response,metrics}=require('./bench.cjs');
const {std}=require('./study.cjs'),{variants:{C}}=require('./fit-result.json');
const near=(x,y,eps=1e-12)=>assert.ok(Math.abs(x-y)<=eps,x+' vs '+y);
test('Normal incidence, signed change in slit overlap, and energy of a single aperture',()=>{
 const k=H.prepare(C),s=new Float64Array(37).fill(250),d=new Float64Array(37),q=new Float64Array(24);
 for(const ang of [-5,-1,0,1,5]){
  const a=ang*H.rad;
  H.shutters(s,k,q,.001361*Math.cos(a));H.flux(s,k,q,Math.cos(a),Math.sin(a),0,d);
  near((q[22]-q[23])/(q[22]+q[23]),2*k.h*Math.tan(a)/k.w);
  near(q[22]+q[23],.001361*Math.cos(a)*k.area);
  near(d[29],d[32]);near(d[30],d[31]);near(d[33],d[34]);
 }
});
test('Heat balances for uniform, asymmetrical, saturated and unlit cases, including crossed edges',()=>{
 const s=Float64Array.from({length:37},(_,i)=>218+4*i*Math.cos(.4*i));
 for(const pars of [C,{}, {...C,crossHeat:.1,grid:.03,trans:.97,contrast:1.01,alignment:[.1,0,1,-2]}]){
   const k=H.prepare(pars),q=new Float64Array(24),d=new Float64Array(37);
   for(const l of [0,1])for(const a of [0,1,12]){
    H.shutters(s,k,q,.001361*l*Math.cos(a*H.rad));H.flux(s,k,q,Math.cos(a*H.rad),Math.sin(a*H.rad),0,d);
    const rate=d.slice(29).reduce((acc,v)=>acc+k.C*v,0);
    near(rate+q[20]+q[21],H.budget(q,k),1e-16);
    for(const u of q.slice(12,16))assert.ok(Math.abs(u)<=k.half);
   }
 }
});
test('An unobscured receiving pair responds with opposite signs, zero when blocked',()=>{
 const r=metrics(C,1),n=metrics(C,-1);
 near(r.center_mm,-n.center_mm);near(r.center_mm,.25025,1e-5);near(r.travel_um,64.61,.01);
 near(r.delta_K,17.42,.01);near(r.zero_s,576,2);near(r.tau63_s,834,2);
 for(const m of [{blocked:true},{flat:true}])assert.ok(response({mesh:{...C,...m}}).every(r=>r.center_mm===0));
});
test('The centre is undefined in shade while the thermal state persists',()=>{
 const a=response({mesh:C,sequence:'shadow'});assert.equal(a[360].lit,0);
 assert.equal(a[360].center_mm,null);assert.ok(a[360].travel_um>60);
 assert.ok(a[629].travel_um>0&&a[629].travel_um<a[360].travel_um);assert.equal(a[630].lit,1);
});
test('Centroid and torque are consistent even with common-mode gain and unequal blade areas',()=>{
 const m=P.make({...std,mesh:C}),s=P.initial(m),q=m.flux;
 s[29]=330;s[30]=311;s[31]=316;s[32]=325;
 P.radiation(s,m,1,1,0,0,q);
 const t=q[5],Y=q[16],power=q[6];
 assert.ok(Y>0&&q[18]>0);
 near(Y,24.8*(q[12]-q[13])*q[19]/power);
 m.p.centerLock=true;P.radiation(s,m,1,1,0,0,q);near(t-q[5],-Y*.001*power/299792458,1e-25);
});
test('Nominal orbit reproduces the saved design with conserved optical and thermal energy',()=>{
 const r=trial({...std,mesh:C,measure:true});
 assert.ok(r.both&&r.inField);
 near(r.shiftMax,require('./report-C.json').selected.shiftMax,1e-7);
 near(r.shiftAfter,.086408,1e-5);assert.ok(r.lastBad>44&&r.lastBad<44.1);
 near(r.opticalResidual,0,1e-5);near(r.thermalResidual,0,1e-7);
});
test('Independent refinement and control summaries agree',()=>{
 for(const rep of [require('./report.json'),require('./report-C.json')]){
  assert.equal(rep.delta.length,70);assert.ok(rep.delta.every(x=>x.same));
  assert.equal(rep.groups.active_all.validBoth,59);assert.equal(rep.groups.blocked_all.axis,0);
 }
 const a=require('./ablation.json').data;
 assert.equal(a.adjusted.axis,63);assert.equal(a.uncoupledC.axis,28);
 assert.equal(a.couplingOnly.axis,a.adjusted.axis);
});
