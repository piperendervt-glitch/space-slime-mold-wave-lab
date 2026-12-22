// Run with node --test motion-core.test.cjs. No DOM or generated files required.
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {readFileSync}=require('node:fs'),vm=require('node:vm');
const P=require('./physics.js'),M=require('./motion-core.js');
const {missions}=require('./studio-core.js'),bench=require('./checks/benchmark.json');
const zero=[0,0,0],dark={beam:false,solar:false};
function near(value,target,tol=1e-9){
 assert.ok(Math.abs(value-target)<=tol,`${value} vs ${target} ± ${tol}`)
}
function vector(value,target,tol){
 assert.equal(value.length,3);
 value.forEach((x,i)=>near(x,target[i],tol))
}
function run(settings,shape=bench.best){
 const c={...P.defaults,duration:1,...settings},env=P.env(c,shape);
 const rows=P.simulate(c,shape).rows;
 return {env,rows,at:t=>M.sample(env,rows.find(r=>r.t===t))}
}
test('EARTH / 学習後 at 586 s, SI conversions and projected inertial vectors',()=>{
 const {at}=run({...bench.c,...bench.cases.after.set});
 const x=at(586);
 vector(x.offset,[65.937588679,-15.875097061,-25.361924282],1e-6);
 vector(x.relative,[.193490274,-.045688282,-.085854155],1e-7);
 vector(x.reference,[7588.998374688,0,0]);
 vector(x.actual,[7588.998568179,-.000045688,-.000085854]);
 vector(x.solar,[2.028954659,-.545669752,-1.085688467],1e-6);
 vector(x.beam,[-.353555121,.053001645,.456963148],1e-6);
 vector(x.drag,zero);
 vector(x.force,[1.675399538,-.492668106,-.628725319],1e-6);
 vector(x.gravity,[-.079280118,.019087437,-.060987859],1e-7);
 vector(x.accel,[.088259835,-.030179374,-.123860391],1e-7);
 vector(x.gravityActual,[-.079280118,.019087437,-8321470.416575424],1e-6);
 near(x.rate,.216286537,1e-7);
 near(x.distance,72.408642514,1e-6);
 near(x.speed,7588.998568179);
 near(x.relativeSpeed,.216556785,1e-7);
 near(x.angle,154.881626168,1e-5);
 assert.equal(at(0).rate,null);
});
test('Mars kick changes inertial X velocity instantly, position is continuous',()=>{
 const c=missions.find(m=>m.id==='kick').params;
 const hit=run(c),control=run({...c,kick:false}),t=c.kickTime;
 const a=hit.at(t),b=control.at(t),phase=hit.env.n*t;
 vector(a.offset,b.offset);
 vector(a.relative.map((x,i)=>x-b.relative[i]),[c.dv*Math.cos(phase),0,c.dv*Math.sin(phase)]);
 near(a.rate-b.rate,c.dv*hit.rows.find(r=>r.t===t).d[0]*1000/a.distance);
 // The kick is an impulse. It must not be added to continuous acceleration.
 vector(a.accel,b.accel);
});
test('1 mm at 1 au retains tidal acceleration in the presence of solar pressure',()=>{
 for(let i=0;i<3;i++){
  const {env,at}=run({...P.world('sun'),beam:false,['d'+'xyz'[i]]:1});
  const x=at(0),expected=[0,0,0];
  expected[i]=(i===2?2:-1)*env.n**2*1000;
  vector(x.gravity,expected,1e-21);
  near(x.distance,1);assert.equal(x.angle,null);
  assert.ok(P.len(x.solar)>0)
 }
});
test('Gravity switch and multiplier affect only the craft, reference remains circular',()=>{
 for(const setting of [{gravity:false},{gravScale:0},{gravScale:.25}]){
  const {env,at}=run({...dark,...setting}),x=at(0);
  const g=env.planet.mu/env.r**2*1e6,f=setting.gravScale||0;
  vector(x.gravityActual,[0,0,-g*f],1e-8);
  vector(x.gravity,[0,0,g*(1-f)],1e-8);
  vector(x.accel,x.gravity);vector(x.force,zero);
  near(x.reference[0],Math.sqrt(env.planet.mu/env.r));
  assert.equal(x.angle,null)
 }
});
test('Distance derivative has the correct sign and is undefined at coincidence',()=>{
 const motion={...dark,vx:-3,vy:4};
 const x=run({...motion,dx:5}).at(0);
 near(x.rate,-3);near(x.relativeSpeed,5);
 assert.equal(run(motion).at(0).rate,null)
});
test('Drag, mass, beam shutoff and eclipse agree with the flight solver',()=>{
 const {env,rows}=run({duration:2400,drag:true,rho:1e-12,mass:15,blink:true});
 assert.ok(rows.some(r=>r.shade)&&rows.some(r=>r.beam>0)&&rows.some(r=>P.len(r.Fdrag)>0));
 for(const r of rows.filter((r,i)=>i%17===0)){
  const x=M.sample(env,r),a=P.loads(env,r.t,r.d,r.v,r.q,r.w).a;
  const [rx,,rz]=r.R.map(y=>y/env.r);
  vector(x.force,x.solar.map((v,i)=>v+x.beam[i]+x.drag[i]));
  vector(x.accel,[rz*a[0]-rx*a[2],a[1],rx*a[0]+rz*a[2]].map(y=>y*1e6),1e-8);
  near(x.speed,r.speed);near(x.distance,r.dist);
  if(r.shade||!r.beam)assert.equal(x.angle,null)
 }
});
test('The browser bundle resolves FlightPhysics without CommonJS',()=>{
 const source=['physics.js','motion-core.js'].map(f=>readFileSync(require.resolve('./'+f),'utf8')).join('\n');
 const browser=vm.runInNewContext(source+'\nMotionCore');
 const {env,rows}=run({});
 near(browser.sample(env,rows[0]).angle,M.sample(env,rows[0]).angle)
});
