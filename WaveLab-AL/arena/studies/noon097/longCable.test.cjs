'use strict';
const assert=require('node:assert/strict');
const {create,project}=require('./longCable.cjs');
const b=(x,z,vx,vz,mass)=>({x,z,vx,vz,mass});
const edges=(n,l)=>Array.from({length:n-1},(_,i)=>[i,i+1,l]);
const near=(x,y,tol=1e-10)=>assert(Math.abs(x-y)<=tol,x+' vs '+y+' tol '+tol);
const sum=(bs,k)=>bs.reduce((s,e)=>s+e.mass*e[k],0);
const mom=bs=>['x','z','vx','vz'].map(k=>sum(bs,k));
const conserved=(bs,before)=>mom(bs).forEach((x,k)=>near(x,before[k],1e-10+4e-14*Math.abs(before[k])));
const dist=(p,r)=>Math.hypot(p.x-r.x,p.z-r.z);
const separating=(p,r)=>((r.vx-p.vx)*(r.x-p.x)+(r.vz-p.vz)*(r.z-p.z))/dist(p,r);
assert.throws(()=>create([b(0,0,0,0,1),b(1,0,0,0,1)],[[1,0,10]]));
assert.throws(()=>create([b(0,0,0,0,1),b(1,0,0,0,1)],[[0,1,0]]));
for(const n of [2,8,16,32])for(const uneven of [false,true]){
 // Every gap overstretched, every link in tension. Exact projected state is
 // a rigid translation of a uniformly spaced row at its centre-of-mass speed.
 const ps=Array.from({length:n},(_,i)=>b(-2e6,2e6+i*10000.002,i*.01,(i-n/2)*.001,uneven?.01*(1+(i*3)%5):.01));
 const prior=mom(ps),s=create(ps,edges(n,10000)),M=ps.reduce((a,v)=>a+v.mass,0);
 const z0=ps.reduce((a,v,i)=>a+v.mass*(v.z-i*10000),0)/M;
 const vz=prior[3]/M;let peak=0,impulse=0;
 for(let i=0;i<n;i++){impulse+=ps[i].mass*(vz-ps[i].vz);peak=Math.max(peak,impulse/30)}
 assert(project(s,30),s.reason);assert(!s.failed,s.reason);conserved(ps,prior);
 near(s.peakN,peak,1e-15);assert.equal(s.tautSteps,1);
 for(let i=0;i<n;i++){near(ps[i].z,z0+i*10000,1e-8);near(ps[i].vz,vz,1e-13);
  near(ps[i].vx,i*.01);near(ps[i].x,-2e6)}
}
{
 const ps=[b(0,0,0,0,1),b(10,0,-2,1,2),b(18,0,4,0,1)],s=create(ps,edges(3,10));
 const before=structuredClone(ps);
 assert(!project(s,1));assert.deepEqual(ps,before);near(s.peakN,0); // inward and slack
 ps[1].vx=3;
 assert(!project(s,1));near(ps[0].vx,2);near(ps[1].vx,2);near(ps[2].vx,4);
 near(ps[1].vz,1);near(s.peakN,2);
 ps[0].vx=NaN;project(s,1);assert(s.failed);
}
{
 // A long stretch in one link can take up slack in another.
 const ps=[b(0,0,0,0,1),b(13,0,9,0,1),b(22,0,7,0,1)],s=create(ps,edges(3,10));
 assert(project(s,1),s.reason);assert(!s.failed,s.reason);
 for(let i=0;i<3;i++){near(ps[i].x,i*10+5/3);near(ps[i].vx,16/3)}
}
{
 // A local fold reverses the tridiagonal coupling sign. Compression is forbidden.
 const ps=[b(0,0,0,0,1),b(10,0,5,0,1),b(0,0,4,0,1)],s=create(ps,edges(3,10));
 assert(!project(s,1));assert(!s.failed,s.reason);
 near(ps[0].vx,2.5);near(ps[1].vx,2.5);near(ps[2].vx,4);near(s.peakN,2.5);
}
{
 // Bent geometry: compare with the independent iterative solver for short chains.
 const other=require('./cable.cjs');
 for(let t=0;t<40;t++){
  let x=0,z=0;
  const ps=Array.from({length:7},(_,i)=>{
   const len=1000+.01*Math.cos(i*5+t),angle=.31*i+t*.2;
   x+=len*Math.cos(angle);z+=len*Math.sin(angle);
   return b(x,z,.03*Math.sin(i+t),.04*Math.cos(t*i),.01+i*.002);
  });
  const ref=structuredClone(ps),prior=mom(ps),ee=edges(7,1000),s=create(ps,ee),r=other.create(ref,ee);
  project(s,10);other.project(r,10);
  assert(!s.failed,s.reason);assert(!r.failed);conserved(ps,prior);
  for(let i=0;i<ps.length;i++){
   near(ps[i].x,ref[i].x,1e-6);near(ps[i].z,ref[i].z,1e-6);
   near(ps[i].vx,ref[i].vx,1e-8);near(ps[i].vz,ref[i].vz,1e-8);
   if(i&&dist(ps[i-1],ps[i])>=1000-1e-9)assert(separating(ps[i-1],ps[i])<1e-12);
  }
 }
}
{
 // Microbenchmark on synthetic 32-cell point masses with repeated outward load.
 const n=32,ps=Array.from({length:n},(_,i)=>b(2e6,(i-15.5)*10000,0,0,i===0||i===31?.01005:.0101));
 const s=create(ps,edges(n,10000));
 const step=()=>{
  for(let i=0;i<n;i++){
   const p=ps[i];p.vz+=3e-8*(i-15.5);p.z+=30*p.vz;
  }
  project(s,30);
 };
 for(let i=0;i<2000;i++)step();
 const start=performance.now(),steps=16000;for(let i=0;i<steps;i++)step();
 const micros=1000*(performance.now()-start)/steps;
 assert(!s.failed,s.reason);assert.equal(s.tautSteps,steps+2000);
 console.log('32 cells loaded chain',micros.toFixed(3),'us/step; residuals',s.maxErrorM,s.maxVelocityError);
}
console.log('PASS longCable: unequal masses, momentum, exact taut chain, slack, inward, take-up, fold, comparison, finite-state checks');
