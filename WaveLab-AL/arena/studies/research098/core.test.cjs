'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {flight,base}=require('./flight.cjs'),p=require('../scales097/phase097.cjs');
const g=require('./genes100.json'),{amp}=require('./body103/wave40.cjs');
const fs=require('node:fs'),path=require('node:path');
const near=(x,y,t=1e-5)=>assert.ok(Math.abs(x-y)<t,x+' vs '+y);
test('reproduces Phase 097 baseline with both offsets and both clock errors',()=>{
 for(const offset of [2000,-2000]){
  const options={offset,laps:12,ppm:.1,jitter:.001};
  const r=flight(options),q=p.run(options);
  near(r.peak,q.tailMax);near(r.speed,q.tailSpeed*1000);
 }
});
test('Phase 097 film peak velocities and signed disturbance',()=>{
 for(const [offset,e,v] of [[2000,105.40616686,64.71715998],[-2000,89.31481658,52.91476381]]){
  let r=flight({offset,kicks:[[40,1,0]]});near(r.peak,e);near(r.speed,v);
  near(Math.hypot(r.vr,r.vt),v);
 }
});
test('same histories until the kick, no control signal leaks from the scoring function',()=>{
 const c=flight({},g,true),r=flight({kicks:[[40,1,0]]},g,true);
 assert.deepEqual(c.events.slice(0,40),r.events.slice(0,40));
 assert.deepEqual(c.shots.slice(0,40),r.shots.slice(0,40));
 assert.notEqual(r.events[40].route,c.events[40].route);
 const log=c.events.map(q=>q.route);
 const rep=flight({replay:log},g,true);assert.deepEqual(c.shots,rep.shots);
 const kicked=flight({replay:log,kicks:[[40,1,0]]},g,true);
 assert.ok(!kicked.pass&&r.pass);
 assert.ok(r.energy<=r.power);near(r.energy/r.power,.78*.98,1e-10);
});
test('24-orbit forecast uses only the available pre-update records',()=>{
 const a=flight({laps:28,ppm:.1,predict:24},base,true);
 const b=flight({laps:28,ppm:.1},base,true);
 assert.deepEqual(a.events.slice(0,24),b.events.slice(0,24));
 assert.ok(Math.abs(a.driftEstimate-.1)<.002);
 const c=flight({laps:28,ppm:.1,predict:24,kicks:[[26.725,.7,.8]]},base,true);
 near(c.driftEstimate,a.driftEstimate,1e-10);
});
test('positive and negative radial probes share a prehistory; fractional kicks converge',()=>{
 const a=flight({kicks:[[20.31231,.7,-.7]]},g,true);
 const b=flight({kicks:[[20.31231,.7,.7]]},g,true);
 const c=flight({kicks:[[20.31231,.7,-.7]],step:1},g);
 assert.deepEqual(a.events.slice(0,20),b.events.slice(0,20));
 near(a.speed,c.speed,.01);near(a.peak,c.peak,.01);
 assert.ok(Math.abs(a.peak-b.peak)>.01);
});
test('40 kHz nominal transfer reproduces the legacy comparison at every receiver',()=>{
 const text=fs.readFileSync(path.join(__dirname,'../../../results/acoustic.csv'),'utf8').trim().split(/\r?\n/).slice(1);
 const rows=text.map(line=>line.split(','));
 const calc=rows.map(([part,phase,theta])=>amp(part,+theta,+phase));
 const norm=Math.max(...calc);assert.equal(rows.length,426);
 rows.forEach((row,i)=>near(calc[i]/norm,+row[3],1e-10));
});
test('summary results and held-out panels are internally consistent',()=>{
 const v=require('./summary100.json');
 assert.deepEqual(v.stability.changed,[]);assert.equal(v.summary.twoChannel.blind.n,24);
 assert.ok(v.controls.every(r=>r.pass===(r.peak<=1000&&r.speed<=50)));
 assert.deepEqual(require('./summary098.json').stability.changed,[]);
 assert.ok(require('./rigid101/closed.json').checks.every(x=>x.passMatch));
 assert.ok(require('./rigid101/balance.json').checks.every(x=>x.passMatch));
});
test('moving the absorbing support cannot create thrust or energy at exact alignment',()=>{
 const {trial}=require('./rigid101/closed.cjs'),{build}=require('./rigid101/balance.cjs');
 const cfg={mode:'free',offset:2000,laps:10};
 const zero=trial({...cfg,hardware:build({})});
 const moved=trial({...cfg,hardware:{...build({}),webOffsetM:.024}});
 near(zero.peak,moved.peak);near(zero.speed,moved.speed);near(moved.peakAxisDeg,0);
 const test=trial({...cfg,hardware:{...build({tiltDeg:[0,0,.1]}),webOffsetM:.024},capture:'attitude'});
 assert.ok(test.shots.some(s=>s.axisDeg<.05)&&test.peakAxisDeg<1);
});
test('off-plane impulses have unit norm and exact timing on both grids',()=>{
 const {scenarios}=require('./rigid101/holdout.cjs');
 for(const {pulse} of scenarios()){
   near(Math.hypot(pulse.normal,pulse.along,pulse.radial),1,1e-12);
   for(const step of [2,1])assert.ok(Number.isInteger(pulse.at*Math.ceil(p.period/step)));
 }
 const hold=require('./rigid101/holdout.json'),trim=require('./rigid101/trim.json');
 assert.equal(hold.checks.length,16);assert.equal(trim.changes.length,12);
 assert.ok(hold.checks.every(t=>t.unchanged)&&trim.changes.every(t=>t.same));
});
test('phase sweep uses a common grid for every disturbance direction',()=>{
 const q=require('./rigid101/timing.json'),{inputs}=require('./rigid101/timing.cjs');
 const tasks=inputs();
 assert.equal(tasks.length,96);
 assert.equal(q.checks.length,32);assert.ok(q.checks.every(x=>x.unchanged));
 for(const t of tasks) {
  const index=t.p.pulse.at*Math.ceil(p.period/t.step);near(index,Math.round(index),1e-7);
 }
 for(const row of q.summary)assert.ok(row.n===16&&row.peakM<1000);
});
