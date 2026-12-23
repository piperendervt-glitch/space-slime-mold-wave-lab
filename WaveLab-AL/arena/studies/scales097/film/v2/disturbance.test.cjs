'use strict';
// Standalone tests. Run node --test disturbance.test.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {trial,impulse,kickLap,laps,period,reference}=require('./disturbance.cjs');
const O=require('../../orbit.js');
const P=require('../../phase097.cjs');
const offsets=[2000,-2000];
const near=(a,b,e=1e-9)=>assert.ok(Math.abs(a-b)<=e,`${a} versus ${b}, tolerance ${e}`);
const cache=new Map();
function load(offset,mode,dv=1){
  const key=[offset,mode,dv].join('/');
  if(!cache.has(key))cache.set(key,trial({offset,mode,dv}));
  return cache.get(key);
}

test('the impulse has the requested signed magnitude and no radial component in the local frame',()=>{
  for(const state of [{r:3,s:1e4,u:.1,v:.2},{r:-871.2,s:-53.1,u:-.17,v:.03}]){
    const x=O.radius+state.r,y=state.s,L=Math.hypot(x,y);
    for(const dv of [10,-1,.1,-10,1,-.1,0]){
      const q={...state};
      impulse(q,dv);
      assert.equal(q.r,state.r);assert.equal(q.s,state.s);
      const du=1000*(q.u-state.u),dvRef=1000*(q.v-state.v);
      near((x*du+y*dvRef)/L,0,1e-12);
      near((x*dvRef-y*du)/L,dv,1e-12);
    }
  }
});

test('the shifted and unshifted reference simulations are reproduced without a kick',()=>{
  for(const offset of offsets){
    const live=load(offset,'live',0), replay=load(offset,'replay',0);
    assert.deepEqual(live.trace,replay.trace);
    assert.deepEqual(live.events,replay.events);
    const expected=reference(offset,2);
    assert.ok(live.pass);
    near(live.peak,expected.tailMax,0);
    near(live.speed,expected.tailSpeed*1000,0);
    const locked=load(offset,'fixed',0);
    assert.ok(locked.events.every(v=>v.u===52));
    near(locked.peak,P.run({offset,mode:'fixed',fixed:52}).tailMax,0);
    const swapped=load(offset,'swapped',0);
    assert.deepEqual(swapped.events.map(x=>x.u),reference(-offset,2).events.map(x=>x.u));
    assert.ok(swapped.peak>4e3 && swapped.peak<4.1e3);
  }
});

test('three-way branching comparison preserves every pre-kick state and sharing stops only after new measurements',()=>{
  for(const offset of offsets){
    const live=load(offset,'live'),replay=load(offset,'replay'),held=load(offset,'held');
    const noKick=load(offset,'live',0);
    assert.deepEqual(live.before,noKick.before);
    const j=live.trace.findIndex(x=>x[0]===kickLap);
    assert.deepEqual(live.trace[j],live.after);
    for(const index of [0,1,3,4,5,6,7,8,9,10])assert.equal(live.before[index],live.after[index]);
    near(Math.hypot(live.after[11]-live.before[11],live.after[12]-live.before[12]),1,1e-10);
    for(const r of [held,replay]){
      assert.deepEqual(live.trace.slice(0,j+1),r.trace.slice(0,j+1));
      assert.deepEqual(live.events.slice(0,kickLap),r.events.slice(0,kickLap));
      assert.deepEqual(live.before,r.before);
      assert.deepEqual(live.after,r.after);
      const actual=live.events[kickLap],control=r.events[kickLap];
      for(const k of ['tin','tout','noon','e','delta'])assert.equal(actual[k],control[k]);
      assert.notEqual(actual.u,control.u);
    }
    assert.deepEqual(replay.events.map(x=>x.u),noKick.events.map(x=>x.u));
    assert.ok(held.events.slice(kickLap).every(v=>v.u===held.before[3]));
    const e=live.events[kickLap],a=noKick.events[kickLap];
    near((e.lap-kickLap)*period/60,82.13,.005);
    near((e.tin-a.tin)*1000,6.63,.002);
    near((e.tout-a.tout)*1000,6.35,.002);
  }
});

test('only timestamps enter the live observer; its decisions can be replayed in isolation',()=>{
  const estimator=P.estimator;
  const log=[];
  try {
    P.estimator=config=>{
      assert.deepEqual(config,P.nominal);
      const sense=estimator(config);
      return (...args)=>{
        assert.equal(args.length,3);
        assert.ok(args.every(x=>x===null||Number.isFinite(x)));
        log.push(args);
        return sense(...args);
      };
    };
    const result=trial({offset:2000,mode:'live',dv:-1,record:false});
    const independent=estimator(P.nominal);
    assert.equal(log.length,laps);
    for(const [j,ev] of result.events.entries()){
      assert.deepEqual(log[j],[ev.tin,ev.tout,ev.noon]);
      assert.equal(independent(...log[j]).u,ev.u);
    }
  } finally {P.estimator=estimator}
});

test('the film quotes final-window maxima, not the smaller endpoint values',()=>{
  const expected=[
    [[105.40617,64.71716],[919.81348,788.60202],[1383.30001,1190.83482]],
    [[89.31482,52.91476],[922.36130,792.22728],[2299.06527,2015.23209]]
  ];
  offsets.forEach((offset,i)=>{
    for(const [j,mode] of ['live','replay','held'].entries()){
      const r=load(offset,mode);
      near(r.peak,expected[i][j][0],.0001);
      near(r.speed,expected[i][j][1],.0001);
      assert.equal(r.pass,false);
      if(mode==='live')assert.ok(r.peak<1000&&r.speed>50&&r.endSpeed<50);
      assert.equal(r.trace.length,48*laps+1);
      for(const [k,row] of r.trace.entries()){
        if(k%48===0)assert.equal(row[0],k/48);
        near(row[2],Math.hypot(row[11],row[12]),1e-8);
        if(row[0]>=70)assert.ok(row[1]<=r.peak&&row[2]<=r.speed);
      }
    }
  });
});

test('halving the time step preserves the film outcomes on both sides',()=>{
  for(const offset of offsets){
    for(const mode of ['live','held','replay','fixed']){
      for(const dv of mode==='live'?[0,.1,-.1,1,-1,10,-10]:[1]){
        const coarse=load(offset,mode,dv),fine=trial({offset,dv,mode,step:1,record:false});
        assert.equal(coarse.pass,fine.pass);
        near(coarse.peak,fine.peak,.04);
        near(coarse.speed,fine.speed,.04);
        if(mode==='live'&&dv===1)near(coarse.peak,fine.peak,.002);
        if(mode==='live'&&Math.abs(dv)===10)assert.ok(coarse.peak>4000);
      }
    }
  }
});
