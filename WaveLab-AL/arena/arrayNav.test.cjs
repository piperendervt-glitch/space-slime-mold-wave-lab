'use strict';
const A=require('./arrayNav.js'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const file=path.join(__dirname,'arrayNav.csv');
const devices=['one','cube','pair'],o=[0,0,0];
const distance=(p,q)=>Math.hypot(...p.map((x,i)=>x-q[i]));
const check=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<tol,a+' vs '+b);
const area=.0512**2;
const observable={multi:devices,unknown:['cube','pair'],single:['pair'],uniform:[]};
for(const scenario of Object.keys(A.modes)){
 const run=A.run({scenario,noise:0});
 for(const key of devices){
  const n=observable[scenario].includes(key)?121:0;
  assert.equal(run.summary[key].valid,n);
  assert.equal(run.summary[key].passed,n);
  for(const row of run.rows){
   if(n)check(distance(row.truth,row[key]),0,1e-10);
   else assert.equal(row[key],null);
   check(distance(...row.ends),run.span);
  }
 }
}
// Independent validation of the irradiance law for an off-grid position.
const q=[.63,-.27,.45],scene=A.setup('multi');
const received=scene.sources.map(s=>{
 const d=s.map((x,i)=>x-q[i]),r=distance(q,s);
 const expected=d.flatMap(x=>[Math.max(x,0),Math.max(-x,0)]).map(x=>area*1e6*x/(4*Math.PI*r**3));
 const got=A.signal(s,q,1);
 expected.forEach((value,i)=>check(value,got[i]));
 assert.ok(got.reduce((a,x)=>a+x,0)<1e6);
 check(Math.hypot(...got),area*1e6/(4*Math.PI*r*r));
 return got;
});
for(const face of [true,false])check(distance(A.estimate(scene,[received],[o],face),q),0);
// One face cannot distinguish a movement from individual brightness changes.
const q2=[-.34,.36,-.17],alt=scene.sources.map((s,i)=>{
 const gain=received[i][4]/A.signal(s,q2,1)[4];
 const obs=A.signal(s,q2,gain);check(obs[4],received[i][4]);return obs;
});
assert.equal(A.estimate(A.setup('unknown'),[alt],[o],true),null);
check(distance(A.estimate(A.setup('unknown'),[alt],[o]),q2),0);
// A receiver and a second point farther along the same ray read exactly the
// same six values when unknown power compensates the inverse square law.
const s=scene.sources[0],far=q.map((x,i)=>s[i]+1.1*(x-s[i]));
A.signal(s,far,1.21).forEach((x,i)=>check(x,received[0][i]));
assert.ok(distance(q,far)>.25);
assert.equal(A.estimate(A.setup('single'),[[received[0]]],[o]),null);
// Baseline length and a skewed length calibration set the scale, not a clock.
for(const error of [-.05,.05]){
 const run=A.run({scenario:'single',noise:0,spanError:error});
 for(const row of run.rows)check(distance(row.truth,row.pair),Math.abs(error)*distance(s,row.truth));
}
assert.equal(A.run({scenario:'single',span:0}).summary.pair.valid,0);
const flat=A.run({scenario:'uniform',noise:0});
assert.deepEqual(flat.rows[0].left,flat.rows.at(-1).right);
assert.deepEqual(A.run({scenario:'unknown'}).rows[12],A.run({scenario:'unknown'}).rows[12]);
for(const invalid of [{scenario:'x'},{span:-1},{seed:NaN},{noise:-.2},{spanError:2}])
 assert.throws(()=>A.run(invalid));

const lines=['scenario,span_m,span_error,noise_factor,seed,device,n,valid,within_10cm,rms_m,max_m'];
const seeds=Array.from({length:64},(_,i)=>(603+Math.imul(i,2654435761))>>>0);
const params=[
 ['multi',1.2],['unknown',1.2],['uniform',1.2],
 ...[0,.15,.3,.6,1.2,2.4].map(span=>['single',span]),
 ['single',1.2,.05],['single',2.4,.05],['single',1.2,0,2],
 ['multi',0],['unknown',0]
];
const fmt=x=>x==null?'':x.toFixed(9);
let trials=0;
for(const [scenario,span,spanError=0,noise=1] of params){
 const add=(seed,key,r)=>lines.push([scenario,span,spanError,noise,seed,key,r.n,r.valid,r.passed,fmt(r.rms),fmt(r.max)].join(','));
 const accum=devices.map(()=>({n:0,valid:0,passed:0,square:0,max:null}));
 for(const seed of seeds){
  const run=A.run({scenario,span,noise,spanError,seed});trials++;
  devices.forEach((key,i)=>{
   const r=run.summary[key],a=accum[i];
   assert.equal(r.n,121);
   assert.ok(r.passed<=r.valid&&r.valid<=r.n);
   assert.equal(r.rms==null,r.valid===0);
   if(r.valid)assert.ok(Number.isFinite(r.rms)&&Number.isFinite(r.max));
   a.n+=r.n;a.valid+=r.valid;a.passed+=r.passed;
   if(r.valid){a.square+=r.valid*r.rms**2;a.max=Math.max(a.max||0,r.max)}
   add(seed,key,r);
  });
 }
 const values=[];
 accum.forEach((a,i)=>{
  a.rms=a.valid?Math.sqrt(a.square/a.valid):null;
  add('pooled',devices[i],a);
  values.push(a.rms===null?'---':(100*a.rms).toFixed(3)+' cm '+a.passed+'/'+a.n);
 });
 console.log(scenario,span,spanError,noise,values.join(' | '));
}
const csv=lines.join('\n')+'\n';
if(process.argv.includes('--check'))assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'arrayNav.csv mismatch');
else fs.writeFileSync(file,csv);
console.log('PASS',trials,'cases,',trials*121,'samples, independent geometric tests and ambiguity controls');
