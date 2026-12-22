// Verify the rendered clock and the signed propagation of the actual fields.
// Cross-correlation is integrated over the aperture. Local interference can
// give negative local phase gradients even for a strictly forward spectrum.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const WavePhysics=require('./physics.js');
const ctx={};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'scene.js'),'utf8'),ctx);
const tau=2*Math.PI;
function coefficients(t){
 const v={set(x,y){this.c=x;this.s=y}};
 ctx.setWaveClock(v,t);
 return v;
}
function value(a,b,t){
 const {c,s}=coefficients(t);
 return c*a+s*b;
}
function lead(a,b,di=0){
 const v0=coefficients(0),v1=coefficients(tau/8);
 let total=0;
 for(let i=0;i<a.re.length-di;i++){
  if(di&&i%64===63)continue;
  const j=i+di,ar=a.re[i],ai=a.im[i],br=b.re[j],bi=b.im[j];
  total+=(ar*v0.c+ai*v0.s)*(br*v1.c+bi*v1.s)-(br*v0.c+bi*v0.s)*(ar*v1.c+ai*v1.s)
 }
 return total;
}
let checks=0;
for(const freq of [40,55,60,65])for(const layers of [0,1,3]){
 const model=new WavePhysics({freq,mode:freq===40?'sound':'em',layers});
 // Follow a crest on the input strip, including a full cycle wrap.
 const x0=-49,t0=model.beta*(x0+29.6);
 for(let j=0;j<17;j++){
  const dt=tau*j/16,phase=model.beta*(x0+dt/model.beta+29.6);
  assert(Math.abs(value(Math.cos(phase),Math.sin(phase),(t0+dt+tau*20)%tau)-1)<1e-12)
 }
 for(let channel=0;channel<3;channel++){
  const r=model.forward(channel);
  assert(lead(r.feed,r.feed,1)>0,'input must propagate in +X');
  for(let k=0;k<=layers;k++){
   const z=k*model.gap;
   assert(lead(model.slice(r,z+.2),model.slice(r,z+.7))>0,'transmitted field must propagate in +Z');
   checks++
  }
 }
}
console.log('PASS +X port, +Z propagation in '+checks+' slab/channel cases and temporal phase wrap');
