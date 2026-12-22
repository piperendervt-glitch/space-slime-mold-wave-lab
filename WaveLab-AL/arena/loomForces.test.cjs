/* Independent checks of the vectors and loss times used in the fleet inspector. */
'use strict';
const assert=require('node:assert/strict');
const M=require('./loomModel.js'),P=require('./loomPhysics.js'),S=require('./loomSearch.js'),F=require('./loomForces.js');
function star(angles=[90,0,359],x=2,z=3) {
 const d=M.shape('blank','earth');
 d.name='custom';d.points=[[0,0,0],[x,0,-z],[4,0,0],[x,0,z],[-x,0,z],[-4,0,0],[-x,0,-z]];
 d.edges=Array.from({length:6},(_,k)=>[0,k+1]);M.orient(d,angles);return d;
}
function entry(design,refine=1){
 const props=M.physical(design),result=P.run({...props,refine});
 return {result,design,score:S.score(result,props.points,props.world)};
}
const norm=v=>Math.hypot(...v),sum=(a,b)=>a.map((x,k)=>x+b[k]);
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u];
const dot=(x,y)=>x.reduce((s,v,i)=>s+v*y[i],0);
function near(a,b,eps=1e-8){assert.ok(Math.abs(a-b)<=eps,`${a} != ${b}`)}
function vectors(a,b,eps=1e-14){near(norm(a.map((v,i)=>v-b[i])),0,eps)}

const base=entry(star()),face=entry(star([0,0,90]));
const upright=entry(star([90,0,0])),edited=entry(star([90,0,0],3,2));
const plain=F.inspect(base,120),closing=F.inspect(face,77);
assert.equal(plain.first.kind,'position');
assert.equal(plain.first.frame,120);
near(plain.maxError,406.5389319154);
near(plain.limit,400);
near(plain.maxStrain,0,0);
near(plain.units[plain.worstUnit].driftRate,1.66366,.00001);
near(norm(plain.units[plain.worstUnit].net)*1e6,31.596686,.00001);
assert.equal(plain.units[plain.worstUnit].taut,0);
assert.equal(closing.first.frame,77);
assert.equal(closing.first.kind,'position');
near(closing.first.time,306.4026315);
near(closing.first.distance,402.30520547);
near(closing.maxError,863.22032266);
near(closing.maxStrain,.046624391214);
assert.ok(closing.maxStrain<closing.strainLimit);
// Z acceleration is already opposing a velocity directed away from the target.
// The instantaneous resultant cannot alone determine the position error.
const bead=closing.units[closing.first.unit];
assert.ok(bead.net[2]*bead.velocity[2]<0&&bead.driftRate>2);
near(F.inspect(upright,120).maxError,401.92378864);
const reduced=F.inspect(edited,120);
near(reduced.maxError,267.94919243);
assert.equal(reduced.first,null);
vectors(edited.result.restLengths,base.result.restLengths,1e-10);
assert.throws(()=>F.inspect(base,121),RangeError);

// With z=0, all the Y spokes go slack, y(t)=y(0) cos(nt).
for(let j=0;j<=120;j++){
 const sample=F.inspect(base,j),nt=sample.time*base.result.n;
 for(const u of sample.units){
  near(u.position[1],u.target[1]*Math.cos(nt));
  near(u.velocity[1],-u.target[1]*base.result.n*Math.sin(nt));
  near(norm(u.tension),0,0);
  near(norm(u.coriolis),0,0);
 }
}

// Detect the thin substep peak missed by every one of the 121 playback frames.
// The later position breach must not obscure the first strain breach.
const d=M.shape('blank');
d.points=[[-1,0,0],[0,0,0],[1,0,0]];
d.edges=[[0,1],[1,2]];
M.orient(d,[0,63.022,0]);
const narrow=entry(d,8),caught=F.inspect(narrow,76);
assert.equal(caught.first.kind,'strain');
assert.equal(caught.first.frame,76);
assert.ok(caught.first.strain>.05&&caught.current.positionRatio<1);
assert.ok(caught.edges[caught.first.edge].peakStrain>.05);
assert.ok(narrow.result.frames.every(f=>f.tensions.every((t,k)=>t/(narrow.result.stiffness*narrow.result.restLengths[k])<.05)));
assert.ok(caught.maxError>caught.limit);

