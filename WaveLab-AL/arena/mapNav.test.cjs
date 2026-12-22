'use strict';
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const M=require('./mapNav.js'),F=require('./fieldFlight.js'),P=require('./waveProbe.js');
const close=(x,y,tol=1e-10)=>assert.ok(Math.abs(x-y)<tol,[x,y,tol].join(' '));
const stages=['fixed','map','memory','aid'],shapes=F.bank.designs.map(a=>a.id);
assert.equal(shapes.length,7);
for(const id of shapes){
 const bank=M.optics(id);
 assert.equal(bank.length,7);
 for(const [j,c] of bank.entries()){
  const p=P.simulate({h:F.shape(id,j),angle:0,watts:2});
  const coeff=M.load(c,M.power(0,0,2));
  for(let d=0;d<3;d++)close(coeff[d],p.force[d]);
  close(coeff[3],p.scatter);
  close(p.hit,p.abs+p.reflect+p.out+p.scatter);
  for(const cell of c){
   assert.ok(Math.hypot(...cell.slice(0,3))<=2e9/299792458+1e-10);
   assert.ok(cell[2]>=0 && cell[3]>=-1e-12);
  }
 }
 // Uniform illumination contains no information on the sign of the impulse.
 const [a,b]=[-1,1].map(kick=>M.run({id,scenario:'uniform',kick}));
 for(let i=0;i<=M.steps;i++)for(const name of ['map','memory']){
  const x=a.rows[i][name],y=b.rows[i][name];
  assert.deepEqual(x.readings,y.readings);assert.equal(x.act,y.act);
  assert.equal(x.vHat,y.vHat);assert.equal(x.estimate,y.estimate);
  close(y.p[0]-x.p[0],.04*Math.max(0,a.rows[i].t-900));
  if(i===M.steps)continue;
  const next=a.rows[i+1][name];
  for(let j=0;j<3;j++){
   const impulse=x.f[j]*1e-9*M.dt+(i===59&&j===0?-.02*1e-3*.01:0);
   close((next.v[j]-x.v[j])*1e-3*.01,impulse,1e-18);
  }
 }
}
for(let i=0;i<80;i++)for(const w of [1,1.6,2.8]){
 const x=i/2-19.75;
 close(M.decode(M.contrast(M.signal(M.power(x,2.7,w)))),x,.021);
}
assert.equal(M.signal(Array(16).fill(0)),null);
const base=M.run(),fine=M.run({parts:12});
for(const name of stages){
 const a=base.summary[name],b=fine.summary[name];
 close(a.max,b.max,.001);close(a.z,b.z,.001);assert.equal(a.pass,b.pass);
}
assert.ok(!base.summary.memory.pass&&Math.abs(base.summary.memory.end)<5);
assert.ok(M.run({strength:.015}).summary.memory.pass);
assert.ok(base.summary.aid.pass);
assert.equal(M.run({scenario:'shift'}).rows[60].offset,8);
for(const invalid of [{tau:0},{scenario:'x'},{kick:0},{parts:0},{strength:-1},{seed:NaN}])assert.throws(()=>M.run(invalid));
const cases=shapes.flatMap(id=>['beam','uniform','shift'].map(scenario=>({id,scenario})));
for(const opt of [{tau:15},{tau:90},{tau:180},{strength:.015},{noise:0},{noise:.03}])cases.push({id:'lens',scenario:'beam',...opt});
const lines=['shape,field,impulse_mmps,noise_fraction,tau_s,method,n,passes,left_and_finished_inside,mean_peak_mm,worst_peak_mm,mean_abs_end_mm,mean_optical_rms_mm,mean_z_mm,mean_absorbed_J,mean_changes'];
const n=100;
for(const opt of cases){
 const results=Array.from({length:n},(_,i)=>M.run({...opt,seed:(603+Math.imul(i,2654435761))>>>0,kick:i%2?-1:1}).summary);
 for(const name of stages){
  const data=results.map(t=>t[name]),mean=f=>data.reduce((s,d)=>s+f(d),0)/n;
  const stats=[mean(d=>d.max),Math.max(...data.map(d=>d.max)),mean(d=>Math.abs(d.end)),mean(d=>d.rmse),mean(d=>d.z),mean(d=>d.absorbed),mean(d=>d.changes)];
  assert.ok(stats.every(Number.isFinite));
  const passes=data.filter(d=>d.pass).length;
  if(opt.scenario==='uniform'&&name==='memory')assert.ok(passes<=50);
  lines.push([opt.id,opt.scenario,opt.strength??.02,opt.noise??.01,opt.tau??45,name,n,passes,
   data.filter(d=>d.first!==null&&Math.abs(d.end)<=M.limit).length,...stats.map(x=>x.toFixed(6))].join(','));
 }
}
const file=path.join(__dirname,'mapNav.csv'),csv=lines.join('\n')+'\n';
if(process.argv.includes('--check'))assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'mapNav.csv mismatch');
else fs.writeFileSync(file,csv);
console.log('PASS',cases.length*n*4,'flights, including controls and sensitivity repeats, 49 beam references, calibration, blind and integration checks');
