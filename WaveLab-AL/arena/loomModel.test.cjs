/* Exercise the same topology, angles and dimensional conversion used by the editor.
   No HTML, browser state, stored designs or generated fixtures are required. */
'use strict';
const assert=require('node:assert/strict');
const M=require('./loomModel.js'),L=require('./loomPhysics.js');
const clone=x=>JSON.parse(JSON.stringify(x));
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]);
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<=tol,a+' != '+b);
function close(a,b,tol){
 assert.equal(a.length,b.length);a.forEach((v,i)=>near(v,b[i],tol));
}
function samePoints(a,b,tol){
 assert.equal(a.length,b.length);a.forEach((p,i)=>close(p,b[i],tol));
}
// Independent Rodrigues rotations. The screen labels X, -Y, Z explicitly.
function rotate(p,axis,degrees){
 const theta=degrees*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta);
 const product=p.reduce((t,x,i)=>t+x*axis[i],0);
 const [x,y,z]=axis,[a,b,d]=p,cross=[y*d-z*b,z*a-x*d,x*b-y*a];
 return p.map((x,i)=>c*x+s*cross[i]+(1-c)*product*axis[i]);
}
function reference(p,[x,y,z]){
 return rotate(rotate(rotate(p,[1,0,0],x),[0,-1,0],y),[0,0,1],z);
}
const degs=d=>d.points.map((_,i)=>d.edges.filter(e=>e.includes(i)).length).sort((a,b)=>a-b);
const topology={
 line:[7,6,1,1,[1,1,2,2,2,2,2]],
 triangle:[3,3,1,3*Math.sqrt(3),[2,2,2]],
 square:[4,4,1,4,[2,2,2,2]],
 ring:[24,24,1,6*Math.sin(Math.PI/24),Array(24).fill(2)],
 cube:[8,12,1,4,Array(8).fill(3)],
 blank:[0,0,0,0,[]]
};
assert.deepEqual(Object.keys(M.presets).sort(),Object.keys(topology).sort());
assert.throws(()=>M.shape('absent'));
assert.equal(M.nodeLimit,256);assert.equal(M.edgeLimit,512);
let turns=0;
const poses=Object.values(M.poses);
function checkRotation(d,angles,origin,initial,lengths){
 const input=angles.slice();
 M.orient(d,input);
 input[0]+=17;
 close(d.angles,angles); // no retained reference to caller's angle array
 const info=M.inspect(d);
 close(info.origin,origin);close(info.lengths,lengths);
 const expected=initial.map(p=>add(origin,reference(sub(p,origin),angles)));
 samePoints(d.points,expected);
 for(let i=0;i<initial.length;i++){
  const p=sub(initial[i],origin),r=M.turn(p,angles);
  close(r,sub(expected[i],origin));
  close(M.turn(r,angles,true),p);
 }
 M.validate(d);turns++;
}
for(const [name,[count,edges,parts,length,degrees]] of Object.entries(topology)){
 for(const world of ['earth','sun']){
  const d=M.validate(M.shape(name,world));
  const original=clone(d),info=M.inspect(d);
  assert.equal(d.points.length,count);assert.equal(d.edges.length,edges);
  assert.equal(info.parts,parts);assert.equal(info.isolated,0);assert.deepEqual(degs(d),degrees);
  close(info.origin,[0,0,0]);near(info.total,edges*length);
  close(info.lengths,Array(edges).fill(length));
  assert.equal(d.scale,world==='earth'?1000:100000);
  // Absolute angles must remain reproducible even after many previous edits.
  for(const q of [...poses,[0,0,0],[29,117,308],[350,270,71],[360,360,360],[0,0,0]])
   checkRotation(d,q,info.origin,original.points,info.lengths);
  samePoints(d.points,original.points);assert.deepEqual(d.edges,original.edges);
  assert.deepEqual(M.shape(name,world),original);
  if(count){
   const p=M.physical(d);
   close(M.centre(p.points),[0,0,0],1e-7);
   assert.equal(p.world,world);
   assert.equal(p.stiffness,world==='earth'?1e-6:1e-10);
   for(const [i,j] of p.edges)near(M.distance(p.points[i],p.points[j]),d.scale*length,1e-6);
   p.points[0][0]=200;p.edges[0][0]=999;
   samePoints(d.points,original.points);assert.deepEqual(d.edges,original.edges);
  }
  if(edges){
   M.split(d);M.validate(d);
   assert.equal(d.points.length,count+edges);assert.equal(d.edges.length,2*edges);
   near(M.inspect(d).total,info.total);assert.equal(M.inspect(d).parts,parts);
   close(M.inspect(d).lengths,Array(2*edges).fill(length/2));
  }
 }
}
// Exercise each independent dial through every integer angle and several
// complete compound turns about an asymmetric, off-origin centre of mass.
const edited=M.shape('blank');
edited.points.push([2,4,-3],[5,7,9],[-1,1,-1],[6,-3,2],[0,-5,8]);
edited.edges.push([0,1],[1,2],[2,3],[3,4],[1,4]);
const saved=clone(edited),stats=M.inspect(edited);
for(let axis=0;axis<3;axis++)for(let d=0;d<=360;d++){
 const t=[0,0,0];t[axis]=d;
 checkRotation(edited,t,stats.origin,saved.points,stats.lengths);
}
for(let i=1;i<=360;i++)
 checkRotation(edited,[i,i*53%361,i*179%361],stats.origin,saved.points,stats.lengths);
