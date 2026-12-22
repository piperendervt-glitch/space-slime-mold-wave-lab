// Reproduce EARTH / 学習後, not the Studio hybrid challenge.
'use strict';
const P=require('./physics.js'), b=require('./checks/benchmark.json');
const assert=require('node:assert/strict');
const c={...P.defaults}, n=P.env(c,b.best).n;
const dot=(u,v)=>u.reduce((s,x,i)=>s+x*v[i],0);
const add=(u,v)=>u.map((x,i)=>x+v[i]);
const angle=(u,v)=>Math.acos(dot(u,v)/(P.len(u)*P.len(v)))*180/Math.PI;
function frame(t,[x,y,z]){
 const a=Math.cos(n*t), s=Math.sin(n*t);
 return [a*x-s*z,y,s*x+a*z].map(i=>i*1e9);
}
const on=P.simulate(c,b.best), off=P.simulate({...c,beam:false},b.best);
let log=[];
for(const [mode,r] of [['on',on],['off',off]]){
 const v=r.rows.find(j=>j.t===586);
 assert.ok(v);
 const solar=frame(v.t,v.Fsolar), beam=frame(v.t,v.Fbeam), force=frame(v.t,v.F);
 assert.ok(P.len(force.map((x,i)=>x-add(solar,beam)[i]))<1e-12);
 for(const [source,f] of [['solar',solar],['beam',beam],['sum',force]]){
  log.push([mode,v.t,source,...f,P.len(f),P.len(f)/c.mass,v.dist,r.stats.max,r.stats.first??'',
    P.len(beam)>0?angle(solar,beam):'',1000*dot(v.d,v.v)/P.len(v.d)]);
 }
}
assert.ok(Math.abs(log[2][6]-1.85607)<1e-5 && Math.abs(log[2][8]-72.409)<.001);
assert.ok(off.stats.first===671 && !off.stats.ok && on.stats.ok);
console.log('beam_from_start,t_s,source,track_nN,normal_nN,radial_nN,magnitude_nN,accel_um_s2,error_mm,peak_900s_mm,exit_s,angle_deg,error_rate_mm_s');
for(const row of log)console.log(row.join(','));
