'use strict';
const test=require('node:test'), assert=require('node:assert/strict');
const sim=require('./phase097.cjs');
const M=require('./model.js');
test('estimator cancels a first-order eccentricity term with timestamp inputs',()=>{
  const R=require('./orbit.js').radius,v=sim.circularSpeed;
  const c=Math.sqrt(1-(1737400/R)**2);
  for(const D of [-2000,0,2000]){
    const B=42,mid=sim.period*.5-(D-(c+1/c)*B)/v,noon=-(D+2*B)/v;
    const z=sim.estimator(sim.nominal)(mid-1394,mid+1394,noon);
    assert.ok(Math.abs(z.e-D)<1e-7);
    assert.ok(z.u>=12&&z.u<=92);
  }
});
test('the fixed controller agrees with the previous thermal simulation',()=>{
  for(const [fixed,web] of [[68,1.2],[52,.5]]) {
    const base=M.run({web,route:fixed,laps:10});
    const x=sim.run({mode:'fixed',offset:0,fixed,web,laps:10});
    assert.ok(Math.abs(base.series.at(-1).error-x.end.error)<1e-7);
  }
});
test('controller can be replayed solely from measured event times',()=>{
  const x=sim.run({offset:-2000,laps:20,ppm:.1,jitter:.01});
  const sense=sim.estimator(x.p);
  x.events.forEach((ev,j)=>{
    assert.ok(ev.tin<ev.tout);
    assert.equal(sense(ev.tin,ev.tout,ev.noon).u,x.series[j+1].route);
  });
});
test('paired phase offsets converge in the chosen 80-orbit test, not 160',()=>{
  for(const offset of [-2000,2000]){
    const x=sim.run({offset}),fine=sim.run({offset,step:1}),long=sim.run({offset,laps:160});
    assert.ok(x.series[0].error>1999 && x.series[0].error<=2000.00001);
    assert.ok(x.tailMax<1000 && x.tailSpeed<.05);
    assert.ok(long.tailSpeed>.05);
    assert.ok(Math.abs(fine.tailMax-x.tailMax)<.02 && Math.abs(fine.tailSpeed-x.tailSpeed)<.00002);
    assert.deepEqual(x.series,long.series.slice(0,81));
    assert.ok(sim.run({mode:'fixed',offset}).tailMax>1000);
  }
});
