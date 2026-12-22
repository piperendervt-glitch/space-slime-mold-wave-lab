'use strict';
const assert=require('node:assert/strict');
const F=require('./evoFaces.js'),S=require('./sunShapes.js');
const sun=require('./evoHistory.json').sunBody.entries[96];
assert.equal(sun.g.kind,'pyramid');
assert.deepEqual(S.build(sun.g),F.build(sun.g));
assert.equal(S.kinds.length,8);
for(const g of [{kind:'mesh'},{cut:.09},{cut:.86},{cut:NaN},{fold:-1},{fold:81},
 {aspect:0},{aspect:5},{kind:'saddle',twist:91},{kind:'twin',reflect:1,absorb:1}])assert.throws(()=>S.build(g));
const I=1361,A=.0512**2,K=1e9/299792458;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const near=(x,y,t=1e-10)=>assert.ok(Math.abs(x-y)<t,`${x} vs ${y} exceeded ${t}`);
const unit=v=>{const n=Math.hypot(...v);return v.map(x=>x/n)};
const mirror=v=>[v[0],-v[1],v[2]];
const turn=(v,t)=>[v[0]*Math.cos(t)+v[2]*Math.sin(t),v[1],v[2]*Math.cos(t)-v[0]*Math.sin(t)];
function checkMesh(body){
 // At twist=0 every surface is single-valued above its XY footprint.
 // Strictly positive projected areas and a separating edge for every pair
 // imply no overlapping interiors. Verify a connected two-manifold patch
 // with matched 3D coordinates at the interior seams.
 const triangles=body.faces.map(f=>[f.a,f.b,f.c]);
 const orientation=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
 const separates=(t,u)=>t.some((p,i)=>u.every(q=>orientation(p,t[(i+1)%3],q)<1e-16));
 const edges=new Map(),neighbours=triangles.map(()=>[]);
 let projection=0;
 for(const [i,t] of triangles.entries()){
  const area=orientation(...t)/2;
  assert(area>1e-14);
  projection+=area;
  for(let j=0;j<i;j++)assert(separates(t,triangles[j])||separates(triangles[j],t));
  for(let j=0;j<3;j++){
   const a=t[j].join(','),b=t[(j+1)%3].join(','),e=[a,b].sort().join('|');
   if(!edges.has(e))edges.set(e,[]);
   const t0=edges.get(e);
   if(t0.length){
    assert.equal(t0.length,1);assert.equal(t0[0].start,b);
    neighbours[i].push(t0[0].i);neighbours[t0[0].i].push(i);
   }
   t0.push({start:a,i});
  }
 }
 const seen=new Set([0]);
 for(const i of seen)for(const j of neighbours[i])seen.add(j);
 assert.equal(seen.size,triangles.length);
 near(F.load(body,[0,0,1],I).hit,I*projection,1e-12);
 near(F.load(body,[0,0,-1],I).hit,I*projection,1e-12);
}
let seed=97,powerErr=0,netY=0,outTorque=0,loads=0;
const rng=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
for(const kind of S.kinds){
 const low=S.build({...sun.g,kind,cut:.1}),high=S.build({...sun.g,kind,cut:.85});
 if(kind==='pyramid')assert.deepEqual(low,high);
 else assert.notDeepEqual(low.faces,high.faces);
 for(let i=0;i<32;i++){
  const fold=i===0?0:i===1?80:80*rng(),aspect=i===0?.25:i===1?4:.25+3.75*rng();
  const cut=i===0?.1:i===1?.85:.1+.75*rng(),twist=i===0?90:i===1?-90:180*rng()-90;
  const absorb=.85*rng(),reflect=(1-absorb)*rng();
  const g={kind,fold,aspect,cut,absorb,reflect,contrast:rng()};
  const base=S.build(g),body=S.build({...g,twist});
  assert.equal(body.kind,kind);
  checkMesh(base);
  near(body.mass,.01,2e-17);near(body.area,A,1e-17);
  for(let j=0;j<3;j++){
   near(body.faces.reduce((s,f)=>s+f.area*f.center[j],0),0,1e-17);
   assert(body.inertia[j][j]>0);
   near(body.inertia[1][j],body.inertia[j][1],1e-18);
   if(j!==1)near(body.inertia[1][j],0,1e-18);
  }
  for(let j=0;j<24;j++){
   const theta=j*Math.PI/12,d=[Math.sin(theta),0,Math.cos(theta)];
   for(const action of [-1,0,1,2*rng()-1]){
    const r=F.load(body,d,I,action);
    powerErr=Math.max(powerErr,Math.abs(r.hit-r.abs-r.reflect-r.transmit));
    netY=Math.max(netY,Math.abs(r.force[1]));
    outTorque=Math.max(outTorque,Math.abs(r.torque[0]),Math.abs(r.torque[2]));
    assert(r.hit<=A*I+1e-12&&dot(r.force,d)>=-1e-12);
    assert(Math.hypot(...r.force.map((x,k)=>x-K*(r.abs+r.reflect)*d[k]))<=K*r.reflect+1e-11);
    loads++;
   }
  }
  // Forces are polar and torques axial under a Y reflection.
  const dir=unit([rng()-.5,rng()-.5,rng()-.5]),action=2*rng()-1;
  const a=F.load(body,dir,I,action),b=F.load(body,mirror(dir),I,action);
  near(a.hit,b.hit);
  mirror(a.force).forEach((v,k)=>near(v,b.force[k]));
  mirror(a.torque).forEach((v,k)=>near(-v,b.torque[k]));
  const phi=twist*Math.PI/180,c=F.load(base,turn(dir,-phi),I,action);
  turn(c.force,phi).forEach((v,k)=>near(v,a.force[k]));
  turn(c.torque,phi).forEach((v,k)=>near(v,a.torque[k]));
 }
}
assert(powerErr<1e-12&&netY<1e-10&&outTorque<1e-10);
console.log('PASS #097, 7 shape families, area, pitch symmetry, seams, overlap and optical checks',
 {loads,powerErr,netY,outTorque});
