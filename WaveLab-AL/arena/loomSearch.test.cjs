/* Reproduce the worker exactly, without the DOM, storage or worker wrapper.
   The CSV contains every scored aggregate and a compact reproducible recipe. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const M=require('./loomModel.js'),S=require('./loomSearch.js'),P=require('./loomPhysics.js');
const near=(a,b,tol=1e-8)=>assert.ok(Math.abs(a-b)<=tol,a+' != '+b);
const clone=d=>JSON.parse(JSON.stringify(d));
function fixture(name){
 const d=M.shape(name,'earth');
 M.orient(d,[51,33,48]);return d;
}
function dimensions(a,b,deform){
 const i=M.inspect(a),j=M.inspect(b);
 assert.deepEqual(a.edges,b.edges);
 assert.equal(a.points.length,b.points.length);
 assert.equal(a.scale,b.scale);
 assert.equal(i.parts,j.parts);
 near(M.distance(i.origin,j.origin),0);
 near(i.total,j.total,1e-9*Math.max(1,i.total));
 assert.ok(j.radius/i.radius>=.97-1e-10&&j.radius/i.radius<=1.03+1e-10);
 for(let u=0;u<a.points.length;u++)for(let v=0;v<u;v++)
  near(M.distance(a.points[u],a.points[v])/M.distance(b.points[u],b.points[v]),
   1,deform?1/.95-1+1e-9:1e-9);
}
function replay(d,r,stats){
 const plan=M.physical(d),c=stats.worstCase,points=S.perturb(plan.points,c);
 const result=P.run({...plan,points}),measure=S.score(result,plan.points,r.stage,r.radius);
 near(measure.ratio,stats.worst);near(measure.maxError,c.maxError);
 near(measure.maxStrain,c.maxStrain);
 const max=Math.max(...result.frames.flatMap(f=>f.points.map((p,i)=>M.distance(p,plan.points[i]))));
 near(max,c.maxError);
 for(const [j,k] of plan.edges)near(M.distance(plan.points[j],plan.points[k]),M.distance(points[j],points[k]),1e-6);
}
let counted=0;
const run=P.run;
P.run=(...args)=>{counted++;return run(...args)};
const data=[];
let totalSteps=0;
function campaign(name,stage,trials=60,deform=true,seed=603,holdout=16,design=fixture(name),series='screen'){
 const saved=clone(design),requested={design,stage,trials,deform,seed,holdout};
 const session=S.create(requested),begin=counted;
 assert.throws(()=>session.result());
 for(let k=0;k<session.total;k++){
  const p=session.step();
  assert.equal(counted,begin+k+1);
  assert.equal(p.completed,k+1);
  assert.equal(p.total,trials+2*holdout);
  assert.equal(p.done,p.completed===p.total);
  assert.ok(Number.isFinite(p.best));
 }
 assert.equal(session.step().done,true);
 assert.equal(counted,begin+session.total);
 const r=session.result();totalSteps+=session.total;
 assert.deepEqual(design,saved);
 assert.deepEqual(r.design.edges,design.edges);
 assert.equal(r.design.world,stage==='sun'?'sun':'earth');
 if(stage==='sun')assert.equal(r.design.stiffness,1e-10);
 M.validate(r.design);M.validate(r.beforeDesign);
 dimensions(design,r.design,deform);
 assert.equal(r.trainAfter.worst,r.trail.at(-1).best);
 assert.ok(r.trainAfter.worst<=r.trainBefore.worst);
 for(let i=1;i<r.trail.length;i++)assert.ok(r.trail[i].best<=r.trail[i-1].best);
 assert.equal(r.extra.length,trials%Math.min(3,trials));
 for(const side of ['before','after']){
  const q=r[side];
  assert.equal(q.total,holdout);assert.equal(q.passed,q.cases.filter(c=>c.passed).length);
  assert.equal(q.worst,Math.max(...q.cases.map(c=>c.ratio)));
  assert.equal(q.maxError,Math.max(...q.cases.map(c=>c.maxError)));
  assert.equal(q.maxStrain,Math.max(...q.cases.map(c=>c.maxStrain)));
  replay(side==='before'?r.beforeDesign:r.design,r,q);
 }
 for(let i=0;i<holdout;i++){
  const b=r.before.cases[i],a=r.after.cases[i];
  assert.deepEqual(b.axis,a.axis);assert.equal(b.angle,a.angle);
  assert.ok(a.angle<=r.limits.angle&&a.angle>=0);
  assert.ok(!r.trainAfter.cases.some(c=>c.angle===a.angle));
  near(Math.hypot(...a.axis),1);
 }
 const ang=r.design.angles;
 const stats={series,stage,name,seed,deform:+deform,trials,holdout,candidates:r.trail.length,
  updates:r.updates,radius_m:r.radius,limit_fraction:r.limits.position,limit_strain:r.limits.strain,
  perturb_deg:r.limits.angle,k_N_m:M.physical(r.design).stiffness,
  train_before:r.trainBefore.worst,train_after:r.trainAfter.worst,
  pass_before:r.before.passed,pass_after:r.after.passed,worst_before:r.before.worst,
  worst_after:r.after.worst,max_error_m:r.after.maxError,max_strain:r.after.maxStrain,
  wire_before_m:design.scale*M.inspect(design).total,wire_after_m:r.design.scale*M.inspect(r.design).total,
  angle_x:ang[0],angle_minus_y:ang[1],angle_z:ang[2],morphed:+(r.design.name==='custom')};
 data.push(stats);
 console.log(series,stage,name,trials,r.before.passed,'->',r.after.passed,'/',holdout,
  'train',r.trainAfter.worst.toFixed(3),'test',r.after.worst.toFixed(3));
 return r;
}
for(const stage of ['basic','earth','sun']){
 for(const name of ['line','triangle','square','ring','cube']){
  const result=campaign(name,stage);
  if(stage==='earth'&&name==='line')assert.equal(result.after.passed,16);
  if(stage==='sun'&&name==='cube')assert.equal(result.after.passed,0);
 }
}
// High budget, topology preserved. The held-out set is not inspected by
// selection. The extra holdout cases may not alter the fitted design.
const large=campaign('cube','earth',3000,true,603,64,fixture('cube'),'long');
// Standalone import files for "保存・読込". No stored verdicts or animation data.
function example(filename,design){
 const file=path.join(__dirname,filename);
 if(process.argv.includes('--check')){
  assert.deepEqual(M.validate(JSON.parse(fs.readFileSync(file,'utf8'))),design);
 }else fs.writeFileSync(file,JSON.stringify(design,null,2)+'\n');
}
example('Tether-Cube-Start.json',large.beforeDesign);
example('Tether-Cube-Earth.json',large.design);
const pose=campaign('cube','earth',300,false,603,16,fixture('cube'),'pose');
const edit=campaign('cube','earth',300,true,603,16,fixture('cube'),'edit');
const repeated=campaign('cube','earth',300,true,603,1,fixture('cube'),'shortTest');
assert.deepEqual(edit.design,repeated.design);
assert.deepEqual(edit.trail,repeated.trail);
assert.deepEqual(edit.after.cases[0],repeated.after.cases[0]);
assert.ok(large.design.name==='custom'||edit.design.name==='custom');
assert.equal(pose.design.name,'cube');
// Transfer a learned design to the next stage without reinitialisation.
let parent=fixture('triangle');
for(const [i,stage] of ['basic','earth','sun'].entries()){
 const r=campaign('triangle',stage,60,true,710+i,16,parent,'chain');
 parent=r.design;
}
example('Tether-Triangle-Sun.json',parent);
campaign('square','basic',11,false,888,3,fixture('square'),'odd');
campaign('triangle','earth',2,false,701,1,fixture('triangle'),'partial');
assert.throws(()=>S.create({design:M.shape('blank')}));
assert.throws(()=>S.create({design:M.shape(),stage:'bad'}));
assert.throws(()=>S.create({design:M.shape(),seed:NaN}));
assert.throws(()=>S.create({design:M.shape(),trials:0}));
assert.throws(()=>S.create({design:M.shape(),holdout:0}));
const keys=Object.keys(data[0]),file=path.join(__dirname,'loomSearch.csv');
const csv=[keys.join(','),...data.map(row=>keys.map(k=>typeof row[k]==='number'?+row[k].toPrecision(12):row[k]).join(','))].join('\n')+'\n';
if(process.argv.includes('--check'))
 assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'loomSearch.csv has changed');
else fs.writeFileSync(file,csv);
console.log(data.length,'campaigns;',totalSteps,'worker trajectories;',counted-totalSteps,'independent replays.');
