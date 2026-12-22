/* Run with node WaveLab-AL/arena/gradient.test.cjs --check. */
'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const G=require('./gradient.js');
const near=(a,b,tol)=>assert.ok(Math.abs(a-b)<=tol,a+' != '+b);
const relative=(a,b,tol=1e-8)=>near(a,b,tol*Math.max(Math.abs(a),Math.abs(b)));
const rows=[];
function record(test,opts){
 const s=G.sample(opts);
 rows.push({test,world:s.world,length_m:s.length,count:s.count,angle_deg:s.angle,
  radial_m:s.radial,phase_arc_m:s.phase,radial_m_s2:s.radialAccel,
  transverse_m_s2:s.transverseAccel,contrast_m_s2:s.contrast,signal_m_s2:s.signal,
  noise_m_s2:s.noise,SNR:s.snr,estimated_dr_m:s.estimate,linear_sigma_m:s.sigmaR,
  gain_bias_m:s.systematicR,angular_accel_rad_s2:s.angularAccel,torque_Nm:s.torque,
  angular_signal_rad_s2:s.angularSignal,angular_noise_rad_s2:s.angularNoise,angular_SNR:s.angularSnr});
 return s;
}
// Independent inertial XZ construction: place both endpoints in the
// central field, then take projections in the local (rotated) frame.
function cartesian(s,angle){
 const angleWorld=s.rotation+angle*Math.PI/180;
 const u=[Math.sin(angleWorld),Math.cos(angleWorld)];
 const center=[s.radius*Math.sin(s.rotation),s.radius*Math.cos(s.rotation)];
 let along=0,tau=0;
 for(const sign of [-1,1]){
  const q=u.map(x=>sign*x*s.length/2);
  const p=center.map((x,i)=>x+q[i]);
  const d=Math.hypot(...p),g=p.map(x=>-s.mu*x/d**3);
  along+=sign*(u[0]*g[0]+u[1]*g[1]);
  tau+=s.mass/2*(q[1]*g[0]-q[0]*g[1]);
 }
 return {along,tau};
}
for(const world of ['earth','sun']){
 const dr=world==='earth'?10:1e6;
 for(const length of [.1,1,100,1000,1e5,1e6]){
  const base=G.sample({world,length});
  assert.ok(base.radialAccel>0&&base.transverseAccel<0&&base.slope<0);
  if(length<=100){
   relative(base.contrast,3*length*base.n**2);
   relative(base.angularAccel,-1.5*base.n**2);
  }
  for(const radial of [-dr,0,dr]){
   let last;
   for(const count of [1,100,10000,1000000]){
    const s=record('radius',{world,length,radial,count});
    assert.ok(s.noise>=s.floor&&s.angularNoise>=1e-15);
    if(last){
     assert.ok(s.noise<last.noise);
     assert.equal(s.signal,last.signal);
     assert.equal(s.systematicR,last.systematicR);
    }
    last=s;
    if(count===1000000)assert.ok(s.noise<1.01*s.floor);
    near(s.estimate,radial,world==='earth'?1e-7:1e-4);
    relative(s.signal,s.contrast-base.contrast,1e-8);
    relative(s.angularSignal,s.angularAccel-base.angularAccel,1e-8);
    assert.equal(Math.sign(s.signal)||0,(-Math.sign(radial))||0);
    assert.equal(Math.sign(s.angularSignal)||0,Math.sign(radial)||0);
    relative(s.torque,s.angularAccel*s.inertia);
   }
  }
  for(const phase of [-dr,dr,base.radius*Math.PI/3]){
   const s=record('common_phase',{world,length,phase});
   for(const key of ['signal','contrast','angularSignal','angularAccel','torque','estimate'])
    assert.equal(s[key],base[key]);
   if(length>=1e5){
    relative(cartesian(s,0).along,s.radialAccel);
    relative(cartesian(s,90).along,s.transverseAccel);
    relative(cartesian(s,s.angle).tau,s.torque);
   }
  }
 }
 for(const angle of [-90,-45,0,30,45,60,90,135,180,225]){
  const s=record('pin',{world,length:1e5,radial:dr,angle,phase:dr});
  if(angle%90===0)assert.ok(s.torque===0&&s.angularSignal===0);
  else relative(cartesian(s,s.angle).tau,s.torque);
  assert.equal(Math.abs(s.angularAccel),Math.abs(G.sample({world,length:1e5,radial:dr,angle:angle%180}).angularAccel));
 }
 const ref=record('known_angle',{world,length:100,radial:0,angle:30});
 let lo=0,hi=45;
 for(let i=0;i<60;i++){
  const angle=(lo+hi)/2;
  const trial=G.sample({world,length:100,radial:dr,angle});
  if(trial.angularAccel>ref.angularAccel)lo=angle;else hi=angle;
 }
 const alias=record('ambiguous_angle',{world,length:100,radial:dr,angle:hi});
 relative(ref.angularAccel,alias.angularAccel,1e-12);
 assert.notEqual(alias.angle,ref.angle);
 // An unknown multiplicative gain can exactly imitate the radial offset.
 const gain=alias.contrast/ref.contrast;
 near(G.invert(ref.mu,ref.length,ref.contrast*gain)-ref.reference,dr,.001);
 console.log(world,'gain ppm',(gain-1)*1e6,'matching angle',alias.angle);
}
assert.throws(()=>G.sample({world:'moon'}));
assert.throws(()=>G.sample({length:1.1e6}));
assert.throws(()=>G.sample({radial:-550000}));
assert.throws(()=>G.sample({count:0}));
assert.throws(()=>G.invert(1,1,0));
const keys=Object.keys(rows[0]);
const csv=[keys.join(','),...rows.map(r=>keys.map(k=>r[k]).join(','))].join('\n')+'\n';
const file=path.join(__dirname,'gradient.csv');
if(process.argv.includes('--check'))
 assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'gradient.csv has changed');
else fs.writeFileSync(file,csv);
console.log(rows.length,'cases, Cartesian projection, inverse, phase and angle ambiguity checks passed.');
