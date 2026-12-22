/* Reproduce orbital.csv with Node. No UI, archive editing or network access. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const M=require('./model.js'),O=require('./orbital.js'),Plate=require('../clay/plate.js');
const P=require('../../WaveLab-Studio/physics.js');
const seed=[{id:1,h:M.seed(1)}],swarm=[...seed,...M.archive.map((a,i)=>({id:i+2,h:a.h}))];
const clean=JSON.stringify(swarm);
const lines=['case,world,dv_mm_s,beam_W,sensors,radio,policy,max_tilt_deg,substeps,id,shape,scout,broadcast_steps,max_track_error_m,received_steps,observed_steps,shadow_steps,tol_m,max_m,baseline_max_m,final_m,baseline_final_m,inside,baseline_inside,pass,baseline_pass'];
const near=(a,b,d=1e-9)=>assert.ok(Math.abs(a-b)<d,a+' ≠ '+b);
const norm=a=>Math.hypot(...a);
const scale=(a,k)=>a.map(x=>x*k);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const sum=(a,b)=>a.map((x,i)=>x+b[i]);
const vec=(a,b,d)=>a.forEach((x,i)=>near(x,b[i],d));
const C=299792458;
let samples=0;
function run(label,{units=seed,world='earth',beam=false,sensors=true,radio=true,sign=1,substeps=2,...opts}={}){
 const r=O.run({units,world,beam,sensors,radio,sign,substeps,...opts});
 assert.equal(r.rows.length,721);
 near(r.period,2*Math.PI*Math.sqrt(r.radius**3/P.planets[world].mu),1e-6);
 near(r.rows.at(-1).t,r.period,1e-6);
 for(const [i,s] of r.summary.entries()){
  const rows=r.rows.map(row=>row.units[i]);
  const count=f=>rows.slice(0,-1).filter(f).length;
  assert.equal(s.max,Math.max(...rows.map(q=>q.error)));
  assert.equal(s.passed,s.max<=r.tolerance);
  assert.equal(s.basePassed,s.baseMax<=r.tolerance);
  near(s.inside,count(q=>q.error<=r.tolerance)/720);
  near(s.baseInside,count(q=>q.baseError<=r.tolerance)/720);
  lines.push([label,world,r.deltaV,beam?2:0,+sensors,+radio,r.policy,Math.max(...r.angles),substeps,
   s.id,s.id===1?'seed1':'archive'+(s.id-1),+rows[0].scout,count(q=>q.broadcast),
   (Math.max(...rows.map(q=>q.trackError))/1e3).toFixed(4),count(q=>q.received),count(q=>q.observed),
   count(q=>q.shade),r.tolerance/1e3,...[s.max,s.baseMax,s.final,s.baseFinal].map(x=>(x/1000).toFixed(4)),
   s.inside.toFixed(6),s.baseInside.toFixed(6),+s.passed,+s.basePassed].join(','));
  const optical=new Map();
  for(const [k,q] of rows.entries()){
   samples++;near(norm(q.p),q.error,1e-3);near(norm(q.sunDir),1);
   assert.ok(norm(q.force)<=2e9*(q.light+q.hit)/C+1e-9);
   vec(q.force,sum(q.sunForce,q.beamForce));
   if(q.shade){assert.equal(world,'earth');near(q.light,0);near(norm(q.sunForce),0)}
   if(q.scores){
    assert.equal(q.scores.length,r.angles.length);
    assert.equal(r.angles[q.scores.indexOf(Math.min(...q.scores))],q.angle);
   }
   if(!q.observed){assert.equal(q.source,null);assert.equal(q.angle,0);assert.equal(q.scores,null)}
   if(!sensors||!radio&&!q.scout){
    vec(q.p,q.base);vec(q.force,q.baseForce);
    assert.ok(!q.observed&&!q.received);
   }
   const [x,y,z]=q.p,Rz=r.radius*1000+z;
   near(Math.hypot(y,z+x*x/(Math.hypot(Rz,x)+Rz)),q.trackError,.001);
   assert.ok(q.trackError<=q.error+.001);
   assert.equal(q.inside,q.error<=r.tolerance);
   assert.equal(!!q.broadcast,q.scout&&radio&&sensors);
   if(q.broadcast)assert.deepEqual(q.broadcast,{
    id:q.id,t:r.rows[k].t,p:q.p,v:q.v,error:q.error,trackError:q.trackError,inside:q.inside
   });
   if(q.received){
    const sender=r.rows[k].units.find(b=>b.id===q.received.id);
    assert.ok(sender.scout&&q.observed&&!q.scout&&radio&&sensors);
    assert.equal(sender.id,q.source);
    assert.ok(q.received.distance<=r.range);
    near(norm(q.received.relativeP),q.received.distance,1e-3);
    const {distance,relativeP,relativeV,...packet}=q.received;
    assert.deepEqual(packet,sender.broadcast);
   }
   if(!beam){near(q.hit,0);near(norm(q.beamForce),0)}
   const a=q.angle*Math.PI/180,normal=[Math.sin(a),0,Math.cos(a)];
   // Reconstruct force by outgoing solar momenta. The reflected ray changes
   // direction while transmitted light keeps its incident direction.
   const reflected=sum(q.sunDir,scale(normal,-2*dot(q.sunDir,normal)));
   near(norm(reflected),1);
   vec(q.sunForce,scale(sum(scale(q.sunDir,1-.30),scale(reflected,-.28)),q.light*1e9/C));
   if(beam){
    if(!optical.has(q.angle))optical.set(q.angle,Plate.simulate({h:units[i].h,angle:-q.angle,watts:2}));
    const l=optical.get(q.angle);
    near(q.hit,l.hit);near(l.hit,l.out+l.abs+l.reflect+l.scatter);
    vec(q.beamForce,[l.fx*Math.cos(a)+l.fz*Math.sin(a),l.fy,l.fz*Math.cos(a)-l.fx*Math.sin(a)]);
   }
  }
 }
 return r;
}

// Compare first command's analytic forecast to an independent integration
// of the linearised pulse then unforced trajectory in the rotating frame.
function checkForecast(r){
 const q=r.rows[0].units[0],n=2*Math.PI/r.period;
 const f=scale(q.force,1e-7);
 const dx=(y,b)=>[y[3],y[4],y[5],-2*n*y[5]+b[0],-n*n*y[1]+b[1],3*n*n*y[2]+2*n*y[3]+b[2]];
 let y=scale([...q.p,...q.v],.001);
 const dt=r.step/8;
 for(let k=0;k<Math.round(r.horizon/dt);k++){
  const b=k<8?f:[0,0,0],u=dx(y,b),v=dx(sum(y,scale(u,dt/2)),b);
  const w=dx(sum(y,scale(v,dt/2)),b),z=dx(sum(y,scale(w,dt)),b);
  y=sum(y,scale(sum(sum(u,z),scale(sum(v,w),2)),dt/6));
 }
 const score=q.scores[r.angles.indexOf(q.angle)];
 near(norm(y.slice(0,3))*1000/score,1,1e-10);
}
function checkNight(r){
 const night=r.rows.filter(row=>row.shade);
 near(night.length/720,Math.asin(P.planets.earth.R/r.radius)/Math.PI,2/720);
 const n=2*Math.PI/r.period;
 // Leave one step clear of the discontinuous sunrise and sunset boundaries.
 const levels=night.slice(1,-1).map(row=>{
  const q=row.units[0];
  const [x,,z]=scale(q.p,.001),[vx,,vz]=scale(q.v,.001);
  const R=r.radius+z,ux=vx+n*R,uz=vz-n*x;
  return [.5*(ux**2+uz**2)-P.planets.earth.mu/Math.hypot(x,R),R*ux-x*uz];
 });
 for(const a of levels)for(let j=0;j<2;j++)near(a[j]/levels[0][j],1,2e-12);
}
for(const world of ['earth','sun'])for(const sign of [1,-1]){
 const opts={world,sign};
 const natural=run('natural',opts);
 checkForecast(natural);
 if(world==='earth')checkNight(natural);
 const restricted=run('natural60',{...opts,limit60:true});
 const rejected=run('instant',{...opts,policy:'instant'});
 const learned=run('natural_archive1',{...opts,units:[swarm[1]]});
 assert.deepEqual(natural.rows.map(r=>r.units[0].p),learned.rows.map(r=>r.units[0].p));
 for(const o of [rejected,restricted,learned])near(o.summary[0].baseMax,natural.summary[0].baseMax);
 const s=natural.summary[0];
 if(world==='earth'&&sign===1){
  assert.ok(!s.basePassed&&s.passed&&restricted.summary[0].passed);
  assert.ok(rejected.summary[0].max>s.baseMax&&!rejected.summary[0].passed);
 }
 if(world==='sun'&&sign===-1)assert.ok(s.passed&&!s.basePassed&&!restricted.summary[0].passed);
 if(world==='sun'&&sign===1)assert.ok(!s.passed&&s.max<s.baseMax);
 for(const beam of [false,true]){
  const trial=beam?run('beam',{...opts,beam}):natural;
  const fine=run('fine',{...opts,beam,substeps:8});
  const a=trial.summary[0],b=fine.summary[0];
  assert.equal(a.passed,b.passed);
  for(const key of ['max','baseMax','final','baseFinal'])
   near(a[key],b[key],world==='earth'?10:1000);
 }
 for(const beam of [false,true]){
  const group={...opts,beam,units:swarm};
  const all=run('shared',group);
  const isolated=run('isolated',{...group,radio:false});
  run('blind',{...group,sensors:false});
  assert.ok(all.rows[0].units[1].received);
  if(!beam)assert.ok(all.summary[1].max<isolated.summary[1].max);
 }
 console.log(world,sign,'max in m',s.max/1e3,'baseline',s.baseMax/1e3,'passed',s.passed);
}
const full=O.run({units:Array.from({length:12},(_,i)=>({id:i+1,h:M.seed(i+1)}))});
assert.equal(full.summary.length,12);
assert.throws(()=>O.run({world:'unknown',units:seed}));
assert.throws(()=>O.run({units:[...seed,...seed]}));
assert.throws(()=>O.run({units:[]}));
assert.throws(()=>O.run({units:[{id:1,h:[0]}]}));
assert.equal(JSON.stringify(swarm),clean);
const csv=lines.join('\n')+'\n',file=path.join(__dirname,'orbital.csv');
if(process.argv.includes('--check'))
 assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'orbital.csv has changed');
else fs.writeFileSync(file,csv);
console.log(samples,'individual frames verified.',lines.length-1,'records.');
