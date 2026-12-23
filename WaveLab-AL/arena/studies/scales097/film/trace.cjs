'use strict';
// Rebuild with node film/trace.cjs. All distance and velocity scores come from
// the original trajectory integration, not from measuring the animation.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const phase = require('../phase097.cjs');
const M = require('../model.js');
const O = require('../orbit.js');
const out = path.resolve(__dirname, '../../../../../verify-sun097/orbit-film-en');
const {period} = phase;
const lap = 4; // one-based, [3T,4T]
const plus = phase.run({offset:2000}), minus = phase.run({offset:-2000});
const fixedPlus = phase.run({offset:2000,mode:'fixed',fixed:52});
const fixedMinus = phase.run({offset:-2000,mode:'fixed',fixed:52});
const longPlus = phase.run({offset:2000,laps:160});
const longMinus = phase.run({offset:-2000,laps:160});

function replay(run) {
  // Recreate the trajectory up to lap 4 at full resolution, replaying only
  // the logged route at each actual egress. Preserve eclipse split steps.
  const {dt,p,events,series} = run, n = Math.ceil(period/p.step);
  const f = p.offset/O.radius;
  const st = {r:-2*O.radius*Math.sin(f/2)**2, s:O.radius*Math.sin(f),u:0,v:0};
  const k = M.prepare({route:p.bias,web:p.web}), s = M.initial(k);
  const peakW=k.webP*k.p.efficiency*.01;
  let route = k.p.route, count=0;
  const rows=[];
  function move(t,h,lit) {
    if(h<=0)return;
    const m=M.advance(k,s,+lit,h);
    O.step(st,t,h,m.fx/M.mass,m.fy/M.mass);
  }
  for (let j=0;j<=lap*n;j++) {
    const t=j*dt, lit=O.isLit(st,t);
    if(j%n===0) {
      const ref=series[j/n];
      assert.equal(s.a/M.rad,ref.a);
      assert.equal(s.b/M.rad,ref.b);
      assert.equal(O.sample(st,t).error,ref.error);
      assert.equal(route,ref.route);
    }
    if(j>=(lap-1)*n) {
      rows.push([(j-(lap-1)*n)/n,+lit,route,s.a/M.rad,s.b/M.rad,s.ta,s.tb]);
    }
    if(j===lap*n)break;
    const sun=O.lightFraction(st,t,dt),h=dt*(lit?sun:1-sun);
    move(t,h,lit);
    if ((h<dt || O.isLit(st,t+h)!==lit) && !lit) {
      const e=events[count++];
      assert.equal(e.tout,t+h);
      route=e.u;
      k.heatA=peakW*route*.01;
      k.heatB=peakW-k.heatA;
    }
    move(t+h,dt-h,!lit);
  }
  assert.equal(count,lap);
  assert.equal(rows.length,n+1);
  return rows;
}

const daylight=replay(minus),daylightPlus=replay(plus);
function score(run) {
  const {tailMax,tailSpeed,tailStart,first,end,p}=run;
  return {laps:p.laps,offset_m:p.offset,firstInKmLap:first,heldInsideKmFromLap:tailStart,
    maxFinal10_m:tailMax,maxFinal10_mm_s:tailSpeed*1000,
    endError_m:end.error,endSpeed_mm_s:end.speed*1000,
    pass:tailMax<=1000&&tailSpeed<=.05};
}
function peaks(run,rows) {
  const e=run.events[lap-1],frac=time=>time/period-(lap-1);
  const result={sunset:frac(e.tin),sunrise:frac(e.tout),noon:frac(e.noon)};
  ['A_deg','B_deg','A_K','B_K'].forEach((key,i)=>{
    const values=rows.map(v=>v[i+3]);
    result[key]=[Math.min(...values),Math.max(...values)];
  });
  return result;
}
const stats={
  version:'Phase097, tuned web 0.5%, one 10 g specimen per test, 100 km lunar orbit',
  plus:score(plus),minus:score(minus),fixedPlus:score(fixedPlus),fixedMinus:score(fixedMinus),
  longPlus:score(longPlus),longMinus:score(longMinus),daylightOrbit:lap,
  daylight:peaks(minus,daylight),daylightPlus:peaks(plus,daylightPlus),
  traceFields:['lap','error_m','speed_mm_s','A_percent','A_deg','B_deg'],
  daylightFields:['lapFraction','lit','A_percent','A_deg','B_deg','A_K','B_K'],
};
// Cross-check the recorded comparison table for both offsets and both controls.
const records = fs.readFileSync(path.resolve(__dirname,'../Phase097-results.csv'),'utf8')
  .trim().split(/\r?\n/).slice(1).map(line=>line.split(','));
for(const [i,r] of [[0,plus],[1,minus],[2,fixedPlus],[3,fixedMinus],[6,longPlus],[7,longMinus]]) {
  assert.equal(+records[i][2],r.p.offset);
  assert.equal(+records[i][3],r.p.laps);
  assert.equal(+records[i][19],r.tailMax);
  assert.equal(+records[i][20],r.tailSpeed*1000);
}
fs.mkdirSync(out,{recursive:true});
const destination=path.join(out,'trace.json');
fs.writeFileSync(destination,JSON.stringify({period,plus:plus.trace,minus:minus.trace,
  fixedPlus:fixedPlus.trace,fixedMinus:fixedMinus.trace,daylight,daylightPlus,stats}));
console.log(destination,period,plus.trace.length,daylight.length,stats);
