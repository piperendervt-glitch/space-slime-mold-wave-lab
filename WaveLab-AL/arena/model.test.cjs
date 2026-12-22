/* Run with node WaveLab-AL/arena/model.test.cjs. */
'use strict';
const assert=require('node:assert/strict');
const A=require('./model.js');
const Plate=require('../clay/plate.js');
const norm=v=>Math.hypot(...v);
const near=(x,y,tol=1e-10)=>assert.ok(Math.abs(x-y)<tol,x+' != '+y);
const vec=(a,b,tol)=>a.forEach((x,i)=>near(x,b[i],tol));
const c=299792458;
let checks=0;
function audit(s){
 const {load:l,start,mission:m}=s;
 near(l.hit,l.out+l.reflect+l.scatter+l.abs);
 assert.ok(l.hit>=0&&l.hit<=m.watts+1e-13);
 assert.ok(l.out>=0&&l.abs>=0&&l.scatter>=0&&l.reflect>=0);
 const angle=m.angle*Math.PI/180;
 vec(l.incident,[Math.sin(angle),0,Math.cos(angle)]);
 for(const ray of l.rays){near(norm(ray.dir),1);assert.ok(ray.power>0)}
 const photon=l.incident.map((u,i)=>1e9/c*(
  u*l.hit-l.rays.reduce((sum,r)=>sum+r.power*r.dir[i],0)
 ));
 vec(l.force,photon);assert.ok(norm(l.force)<=2e9*l.hit/c+1e-12);
 vec(A.at(s,0).p,start);vec(A.at(s,0).v,[0,0,0]);
 for(const t of [1,100,1000,m.duration,m.duration+300]){
  const {p,v}=A.at(s,t);
  // SI impulse balance and work for the centre of mass.
  vec(v.map(x=>A.MASS_G*x*1e-6),photon.map(f=>f*t*1e-9),1e-15);
  const work=photon.reduce((w,f,i)=>w+f*(p[i]-start[i])*1e-12,0);
  near(work,.5*A.MASS_G*1e-9*norm(v)**2,1e-18);
 }
 if(s.reached){
  near(s.cross[2],m.target[2]);
  for(let i=0;i<2;i++)near(s.cross[i]-start[i],m.target[2]*l.force[i]/l.fz);
  assert.ok(A.at(s,s.time+1).p[2]>s.cross[2]);
 }
 checks++;
}

const flat=Plate.seed('flat').h;
const normal=A.solve(flat);
near(normal.load.fz,.24*normal.load.hit*1e9/c);
near(normal.load.fx,0);near(normal.load.fy,0);
near(normal.error,90);assert.equal(normal.passed,false);
for(const m of A.missions){
 const off=A.solve(flat,{...m,watts:0},[12,-24,0]);
 audit(off);
 assert.deepEqual(off.cross,off.start);
 assert.equal(off.time,Infinity);
 assert.ok(!off.reached&&!off.passed);
 for(const kind of [0,1,2]){
  for(let number=1;number<=32;number++){
   const h=Object.freeze(A.seed(number,kind));
   const trial=A.solve(h,m);
   assert.ok(!trial.passed);audit(trial);
   const moved=A.solve(h,m,[73,-91,0]);
   vec(moved.cross,[trial.cross[0]+73,trial.cross[1]-91,trial.cross[2]]);
   near(moved.error,trial.error);
   near(moved.time,trial.time);
   assert.equal(moved.passed,trial.passed);
  }
  // Four proposals in each generation. Verify progress also for a new
  // seed on every call. The preceding shape must not change in place.
  let wins=0;
  for(let id=1;id<=10;id++){
   let h=A.seed(id,kind),improved=false;
   for(let g=0;g<10;g++){
    const r=A.train(Object.freeze(h),m,id+10007*g,4,4*g);
    assert.ok(r.after.error<=r.before.error);
    if(r.nAccepted)improved=true;
    assert.ok(r.h.every(x=>x>=0&&x<=1));
    h=r.h;
   }
   assert.ok(improved);
   const final=A.solve(h,m);audit(final);
   wins+=+final.passed;
  }
  assert.ok(wins>0,'No successful training run');
 }
}
for(const item of A.archive){
 const m=A.missions.find(m=>m.id===item.missionId);
 const r=A.train(A.seed(item.seed),m,item.seed,item.steps);
 assert.ok(Object.isFrozen(item.h));
 vec(r.h,item.h,1e-13);
 const replay=A.solve([...item.h],m);
 audit(replay);
 assert.ok(replay.passed);
 // Unchanged shape, different time limit, aperture, angle and power.
 assert.ok(!A.solve(item.h,{...m,duration:replay.time-.001}).passed);
 assert.ok(A.solve(item.h,{...m,duration:replay.time}).passed);
 assert.ok(!A.solve(item.h,{...m,radius:replay.error*.999}).passed);
 assert.ok(A.solve(item.h,{...m,radius:replay.error*1.001}).passed);
 const half=A.solve(item.h,{...m,watts:m.watts/2,duration:2*m.duration});
 near(half.time,replay.time*Math.SQRT2);vec(half.cross,replay.cross);
 assert.ok(!A.solve(item.h,{...m,angle:-35}).passed);
 for(const angle of [-60,-32,0,21,60])for(const watts of [0,.1,2,5])
  audit(A.solve(item.h,{...m,angle,watts}));
}

// An unaided, manually specified ramp can pass under the same rule.
const ramp=flat.map((_,i)=>i<256?1-(i%4)/3:.5);
assert.ok(A.solve(ramp,A.missions[0]).passed);
const failed=A.train(A.seed(1),A.missions[2],1);
assert.ok(failed.nAccepted>0&&!failed.after.passed);
assert.throws(()=>A.solve(flat,A.missions[0],[1,2,3]));
assert.throws(()=>A.solve(flat,{...A.missions[0],radius:NaN}));
assert.throws(()=>A.solve(flat.slice(1)));
assert.throws(()=>A.train(flat,A.missions[0],1,-1));
assert.throws(()=>A.at(normal,-1));
// Lock bits refer to 256-cell layers. Both candidate selection and reported
// optical loads must be computed after restoring the frozen heights.
const parent=Object.freeze(A.seed(2));
for(const mask of [0,1,2,3]){
 const r=A.train(parent,A.missions[0],2,40,0,mask);
 for(let l=0;l<2;l++)if(mask&(1<<l))
  assert.deepEqual(r.h.slice(256*l,256*l+256),parent.slice(256*l,256*l+256));
 assert.equal(r.nAccepted===0,mask===3);
 near(A.solve(r.h).error,r.after.error);
 if(mask===0)assert.deepEqual(r.h,A.archive[0].h);
}
assert.throws(()=>A.train(parent,A.missions[0],2,40,0,4));
console.log(checks+' energy, momentum and trajectory checks passed. All archive entries reproduced.');