M.orient(edited,[0,0,0]);samePoints(edited.points,saved.points);
M.orient(edited,[17,139,311]);
edited.points[1]=[3,4,6];edited.points.push([7,-2,9]);edited.edges.push([2,5]);
const changed=clone(edited),info=M.inspect(edited);
M.orient(edited,[181,92,317]);
close(M.inspect(edited).origin,info.origin);close(M.inspect(edited).lengths,info.lengths);
M.orient(edited,changed.angles);samePoints(edited.points,changed.points);
edited.scale=70;edited.stiffness=1e-8;
const m=M.physical(edited);
assert.equal(m.stiffness,1e-8);
samePoints(m.points,edited.points.map(p=>sub(p,info.origin).map(x=>x*70)));

// Graph edits: separate components, bridge, cut, single-edge subdivision,
// deletion and renumbering of both endpoints.
const graph=M.shape('blank');
graph.points.push([0,0,0],[2,0,0],[4,1,0],[6,1,0],[6,1,5]);
assert.equal(M.inspect(graph).isolated,5);
graph.edges.push([0,1],[2,3]);M.validate(graph);
assert.equal(M.inspect(graph).parts,3);assert.equal(M.inspect(graph).isolated,1);
graph.edges.push([1,2],[4,3]);M.validate(graph);
assert.equal(M.inspect(graph).parts,1);
const lengthBefore=M.inspect(graph).total;
M.split(graph,2);M.validate(graph);
assert.deepEqual(graph.points[5],[3,.5,0]);
assert.deepEqual(graph.edges,[[0,1],[2,3],[1,5],[5,2],[4,3]]);
near(M.inspect(graph).total,lengthBefore);
graph.edges.splice(3,1);M.validate(graph);
assert.equal(M.inspect(graph).parts,2);
M.remove(graph,1);M.validate(graph);
assert.deepEqual(graph.edges,[[1,2],[3,2]]);assert.equal(M.inspect(graph).isolated,2);
while(graph.points.length){M.remove(graph,0);M.validate(graph)}
assert.deepEqual(graph.edges,[]);
// Crossing diagonals gain one common bead instead of two coincident beads.
const cross=M.shape('square');
cross.edges=[[0,2],[1,3]];assert.equal(M.inspect(cross).parts,2);
M.split(cross);M.validate(cross);
assert.equal(cross.points.length,5);assert.equal(cross.edges.length,4);
assert.deepEqual(cross.points[4],[0,0,0]);assert.equal(M.inspect(cross).parts,1);
assert.deepEqual(degs(cross),[1,1,1,1,4]);
M.remove(cross,4);assert.deepEqual(cross.edges,[]);
const midpoint=M.shape('blank');
midpoint.points.push([0,0,0],[1,1,1],[2,2,2]);midpoint.edges.push([0,2]);
M.split(midpoint,0);M.validate(midpoint);
assert.equal(midpoint.points.length,3);assert.deepEqual(midpoint.edges,[[0,1],[1,2]]);

