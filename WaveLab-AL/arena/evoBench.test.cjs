/* node evoBench.test.cjs writes the table. --check only compares it. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const B=require('./evoBench.js'),F=require('./evoFaces.js'),O=require('./evoOrbit.js');
const norm=a=>Math.hypot(...a),diff=(a,b)=>a.map((v,j)=>v-b[j]);
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,[a,b,tol].join(' '));
const file=path.join(__dirname,'evoBench.csv');
const output=['shape,stage,mode,kick_mm_s,max_abs_x_mm,end_x_mm,end_y_mm,end_z_mm,peak_tilt_deg,received_J,absorbed_J,reflected_J,transmitted_J'];
let maxPower=0,maxImpulse=0,maxSpin=0,maxDp=0,maxDt=0;
function check(a){
 const last=a.rows.at(-1);
 assert.equal(a.rows.length,301);
 close(a.incident,a.energy+a.reflected+a.transmitted,1e-8);
 for(const r of a.rows){
  close(norm(r.q),1);
  close(norm(r.dir),1);close(norm(r.worldDir),1);
  close(norm(r.force),norm(r.worldForce));
  close(norm(r.torque),norm(r.worldTorque));
  maxPower=Math.max(maxPower,Math.abs(r.hit-r.abs-r.reflect-r.transmit));
  assert.ok(norm(r.force)<=2*r.hit*1e9/299792458+1e-10);
  assert.ok(Math.abs(r.action)<=1&&r.heat>=0&&r.heat<=1);
  assert.ok([...r.p,...r.v,...r.omega,...r.L,r.tilt].every(Number.isFinite));
  if(!a.free)close(r.tilt,0);
 }
 for(let j=0;j<3;j++){
  const dp=a.body.mass*(last.v[j]-(j===0?a.impulse:0));
  maxImpulse=Math.max(maxImpulse,Math.abs(a.photonImpulse[j]-dp));
  maxSpin=Math.max(maxSpin,Math.abs(a.angularImpulse[j]+a.clampImpulse[j]+a.L0[j]-last.L[j]));
 }
 assert.ok(maxPower<1e-11&&maxImpulse<1e-17&&maxSpin<1e-18);
}
function sample(g,settings){
 const a=B.run(g,settings);check(a);
 const vals=[a.impulse*1000,a.maxX*1000,...a.rows.at(-1).p.map(x=>x*1000),a.maxTilt,
  a.incident,a.energy,a.reflected,a.transmitted];
 output.push([g.kind,a.stage,a.mode,...vals.map(x=>(Math.abs(x)<5e-7?0:x).toFixed(6))].join(','));
 return a;
}
for(const kind of F.kinds){
 const g={...O.defaults,kind};
 for(const stage of [1,2,3,4,5]){
  const a=sample(g,{stage});
  if(stage===1&&kind==='flat'){
   const expected=1361*a.body.area*(g.absorb+2*g.reflect)/299792458;
   close(a.endZ,.5*expected*a.duration*a.duration/a.body.mass);
   close(a.maxX,0);
  }
  if(stage===4||stage===5){
   // The only input changed is the sign of the unobserved velocity impulse.
   const b=sample(g,{stage,kick:-5e-5});
   for(const r of a.rows){
    const u=b.rows[r.t];
    assert.equal(r.action,u.action); assert.equal(r.heat,u.heat);assert.deepEqual(r.dir,u.dir);
    close(r.p[0]-u.p[0],1e-4*Math.max(0,r.t-150));
   }
  }
  if(stage===5){
   const b=B.run(g,{stage,parts:8});
   check(b);
   maxDp=Math.max(maxDp,norm(diff(a.rows.at(-1).p,b.rows.at(-1).p)));
   maxDt=Math.max(maxDt,Math.abs(a.rows.at(-1).tilt-b.rows.at(-1).tilt));
   sample(g,{stage,mode:'locked'});
  }
 }
}
assert.ok(maxDp<1e-7&&maxDt<.001);
const dark=B.run({kind:'ridge',twist:17},{stage:5,flux:0,spin:[.01,-.007,.02],kick:0});
check(dark);
const kinetic=dark.rows.map(r=>r.omega.reduce((s,w,i)=>
 s+.5*w*dark.body.inertia[i].reduce((t,y,j)=>t+y*r.omega[j],0),0));
assert.ok(Math.max(...kinetic)/Math.min(...kinetic)-1<1e-6);
assert.equal(dark.energy,0);
assert.equal(norm(dark.rows.at(-1).p),0);
const skew=B.run({kind:'fold'},{stage:5,spin:[.004,.002,-.003]});
check(skew);
assert.ok(skew.rows.at(-1).p.every(v=>Math.abs(v)>1e-4));
for(const bad of [{stage:0},{stage:6},{spin:[1,2]},{mode:'skip'},{parts:0},{flux:-1},{kick:NaN}])
 assert.throws(()=>B.run({kind:'flat'},bad));
const csv=output.join('\n')+'\n';
if(process.argv.includes('--check'))assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'evoBench.csv mismatch');
else fs.writeFileSync(file,csv);
console.log('PASS',output.length-1,'EV01–EV05 cases, paired shocks, rotations and step checks',{maxPower,maxImpulse,maxSpin,maxDp,maxDt});
