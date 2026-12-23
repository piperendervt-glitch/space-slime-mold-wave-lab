'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {create}=require('./memory.cjs'),O=require('../scales097/orbit.js');
const B=require('../scales097/model.js'),G=require('../research098/genes100.json');
const {makeSensor}=require('../research098/rigid101/closed.cjs');
const T=O.period,night=T*Math.asin(1737400/O.radius)/Math.PI,day=T-night;
const near=(x,y,tol=1e-10)=>assert.ok(Math.abs(x-y)<=tol,JSON.stringify({x,y,tol}));
function observe(m,i,E=[0,0]){
  const mid=(i+.5)*T-.145;
  if(i)m.alignment(i*T+.103*Math.sin(i));
  m.edge(mid-night/2,false,...E);
  m.edge(mid+night/2,true,...E);
}
function cycle(m,E,f=1){
  const z=Math.exp(-day/m.tau),q=Math.exp(-night/m.tau);
  const w=m.rates(0,0,f*m.refW);
  return E.map((x,i)=>q*(z*x+(1-z)*w[i]*m.tau));
}
test('Digital mode exactly reproduces selected Phase 100 commands',()=>{
  const m=create({mode:'digital'}),r=makeSensor(B.prepare({web:G.web,route:G.bias}));
  for(let i=0;i<80;i++){observe(m,i);observe(r,i);near(m.route,r.events[i].route)}
});
test('Nominal cycle of finite input and linear radiation reproduces the discrete retention',()=>{
  const m=create(),ref=create({mode:'digital'});
  let E=[0,0];
  for(let j=0;j<80;j++){
    observe(m,j,E);observe(ref,j);
    near(m.readout,ref.readout);near(m.route,ref.route);
    assert.ok(m.hotShare>=0&&m.hotShare<=1&&m.route>=0&&m.route<=100);
    E=cycle(m,E);
  }
});
test('RK4-sized samples respect the absorbed budget and do not add energy at events',()=>{
  const m=create(),E=[.08,.02];
  near(m.route,G.bias);near(m.hotShare,.5);near(m.split,.01);
  observe(m,0,E);near(m.events[0].E1,E[0]);near(m.events[0].E2,E[1]);
  for(const f of [0,.06,1]){
    const watts=m.refW*f,[a,b]=m.rates(...E,watts);
    near(a+b+(E[0]+E[1])/m.tau,m.split*watts,1e-15);
  }
  const shadow=m.rates(...E,0);assert.ok(shadow.every(q=>q<0));
  near(m.rates(0,0,0)[0],0);near(m.rates(0,0,0)[1],0);
});
test('Sham disables only thermal feedback. Reading a cold or dark cell does not recover digital memory',()=>{
  const m=create(),sham=create({mode:'sham'}),digital=create({mode:'digital'});
  for(let i=0;i<2;i++)for(const q of [m,sham,digital])observe(q,i);
  near(m.route,sham.route);assert.notEqual(digital.route,m.route);
  const E=cycle(m,[0,0],.75);
  for(const q of [m,sham])observe(q,2,E);
  assert.equal(sham.split,m.split);assert.equal(sham.hotShare,m.hotShare);
  assert.notEqual(sham.route,m.route);near(sham.events[2].prior,0);
  assert.ok(Math.abs(m.events[2].prior)>0);
});
test('Zero split does not inject memory. Off and position-only controls remove different terms',()=>{
  const off=create({mode:'off'}),pos=create({mode:'noDelta'}),zero=create({split:0}),sham=create({mode:'sham'});
  for(let j=0;j<2;j++)for(const m of [off,pos,zero,sham])observe(m,j);
  near(off.readout,off.events.at(-1).x);
  near(pos.events[1].x,Math.tanh(pos.events[1].e/G.physical.width));
  near(zero.route,sham.route);assert.notEqual(off.route,pos.route);
  near(zero.rates(0,0,1)[0],0);
});
test('Calibration remains fixed when physical time constants and heat capacities change',()=>{
  const m=create(),q=create({tau:m.tau*1.2,capacity:.05});
  near(m.scaleK,q.scaleK);observe(m,0,[.08,.02]);observe(q,0,[.08,.02]);
  near(m.events[0].prior,2*q.events[0].prior);
  assert.throws(()=>create({split:.021}),RangeError);
  assert.throws(()=>create({tau:0}),RangeError);
  assert.throws(()=>create({mode:'unknown'}),RangeError);
  assert.throws(()=>create().edge(30,true),/shadow/);
});
