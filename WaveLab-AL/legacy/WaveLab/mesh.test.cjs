'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const bundle = ['three.min.js','../LunaCoupler/three.min.js'].map(p=>path.join(__dirname,p)).find(p=>fs.existsSync(p));
vm.runInThisContext(fs.readFileSync(bundle,'utf8'));
vm.runInThisContext(fs.readFileSync(path.join(__dirname,'mesh.js'),'utf8'));
function audit(n,read) {
  let volume=0;
  const edges=new Map(), ids=new Map();
  function id(v) {
    const key=v.join(',');
    if (!ids.has(key)) ids.set(key,ids.size);
    return ids.get(key);
  }
  function incident(a,b) {
    assert.notEqual(a,b);
    const key=Math.min(a,b)*1000000+Math.max(a,b);
    const previous=edges.get(key);
    const direction=a<b?1:-1;
    if (previous===undefined) edges.set(key,direction);
    else { assert.equal(previous,-direction); edges.set(key,0); }
  }
  for (let j=0; j<n; ++j) {
    const [a,b,c,normal]=read(j);
    const p=id(a),q=id(b),r=id(c);
    incident(p,q); incident(q,r); incident(r,p);
    const u=b.map((x,i)=>x-a[i]), v=c.map((x,i)=>x-a[i]);
    const cross=[0,1,2].map((_,i)=>u[(i+1)%3]*v[(i+2)%3]-u[(i+2)%3]*v[(i+1)%3]);
    const len=Math.hypot(...cross);
    assert.ok(len>0);
    if (normal) assert.ok(cross.reduce((s,x,i)=>s+x*normal[i],0)/len>.99999);
    volume+=cross.reduce((s,x,i)=>s+x*a[i],0)/6;
  }
  for (const e of edges.values()) assert.equal(e,0);
  return volume;
}
function test(n,fn) {
  const mask=Float32Array.from({length:n*n},(_,i)=>fn(i%n,Math.floor(i/n)));
  const {geometry,edges}=WaveMesh.build(mask,n,50,.8,.5);
  const idx=geometry.index.array, xyz=geometry.attributes.position.array;
  const reliefVol=audit(idx.length/3,j=>[0,1,2].map(k=>{
    const i=idx[3*j+k];
    return [...xyz.subarray(3*i,3*i+3)];
  }));
  assert.ok(reliefVol>=0 && reliefVol<=50*50*.8+.001);
  assert.ok(edges.attributes.position.count%2===0);
  const buf=new DataView(WaveMesh.stl(mask,n,50,.8,.5,1.6));
  const facets=buf.getUint32(80,true);
  assert.equal(buf.byteLength,84+50*facets);
  const vol=audit(facets,j=>[1,2,3,0].map(k=>[0,1,2].map(i=>buf.getFloat32(84+50*j+12*k+4*i,true))));
  assert.ok(Math.abs(vol-50*50*1.6-reliefVol)<.002);
  geometry.dispose(); edges.dispose();
}
let seed=44602;
const rng=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
test(1,()=>1);
test(7,()=>0);
test(7,()=>1);
test(7,()=>.5);
test(14,(x,y)=>(x+y)%2);
test(20,(x,y)=>Math.cos(Math.hypot(x-9.5,y-9.5)*1.2)/2+.5);
for (let i=0;i<10;i++) test(8,()=>Math.round(rng()*4)/4);
test(64,()=>rng());
console.log('PASS — relief & integrated plate: opposite oriented edge pairs, positive areas, STL normals and signed volumes.');
const mask=Float32Array.from({length:4096},(_,i)=>.5+.45*Math.cos(Math.hypot(i%64,Math.floor(i/64)-32)*1.55)+.1*(rng()-.5));
const t=performance.now();
for (let i=0;i<50;i++) {
  const {geometry,edges}=WaveMesh.build(mask,64,50);
  geometry.dispose(); edges.dispose();
}
console.log('64² ms/build:',((performance.now()-t)/50).toFixed(2));