// Invalid data must not silently become legal connections or coordinates.
const valid=M.shape('line');
for(const bad of [null,undefined,{},1,'invalid'])assert.throws(()=>M.validate(bad));
for(const bad of [
 {version:2},{world:'asteroid'},{stiffness:-1},{stiffness:1e-7},{scale:0},{scale:1e7},{scale:Infinity},
 {points:null},{edges:null},{angles:null},{angles:[]},{angles:[10,23]},{angles:[2,3,4,5]},
 {angles:[-1,0,0]},{angles:[0,361,0]},{angles:[0,0,NaN]},
 {points:[[1,2]],edges:[]},{points:[[NaN,2,3]],edges:[]},{points:[[1e5,0,0]],edges:[]},
 {points:[[0,0,0],[0,0,1e-6]],edges:[]},{points:Array.from({length:257},(_,i)=>[i,0,0])},
 {edges:Array.from({length:513},()=>[0,1])},{edges:[[0,7]]},{edges:[[1,1]]},{edges:[[3]]},
 {edges:[[0,1],[1,0]]},{edges:[[1,2],[1,2]]},{edges:[[0,-1]]},{edges:[['1',2]]},{edges:[[0,.5]]}
])assert.throws(()=>M.validate({...valid,...bad}));
const limit=M.shape('blank');
limit.points=Array.from({length:256},(_,i)=>[i,0,0]);
for(let i=0;i<256;i++)limit.edges.push([i,(i+1)%256],[i,(i+2)%256]);
M.validate(limit);
assert.equal(M.inspect(limit).parts,1);
for(const world of ['earth','sun']){
 const d=M.shape('line',world),init=clone(d);
 const test=angle=>{M.orient(d,angle);return L.run(M.physical(d))};
 const tangent=test([0,0,0]),normal=test([0,0,90]),radial=test([0,90,0]);
 assert.equal(tangent.maxTension,0);assert.equal(normal.maxTension,0);
 assert.ok(radial.maxTension>0);
 samePoints(tangent.frames[0].points,tangent.frames.at(-1).points);
 const span=f=>M.distance(f.points[0],f.points.at(-1));
 assert.ok(span(normal.frames.at(-1))<span(normal.frames[0]));
 assert.ok(radial.frames.some(f=>span(f)>span(radial.frames[0])));
 const reversed=test([0,270,0]);
 near(reversed.maxTension/radial.maxTension,1,1e-9);
 test([0,0,0]);samePoints(d.points,init.points);
 console.log(world,'7 beads, X/Y/Z maximum tension (N)',tangent.maxTension,normal.maxTension,radial.maxTension);
}
console.log('Passed',Object.keys(topology).length,'presets,',turns,'rotations, graph edits, validation and orbit orientation checks.');

// Realignment of user-defined geometry. A custom shape's original plane
// can differ from XZ, even with d.angles equal to zero.
const alignments=['flat','upright','face','radial'];
const axisByPose={
 line:{flat:0,upright:1,face:1,radial:2},
 plane:{flat:1,upright:2,face:0,radial:1},
 volume:{flat:1,upright:2,face:0,radial:1}
};
let alignCount=0;
function alignment(d,kind,axis){
 const saved=M.inspect(d),edges=clone(d.edges),original=clone(d);
 M.validate(d);
 const g=M.geometry(d);
 assert.equal(g.kind,kind);
 if(axis){
  const dot=g.axis.reduce((v,x,i)=>v+x*axis[i],0);
  near(Math.abs(dot),Math.hypot(...axis));
 }
 for(const key of alignments){
  for(const angles of [[0,0,0],[61,294,171],[217,88,329]]){
   d=clone(original);M.orient(d,angles);
   const before=clone(d);
   M.align(d,key);
   M.validate(d);
   const after=M.geometry(d);
   assert.equal(after.kind,kind);
   if(kind!=='empty'){
    const dim=axisByPose[kind][key];
    near(Math.abs(after.axis[dim]),1);
    for(const p of d.points){
     if(kind==='plane')near(p[dim],saved.origin[dim]);
     if(kind==='line')for(let i=0;i<3;i++)if(i!==dim)near(p[i],saved.origin[i]);
    }
   }
   const info=M.inspect(d);
   close(saved.origin,info.origin);close(saved.lengths,info.lengths);
   assert.deepEqual(d.edges,edges);
   if(kind==='volume'){
    M.orient(before,M.poses[key]);
    samePoints(d.points,before.points);
   }
   const fixed=clone(d);
   M.align(d,key);
   samePoints(d.points,fixed.points);
   assert.deepEqual(d.angles,fixed.angles);
   alignCount++;
  }
 }
}
const offset=[17,-5,9];
const customPlane=(u,v)=>{
 const d=M.shape('blank');d.name='custom';
 d.points=[offset,add(offset,u),add(add(offset,u),v),add(offset,v)].map(p=>p.slice());
 d.edges=[[0,1],[1,2],[2,3],[3,0],[0,2]];
 return d;
};
alignment(customPlane([4,0,0],[0,7,0]),'plane',[0,0,1]); // XY
alignment(customPlane([0,6,0],[0,0,-7]),'plane',[1,0,0]); // YZ
alignment(customPlane([1,2,3],[-2,1,1]),'plane',[-1,-7,5]);
const skew=M.shape('blank');
skew.points=[-2,0,1,4].map(t=>add(offset,[3*t,-4*t,5*t]));
skew.edges=[[0,1],[1,2],[2,3]];
alignment(skew,'line',[3,-4,5]);
alignment(M.shape('cube'),'volume',[0,1,0]);
alignment(M.shape('blank'),'empty');
alignment({...M.shape('blank'),points:[offset.slice()]},'empty');
console.log(alignCount,'alignment checks passed for custom planes, skew line, cube, blank and lone bead.');
