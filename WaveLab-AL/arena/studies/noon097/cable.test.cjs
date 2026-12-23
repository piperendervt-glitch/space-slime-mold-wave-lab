'use strict';
const assert=require('node:assert/strict');
const {create,project}=require('./cable.cjs');
const node=(x,z=0,vx=0,vz=0,mass=1)=>({x,z,vx,vz,mass});
const near=(a,b,tol=1e-10)=>assert(Math.abs(a-b)<=tol,a+' not near '+b);
const norm=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const moments=bs=>['x','z','vx','vz'].map(k=>bs.reduce((sum,b)=>sum+b.mass*b[k],0));
const check=(bs,prior)=>moments(bs).forEach((v,k)=>near(v,prior[k],2e-10*Math.max(1,Math.abs(v))));
const energy=bs=>bs.reduce((s,b)=>s+.5*b.mass*(b.vx*b.vx+b.vz*b.vz),0);
assert.throws(()=>create([node(0),node(5)],[[0,1,0]]));
assert.throws(()=>create([node(0),node(5)],[[0,0,1]]));
assert.throws(()=>create([node(0),node(5)],[[0,1,1],[1,0,1]]));
assert.throws(()=>create([node(0,0,0,0,0)],[]));
assert.equal(project(create([node(0)],[]),10),false);
{
 const bs=[node(0),node(7,0,1)],s=create(bs,[[0,1,10]]);
 assert.equal(project(s,1),false);assert.equal(s.tautSteps,0);assert.equal(bs[1].vx,1);
 bs[1].x=10;bs[1].vx=-1;assert.equal(project(s,1),false);
 assert.equal(bs[1].vx,-1);assert.equal(s.peakN,0);
 bs[1].x=10;bs[1].vx=2;assert.equal(project(s,1),false);
 near(bs[0].vx,1);near(bs[1].vx,1);near(s.peakN,1);
}
{
 const bs=[node(0,0,-1,.7,3),node(12,0,3,-.9,1)],prior=moments(bs);
 const s=create(bs,[[0,1,10]]);
 assert(project(s,2));near(bs[0].x,.5);near(bs[1].x,10.5);
 near(bs[0].vx,0);near(bs[1].vx,0);near(bs[0].vz,.7);near(bs[1].vz,-.9);
 check(bs,prior);near(s.peakN,1.5);near(s.maxErrorM,0);assert(!s.failed);
 bs[1].x=8;assert(!project(s,2));near(s.peakN,1.5);assert.equal(s.tautSteps,1);
}
{
 const bs=[node(0),node(6,8,1,0)],s=create(bs,[[0,1,10]]);
 const tangent=()=>-.8*(bs[1].vx-bs[0].vx)+.6*(bs[1].vz-bs[0].vz);
 const tan=tangent(),pre=moments(bs);
 project(s,1);near(tan,tangent());check(bs,pre);near(s.peakN,.3);
}
{
 const bs=Array.from({length:7},(_,i)=>node(i*1001,0,i-3));
 const edges=bs.slice(1).map((_,i)=>[i,i+1,1000]);
 const s=create(bs,edges),pre=moments(bs);
 assert(project(s,1));check(bs,pre);assert(!s.failed);
 for(const b of bs)near(b.vx,0,1e-10);
 for(const [i,j,L] of edges)near(norm(bs[i],bs[j]),L,1e-7);
 near(s.peakN,6,1e-10);
}
{
 const bs=[node(0,0,0,0,2)];
 for(let i=0;i<6;i++){
  const p=i*Math.PI/3,c=Math.cos(p),s=Math.sin(p);
  bs.push(node(101*c,101*s,c,s));
 }
 const pre=moments(bs),edges=bs.slice(1).map((_,i)=>[i+1,0,100]);
 const s=create(bs,edges);assert(project(s,30));assert(!s.failed);
 check(bs,pre);near(energy(bs),0,1e-10);near(s.peakN,1/30);
 for(const [i,j,L] of edges)near(norm(bs[i],bs[j]),L,1e-7);
}
// Repeated gravity-gradient-like outward acceleration. Force = reduced mass * differential acceleration.
{
 const bs=[node(2e6,0,0,0,.01),node(2e6+1000,0,0,0,.01)],s=create(bs,[[0,1,1000]]);
 for(let i=0;i<1000;i++){
  bs[0].vx-=1e-8;bs[1].vx+=1e-8;
  for(const b of bs)b.x+=b.vx*15;
  project(s,15);
 }
 near(s.peakN,.01*1e-8/15,1e-20);near(norm(...bs),1000);assert(!s.failed);assert.equal(s.tautSteps,1000);
}
console.log('PASS cable: slack, inward, tension, impulse, mass/momentum, tangential velocity, chain, star, repeated loads');
