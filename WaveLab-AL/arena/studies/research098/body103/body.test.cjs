'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {cycles,panels,budget,base}=require('./model.cjs'),{thermal,wave40}=require('./compare.cjs');
const fs=require('node:fs'),path=require('node:path');
const M=require('../../scales097/model.js');
test('Ambient signed deflection and cooling residual on synthetic in-memory inputs',()=>{
  const {diagnose}=require('./hinge.cjs');
  const h=fs.readFileSync(path.join(__dirname,'hinge-template.csv'),'utf8').trim()+'\n';
  assert.throws(()=>diagnose(h),/actual samples/);
  const x=diagnose(h+'1,0,0,2,20\n1,1,1,2,20\n1,2,1,-8,21\n1,3,0,-7,21\n1,5,0,1,20');
  assert.equal(x.rows[0].delta_deg,-10);
  assert.equal(x.rows[0].firstSample90_s,1);
  assert.equal(x.rows[0].endMinusStart_deg,-1);
});
test('Cycle optical balance, stable repeated heating and time step comparison',()=>{
  const a=cycles({}),b=cycles({},1);
  assert.ok(a.every(x=>x.maxOpticalResidual_W<1e-12&&x.hingeEnergy_J<=x.absorbed_J&&x.meanY_nN>0));
  assert.ok(Math.abs(a.at(-1).meanY_nN-b.at(-1).meanY_nN)<.0001);
  assert.ok(Math.abs(a.at(-1).rise90_s-b.at(-1).rise90_s)<2.1);
  assert.ok(Math.abs(a.at(-1).peakDeg-a.at(-2).peakDeg)<.01);
});
test('Swapping A/B flips the transverse force while preserving heating',()=>{
  const a=cycles({route:92}).at(-1),b=cycles({route:8}).at(-1);
  assert.ok(Math.abs(a.meanY_nN+b.meanY_nN)<1e-10);
  assert.ok(Math.abs(a.hingeEnergy_J-b.hingeEnergy_J)<1e-10);
  assert.ok(Math.abs(cycles({route:50}).at(-1).meanY_nN)<1e-10);
});
test('Spare mass is carried, isolated dead pairs retained, deployment energy bounded',()=>{
  for(let fail=0;fail<=32;fail++)for(let stock=0;stock<=16;stock++)for(const policy of ['none','repair','expand']){
    const q=panels(.5,fail,stock,policy);
    assert.equal(q.active+q.dormant+q.dead,32+stock);
    assert.ok(q.energy_J<=300&&q.repaired<=fail&&q.grown<=4);
    assert.ok(Math.abs(q.mass_g-(10+stock*.1))<1e-10);
  }
  assert.ok(panels(.5,8,8,'repair').accelPctOfOriginal<100);
  assert.equal(panels(.5,32,0,'none').meanY_nN,0);
});
test('Both material and usable energy are necessary',()=>{
  const q=budget(13.5,5);
  assert.equal(q.feedOK,true);assert.equal(q.energyOK,false);
  assert.equal(budget(0,1).necessaryConditions,false);
  assert.equal(budget(13.5,1).necessaryConditions,true);
  assert.equal(budget(13.5,1,0).idealEnergyDays,null);
  assert.ok(Math.abs(q.required_g-q.processWaste_g-q.output_g)<1e-12);
});
test('Reject blank templates. Use only in-memory model data to exercise the readers',()=>{
  const h=name=>fs.readFileSync(path.join(__dirname,name+'-template.csv'),'utf8').trim()+'\n';
  assert.throws(()=>thermal(h('thermal')),/No measurements/);
  assert.throws(()=>wave40(h('wave40')),/No measurements/);
  const k=M.prepare(base),s=M.initial(k);
  M.advance(k,s,1,2);
  const input=h('thermal')+'0,1361,92,0,0,190,190\n'+[2,1361,92,s.a/M.rad,s.b/M.rad,s.ta,s.tb].join(',');
  assert.equal(thermal(input).maeTempA_K,0);
  assert.deepEqual(wave40(h('wave40')+'test,40000,1,0,A'),{count:1,hits:1,ties:0,misses:0});
});