// Current and previous/next sampled velocities provide an independent check
// of m dv/dt. The difference is second-order in the output sampling interval.
let residual=0;
for(const e of [base,face]){
 const r=e.result;
 for(let j=1;j<120;j++){
  const s=F.inspect(e,j),i=s.worstUnit;
  const prev=r.frames[j-1],next=r.frames[j+1];
  const fd=prev.velocities[i].map((v,k)=>r.mass*(next.velocities[i][k]-v)/(next.time-prev.time));
  const net=s.units[i].net;
  residual=Math.max(residual,norm(fd.map((v,k)=>v-net[k]))/norm(net));
 }
}
assert.ok(residual<.0003);

function check(e){
 const r=e.result,initial=JSON.stringify(r);
 let firstViolation=null,worstError=0,worstStrain=0;
 for(const [j,f] of r.frames.entries()){
  const sample=F.inspect(e,j);
  const {units,edges}=sample;
  let total=[0,0,0],moment=[0,0,0];
  for(const [i,u] of units.entries()){
   const [x,y,z]=f.points[i],v=f.velocities[i];
   vectors(u.position,f.points[i]);vectors(u.velocity,v);
   vectors(u.target,r.frames[0].points[i]);
   vectors(u.tidal,sum(u.gravity,u.centrifugal));
   vectors(u.gravity,[-x,-y,2*z].map(c=>c*r.mass*r.n**2));
   vectors(u.tidal,P.acceleration(r.world,f.points[i]).map(a=>a*r.mass));
   vectors(u.coriolis,cross([0,-2*r.n*r.mass,0],v));
   vectors(u.net,sum(sum(u.tidal,u.coriolis),u.tension));
   near(dot(v,u.coriolis),0,1e-13);
   near(u.distance,norm(u.displacement));
   total=sum(total,u.tension);
   moment=sum(moment,cross(u.position,u.tension));
  }
  near(norm(total),0,1e-13);
  near(norm(moment),0,1e-10);
  for(const [k,edge] of edges.entries()){
   assert.equal(edge.tension,f.tensions[k]);
   near(edge.tension,r.stiffness*Math.max(0,edge.length-edge.restLength),1e-14);
   assert.ok(edge.peakStrain>=edge.strain);
  }
  const pos=Math.max(...units.map(u=>u.distance));
  const peak=Math.max(0,...edges.map(a=>a.peakStrain));
  near(units[sample.worstUnit].distance,pos);
  if(edges.length)near(edges[sample.worstEdge].peakStrain,peak);
  else assert.equal(sample.worstEdge,-1);
  worstError=Math.max(worstError,pos);
  worstStrain=Math.max(worstStrain,peak);
  if(sample.valid&&firstViolation===null&&(peak>sample.strainLimit||pos>sample.limit))firstViolation=j;
 }
 const last=F.inspect(e,120);
 near(worstError,e.score.maxError);
 near(worstStrain,e.score.maxStrain);
 near(last.peak.ratio,e.score.ratio);
 assert.equal(last.first?.frame??null,firstViolation);
 assert.equal(last.valid&&!last.first,e.score.passed);
 assert.equal(JSON.stringify(r),initial);
}
const cases=[base,face,upright,edited,narrow];
for(const world of ['earth','sun']){
 for(const name of ['line','triangle','square','cube','ring']){
  for(const angles of [[0,0,0],[90,0,0],[0,0,90],[51,33,48]]){
   const shape=M.shape(name,world);
   M.orient(shape,angles);
   cases.push(entry(shape));
  }
 }
 const loose=M.shape('triangle',world);loose.edges=[];
 cases.push(entry(loose));
}
const underresolved=M.shape('cube','sun');underresolved.stiffness=1e-8;
const excluded=entry(underresolved);
assert.equal(F.inspect(excluded,120).valid,false);
assert.equal(F.inspect(excluded,120).first,null);
cases.push(excluded);
cases.forEach(check);
console.log('PASS',cases.length,'diagnostic runs,',cases.length*121,'frames. Central acceleration residual',residual);
for(const [name,e] of Object.entries({base,face,upright,edited,narrow})){
 const a=F.inspect(e,120);
 console.log(name,'max distance (m)',a.maxError,'strain',a.maxStrain,'first',a.first?.kind??'pass',a.first?.time??'');
}
