'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const B=require('../../scales097/model.js'),G=require('../genes100.json');
const {flight}=require('../flight.cjs'),{trial,makeSensor,zeroTime,jobs}=require('./closed.cjs');
function near(a,b,t){assert.ok(Math.abs(a-b)<t,[a,b,t].join(' '))}
test('Phase 100 commands are reproduced from event times only; losses apply from launch',()=>{
  for(const offset of [2000,-2000]){
    const k=B.prepare({web:G.web,route:G.bias}),P=k.webP*k.p.efficiency*.01*(1-G.physical.loss);
    const sensor=makeSensor(k);
    near(k.heatA,P*G.bias/100,1e-15);near(k.heatB,P*(1-G.bias/100),1e-15);
    const ref=flight({offset,laps:12,step:2},G,true);
    for(const ev of ref.events){
      if(ev.noon!==null)sensor.alignment(ev.noon);
      sensor.edge(ev.tin,0);sensor.edge(ev.tout,1);
      const r=sensor.events.at(-1);
      near(r.e,ev.e,1e-10);near(r.delta,ev.delta,1e-10);near(r.route,ev.route,1e-10);
      near(k.heatA+k.heatB,P,1e-15);near(k.heatA,P*ev.route/100,1e-15);
    }
  }
});
test('noon uses the root of a descending cubic between samples',()=>{
  // y(t) = .75 - t + .01*(t-.75)^3
  const y=t=>.75-t+.01*(t-.75)**3,d=t=>-1+.03*(t-.75)**2;
  near(zeroTime(y(0),y(2),d(0),d(2),2),.75,1e-13);
});
test('80-orbit Sun lock and push recover independent planar integration within 2 cm and 0.02 mm/s',()=>{
  const r=trial({mode:'lock',offset:2000,dv:1}),q=flight({offset:2000,kicks:[[40,1,0]]},G);
  assert.equal(r.updates,80);assert.equal(r.pass,q.pass);
  near(r.peak,q.peak,.02);near(r.speed,q.speed,.02);
  assert.ok(r.refErrorM<.002&&r.refSpeedMMs<.002);
  assert.equal(r.peakNormalM,0);assert.equal(r.peakAxisDeg,0);
});
test('3D spin changes optical steering, with no unwarranted change before the kick',()=>{
  const a=trial({mode:'spin',offset:-2000,dv:0,laps:42,capture:true});
  const b=trial({mode:'spin',offset:-2000,dv:1,laps:42,capture:true});
  assert.deepEqual(a.events.slice(0,40),b.events.slice(0,40));
  assert.equal(a.shots[40].gap,b.shots[40].gap);
  assert.notEqual(a.shots[40].v,b.shots[40].v);
  assert.notEqual(a.events[40].tout,b.events[40].tout);
  assert.ok(a.peakAxisDeg>0&&a.peakNormalM>0);assert.equal(a.updates,42);
});
test('all 12 primary cases and six refinements are distinct',()=>{
  assert.equal(jobs().filter(j=>j.step===2).length,12);
  assert.equal(jobs().filter(j=>j.step===1).length,6);
  assert.equal(new Set(jobs().map(j=>JSON.stringify(j))).size,18);
});
