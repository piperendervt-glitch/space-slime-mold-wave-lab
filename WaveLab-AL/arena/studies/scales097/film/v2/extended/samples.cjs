'use strict';
// Preserve the original export and replay the feedback experiment in a separate directory.
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const {trial, period}=require('../disturbance.cjs');
const P=require('../../../phase097.cjs');
const root=path.resolve(__dirname,'../../../../../../../verify-sun097/feedback-extended');
function table(p) {
  const [header,...body]=fs.readFileSync(path.join(__dirname,p),'utf8').trim().split(/\r?\n/).map(s=>s.split(','));
  return body.map(r=>Object.fromEntries(header.map((k,i)=>[k,r[i]])));
}
const cases=table('../Disturbance-Trials.csv'),rows=[];
assert.equal(cases.length,48);
for (const q of cases) {
 const mode=q.mode, offset=+q.initial_along_m, dv=+q.prograde_impulse_mm_s;
 const show=(dv===0||dv===1)&&mode!=='swapped';
 const r=trial({mode,offset,dv,record:show});
 for(const [key,c] of Object.entries({peak:'peak_distance_m',speed:'peak_relative_speed_mm_s',end:'end_distance_m',endSpeed:'end_relative_speed_mm_s',peakLap:'peak_distance_at_orbit',speedLap:'peak_speed_at_orbit'}))assert.ok(Math.abs(r[key]-Number(q[c]))<1e-8,c);
 assert.equal(String(r.pass),q.pass_both_limits);
 if(!show){delete r.events;delete r.trace}
 rows.push(r);
}
const extended=[];
const reference=fs.readFileSync(path.join(__dirname,'../../../Phase097-results.csv'),'utf8').trim().split(/\r?\n/).slice(1).map(r=>r.split(','));
for (const offset of [2000,-2000]) {
 const r=P.run({offset,laps:160});
 const ref=reference.find(z=>+z[3]===160&&+z[2]===offset&&z[1]==='sense');
 assert.equal(+ref[19],r.tailMax);assert.equal(+ref[20],r.tailSpeed*1000);
 extended.push({offset,gap:r.tailMax,speed:1000*r.tailSpeed,trace:r.trace});
 const find=(mode,dv)=>rows.find(x=>x.mode===mode&&x.dv===dv&&x.offset===offset);
 assert.deepEqual(find('live',0).trace,find('replay',0).trace);
 for (const mode of ['held','replay']) {
   const x=find(mode,1),y=find('live',1);
   assert.deepEqual(x.before,y.before);assert.deepEqual(x.after,y.after);
   assert.equal(x.events[40].tout,y.events[40].tout);
 }
}
fs.mkdirSync(root,{recursive:true});
fs.writeFileSync(path.join(root,'sample.json'),JSON.stringify({period,rows,extended}));
console.log('Verified',rows.length,'trials and both 160-orbit extensions.');
