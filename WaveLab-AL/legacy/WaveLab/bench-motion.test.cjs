// Run node bench-motion.test.cjs from this folder.
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const W=require('./physics.js'),S=require('./sketch.js'),E=require('./external.js'),B=require('./bench-motion.js');
const D=Math.PI/180,K=1e9/299792458;
const cfg={switched:false,angleA:0,wattsA:2,targetA:0,mass:10};
const both={move:true,rotate:true};
const err=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b} (tol ${tol})`);
const vec=(a,b,tol)=>a.forEach((x,j)=>err(x,b[j],tol));
const norm=a=>Math.hypot(...a),zero=[0,0,0];
const scale=(v,k)=>v.map(x=>x*k),sub=(v,u)=>v.map((x,j)=>x-u[j]);
function half(top=true,layers=2){
 const mask=S.preset('ring');mask.fill(0,top?0:2048,top?2048:4096);return new W({mask,layers})
}

test('Default bench is clamped even under nonzero thrust and torque',()=>{
 const m=half(),initial=m.dump(),r=B.run(m,cfg);
 assert.equal(r.grade,null);assert.equal(r.path.length,241);assert.equal(r.stopped,false);
 assert.deepEqual(initial,m.dump());
 err(r.com,12);err(r.inertia,10*(51.2**2+24**2)/12);
 for(const q of r.path){
  vec(q.p,zero);vec(q.v,zero);err(q.theta,0);err(q.omega,0);
  assert.ok(norm(q.f)>0);assert.ok(q.torque<0)
 }
});

test('Translation without rotation reproduces the fixed-attitude analytical path including rear and grazing',()=>{
 const m=half();
 for(const angleA of [0,35,37.25,60,75,90,130,-120,-131.8,180,270,360]){
  const c={...cfg,angleA,angleB:-26,wattsB:4,targetB:-20,switchTime:195,switched:true};
  const a=B.run(m,c,{move:true}),b=E.run(m,c);
  for(const i of [0,10,77,78,79,140,240]){
   const q=a.path[i],r=b.path[i];
   err(q.theta,0);err(q.omega,0);assert.equal(q.part,+(r.t>=c.switchTime));
   for(const k of ['p','v','f'])vec(q[k],r[k])
  }
  for(const [k,v] of Object.entries(b.grade)){
   if(typeof v==='number')err(a.grade[k],v);else assert.equal(a.grade[k],v)
  }
 }
});

test('Zero illumination, grazing and transparent film transfer no momentum at any angle',()=>{
 const sheet=new W({mask:S.preset('open')});
 for(const angleA of [-720,-360,-220,-180,-122,-90,0,37.17,90,91.7,180,270,340]){
  const c={...cfg,angleA};
  for(const q of [B.run(sheet,c,both),B.run(half(),{...c,wattsA:0},both)]){
   const last=q.path.at(-1);
   vec(last.p,zero);vec(last.v,zero);vec(last.f,zero);err(last.omega,0);err(last.theta,0);
   assert.equal(q.grade.ok,false);assert.equal(q.grade.angleA,null)
  }
  if(Math.abs(angleA%180)===90){
   const q=B.run(half(),c,both).path.at(-1);
   err(q.watts,0);err(q.torque,0);vec(q.f,zero)
  }
 }
});

test('Full absorption follows lab direction with projected power and opposite entry face for rear light',()=>{
 const plate=new W({mask:S.preset('blank'),layers:2});
 for(const a of [-150,-30,30,75,105,150,210,390]){
  const r=B.run(plate,{...cfg,angleA:a},{...both,duration:15});
  for(const q of r.path){
   const w=cfg.wattsA*Math.abs(Math.cos((a+q.theta)*D))/Math.max(.5,Math.abs(Math.cos(a*D)));
   err(q.watts,w);
   vec(q.f,scale([0,Math.sin(a*D),Math.cos(a*D)],K*w));
   err(q.torque,K*w*r.com*Math.sign(Math.cos(q.relative*D))*Math.sin(q.relative*D))
  }
 }
});

test('Symmetric sheet stays aligned, mirror-image asymmetric sheets rotate in opposite directions',()=>{
 const aligned=B.run(new W({mask:S.preset('ring')}),cfg,both),last=aligned.path.at(-1);
 assert.ok(aligned.grade.ok);err(last.theta,0);vec(last.p,[0,0,104.915157395],1e-8);
 for(const angleA of [0,180]){
  const a=B.run(half(true,0),{...cfg,angleA},both).path.at(-1);
  const b=B.run(half(false,0),{...cfg,angleA},both).path.at(-1);
  assert.ok(Math.abs(a.theta)>20);err(a.theta,-b.theta);err(a.omega,-b.omega);
  err(a.p[1],-b.p[1]);err(a.p[2],b.p[2]);
  assert.equal(Math.sign(a.theta),angleA?1:-1)
 }
});

test('Angular impulse from measured centroid, independent rotation, plate-frame angle feedback and passivity',()=>{
 const m=half(),a=B.run(m,cfg,both),b=B.run(m,cfg,{rotate:true});
 const t=E.measure(m,0),f=t.res.planes.at(-1);
 let cy=0,w=0;
 for(let j=0;j<64;j++)for(let i=0;i<64;i++){
  const p=f.re[j*64+i]**2+f.im[j*64+i]**2;
  w+=p;cy+=(j-31.5)*.8*p
 }
 err(a.path[0].torque,K*cfg.wattsA*(a.com*t.outgoing[1]-cy*t.outgoing[2]/w));
 assert.ok(Math.abs(a.path.at(-1).theta)>20);
 assert.equal(b.grade,null);
 for(const [i,q] of a.path.entries()){
  err(q.theta,b.path[i].theta);err(q.omega,b.path[i].omega);vec(b.path[i].p,zero);
  err(q.relative,q.theta);err(q.watts,cfg.wattsA*Math.cos(q.theta*D));
  assert.ok(q.fraction>=0&&q.fraction<=1+1e-11);
  assert.ok(norm(sub([0,0,K*q.watts],q.f))<=q.fraction*K*q.watts+1e-10)
 }
 assert.ok(norm(sub(a.path[0].f,a.path.at(-1).f))>.05)
});

test('Switching to 0 W preserves velocity, angular velocity and the exact A-side impulse',()=>{
 const m=half(),c={...cfg,switched:true,switchTime:180,angleB:0,wattsB:0,targetB:0};
 const r=B.run(m,c,both),a=B.run(m,cfg,{...both,duration:c.switchTime}).path.at(-1);
 assert.ok(norm(a.v)>0&&Math.abs(a.omega)>0);
 for(const q of r.path.slice(72)){
  vec(q.f,zero);err(q.torque,0);vec(q.v,a.v);err(q.omega,a.omega);
  err(q.theta,a.theta+(q.t-a.t)*a.omega);
  vec(sub(q.p,a.p),scale(a.v,q.t-a.t))
 }
});

test('Continuous rotation wraps the angle through ±90° and ±180° with the laboratory beam fixed',()=>{
 const m=half(true,0);
 const c={...cfg,switched:true,switchTime:135,angleB:0,wattsB:0,wattsA:8,mass:1};
 const r=B.run(m,c,both);
 assert.ok(Math.abs(r.path.at(-1).theta)>180);assert.equal(r.stopped,false);
 for(const q of r.path){
  assert.ok(q.relative>=-180&&q.relative<=180);
  err(Math.sin(q.relative*D),Math.sin(q.theta*D));err(Math.cos(q.relative*D),Math.cos(q.theta*D))
 }
});

test('Angular and time discretization sensitivity for asymmetric two-layer example',()=>{
 const m=half();
 const demo=B.run(m,cfg,both).path.at(-1);
 const fine=B.run(m,cfg,{...both,angularStep:.5,substeps:20}).path.at(-1);
 err(fine.theta,demo.theta,.12);vec(fine.p,demo.p,.1);
 const time=B.run(m,cfg,{...both,substeps:20}).path.at(-1);
 err(time.theta,demo.theta,.0001);vec(time.p,demo.p,.0001)
});

test('Reject acoustic regime or invalid mass, sampling or target',()=>{
 const m=half();
 for(const d of [{mass:0},{targetA:Infinity},{angleA:NaN},{wattsA:-1}])assert.throws(()=>B.run(m,{...cfg,...d}));
 assert.throws(()=>B.run(m,cfg,{duration:19}));
 assert.throws(()=>B.run(new W({mode:'sound'}),cfg))
});
