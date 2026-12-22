'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const W=require('./physics.js'),E=require('./external.js');
const near=(x,y,t=1e-9)=>assert.ok(Math.abs(x-y)<t, [x,y,t].join(','));
test('Full turn: both sides, passivity, normal, grazing, and equal directions',()=>{
 const open=new W({pattern:'flat'}),dark=new W({mask:new Float64Array(4096)});
 const m=new W({layers:2});
 for(let a=0;a<=360;a+=5){
  const t=a*Math.PI/180,f=E.powerFactor(a),rear=a>90&&a<270;
  near(f,Math.min(1,2*Math.abs(Math.cos(t))));
  const x=E.measure(m,a),y=E.measure(m,a-360);
  assert.equal(x.back,rear);
  assert.ok(x.fraction>=0&&x.fraction<=1);
  assert.ok((rear?-1:1)*x.outgoing[2]>=0);
  x.force.forEach((v,i)=>near(v,y.force[i]));
  const bare=E.run(open,{angleA:a,switched:false,wattsA:1});
  near(Math.hypot(...bare.path[100].f),0);
  const blocked=E.run(dark,{angleA:a,switched:false,wattsA:1});
  near(blocked.path[0].f[2],1e9/299792458*Math.cos(t)*f);
  near(blocked.path[0].f[1],1e9/299792458*Math.sin(t)*f);
  if(a===90||a===270)assert.equal(Math.hypot(...blocked.path.at(-1).p),0)
 }
 assert.ok(E.run(dark,{switched:false,angleA:180,targetA:180}).grade.ok);
});
test('Back illumination passes phase screens in reverse order before the mask',()=>{
 const m=new W({layers:3});m.mask.fill(0);
 const front=E.measure(m,0),rear=E.measure(m,180);
 near(front.res.emitted,0);near(rear.res.emitted,1);
 near(rear.fraction,0);near(front.force[2],-rear.force[2]);
 const sum=f=>f.re.reduce((s,v,i)=>s+v*v+f.im[i]**2,0);
 near(sum(rear.res.planes[3]),0);assert.ok(sum(rear.res.planes[2])>0);
 for(let i=0;i<4096;i+=191)near(rear.res.planes[0].im[i],Math.sin(m.phases[2][i])/64);
});
test('Opposite faces: gradients through the shared mask and each layer',()=>{
 const m=new W({layers:3}),h=1e-4;
 for(const cfg of [{angleA:154,targetA:165,angleB:330,targetB:-47},{angleA:21,angleB:212,targetB:-101},{angleA:248,targetA:-118,switched:false}]){
  const g=E.gradient(m,cfg);
  for(const [v,d] of [[m.mask,g.mask],...m.phases.map((p,j)=>[p,g.phases[j]])]){
   const j=d.reduce((i,x,k)=>Math.abs(x)>Math.abs(d[i])?k:i,0);
   const old=v[j];v[j]=old+h;const a=E.score(m,cfg);v[j]=old-h;
   const b=E.score(m,cfg);v[j]=old;
   near(d[j],(a-b)/(2*h),1e-7)
  }
  const prev=E.score(m,cfg);E.train(m,cfg,2);assert.ok(E.score(m,cfg)>prev)
 }
});
