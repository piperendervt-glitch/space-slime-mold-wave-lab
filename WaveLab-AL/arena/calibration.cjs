/* Can a remote node help distinguish a gain error from a real orbit error?
   Fixed terrestrial test case. The receiver sees only SI tension readings. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const T=require('./tether.js'),B=require('./bundle.js');
const trialCount=10000,noise=1e-12,truth=10,gain=1+10e-6;
const dot=(a,b)=>a.reduce((v,x,i)=>v+x*b[i],0);
const sigma=a=>Math.sqrt(dot(a,a)/a.length-(a.reduce((x,y)=>x+y,0)/a.length)**2);
const sort=(a,b)=>a-b;
let seed=600122;
function uniform(){
 seed=(Math.imul(1664525,seed)+1013904223)>>>0;
 return (seed+.5)/4294967296;
}
const gaussian=()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());

// Linearize at the *nominal* radius, not the true one. Project the derivative
// off the unknown gain direction twice to minimize round-off at short lengths.
function receiver(config,indices){
 const force=x=>{
  const t=T.sample({...config,radial:x}).segments;
  return indices.map(i=>t[i]);
 };
 const t=force(0),tt=dot(t,t);
 const slope=h=>{
  const a=force(-2*h),b=force(-h),c=force(h),d=force(2*h);
  return a.map((v,i)=>(v-d[i]+8*(c[i]-b[i]))/(12*h));
 };
 const dt=slope(1000),check=slope(500);
 const reject=v=>v.map((x,i)=>x-t[i]*dot(v,t)/tt);
 const p=reject(reject(dt)),pp=dot(p,p),scale=dot(dt,t)/tt;
 const p2=reject(reject(check));
 assert.ok(Math.abs(dot(p2,p2)/pp-1)<1e-5);
 assert.ok(pp>0&&Math.abs(dot(t,p))/Math.sqrt(tt*pp)<1e-12);
 function estimate(y){
  const a=dot(y,t)/tt,b=dot(y,p)/pp,g=a-scale*b;
  return {radial:b/g,gain:g};
 }
 return {estimate,sigmaR:noise/Math.sqrt(pp),sigmaPPM:noise*Math.sqrt(1/tt+scale*scale/pp)*1e6};
}
const rows=[];
for(const length of [1000,10000,100000]){
 const config={world:'earth',count:11,lineMg:1,length};
 const actual=T.sample({...config,radial:truth}),nom=T.sample({...config,radial:0});
 const y=actual.segments.map(t=>gain*t);
 // Invert just the peak, treating sensor gain as perfectly known.
 let lo=-100,hi=100;
 for(let j=0;j<47;j++){
  const mid=(hi+lo)/2;
  if(T.sample({...config,radial:mid}).peak>Math.max(...y))lo=mid;else hi=mid;
 }
 const apparent=(lo+hi)/2;
 assert.ok(Math.abs(apparent+13.07)<.02);
 assert.equal(nom.gap,actual.gap);
 const ratioChange=(actual.segments[0]/actual.segments.at(-1)/(nom.segments[0]/nom.segments.at(-1))-1)*1e9;
 const shared=Array.from({length:trialCount},()=>y.map(v=>v+noise*gaussian()));
 for(const indices of [[0,9],Array.from(y.keys())]){
  const model=receiver(config,indices),read=v=>model.estimate(indices.map(i=>v[i]));
  const ideal=read(y),clean=read(actual.segments);
  assert.ok(Math.abs(ideal.radial-truth)<.001);
  assert.ok(Math.abs(clean.radial-ideal.radial)<.001);
  const biased=y.slice();
  biased[0]*=1+1e-6; // additional differential gain on the innermost end only
  const faulty=read(biased);
  const stats=shared.map(read),dr=stats.map(v=>v.radial-truth),dg=stats.map(v=>(v.gain-gain)*1e6);
  const rms=sigma(dr),p95=dr.map(Math.abs).sort(sort)[Math.ceil(.95*trialCount)-1];
  assert.ok(Math.abs(rms/model.sigmaR-1)<.035&&Math.abs(sigma(dg)/model.sigmaPPM-1)<.035);
  rows.push({length_m:length,segments:indices.length,peak_only_m:apparent,end_ratio_change_ppb:ratioChange,
    noiseless_dr_m:ideal.radial,noiseless_gain_ppm:(ideal.gain-1)*1e6,local_sigma_m:model.sigmaR,
    sampled_sigma_m:rms,p95_abs_m:p95,sampled_gain_sigma_ppm:sigma(dg),extra_inner_1ppm_dr_m:faulty.radial});
 }
}
console.table(rows.map(row=>Object.fromEntries(Object.entries(row).map(([key,v])=>[key,+v.toPrecision(6)]))));
for(const [i,row] of rows.entries())if(i%2)assert.ok(row.sampled_sigma_m<rows[i-1].sampled_sigma_m);
// An additional range channel to a *different* string.
for(const length of [1e3,1e4])for(const spacing of [1e3,1e4]){
 const s=B.sample({world:'earth',length,spacing,count:11,radial:truth,lineMg:1,strands:2});
 assert.ok(Math.abs(s.geometry.estimate-truth)<.001);
 console.log('Range only',length,spacing,s.geometry.sigmaR,'m, contrast',s.systematicR/Math.hypot(s.geometry.sigmaR,s.sigmaR));
}
const keys=Object.keys(rows[0]);
const output=[keys.join(','),...rows.map(row=>keys.map(k=>row[k].toPrecision(11)).join(','))].join('\n')+'\n';
const file=path.join(__dirname,'calibration.csv');
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),output);
else fs.writeFileSync(file,output);
console.log('PASS 3 lengths, 2 receivers, 10000 paired trials per length.');
