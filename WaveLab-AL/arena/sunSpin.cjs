/* Independent one-hour attitude validation. Run with node sunSpin.cjs
   to save sunSpin.csv, or add --check for a read-only regression test.
   Units SI except EvoFaces forces (nN), moments (nN mm) and CSV columns.
   q=[w,x,y,z] takes body vectors into inertial coordinates. */
'use strict';
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const F=require('./evoFaces.js');
const shapes=require('./sunShapes.js'),flight=require('./sunFlight.js');
const parent=require('./evoHistory.json').sunBody.entries[96].g;
const rad=Math.PI/180,n=1.9909836747635678e-7,duration=3600;
const scale=(v,s)=>v.map(x=>x*s), norm=v=>Math.hypot(...v);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const add=(a,b,s=1)=>a.map((x,i)=>x+s*b[i]);
const cross=([x,y,z],[r,s,t])=>[y*t-z*s,z*r-x*t,x*s-y*r];
const mul=(A,v)=>A.map(r=>dot(r,v));
function inverse([a,b,c]){
 const adj=[cross(b,c),cross(c,a),cross(a,b)],det=dot(a,adj[0]);
 assert.ok(det>0);
 return adj.map(row=>scale(row,1/det)); // symmetric inertia
}
function quat([w,...u],[a,...v]){
 return [w*a-dot(u,v),...add(add(scale(u,a),v,w),cross(u,v))];
}
const normalized=q=>scale(q,1/norm(q));
const inv=([w,x,y,z])=>[w,-x,-y,-z];
const rotate=(q,v)=>quat(quat(q,[0,...v]),inv(q)).slice(1);
const separation=q=>2*Math.atan2(norm(q.slice(1)),Math.abs(q[0]))/rad;
const angle=(x,y)=>Math.atan2(norm(cross(x,y)),dot(x,y))/rad;
const ref=t=>[Math.cos(n*t/2),0,Math.sin(n*t/2),0];
function run(g,{tilt=0,spin=0,pitch=0,spinY=0,mode='free',dt=2.5}={}){
 const body=shapes.build(g),I=body.inertia,J=inverse(I),w=g.w;
 assert.ok(dt>0&&Number.isInteger(300/dt)&&['free','frozen','cancel'].includes(mode));
 const q0=quat([Math.cos(pitch*rad/2),0,Math.sin(pitch*rad/2),0],
  [Math.cos(tilt*rad/2),Math.sin(tilt*rad/2),0,0]);
 const omega0=rotate(inv(q0),[spin*rad,n+spinY*rad,0]);
 const L0=rotate(q0,mul(I,omega0)),E0=dot(omega0,mul(I,omega0))/2;
 const response=(d,h)=>Math.tanh(w[0]*d[0]+w[1]*d[2]+w[2]*h+w[3]);
 const fixed=response(rotate(inv(q0),[0,0,1]),0);
 let initialTy,maxBalance=0,maxForce=0;
 // State: quaternion, body angular velocity, optical memory, integrated
 // world moment, rotational work and world force impulse.
 let y=[...q0,...omega0,0,0,0,0,0,0,0,0];
 const snapshots=[];
 function rhs(t,y,observe=false){
  const q=normalized(y.slice(0,4)),omega=y.slice(4,7),heat=y[7];
  const ray=[Math.sin(n*t),0,Math.cos(n*t)],dir=rotate(inv(q),ray);
  const action=mode==='frozen'?fixed:response(dir,heat);
  const a=F.load(body,dir,1361,action);
  if(t===0)initialTy=a.torque[1];
  if(observe){
   const worldAxis=rotate(quat(inv(ref(t)),q),[0,0,1]);
   const worldRate=rotate(q,omega);
   snapshots.push({t,pitch:Math.atan2(worldAxis[0],worldAxis[2])/rad,omegaY:worldRate[1],
    relativeOmegaY:worldRate[1]-n,action,heat,ty:a.torque[1],force:rotate(quat(inv(ref(t)),q),a.force)});
  }
  maxBalance=Math.max(maxBalance,Math.abs(a.hit-a.reflect-a.transmit-a.abs));
  maxForce=Math.max(maxForce,norm(a.force)*1e-9*299792458-2*a.hit);
  const torque=scale(a.torque,mode==='cancel'?0:1e-12);
  const angularAcc=mul(J,add(torque,cross(omega,mul(I,omega)),-1));
  const target=Math.max(0,Math.min(1,a.abs/(1361*body.area)));
  return [...scale(quat(q,[0,...omega]),.5),...angularAcc,(target-heat)/g.tau,
   ...rotate(q,torque),dot(omega,torque),...scale(rotate(q,a.force),1e-9)];
 }
 let maxAtt=0,maxOff=0,maxSpin=0,maxL=0,maxW=0,first5=null,first90=null,last=0;
 let end,error;
 for(let i=0;i<=duration/dt;i++){
  const t=i*dt,q=y.slice(0,4),omega=y.slice(4,7),H=mul(I,omega);
  const L=rotate(q,H),E=dot(omega,H)/2;
  maxL=Math.max(maxL,norm(add(add(L,L0,-1),y.slice(8,11),-1)));
  maxW=Math.max(maxW,Math.abs(E-E0-y[11]));
  error=separation(quat(inv(ref(t)),q));
  maxAtt=Math.max(maxAtt,error);
  maxOff=Math.max(maxOff,angle(rotate(q,[0,1,0]),[0,1,0]));
  maxSpin=Math.max(maxSpin,norm(omega)/rad);
  if(first5===null&&error>=5)first5=t-dt*(error-5)/(error-last);
  if(first90===null&&error>=90)first90=t-dt*(error-90)/(error-last);
  last=error;end=q;
  if(t===300||t===duration)rhs(t,y,true);
  if(i===duration/dt)break;
  const a=rhs(t,y),b=rhs(t+dt/2,add(y,a,dt/2)),c=rhs(t+dt/2,add(y,b,dt/2)),d=rhs(t+dt,add(y,c,dt));
  y=y.map((v,j)=>v+dt*(a[j]+2*b[j]+2*c[j]+d[j])/6);
  y.splice(0,4,...normalized(y.slice(0,4)));
 }
 const dv=scale(y.slice(12),1000/body.mass);
 assert.ok(y.every(Number.isFinite)&&maxBalance<1e-10&&maxForce<1e-10);
 return {dt,mode,tilt,spin,pitch,spinY,error,maxAtt,maxOff,maxSpin,first5,first90,initialTy,maxL,maxW,dv,end,maxBalance,snapshots};
}
module.exports={run};
function comparePlane(g,ref){
 const model=flight.compile(g,1440,8),scenario={pitch:ref.pitch,spin:ref.spinY};
 const a=flight.run(g,{model,days:1/24,dt:1,scenario});
 assert.ok(!a.cut);
 for(const sample of ref.snapshots){
  const x=a.rows.find(r=>r.t===sample.t);
  const err=(x.angle-sample.pitch)*rad;
  assert.ok(Math.abs(Math.atan2(Math.sin(err),Math.cos(err)))<.01*rad);
  assert.ok(Math.abs(x.spin*rad-sample.relativeOmegaY)<1e-6);
  assert.ok(Math.abs(x.action-sample.action)<1e-3&&Math.abs(x.heat-sample.heat)<1e-4);
  assert.ok(Math.abs(x.torque[1]-sample.ty)<.01);
  const angle=x.angle*rad;
  const fx=x.force[0]*Math.cos(angle)+x.force[2]*Math.sin(angle);
  const fz=x.force[2]*Math.cos(angle)-x.force[0]*Math.sin(angle);
  assert.ok(Math.hypot(fx-sample.force[0],fz-sample.force[2])<.001);
 }
}
function main(){
 const finalists=require('./sunFinals.json').board;
 const bodies=[['097',parent],...['D0805','D0310'].map(id=>[id,finalists.find(e=>e.id===id).g]),
  ...shapes.kinds.filter(kind=>kind!==parent.kind).map(kind=>
  ['097-'+kind,{...parent,kind,cut:.45},true])];
 const cases=[{}, {tilt:.5}, {spin:.001}, {tilt:.5,spin:.001}, {tilt:-.5,spin:-.001},
  {mode:'frozen'}, {mode:'cancel'}, {mode:'cancel',tilt:.5,spin:.001},
  {pitch:2,spinY:.001},{pitch:2,spinY:.001,tilt:.5,spin:.001},
  {mode:'frozen',tilt:.5,spin:.001}];
 const csv=['id,kind,mode,tilt_x_deg,extra_spin_x_deg_s,pitch_y_deg,extra_spin_y_deg_s,dt_s,initial_optical_ty_nN_mm,first_5deg_s,first_90deg_s,peak_attitude_error_deg,end_attitude_error_deg,peak_plane_tilt_deg,peak_speed_deg_s,dv_x_mm_s,dv_y_mm_s,dv_z_mm_s,peak_L_residual_Nms,peak_work_residual_J,end_attitude_gap_to_finest_deg,'+[300,3600].flatMap(t=>
  ['pitch_deg','inertial_omegaY_rad_s','action','heat','body_ty_nN_mm'].map(col=>col+'_'+t+'s')).join(',')];
 const fmt=x=>x===null?'':Number(x.toPrecision(8));
 for(const [id,g,shapeOnly] of bodies){
  let positive;
  for(const c of shapeOnly?[cases[0],cases[3]]:cases){
   const trials=[5,2.5,1.25].map(dt=>run(g,{...c,dt}));
   const fine=trials.at(-1);
   const gap=a=>separation(quat(inv(fine.end),a.end));
   for(const a of trials){
    csv.push([id,g.kind,a.mode,...[a.tilt,a.spin,a.pitch,a.spinY,a.dt,a.initialTy,a.first5,a.first90,a.maxAtt,a.error,a.maxOff,a.maxSpin,
     ...a.dv,a.maxL,a.maxW,a===fine?0:gap(a),...a.snapshots.flatMap(s=>[s.pitch,s.omegaY,s.action,s.heat,s.ty])].map(fmt)].join(','));
   }
   console.log(id,fine.mode,fine.tilt,fine.spin,fine.pitch,'5/90 s',fine.first5,fine.first90,'max/end/off',fine.maxAtt,fine.error,fine.maxOff,
    'delta',gap(trials[1]),'residual',fine.maxL,fine.maxW);
   if(c.mode==='cancel'&&!c.tilt)assert.ok(fine.maxAtt<1e-6);
   if(!c.mode&&c.tilt>0&&c.spin>0)positive=fine;
   if(c.tilt<0){
    assert.ok(Math.abs(positive.error-fine.error)<1e-5);
    assert.ok(Math.abs(positive.maxOff-fine.maxOff)<1e-5);
    assert.ok(Math.abs(positive.dv[1]+fine.dv[1])<1e-8);
   }
   if(id==='097'&&!c.mode&&!c.tilt&&!c.spin&&!c.pitch){
    assert.ok(Math.abs(fine.first5-208.685)<.01&&Math.abs(fine.first90-949.222)<.01);
    assert.ok(Math.abs(fine.snapshots[0].pitch-10.24989)<.001);
    assert.ok(Math.abs(fine.error-158.0573)<.001);
   }
   if(!shapeOnly&&!c.mode&&!c.tilt&&!c.spin)comparePlane(g,fine);
   assert.ok(fine.maxL<1e-15&&fine.maxW<1e-16);
   assert.ok(gap(trials[1])<.01);
   if(!c.tilt&&!c.spin)assert.ok(fine.maxOff<1e-6);
  }
 }
 const file=path.join(__dirname,'sunSpin.csv'),output=csv.join('\n')+'\n';
 if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),output);
 else fs.writeFileSync(file,output);
 console.log('PASS',csv.length-1,'three-axis attitude tests');
}
if(require.main===module)main();
