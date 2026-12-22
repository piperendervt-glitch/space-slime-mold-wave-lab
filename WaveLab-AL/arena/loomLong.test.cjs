/* Passive full-orbit propagation. Check legacy prefixes, analytic solutions,
   conserved quantities and threshold crossings. No browser or optimization. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const L=require('./loomPhysics.js'),M=require('./loomModel.js');
const S=require('./loomSearch.js'),F=require('./loomForces.js');
const dist=(a,b)=>Math.hypot(...a.map((v,k)=>v-b[k]));
const near=(a,b,eps)=>assert.ok(Math.abs(a-b)<=eps,a+' ≠ '+b+' within '+eps);
const zero=[0,0,0];
const rows=[];
for(const sectors of [0,13,1.5,NaN,Infinity,'2',null]){
 assert.throws(()=>L.run({points:[zero],sectors}),/観測区間/);
}
for(const world of ['earth','sun']){
 // Closed-form Hill solution for arbitrary points at rest in the rotating frame.
 const points=[[25,-75,80],[300,400,-80]];
 const run=L.run({world,points,sectors:12});
 near(run.duration,run.period,run.period*1e-14);
 for(const f of run.frames){
  const h=run.n*f.time,s=Math.sin(h),c=Math.cos(h);
  points.forEach(([x,y,z],i)=>{
   near(dist(f.points[i],[x+6*(s-h)*z,y*c,(4-3*c)*z]),0,1e-7);
   near(dist(f.velocities[i],[6*(c-1)*z*run.n,-s*y*run.n,3*s*z*run.n]),0,1e-10);
  });
 }
 for(let sectors=1;sectors<=12;sectors++){
  const part=L.run({world,points,sectors});
  assert.equal(part.frames.length,sectors*120+1);
  assert.deepEqual(part.frames,run.frames.slice(0,part.frames.length));
 }
}
function audit(run,design,targets){
 const score=S.score(run,targets,'earth'),entry={result:run,design,score};
 assert.equal(score.valid,true);
 const limit=score.limit,strain=S.limits('earth').strain;
 near(limit,400,1e-8);
 const events=run.frames.map((f,i)=>F.inspect(entry,i).current);
 const first=events.find(e=>e.distance>limit);
 const firstWire=events.find(e=>e.strain>strain);
 const back=events.find((e,i)=>i>0&&e.ratio<=1&&events[i-1].ratio>1);
 assert.equal(!first&&!firstWire,score.passed);
 const max=events.reduce((a,b)=>b.distance>a.distance?b:a);
 const end=events.at(-1);
 assert.equal(max.distance,score.maxError);
 near(Math.max(...events.map(e=>e.strain)),score.maxStrain,1e-12);
 let minDistance=Infinity,maxCOM=0;
 for(const f of run.frames){
  maxCOM=Math.max(maxCOM,dist(M.centre(f.points),zero));
  const J=f.velocities.reduce((v,p,i)=>v+run.mass*(p[0]+2*run.n*f.points[i][2]),0);
  near(J,0,1e-10);
  for(let i=0;i<f.points.length;i++)for(let j=0;j<i;j++)
   minDistance=Math.min(minDistance,dist(f.points[i],f.points[j]));
 }
 assert.ok(maxCOM<1e-8);
 return {score,first,firstWire,back,max,end,minDistance};
}
function record(key,design,init,run){
 const a=audit(run,design,init.points);
 const half=L.run({...init,sectors:run.sectors,refine:2});
 assert.equal(run.step/2,half.step);
 const b=audit(half,design,init.points);
 for(const k of ['first','firstWire','back','max'])assert.equal(a[k]?.frame,b[k]?.frame);
 let delta=0;
 run.frames.forEach((f,i)=>f.points.forEach((p,j)=>{
  delta=Math.max(delta,dist(p,half.frames[i].points[j]));
 }));
 assert.ok(run.energyDrift<3e-6&&delta<.15);
 assert.ok(Math.abs(run.maxStrain-half.maxStrain)<.000006);
 const sec=e=>e?e.time.toFixed(4):'';
 rows.push({preset:key,sectors:run.sectors,samples:run.frames.length,duration_s:run.duration.toFixed(4),
  first_position_over_s:sec(a.first),first_strain_over_s:sec(a.firstWire),reentry_s:sec(a.back),
  peak_position_s:sec(a.max),peak_error_m:a.max.distance.toFixed(4),final_error_m:a.end.distance.toFixed(4),
  max_strain:run.maxStrain.toFixed(9),always_inside:+a.score.passed,inside_at_end:+(a.end.ratio<=1),
  min_pair_distance_m:a.minDistance.toFixed(4),relative_energy_drift:run.energyDrift.toExponential(3),
  max_position_delta_half_step_m:delta.toExponential(3)});
 return a;
}
// A plausible reconstruction using the previous editor angles, not an export from the user's tab.
const tilted=JSON.parse(JSON.stringify(require('./Tether-Star7-Upright.json')));
M.orient(tilted,[90,0,359]);
const fixture=path.join(__dirname,'Tether-Star7-359.json');
if(process.argv.includes('--check'))assert.deepEqual(JSON.parse(fs.readFileSync(fixture,'utf8')),tilted);
else fs.writeFileSync(fixture,JSON.stringify(tilted,null,2)+'\n');
for(const key of ['Front','Upright','359','Trained']){
 const design=require('./Tether-Star7-'+key+'.json');
 M.validate(design);
 const init=M.physical(design),before=JSON.stringify(init);
 const short=L.run(init),run=L.run({...init,sectors:12});
 assert.equal(before,JSON.stringify(init));
 assert.equal(short.sectors,1);
 assert.deepEqual(short,L.run({...init,sectors:1}));
 assert.equal(run.frames.length,1441);
 assert.equal(run.step,short.step);
 assert.deepEqual(run.frames.slice(0,121),short.frames);
 assert.deepEqual(run.frames.slice(0,721),L.run({...init,sectors:6}).frames);
 assert.deepEqual(run.restLengths,short.restLengths);
 const a=record(key,design,init,short),b=record(key,design,init,run);
 assert.equal(a.score.passed,key!=='Front');
 assert.equal(b.score.passed,false);
 assert.equal(b.first.frame,{Front:77,Upright:148,359:146,Trained:146}[key]);
 assert.equal(b.firstWire?.frame,{Front:199,Trained:509}[key]);
 assert.equal(b.back?.frame,key==='Upright'?1293:key==='359'?1295:undefined);
 assert.equal(b.max.frame,key==='Trained'?1157:720);
 if(key==='Upright'||key==='359'){
  // All unforced Z components vanish. There is no radial extension at any time.
  near(run.maxTension,0,1e-14);
  for(const f of run.frames)for(const [i,[x,y]] of init.points.entries())
   near(dist(f.points[i],[x,y*Math.cos(run.n*f.time),0]),0,1e-7);
  near(b.end.distance,0,1e-7);
  near(b.max.distance,key==='359'?4104.105219249:4000,1e-7);
  if(key==='359'){
   near(a.end.distance,274.92292,.00001);
   near(a.score.maxStrain,0,1e-12);
  }
 }
 if(key==='Trained'){
  near(a.end.distance,275.1643,.0001);
  near(b.end.distance,7972.8791,.0001);
  const u=F.inspect({result:run,design},120).units[a.end.worstUnit];
  near(u.driftRate,1.12623,.00001);
  assert.ok(b.minDistance>400);
 }else if(key==='359')near(b.minDistance,4000*Math.sin(Math.PI/180),1e-7);
 else near(b.minDistance,0,1e-7); // Point masses can cross. No contact law.
}
const csv=[Object.keys(rows[0]).join(','),...rows.map(row=>Object.values(row).join(','))].join('\n')+'\n';
const file=path.join(__dirname,'loomLong.csv');
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),csv);
else fs.writeFileSync(file,csv);
console.log('PASS 1–12 sectors, exact prefixes, free Hill motion, paired half steps and 4 fixed designs.');
