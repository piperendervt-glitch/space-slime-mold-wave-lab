'use strict';
const {run,R,T,N,gaps}=require('./moonLoop.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs'),tau=2*Math.PI;
const truth=Array.from({length:N},(_,i)=>230*Math.cos(i*tau/N));
for(const shift of [0,.22,-1.2]){
 const positions=truth.map((du,i)=>({x:Math.cos(shift+i*tau/N+du/R),y:Math.sin(shift+i*tau/N+du/R)}));
 const err=gaps(positions,()=>0,0);assert(Math.max(...err.map((x,i)=>Math.abs(x-truth[i])))<1e-6);
}
const base={steps:2048,laps:180,common:0,ripple:0,light:0,noise:0,rangeSigma:0,mode:'off'};
const dark=run(base);assert(dark.targetRmsM<.05&&dark.radialRmsM<.001);
for(const sign of [-1,1]){
 const drift=run({...base,common:sign*2000,laps:8,trace:true});
 assert(Math.abs(drift.commonRmsM-2000)<.01);
 assert(Math.abs(drift.series.at(-1).measuredM-sign*2000)<.1);
 assert(Math.abs(drift.series.at(-1).correctedM-sign*2000)<.1);
}
for(const mode of ['off','shared','corrected']){
 const slow=run({mode,steps:1024}),fine=run({mode,steps:2048});
 for(const key of ['commonRmsM','targetRmsM','gapRmsM','radialRmsM'])assert(Math.abs(slow[key]-fine[key])<4);
 assert.equal(fine.blocked,0);assert(fine.events>170*N);
}
console.log('PASS common-shift invariance, +/- point timing check, dark circular drift',dark.targetRmsM,'m; 1024/2048 convergence in aggregate metrics.');