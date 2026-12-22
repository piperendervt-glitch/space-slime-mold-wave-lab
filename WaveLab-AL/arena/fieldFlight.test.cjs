'use strict';
const F=require('./fieldFlight.js'),P=require('./waveProbe.js'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const checking=process.argv.includes('--check');
const write=(name,s)=>{
 const file=path.join(__dirname,name);
 if(checking)assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===s,'non-reproducible '+name);
 else fs.writeFileSync(file,s);
};
const sum=a=>a.reduce((x,y)=>x+y,0),mean=a=>sum(a)/a.length;
const close=(x,y,eps=1e-8)=>assert.ok(Math.abs(x-y)<eps,x+' vs '+y);
const rows=['shape,scenario,policy,n,passes,mean_peak_x_mm,median_peak_x_mm,max_peak_x_mm,mean_rms_x_mm,mean_end_z_mm,mean_abs_end_y_mm,mean_angle_abs_error_deg,mean_switches,mean_absorbed_J'];
const seeds=Array.from({length:100},(_,i)=>(603+Math.imul(i,2654435761))>>>0);
const all={},example=[],trial=data=>F.fly({...data,record:false});
let runs=0;
assert.equal(F.bank.designs.length,7);
assert.equal(new Set(F.bank.train.concat(F.bank.test,F.bank.outer)).size,29);
for(const {id,samples} of F.bank.designs){
 const model=F.train(id);all[id]=model;
 assert.equal(model.centers.length,13);
 assert.deepEqual(F.read(model,Array(16).fill(0)).fx,Array(7).fill(0));
 // With central beam tracking the sign of an unannounced impulse is unobservable.
 const pair=[-1,1].map(kick=>F.fly({id,scenario:'shock',policy:'sense',model,kick}));
 const normal=F.fly({id,scenario:'vary',policy:'sense',model});
 for(let k=0;k<=F.steps;k++){
  const a=pair[0].rows[k],b=pair[1].rows[k],r=normal.rows[k];
  assert.equal(a.action,b.action);assert.equal(a.action,r.action);
  assert.deepEqual(a.sensors,b.sensors);assert.equal(a.estimate,b.estimate);
  close(b.p[0]-a.p[0],2*F.impulse*Math.max(0,a.t-900));
  if(k===F.steps)break;
  const force=P.simulate({h:F.shape(id,a.action),angle:a.angle,watts:a.watts});
  close(a.hit,force.hit);close(a.abs,force.abs);
  for(let j=0;j<3;j++){
   close(a.f[j],force.force[j]);
   const q=normal.rows[k+1],m=.01;
   const dp=(q.v[j]-r.v[j])*1e-3*m;
   close(dp,r.f[j]*1e-9*F.dt,1e-18);
   const work=r.f[j]*1e-9*(q.p[j]-r.p[j])*1e-3;
   close(work,.5*m*1e-6*(q.v[j]**2-r.v[j]**2),1e-22);
  }
 }
 // Validation data must never be included in fitting.
 const external=samples.find(x=>F.bank.outer.includes(x.angle));
 const old=external.s;external.s=old.map(()=>0);assert.deepEqual(F.train(id),model);external.s=old;
 for(const scenario of Object.keys(F.scenarios))for(const policy of Object.keys(F.labels)){
  const results=seeds.map((seed,i)=>trial({id,scenario,policy,model,seed,kick:i%2?-1:1}));
  runs+=results.length;
  const metric=f=>mean(results.map(f)).toFixed(6);
  const peak=results.map(s=>s.max).sort((x,y)=>x-y);
  for(const r of results){
   assert.ok([...r.v,...r.p,r.max,r.absorbed].every(Number.isFinite)&&r.max>=Math.abs(r.p[0]));
   assert.equal(r.passed,r.firstExit===null&&r.p[2]>=F.goal);
   if(policy==='best'||policy==='fixed')assert.equal(r.switches,0);
  }
  const passes=sum(results.map(r=>Number(r.passed)));
  rows.push([id,scenario,policy,results.length,passes,metric(r=>r.max),mean(peak.slice(49,51)).toFixed(6),
   peak.at(-1).toFixed(6),metric(r=>r.rms),metric(r=>r.p[2]),metric(r=>Math.abs(r.p[1])),
   results[0].mae==null?'':metric(r=>r.mae),metric(r=>r.switches),metric(r=>r.absorbed)].join(','));
  example.push(results[0]);
 }
}
const round=(key,n)=>typeof n==='number'?Number(n.toPrecision(12)):n;
write('fieldFlights.csv',rows.join('\n')+'\n');
write('fieldModels.json',JSON.stringify({seeds,models:all},round)+'\n');
write('fieldExamples.json',JSON.stringify(example,round)+'\n');
console.log('PASS',runs,'flights, 7 paired shocks, 840 load, impulse and energy checks');
