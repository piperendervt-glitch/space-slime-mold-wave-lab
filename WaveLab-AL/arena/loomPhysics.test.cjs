/* Validate editor geometries, energy, free dynamics and numerical sensitivity. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const M=require('./loomModel.js'),L=require('./loomPhysics.js');
const near=(a,b,d)=>assert.ok(Math.abs(a-b)<=d,a+' != '+b);
const norm=a=>Math.hypot(...a),sub=(a,b)=>a.map((x,k)=>x-b[k]);
const dist=(a,b)=>norm(sub(a,b));
const sum=a=>a.reduce((s,x)=>s+x,0);
const scenarios=[];
function validate(r,s){
 assert.equal(r.frames.length,121);
 const p=r.frames[0];
 assert.deepEqual(p.points,s.points);
 assert.ok(p.tensions.every(v=>v===0));
 assert.ok(p.velocities.every(v=>norm(v)===0));
 near(r.frames.at(-1).time,r.period/12,1e-6);
 const scale=Math.max(1,r.maxRadius);
 const initial=sum(p.points.map(u=>2*r.n*u[2]));
 let max=0;
 for(const frame of r.frames){
  const {points,velocities:v,tensions,peakTensions}=frame;
  assert.equal(points.length,s.points.length);
  assert.equal(tensions.length,s.edges.length);
  let e=0;
  for(let i=0;i<points.length;i++){
   const [x,y,z]=points[i];
   e+=.5*r.mass*(norm(v[i])**2+r.n**2*(y*y-3*z*z));
   assert.ok(Number.isFinite(x+y+z));
  }
  for(const [k,[a,b]] of s.edges.entries()){
   const length=dist(points[a],points[b]);
   const rest=dist(p.points[a],p.points[b]);
   const extension=Math.max(0,length-rest);
   near(rest,r.restLengths[k],1e-12*scale);
   near(tensions[k],extension*r.stiffness,1e-12*scale*r.stiffness);
   assert.ok(tensions[k]>=0&&peakTensions[k]>=tensions[k]);
   max=Math.max(max,peakTensions[k]);
   e+=.5*r.stiffness*extension*extension;
  }
  near(e,frame.energy,1e-10*Math.max(1e-10,r.energyScale));
  // Cyclic X: internal forces must not change sum(v_x+2nz).
  const H=sum(v.map((vi,i)=>vi[0]+2*r.n*points[i][2]));
  near(H,initial,Math.max(1e-11,points.length*scale*r.n*1e-10));
 }
 assert.equal(max,r.maxTension);
 assert.ok(r.energyDrift<1e-5);
}
function compare(a,b){
 let dp=0,df=0;
 for(let i=0;i<a.frames.length;i++){
  const p=a.frames[i],q=b.frames[i];
  for(let j=0;j<p.points.length;j++)dp=Math.max(dp,dist(p.points[j],q.points[j]));
  for(let j=0;j<p.tensions.length;j++)df=Math.max(df,Math.abs(p.tensions[j]-q.tensions[j]));
 }
 return {dp,df,relative:a.maxTension?df/a.maxTension:0};
}
function report(name,pose,s){
 const original=JSON.stringify(s);
 const a=L.run(s),b=L.run({...s,refine:2});
 assert.equal(JSON.stringify(s),original);
 validate(a,s);validate(b,s);
 const {dp,df,relative}=compare(a,b);
 const q=a.frames.at(-1);
 const largestMove=Math.max(...q.points.map((p,i)=>dist(p,s.points[i])));
 const record={
  world:a.world,design:name,pose,nodes:s.points.length,edges:s.edges.length,
  k_N_per_m:a.stiffness,duration_s:a.duration,step_s:a.step,max_ratio:a.extentRatio,
  peak_N:a.maxTension,peak_strain:a.maxStrain,final_moved_m:largestMove,
  relative_energy_drift:a.energyDrift,max_position_change_half_step_m:dp,
  max_force_change_half_step_N:df,relative_force_change:relative,
  sampled_force_caution:+(a.fastSpring||relative>.01)
 };
 scenarios.push(record);
 return {a,b,dp,relative};
}
function samplePreset(name,world,pose){
 const shape=M.shape(name,world);
 M.orient(shape,M.poses[pose]);
 return M.physical(shape);
}
for(const world of ['earth','sun']){
 for(const name of ['line','triangle','square','ring','cube'])for(const pose of ['flat','upright','face','radial']){
  const s=samplePreset(name,world,pose),{a,dp,relative}=report(name,pose,s);
  assert.ok(dp<(world==='earth'?.004:.05));
  assert.ok(relative<.002);
  if(name==='line'&&pose==='flat')assert.equal(a.maxTension,0);
  if(name==='line'&&pose==='face'){
   assert.equal(a.maxTension,0);
   assert.ok(dist(...a.frames.at(-1).points.slice(0,2))<a.restLengths[0]); // slack
  }
  if(name==='line'&&pose==='radial')assert.ok(a.maxTension>0);
 }
 const points=[[0,0,-1000],[0,0,1000],[1000,-1000,1000],[-1000,1000,-1000]];
 const free=report('free','xyz',{world,points,edges:[]}).a;
 for(const frame of free.frames){
  const h=frame.time*free.n;
  for(const [i,[x,y,z]] of points.entries()){
   const expected=[x+6*(Math.sin(h)-h)*z,y*Math.cos(h),(4-3*Math.cos(h))*z];
   near(dist(frame.points[i],expected),0,1e-7);
  }
 }
 const n2=free.n**2;
 const g=L.acceleration(world,[2,3,4]);
 near(g[0],0,0);near(g[1],-3*n2,1e-20);near(g[2],12*n2,1e-20);
 const pair={world,points:points.slice(0,2),edges:[[0,1]]};
 const isolated=report('separate','xyz',{world,points,edges:[[0,1]]}).a;
 const connected=L.run(pair);
 for(let i=0;i<121;i++){
  assert.deepEqual(isolated.frames[i].points.slice(0,2),connected.frames[i].points);
  for(let j=2;j<4;j++)near(dist(isolated.frames[i].points[j],free.frames[i].points[j]),0,1e-7);
 }
 const reverse=L.run({...pair,edges:[[1,0]]});
 assert.deepEqual(reverse.frames,connected.frames);
 // Strain force direction and opposite reaction: an initially radial
 // pair stays centred, with less radial separation than two free points.
 const end=connected.frames.at(-1).points;
 near(dist(end[0],end[1].map(x=>-x)),0,1e-9);
 assert.ok(end[1][2]<free.frames.at(-1).points[1][2]);
}
// A mixed tilt can cycle between slack and taut while exchanging very
// little energy. A small global energy drift does not certify peak force.
const tilted={points:Array.from({length:5},(_,i)=>[400,200,900].map(x=>(i-2)*x)),
              edges:[[0,1],[1,2],[2,3],[3,4]]};
for(const world of ['earth','sun'])for(const stiffness of [1e-10,1e-8,1e-6]){
 const t=report('tilted','xyz',{world,...tilted,stiffness});
 console.log(world,stiffness,'tilted, max positional / relative force difference',t.dp,t.relative);
}
for(const [width,height,bridges] of [[16,11,false],[16,16,true]]){
 const points=[],edges=[];
 for(let y=0;y<height;y++)for(let x=0;x<width;x++){
  const i=points.push([1000*(x-(width-1)/2),0,1000*(y-(height-1)/2)])-1;
  if(bridges&&x>0)edges.push([i-1,i]);
  if(y>0)edges.push([i-width,i]);
 }
 if(bridges)for(let j=0;j<32;j++)edges.push([j,j+width+1]);
 const {a}=report(bridges?'limit':'strands','xz',{world:'earth',points,edges});
 assert.equal(a.frames[0].tensions.length,bridges?512:160);
}
assert.throws(()=>L.run({world:'moon',points:[[0,0,0]]}));
assert.throws(()=>L.run({points:[]}));
assert.throws(()=>L.run({points:[[0,0,0]],edges:[[0,1]]}));
assert.throws(()=>L.run({points:[[0,0,0],[0,0,0]],edges:[[0,1]]}));
assert.throws(()=>L.run({points:[[0,0,0],[1,1,1]],edges:[[0,1],[1,0]]}));
assert.throws(()=>L.run({points:[[NaN,0,0]]}));
assert.throws(()=>L.run({points:Array.from({length:257},(_,i)=>[i,0,0])}));
assert.deepEqual(L.run({points:[[0,0,0]]}).frames.at(-1).points,[[0,0,0]]);
const file=path.join(__dirname,'loomPhysics.csv');
const keys=Object.keys(scenarios[0]);
const csv=[keys.join(','),...scenarios.map(s=>keys.map(k=>s[k]).join(','))].join('\n')+'\n';
if(process.argv.includes('--check'))
 assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'loomPhysics.csv has changed');
else fs.writeFileSync(file,csv);
console.log(scenarios.length,'scenarios passed energy, impulse, spring force, interval peak and refinement checks.');
