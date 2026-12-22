/* Multi-lap continuation. Run with --check for the saved milestones, add
   --fine for the independent four-times-finer integration through 100 laps. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const O=require('./orbital.js'),M=require('./model.js');
const clone=x=>JSON.parse(JSON.stringify(x));
const near=(x,y,tolerance)=>assert.ok(Math.abs(x-y)<=tolerance,x+' != '+y);
const units=n=>Array.from({length:n},(_,i)=>({id:i+1,h:M.seed(i+1)}));
const metres=x=>(x/1000).toFixed(4),sec=t=>t===null?'':t.toFixed(4);
const lines=['world,dv_mm_s,beam_W,radio,sensors,units,id,lap,elapsed_s,limit_m,lap_max_m,lap_fixed_max_m,end_m,fixed_end_m,cum_max_m,cum_fixed_max_m,cum_inside,cum_fixed_inside,first_exit_s,fixed_first_exit_s,passed_all,fixed_passed_all'];
const N=720;
let laps=0,updates=0;
function track(options,count){
 const start=JSON.stringify(options);
 const totals=options.units.map(()=>({max:0,baseMax:0,steps:0,baseSteps:0,firstExit:null,baseFirstExit:null}));
 let state=null,tail=null,final;
 for(let lap=1;lap<=count;lap++){
  const saved=JSON.stringify(state);
  const r=O.run({...options,resume:state});
  assert.equal(JSON.stringify(state),saved);
  assert.equal(r.lap,lap);assert.equal(r.resume.lap,lap);
  assert.equal(r.rows.length,N+1);
  assert.equal(r.resume.bodies.length,options.units.length);
  assert.equal(Object.hasOwn(r.resume,'rows'),false);
  assert.ok(Object.isFrozen(r.resume.bodies[0].live.p));
  if(tail){
   assert.equal(tail.t,r.rows[0].t);
   assert.equal(tail.shade,r.rows[0].shade);
   // Includes force, velocity, optical orientation, scores, telemetry and the fixed reference.
   assert.deepEqual(tail.units,r.rows[0].units);
  }
  tail=r.rows[N];
  for(const [k,row] of r.rows.entries()){
   assert.equal(row.t,((lap-1)*N+k)*r.step);
   for(const [i,u] of row.units.entries()){
    const a=totals[i];
    assert.ok(Number.isFinite(u.error+u.trackError+u.baseError));
    near(Math.hypot(...u.p),u.error,Math.max(.00001,u.error*1e-13));
    if(u.broadcast)assert.equal(u.broadcast.t,row.t);
    if(u.received)assert.equal(u.received.t,row.t);
    if(options.sensors===false){
     assert.equal(u.observed,false);assert.equal(u.error,u.baseError);
    }
    if(k<N){a.steps+=+u.inside;a.baseSteps+=+(u.baseError<=r.tolerance)}
    if(!u.inside)a.firstExit??=row.t;
    if(u.baseError>r.tolerance)a.baseFirstExit??=row.t;
    a.max=Math.max(u.error,a.max);a.baseMax=Math.max(u.baseError,a.baseMax);
   }
  }
  for(const [i,s] of r.summary.entries()){
   const c=r.cumulative[i],a=totals[i];
   assert.equal(s.firstExit,r.rows.find(row=>!row.units[i].inside)?.t??null);
   assert.equal(s.passed,s.firstExit===null);
   assert.equal(c.firstExit,a.firstExit);assert.equal(c.baseFirstExit,a.baseFirstExit);
   assert.equal(c.max,a.max);assert.equal(c.baseMax,a.baseMax);
   assert.equal(c.inside,a.steps/(N*lap));assert.equal(c.baseInside,a.baseSteps/(N*lap));
   assert.equal(c.passed,c.max<=r.tolerance);assert.equal(c.basePassed,c.baseMax<=r.tolerance);
   assert.equal(c.final,tail.units[i].error);assert.equal(c.baseFinal,tail.units[i].baseError);
   if(lap===1)assert.deepEqual(c,s);
   if([1,2,3,4,5,10,20,50,100].includes(lap)){
    lines.push([r.world,r.deltaV,options.beam?2:0,+options.radio,+options.sensors,
      options.units.length,c.id,lap,sec(tail.t),metres(r.tolerance),metres(s.max),
      metres(s.baseMax),metres(c.final),metres(c.baseFinal),metres(c.max),metres(c.baseMax),
      c.inside.toFixed(7),c.baseInside.toFixed(7),sec(c.firstExit),sec(c.baseFirstExit),
      +c.passed,+c.basePassed].join(','));
   }
  }
  // Bound memory: no old time series is retained. Rehydrate from JSON every lap.
  state=clone(r.resume);final=r.cumulative;
  laps++;updates+=options.units.length*N;
 }
 assert.equal(JSON.stringify(options),start);
 console.log(options.world,options.sign,options.beam?'beam':'daylight',options.units.length,'units',count,'laps, #1 max (m)',metres(final[0].max),'first exit (s)',sec(final[0].firstExit)||'none');
 return final[0];
}
const coarse=[];
for(const [world,sign,n] of [['earth',1,3],['sun',1,1],['sun',-1,1]]){
 const q={world,sign,units:units(n),beam:false,sensors:true,radio:true};
 const r=track(q,100);
 if(world==='earth'){
  const period=O.run(q).period;
  near(r.firstExit/period,4+611/N,1e-11);
  assert.ok(!r.passed&&r.max<r.baseMax);
 }else assert.equal(r.passed,sign===-1);
 coarse.push([q,r]);
}
for(const world of ['earth','sun']){
 track({world,sign:1,units:units(2),beam:true,sensors:true,radio:true},10);
 track({world,sign:-1,units:units(2),beam:false,sensors:false,radio:false},10);
}
// Checkpoint validation, independent forks and no shared mutable arrays.
const q={world:'earth',units:units(2),beam:true};
const first=O.run(q),resume=first.resume;
const next=extra=>O.run({...q,resume,...extra});
const once=next({});
first.rows[N].units[0].p[0]=123;
first.summary[0].max=0;first.cumulative[0].max=0;
assert.deepEqual(once,next({resume:clone(resume)}));
for(const mismatch of [{world:'sun'},{units:q.units.slice().reverse()},{substeps:1},
 {beam:false},{sign:-1},{policy:'instant'},{sensors:false},{radio:false}])
 assert.throws(()=>next(mismatch),/継続/);
const change=clone(q.units);
change[0].h=Array(512).fill(.15);
assert.throws(()=>next({units:change}),/継続/);
for(const mutate of [a=>a.lap=-1,a=>a.bodies[1].base.v.pop(),a=>a.bodies[0].inside=N+1,
 a=>a.bodies[0].live.p[1]=NaN,a=>a.bodies[1].max=-1]){
 const temp=clone(resume);mutate(temp);
 assert.throws(()=>next({resume:temp}),/継続/);
}
const contact=clone(resume);
contact.bodies[0].live.p=[0,0,-first.radius];
assert.throws(()=>next({resume:contact}),/中心天体/);
const csv=lines.join('\n')+'\n',file=path.join(__dirname,'orbitSeries.csv');
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),csv);
else fs.writeFileSync(file,csv);
console.log('PASS',laps,'laps,',updates,'body intervals and',lines.length-1,'milestones');
if(process.argv.includes('--fine')){
 for(const [options,standard] of coarse){
  let result;
  for(let i=0;i<100;i++)result=O.run({...options,substeps:8,resume:result?.resume});
  const refined=result.cumulative[0];
  assert.equal(refined.firstExit,standard.firstExit);
  assert.equal(refined.passed,standard.passed);
  console.log(options.world,options.sign,'100 laps, 8 substeps, #1 peak (m)',metres(refined.max),
   'absolute change (m)',metres(Math.abs(refined.max-standard.max)),'fixed (m)',metres(refined.baseMax));
 }
}
