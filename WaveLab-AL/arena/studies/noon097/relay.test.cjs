'use strict';
const assert=require('node:assert/strict');
const {R,N,common,cases,truth,geometry,infer,advance,origin,position,error,run,stats}=require('./relay.cjs');
const near=(a,b,t=1e-8)=>assert(Math.abs(a-b)<=t,a+' != '+b);
// Reject a reversed ordering and a link passing through the lunar limb.
assert.throws(()=>geometry({s:0},{s:-R}));
assert.throws(()=>geometry({s:0},{s:R}));
for(let i=0;i<N;i++){
 const a=truth(i,634,1),b=truth((i+1)%N,634,1);
 const v=geometry(a,b),q=infer(v.range,v.rate);
 near(q.arc,b.s-a.s);near(q.speed,b.v-a.v,1e-14);
 const dt=.01;
 const f=t=>geometry(truth(i,t,1),truth((i+1)%N,t,1)).range;
 near((f(634+dt)-f(634-dt))/(2*dt),v.rate,1e-7);
 const p=position(i,a.s),r=position(i,b.s);
 near(Math.hypot(r[0]-p[0],r[1]-p[1]),error(a.s,b.s));
}
// With constant signed link rates, extrapolation to the present is exact.
for(const dir of [1,-1]){
 let p=origin(dir,0);
 for(let k=0;k<4;k++)p=advance(p,{arc:5+2*k,speed:2},k,1);
 near(p.estimated+(5-p.at)*p.speed,dir*4*(5+2*5));
 near(p.stale,dir*(5+7+9+11));
}
function collect(opts){
 const a=[],s=stats();
 run({steps:120,warmup:0,...opts},r=>{a.push(r);s.add(r)});
 return {a,score:s.finish()};
}
const noNoise=collect(cases.ideal);
for(const r of noNoise.a){
 const k=r.t/common.dt;
 assert.equal(r.ok,k>=r.h);
 if(r.ok)assert.equal(r.age,common.dt*(r.h+((k-r.h)%common.period)));
 near(r.sync,r.real);
}
assert(noNoise.score.estimated.rmseM<noNoise.score.stale.rmseM);
const measure=collect({}),rotated=collect({rotation:19000,spin:1.24});
assert.deepEqual(measure,collect({}));
for(const [i,r] of measure.a.entries()){
 const q=rotated.a[i];
 near(q.real,r.real);near(q.sync,r.sync);
 if(r.ok){near(q.stale,r.stale);near(q.estimated,r.estimated)}
}
assert.equal(collect({loss:1}).score.valid,0);
assert.equal(collect({ttl:5}).score.valid,0);
assert(collect({loss:.2}).score.valid<measure.score.valid);
const stat=collect({...cases.ideal,...cases.static});
near(stat.score.estimated.maxM,0);
assert.equal(measure.score.possible,120*(N-1));
console.log('PASS 32-node geometry and signed rates, visibility, causal slots, clocked transfer, common angle and speed invariance, loss/TTL, reproducible seeds.');