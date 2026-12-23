'use strict';
const assert=require('node:assert/strict');
const {R,tau,geometry,edges,matrices,rank,observability,trueRanges,estimate,noise}=require('./ring.cjs');
const close=(x,y,eps=1e-7)=>assert(Math.abs(x-y)<eps,x+' vs '+y);
assert.equal(geometry(16,2).visible,false);
for(const n of [16,32,64]){
  assert(geometry(n,1).visible);
  const phi=Array.from({length:n},(_,i)=>tau*i/n+280*Math.sin(i)/R);
  const d=trueRanges(phi), mirrored=trueRanges(phi.map(t=>-t)),rotated=trueRanges(phi.map(t=>t+.61));
  for(let i=0;i<n;i++){close(d[i],mirrored[i]);close(d[i],rotated[i])}
  for(let lost=0;lost<=2;lost++){
    const r=observability(n,1,lost);
    assert.equal(r.circleNull,lost===2?2:1);
    assert.equal(r.anchoredCircleNull,r.circleNull-1);
    assert.equal(r.planeRank,n-lost);
    const b=observability(n,2,lost);
    assert.equal(b.planeFlex,n===16?n+lost-3:0);
    assert.equal(b.circleNull,n===16?r.circleNull:1);
    const {circular,plane}=matrices(n,edges(n,2,lost));
    // A rigid infinitesimal rotation must leave every chord unchanged.
    const tangents=phi.flatMap((_,i)=>[-Math.sin(tau*i/n),Math.cos(tau*i/n)]);
    for(const row of plane)close(row.reduce((s,x,j)=>s+x*tangents[j],0),0,1e-12);
    for(const row of circular)close(row.reduce((s,x)=>s+x,0),0,1e-12);
    assert.equal(rank(plane.slice().reverse()),b.planeRank);
    const e=estimate(d,lost);
    if(lost===2){assert.equal(e,null);continue}
    if(lost===0)close(e.closureM,0);else assert.equal(e.closureM,null);
    for(let i=0;i<n;i++)close(e.relM[i],R*(phi[i]-phi[0]));
  }
}
const intact=noise(32,0,1), broken=noise(32,1,1);
assert.deepEqual(intact,noise(32,0,1));
assert(intact.p95RmsM>3 && intact.p95RmsM<5);
assert(broken.p95RmsM>intact.p95RmsM);
assert.equal(broken.p95AbsClosureM,null);
assert(noise(64,0,0).p95RmsM<1e-6);
console.log('PASS: line of sight, range inversion, rotations, reflection, closure, ranks, lost links, seeded noise.');

