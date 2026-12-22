'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const P=require('./physics.js'),F=require('./motion-forecast.js');
const h=Object.freeze(require('./checks/benchmark.json').best);
const c=Object.freeze({...P.defaults});
const close=(a,b,tol=1e-9)=>assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b}`);

// Independent projection onto the moving frame. The frame rotates at
// n radians/s measured from the original launch, not from the branch point.
function checkTrace(g,trace,raw){
 const n=P.env(g,h).n;
 assert.strictEqual(trace.end,trace.rows.at(-1));
 assert.equal(trace.rows.length,raw.length);
 for(let i=0;i<raw.length;i++){
  const {t,d:[x,y,z],dist,valid}=raw[i],p=trace.rows[i];
  const a=Math.cos(n*t),s=Math.sin(n*t);
  assert.equal(p.t,t);assert.equal(p.valid,valid);assert.equal(p.dist,dist);
  close(p.d[0],1000*(a*x-s*z));close(p.d[1],1000*y);close(p.d[2],1000*(s*x+a*z));
  close(P.len(p.d),dist)
 }
}

// EARTH / 学習後. Start at 586 s with the actual velocity and attitude.
const flight=P.simulate(c,h),at586=flight.rows.find(r=>r.t===586);
const snapshot=structuredClone(at586);
for(const v of Object.values(at586))if(Array.isArray(v))Object.freeze(v);
Object.freeze(at586);
const forecasts=F.run(c,h,at586,614);
const switches={current:{},noBeam:{beam:false},noSun:{solar:false},dark:{beam:false,solar:false}};
assert.deepEqual(Object.keys(forecasts),Object.keys(switches));
for(const [name,off] of Object.entries(switches)){
 const g={...c,...off},f=forecasts[name];
 const reference=P.simulate(g,h,{state:at586,end:1200});
 checkTrace(g,f,reference.rows);
 assert.deepEqual(f.rows[0],forecasts.current.rows[0]);
 assert.ok(!f.impact&&f.end.t===1200);
 console.log(name,'900 s (mm)',f.rows.find(r=>r.t===900).dist,'first exit (s)',f.rows.find(r=>!r.valid).t)
}
assert.deepEqual(at586,snapshot);
close(forecasts.current.rows[314].dist,flight.rows.at(-1).dist);
close(forecasts.noBeam.rows[314].dist,142.11292253,1e-5);
assert.equal(forecasts.noBeam.rows.find(r=>!r.valid).t,938);
assert.equal(P.simulate({...c,beam:false},h).stats.first,671);

// Timed impulse, non-grid recovery boundary, pulse switching and fractional
// endpoint. A branch after the impulse must never receive it twice.
const g={...c,dt:3.7,kick:true,kickTime:201.2,duration:510,goal:'recover',
 recoverHold:130.4,blink:true,duty:40,cycle:27};
const full=P.simulate(g,h).rows;
for(const start of [full[15],full.find(r=>r.hit)]){
 const f=F.run(g,h,start,611.25-start.t);
 const late=P.simulate(g,h,{state:full.at(-1),end:611.25}).rows;
 checkTrace(g,f.current,full.filter(r=>r.t>=start.t).concat(late.slice(1)));
 assert.ok(f.current.rows.some(r=>Math.abs(r.t-379.6)<1e-8));
 assert.ok(f.noBeam.rows.length!==f.current.rows.length);
 assert.equal(f.noBeam.end.t,611.25)
}

// Already disabled inputs must stay disabled. A full orbit also crosses
// several memory chunks and eclipse boundaries.
const off={...c,beam:false},long=F.run(off,h,P.initial(off),5730.125);
assert.deepEqual(long.noBeam,long.current);
assert.deepEqual(long.noSun,long.dark);
checkTrace(off,long.current,P.simulate(off,h,{end:5730.125}).rows);
const night={...c,solar:false},short=F.run(night,h,P.initial(night),20);
assert.deepEqual(short.current,short.noSun);
assert.deepEqual(short.noBeam,short.dark);

// Contact, zero duration, invalid inputs, and guards for substeps as well
// as a nominal dt budget.
for(const dz of [0,-11e3]){
 const low={...c,alt:.01,dz,vz:-2500},fall=F.run(low,h,P.initial(low),150);
 for(const f of Object.values(fall))assert.ok(f.impact&&f.end.t<150&&(!dz||f.end.t===0))
}
assert.equal(F.run(c,h,P.initial(c),0).current.rows.length,1);
for(const sec of [-1,Infinity,NaN,F.maxSteps+1])assert.throws(()=>F.run(c,h,at586,sec),RangeError);
const pulses={...c,dt:10,blink:true,cycle:2,duty:50};
assert.throws(()=>F.run(pulses,h,P.initial(pulses),F.maxSteps+2),RangeError);

// The offline viewer concatenates these sources in a single script tag.
const src=file=>fs.readFileSync(require.resolve(file),'utf8');
const browser=vm.runInNewContext(src('./physics.js')+'\n'+src('./motion-forecast.js')+'\nMotionForecast');
close(browser.run(c,h,at586,314).noBeam.end.dist,forecasts.noBeam.rows[314].dist);
console.log('PASS motion forecast');
