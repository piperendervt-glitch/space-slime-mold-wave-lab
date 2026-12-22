/* Verify continuous multi-lap motion and document where predictions diverge. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const M=require('./loomModel.js'),L=require('./loomPhysics.js'),S=require('./loomSearch.js'),F=require('./loomForces.js');
const clone=x=>JSON.parse(JSON.stringify(x));
const near=(x,y,eps)=>assert.ok(Math.abs(x-y)<eps,x+' ≠ '+y+' within '+eps);
const lines=['world,preset,refine,lap,elapsed_s,lap_start_m,lap_peak_m,lap_end_m,lap_peak_strain,cum_energy_drift,extent_ratio,valid_through_lap,first_invalid_lap'];
let laps=0;
function series(world,key,count,refine=1){
 const design={...require('./Tether-Star7-'+key+'.json'),world};
 const q={...M.physical(design),refine,sectors:12};
 let resume,previous,energyError=0,firstInvalid=null,largestDrift=0,phaseError=0;
 const ends=[];
 for(let lap=1;lap<=count;lap++){
  const result=L.run({...q,resume});
  const {frames}=result,start=frames[0],end=frames.at(-1);
  const score=S.score(result,q.points,world);
  const report=F.summary({result,design,targets:q.points,score});
  assert.equal(result.lap,lap);
  assert.equal(result.duration,result.period);
  assert.equal(result.frames.length,1441);
  assert.equal(start.time,(lap-1)*result.period);
  assert.equal(end.time,lap*result.period);
  assert.equal(result.resume.state.length,6*q.points.length);
  assert.ok(Object.isFrozen(result.resume.state));
  if(previous){
   for(const property of ['points','velocities','energy','tensions','springEnergy','time'])
    assert.deepEqual(start[property],previous.frames.at(-1)[property]);
   // The first sample has no preceding interval within this lap.
   assert.deepEqual(start.peakTensions,start.tensions);
   assert.deepEqual(result.restLengths,previous.restLengths);
   assert.equal(result.step,previous.step);
   assert.equal(result.resume.initialEnergy,previous.resume.initialEnergy);
  }else{
   assert.equal(result.resume.initialEnergy,start.energy);
  }
  if(!score.valid)firstInvalid??=lap;
  for(const [k,f] of frames.entries()){
   if(k>0)assert.ok(f.time>frames[k-1].time);
   const J=f.velocities.reduce((v,p,i)=>v+result.mass*(p[0]+2*result.n*f.points[i][2]),0);
   near(J,0,1e-11);
   energyError=Math.max(energyError,Math.abs(f.energy-result.resume.initialEnergy));
   if(key==='359'){
    // Free oscillation normal to the orbit plane. Run across every boundary.
    const y=Math.cos(result.n*f.time);
    for(let i=0;i<f.points.length;i++)phaseError=Math.max(phaseError,Math.abs(f.points[i][1]-q.points[i][1]*y));
   }
  }
  assert.equal(result.energyError,energyError);
  largestDrift=Math.max(largestDrift,result.energyDrift);
  const first=report.events[0].distance,last=report.events.at(-1).distance;
  assert.equal(report.maxError,score.maxError);
  if(key==='359'){
   assert.ok(score.valid&&!score.passed);
   near(last,0,1e-6);near(result.maxStrain,0,1e-12);
   near(score.maxError,4104.10521925,1e-6);
  }
  if(key==='Trained'&&lap===2){
   assert.ok(first>6000); // Compare to the original design, not the lap start.
   assert.ok(start.velocities.some(v=>Math.hypot(...v)>1e-6));
  }
  if(lap<=10||[20,50,100].includes(lap)){
   lines.push([world,key,refine,lap,end.time.toFixed(4),first.toFixed(4),score.maxError.toFixed(4),
     last.toFixed(4),result.maxStrain.toFixed(9),result.energyDrift.toExponential(5),
     result.extentRatio.toExponential(5),+!firstInvalid,firstInvalid??''].join(','));
  }
  assert.deepEqual(resume,previous&&clone(previous.resume));
  previous=result;resume=clone(result.resume);ends.push(last);laps++;
 }
 if(key==='359'){
  // RK4's leading phase lag over 100 Earth laps is about 3.9 µm at 2,052 m.
  console.log('Largest normal-position error (m)',phaseError);
  assert.ok(phaseError<5e-6);
 }
 console.log(world,key,refine,count,'laps, first invalid',firstInvalid,'worst drift',largestDrift.toExponential(4));
 return ends;
}
for(const world of ['earth','sun']){
 const count=world==='earth'?100:10;
 series(world,'359',count);
 const coarse=series(world,'Trained',count),fine=series(world,'Trained',10,4);
 console.log(world,'endpoint errors compared with 4x refinement, laps 1, 2, 5, 10 (m)',
  [0,1,4,9].map(i=>Math.abs(coarse[i]-fine[i]).toFixed(3)));
}
// Reject shape, order and solver changes. Replay the same checkpoint twice.
const q={...M.physical(require('./Tether-Star7-Trained.json')),sectors:12};
const first=L.run(q),resume=clone(first.resume);
const run=opts=>L.run({...q,resume,...opts});
const second=run({});
first.frames[1440].points[1][0]=0;
assert.deepEqual(run({resume:first.resume}),second);
for(const mismatch of [{world:'sun'},{sectors:1},{refine:2},{edges:q.edges.slice().reverse()},
   {stiffness:1e-8},{points:q.points.map(([x,y,z])=>[x+1,y,z])}])
 assert.throws(()=>run(mismatch),/継続/);
for(const mutate of [r=>r.lap=-1,r=>r.state.pop(),r=>r.state[0]=NaN,r=>r.energyScale=-1]){
 const temp=clone(resume);mutate(temp);
 assert.throws(()=>run({resume:temp}),/継続/);
}
// Free Hill motion may leave the local approximation. It remains plottable
// but the validity flag must reject it rather than credit a completed orbit.
const far={world:'earth',points:[[0,0,1000],[0,0,-1000]],edges:[],sectors:12};
const a=L.run(far),b=L.run({...far,resume:a.resume});
assert.ok(S.score(a,far.points,'earth').valid);
assert.ok(!S.score(b,far.points,'earth').valid);
near(b.frames.at(-1).points[0][0],-24*Math.PI*1000,1e-4);
const csv=lines.join('\n')+'\n',file=path.join(__dirname,'loomSeries.csv');
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),csv);
else fs.writeFileSync(file,csv);
console.log('PASS',laps,'laps and',lines.length-1,'milestones, SI states, lengths, elapsed times and energy checked.');
