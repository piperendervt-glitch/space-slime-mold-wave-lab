// An ideal 1 au thought experiment based on E5; no steering law.
// Face-on and fixed orientation of the transverse direction are constraints.
// The two mirrored gratings are assumed independent with no edge coupling.
// A perfect pair has no transverse thrust. The orbit is neutral, not attracting.
'use strict';
const assert = require('node:assert/strict');
const [Cr, Ct, A, R, T, S] = require('./checks/solar-optics.json').trained;
assert.ok(Math.abs(A+R+T+S-1)<1e-12 && Cr>0 && Math.hypot(Cr,Ct)<2);
const AU=149597870700, mu=1.32712440041279419e20, c=299792458;
const P=1361*.05**2, m=.010;
const beta=P/(m*c)*AU**2/mu, radial=beta*Cr, v0=Math.sqrt(mu/AU);
const vBalanced=v0*Math.sqrt(1-radial);
const period=2*Math.PI*AU/vBalanced;
function simulate(label,deltaV,imbalance,steps) {
  // State in AU and units of the equilibrium angular frequency. The reference
  // is the balanced circular orbit, not the orbit of a light-insensitive mass.
  const k=beta*Ct*imbalance/(1-radial);
  function f([x,y,u,v]){
    const d=(x*x+y*y)**1.5;
    return [u,v,(-x-k*y)/d,(-y+k*x)/d];
  }
  const dt=2*Math.PI/steps, shift=(a,b,h)=>a.map((x,i)=>x+h*b[i]);
  let s=[1,0,0,1+deltaV/vBalanced], peak=0, offset=0;
  for(let i=1;i<=steps;i++) {
    const a=f(s), b=f(shift(s,a,dt/2)), g=f(shift(s,b,dt/2)), d=f(shift(s,g,dt));
    s=s.map((x,j)=>x+dt/6*(a[j]+2*b[j]+2*g[j]+d[j]));
    peak=Math.max(peak,Math.abs(Math.hypot(s[0],s[1])-1)*AU);
    offset=Math.hypot(s[0]-Math.cos(i*dt),s[1]-Math.sin(i*dt))*AU;
  }
  return {case:label,period_s:period,injection_m_s:vBalanced+deltaV,net_area_fraction:imbalance,
    radial_peak_m:peak,end_target_error_m:offset};
}
const rows=[];
for(const args of [['balanced',0,0],['gravity_only_injection',v0-vBalanced,0],
                   ['positive_1_mm_s',.001,0],['negative_1_mm_s',-.001,0],
                   ['area_50.5_vs_49.5',0,.01],['one_direction',0,1]]) {
  const a=simulate(...args,8192),b=simulate(...args,16384);
  b.refinement_m=Math.max(Math.abs(a.end_target_error_m-b.end_target_error_m),
                         Math.abs(a.radial_peak_m-b.radial_peak_m));
  assert.ok(b.refinement_m<1);
  rows.push(b);
}
assert.ok(rows[0].radial_peak_m<.1 && rows[0].end_target_error_m<.1);
assert.ok(rows[2].end_target_error_m>90000 && rows[3].end_target_error_m>90000);
console.log(Object.keys(rows[0]).join(','));
for (const row of rows) console.log(Object.values(row).join(','));
