/* Fixed-seed training and paired out-of-sample replay. No browser required. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const M=require('./loomModel.js'),P=require('./loomPhysics.js'),F=require('./loomFit.js');
const copy=o=>JSON.parse(JSON.stringify(o));
const nearly=(x,y)=>assert.ok(Math.abs(x-y)<1e-7, x+' != '+y);
const solve=P.run;
let calls=0,runs=0,validation=0,training=0;
const table=[],flights=[];
function artifact(filename,text){
 const file=path.join(__dirname,filename);
 if(process.argv.includes('--check'))assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===text,filename+' drift');
 else fs.writeFileSync(file,text);
}
function preset(name,design){
 M.validate(design);
 artifact('Tether-Star7-'+name+'.json',JSON.stringify(design,null,2)+'\n');
}
P.run=options=>{calls++;return solve(options)};
function star(h,w,angles){
 const d=M.shape('blank','earth');d.name='custom';
 d.points=[[0,0,0],[w,0,-h],[4,0,0],[w,0,h],[-w,0,h],[-4,0,0],[-w,0,-h]];
 d.edges=Array.from({length:6},(_,i)=>[0,i+1]);
 M.orient(d,angles);return d;
}
function run(name,design,trials,{seed=604,stage='earth',holdout=64,prior}={}){
 const config={design,trials,seed,stage,holdout,prior},saved=JSON.stringify(config);
 const base=calls,s=F.create(config);
 assert.equal(s.total,trials+holdout*2);
 assert.throws(()=>s.result());
 let tick;
 for(let i=1;i<=s.total;i++){
  tick=s.step();
  assert.equal(tick.done,i===s.total);
  assert.equal(tick.completed,i);
  assert.equal(calls,base+i);
 }
 assert.deepEqual(s.step(),tick);
 assert.equal(calls,base+s.total);
 const r=s.result(),rows=s.rows(),f=r.fit;
 assert.equal(saved,JSON.stringify(config));
 assert.equal(r.trainAfter.worst,tick.best);
 assert.equal(rows.length,trials);
 assert.equal(f.samples,trials);
 assert.equal(f.priorSamples,prior?.samples||0);
 assert.equal(f.model.samples,trials+f.priorSamples);
 assert.equal(f.model.gram[0],f.model.samples/3);
 assert.equal(f.candidates,trials/3);
 assert.equal(f.guided,rows.reduce((n,v)=>n+v.guided,0)/3);
 assert.equal(f.passed,rows.reduce((n,v)=>n+v.passed,0));
 assert.ok(f.guided>0&&Number.isFinite(f.mae));
 assert.ok(f.model.beta.some(x=>Math.abs(x)>.01));
 assert.ok(r.trainAfter.worst<=r.trainBefore.worst);
 assert.deepEqual(r.design.edges,design.edges);
 M.validate(r.design);
 for(let i=0;i<design.points.length;i++)for(let j=0;j<i;j++)
  nearly(M.distance(design.points[i],design.points[j]),M.distance(r.design.points[i],r.design.points[j]));
 const restored=copy(f.model);
 nearly(F.predict(f.model,r.design),F.predict(restored,r.design));
 assert.ok(Number.isFinite(F.predict(restored,r.beforeDesign)));
 const shown=new Set();
 let totalErr=0;
 for(let i=0;i<trials;i+=3){
  const group=rows.slice(i,i+3),j=i/3;
  const key=group[0].x+','+group[0].minusY+','+group[0].z;
  assert.ok(!shown.has(key));shown.add(key);
  const max=Math.max(...group.map(v=>v.ratio));
  assert.equal(r.trail[j].ratio,max);
  assert.equal(r.trail[j].best,Math.min(r.trail[j-1]?.best??Infinity,max));
  if(group[0].guided)totalErr+=Math.abs(max-group[0].predicted);
  for(const [k,v] of group.entries()){
   assert.equal(v.trial,i+k+1);
   assert.equal(v.candidate,j+1);
   assert.equal(v.passed,+(v.ratio<=1));
   assert.equal(v.predicted,group[0].predicted);
   assert.equal(v.predicted!==null,!!v.guided);
   assert.equal(v.angle,rows[k].angle);
   assert.ok(v.angle<=r.limits.angle);
   nearly(v.ratio,Math.max(v.maxError/(r.radius*r.limits.position),v.maxStrain/r.limits.strain));
   assert.ok(v.bead>0&&v.bead<=design.points.length);
  }
 }
 nearly(totalErr/f.guided,f.mae);
 for(let k=0;k<holdout;k++){
  const a=r.before.cases[k],b=r.after.cases[k];
  assert.equal(a.angle,b.angle);assert.deepEqual(a.axis,b.axis);
  assert.ok(!r.trainBefore.cases.some(t=>a.angle===t.angle));
 }
 assert.equal(r.before.total,holdout);assert.equal(r.after.total,holdout);
 const stats={name,stage,seed,train_seed:f.trainSeed,prior:f.priorSamples,flights:trials,
  passed_flights:f.passed,poses:f.candidates,guided:f.guided,proposal_mae:f.mae,holdout,
  before_pass:r.before.passed,after_pass:r.after.passed,worst_before:r.before.worst,worst_after:r.after.worst,
  worst_train_after:r.trainAfter.worst,final_x:r.design.angles[0],final_minus_y:r.design.angles[1],final_z:r.design.angles[2],
  max_error_m:r.after.maxError,max_strain:r.after.maxStrain};
 if(name==='front'||name==='remodel'){
  for(const row of rows)flights.push({name,stage,seed,...row});
 }
 table.push(stats);runs++;training+=trials;validation+=2*holdout;
 console.log(name,stats.before_pass,'->',stats.after_pass,'/',holdout,'worst',stats.worst_after.toFixed(4),'guided',f.guided);
 return r;
}
const front=star(3,2,[0,0,90]),changed=star(2,3,[0,0,90]);
assert.deepEqual(M.inspect(front).lengths,M.inspect(changed).lengths);
const a=run('front',front,3000),b=run('remodel',changed,3000);
preset('Front',front);
preset('Upright',star(2,3,[90,0,0]));
preset('Trained',b.design);
const cols=Object.keys(flights[0]);
assert.equal(flights.length,6000);
artifact('Tether-Star7-Trials.csv',[cols.join(','),...flights.map(row=>
 cols.map(key=>typeof row[key]==='number'?+row[key].toPrecision(10):row[key]).join(','))].join('\n')+'\n');
assert.equal(a.after.passed,0);
assert.equal(b.before.passed,0);assert.equal(b.after.passed,64);
run('upright',star(3,2,[90,0,359]),300);
run('cube',M.shape('cube'),1200);
run('base',front,60,{stage:'basic',holdout:16});
run('solar',front,60,{stage:'sun',holdout:16});
const short=run('repeat',changed,3000,{holdout:1});
assert.deepEqual(short.fit,b.fit);
assert.deepEqual(short.design,b.design);
assert.deepEqual(short.trail,b.trail);
assert.deepEqual(short.after.cases[0],b.after.cases[0]);
const prior=copy(b.fit.model);
const extended=run('continue',b.design,60,{prior});
assert.notEqual(extended.fit.trainSeed,b.fit.trainSeed);
assert.equal(extended.fit.model.samples,3060);
assert.equal(extended.fit.guided,16);
assert.deepEqual(prior,b.fit.model);
assert.throws(()=>F.create({design:front,stage:'earth',prior}));
assert.throws(()=>F.create({design:b.design,stage:'sun',prior}));
assert.throws(()=>F.create({design:front,trials:4}));
assert.throws(()=>F.create({design:front,deform:true}));
assert.equal(calls,training+validation);
const keys=Object.keys(table[0]),file=path.join(__dirname,'loomFit.csv');
const csv=[keys.join(','),...table.map(row=>keys.map(k=>typeof row[k]==='number'?+row[k].toPrecision(10):row[k]).join(','))].join('\n')+'\n';
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),csv);
else fs.writeFileSync(file,csv);
console.log('PASS',runs,'campaigns',training,'training trajectories,',validation,'validation trajectories');
