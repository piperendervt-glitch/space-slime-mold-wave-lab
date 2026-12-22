'use strict';
const assert=require('node:assert/strict'),E=require('./evoFaces.js');
const w=.0512,S=w*w,I=1361,K=1e9/299792458,light=S*I,Z=[0,0,1],A=.42,R=.28;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=a=>Math.hypot(...a),vec=(a,b)=>a.forEach((v,i)=>close(v,b[i]));
const close=(x,y,t=1e-10)=>assert.ok(Math.abs(y-x)<t,`${x} ≠ ${y}`);
const rot=(v,t)=>[Math.cos(t)*v[0]+Math.sin(t)*v[2],v[1],Math.cos(t)*v[2]-Math.sin(t)*v[0]];
const unit=v=>{const k=norm(v);return v.map(x=>x/k)};
const flat=E.build({kind:'flat'});
assert.equal(flat.mass,.010);close(flat.area,S);
for(let i=0;i<3;i++)for(let j=0;j<3;j++)
 close(flat.inertia[i][j],i===j?.01*S*(i===2?2:1)/12:0,1e-20);
// Analytic double-sided plate. Nonuniform coating produces a moment without a net lateral force.
for(const d of [Z,[0,0,-1],unit([3,-1,-3]),unit([-4,5,3]),[0,1,0],[1,0,0]]){
 const power=light*Math.abs(d[2]);
 for(const a of [-1,0,.1,.5,1]){
  const r=E.load(flat,d,I,a);
  close(r.hit,power);close(r.abs,power*A);close(r.reflect,power*R);close(r.transmit,power*(1-A-R));
  vec(r.force,d.map((x,j)=>K*power*x*(A+(j===2?2*R:0))));
  vec(r.torque,[0,-K*power*w/2*1000*R*d[2]*a,0]);
 }
}
const folded=E.build({kind:'fold',fold:35}),c=Math.cos(35*Math.PI/180),s=Math.sin(35*Math.PI/180);
for(const action of [-1,0,1]){
 const r=E.load(folded,Z,I,action);
 close(r.hit,light*c);
 vec(r.force,[-2*K*light*c*c*s*action*R,0,K*light*c*(A+2*R*c*c)]);
}
// Same aperture, no duplicate illumination. A downstream face receives transmitted power only.
function sheet(x,z){return {a:[x,0,z],b:[x+w,0,z],c:[x,w,z]}}
const pair=[sheet(0,0),sheet(0,.003)];
for(const p of [pair,[...pair].reverse()]){
 const b=E.build({kind:'mesh',faces:p}),r=E.load(b,Z,I,0),T=1-A-R;
 close(b.mass,.010);close(r.hit,.5*light);close(r.abs,r.hit*A*(1+T));close(r.reflect,r.hit*R*(1+T));
 close(r.transmit,r.hit*T*T);vec(r.force,[0,0,K*r.hit*(A+2*R)*(1+T)]);vec(r.torque,[0,0,0]);
}
const partial=E.build({kind:'mesh',faces:[sheet(0,0),sheet(w/2,.003)],absorb:1,reflect:0});
close(E.load(partial,Z,I,1).hit,light*7/8);
for(const arg of [{kind:'wire'},{kind:'mesh',faces:[]},{fold:-1},{twist:100},{aspect:0},{absorb:.9,reflect:.2},
 {kind:'mesh',faces:[{a:Z,b:Z,c:Z}]}])assert.throws(()=>E.build(arg));
for(const args of [[Z,0,2],[Z,-1,0],[[1,2,3],I,1]])assert.throws(()=>E.load(flat,...args));
for(const kind of E.kinds){
 const zero=E.load(E.build({kind}),Z,0,1);
 assert.ok(Object.values(zero).flat().every(v=>v===0));
 const dir=unit([1,2,-3]),a=E.load(E.build({kind}),dir,I,-.72);
 const angle=32*Math.PI/180,b=E.load(E.build({kind,twist:32}),rot(dir,angle),I,-.72);
 close(a.hit,b.hit);vec(rot(a.force,angle),b.force);vec(rot(a.torque,angle),b.torque);
 const transparent=E.load(E.build({kind,absorb:0,reflect:0}),dir,I,1);
 close(transparent.hit,transparent.transmit);vec(transparent.force,[0,0,0]);vec(transparent.torque,[0,0,0]);
}
// Reproducible off-axis tests. Reflected output is a sum of vectors; its
// total magnitude cannot exceed reflected power divided by c.
let seed=603,maxE=0,maxY=0,maxBox=0;
const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for(let k=0;k<500;k++){
 const aspect=.25+rng()*3.75,fold=rng()*80,twist=180*rng()-90;
 const kind=E.kinds[k%E.kinds.length],absorb=rng(),reflect=(1-absorb)*rng();
 const b=E.build({kind,aspect,twist,fold,absorb,reflect});
 close(b.faces.reduce((z,f)=>z+f.area,0),S,1e-16);
 for(let j=0;j<3;j++)close(b.faces.reduce((z,f)=>z+f.center[j]*f.area,0),0,1e-16);
 for(let i=0;i<60;i++){
  const phi=i*Math.PI/30,d=i%2===0?[Math.sin(phi),0,Math.cos(phi)]:unit(Array.from({length:3},()=>rng()-.5));
  const r=E.load(b,d,I,2*rng()-1);
  assert.ok(r.force.concat(r.torque).every(Number.isFinite));
  if(i%2===0)maxY=Math.max(maxY,Math.abs(r.force[1]),Math.abs(r.torque[0]),Math.abs(r.torque[2]));
  maxE=Math.max(maxE,Math.abs(r.hit-r.abs-r.reflect-r.transmit));
  assert.ok(r.hit<=I*S+1e-12&&dot(r.force,d)>=-1e-12);
  assert.ok(norm(r.force.map((x,j)=>x-K*(r.abs+r.reflect)*d[j]))<=K*r.reflect+1e-11);
  if(kind==='box'){
   const surface=b.faces.reduce((z,f)=>z+Math.abs(dot(f.n,d))*f.area,0);
   maxBox=Math.max(maxBox,Math.abs(r.hit/I-surface/2));
  }
 }
}
assert.ok(maxE<1e-12&&maxBox<1e-15&&maxY<1e-10);
console.log('PASS 30,000 radiation loads, analytic plates, rotations, reciprocal ordering, shadow and moment checks',
 'max energy residual W',maxE,'max box area residual m²',maxBox);
