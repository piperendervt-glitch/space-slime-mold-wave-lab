/* Spatial identifiability experiment. No dynamics or orbit controller.
   SI positions, microW detector powers. A known, oriented baseline is assumed.
   Observations and estimation are intentionally separate. */
const ArrayNav=(()=>{
 'use strict';
 const area=.0512**2, gain=area*1e6/(4*Math.PI),limit=.1;
 const sources=[[-2.4,1.8,2.8],[2.3,1.5,3.6],[1.9,-2.4,2.5],[-1.9,-1.7,4.5]];
 const modes={multi:'既知の4源',unknown:'出力不明の4源',single:'出力不明の1源',uniform:'一様場'};
 const axis=[1,0,0],origin=[0,0,0],names=['one','cube','pair'];
 const norm=v=>Math.hypot(...v),diff=(a,b)=>a.map((x,i)=>x-b[i]);
 const xyz=f=>[f(0),f(1),f(2)];
 const sides=Array.from({length:6},(_,i)=>i);
 function random(seed){
  let x=seed>>>0;
  const u=()=>((x=(Math.imul(1664525,x)+1013904223)>>>0)+.5)/4294967296;
  return ()=>Math.sqrt(-2*Math.log(u()))*Math.cos(2*Math.PI*u());
 }
 function setup(mode){
  if(!Object.hasOwn(modes,mode))throw Error('場の条件を確認してください。');
  return {mode,known:mode==='multi',sources:sources.slice(0,mode==='single'?1:mode==='uniform'?0:4).map(s=>s.slice())};
 }
 // Face order +X,-X,+Y,-Y,+Z,-Z. Isotropic source and small, planar
 // collectors in a common phase centre approximation. No multipath.
 function signal(s,p,watts){
  const d=diff(s,p),r=norm(d),a=gain*watts/r**3;
  return sides.map(i=>Math.max(0,a*d[i>>1]*(i%2?-1:1)));
 }
 function receiver(rng,noise){
  const scale=sides.map(()=>1+.018*noise*rng());
  // Signed dark-subtracted readings: a dark face may have negative noise.
  const measure=ideal=>ideal.map((x,i)=>x*scale[i]+noise*Math.hypot(.006*x,gain/16*.002)*rng());
  // Independent calibration positions on a fixed jig. Known source powers
  // during calibration only. No flight data or navigation labels are fitted.
  const xx=sides.map(()=>0),xy=xx.slice();
  for(let j=0;j<8;j++){
   const p=xyz(i=>(j&(1<<i))?.9:-.9);
   for(const s of sources){
    const beam=signal(s,p,1),obs=measure(beam);
    for(let i=0;i<6;i++){xx[i]+=beam[i]**2;xy[i]+=beam[i]*obs[i]}
   }
  }
  // Opposed lamps illuminate -Z in a separate calibration exposure.
  const beam=signal([0,0,-3],origin,1);
  for(let j=0;j<32;j++){
   const obs=measure(beam);xx[5]+=beam[5]**2;xy[5]+=beam[5]*obs[5];
  }
  const fit=xx.map((x,i)=>xy[i]/x);
  return {fit,sample:ideal=>measure(ideal).map((x,i)=>x/fit[i])};
 }
 function observe(rcv,scene,p,power){
  if(!scene.sources.length)return [rcv.sample(signal([1,2,3],origin,1))];
  return scene.sources.map((s,j)=>rcv.sample(signal(s,p,power[j])));
 }
 // Symmetric 3x3 normal matrix, Cholesky, fail closed on rank loss.
 function solve(a,b){
  const floor=1e-10*(a[0]+a[3]+a[5]);
  if(!(a[0]>floor))return null;
  const l00=Math.sqrt(a[0]),l10=a[1]/l00,l20=a[2]/l00,t=a[3]-l10*l10;
  if(!(t>floor))return null;
  const l11=Math.sqrt(t),l21=(a[4]-l20*l10)/l11,w=a[5]-l20*l20-l21*l21;
  if(!(w>floor))return null;
  const u=b[0]/l00,v=(b[1]-l10*u)/l11,z=(b[2]-l20*u-l21*v)/w,y=(v-l21*z)/l11;
  return [(u-l10*y-l20*z)/l00,y,z];
 }
 // Invert calibrated power for the +Z face or the three opposed differences.
 // Restrict iterates to the known 2 m side test chamber, never to a trajectory.
 function intensity(inputs,one){
  const p=origin.slice();
  for(let iter=0;iter<8;iter++){
   const a=[0,0,0,0,0,0],b=[0,0,0];
   for(const {s,v} of inputs){
    const d=diff(s,p),r=norm(d),g=gain/r**3;
    for(let i=one?2:0;i<3;i++){
     const f=d[i]*g,residual=v[i]-f;
     const wt=1/(.006**2*f*f+(gain/16*.002)**2*(one?1:2));
     const j=xyz(k=>g*(3*d[k]*d[i]/(r*r)-(k===i?1:0)));
     let idx=0;
     for(let x=0;x<3;x++){
      b[x]+=wt*j[x]*residual;
      for(let y=x;y<3;y++)a[idx++]+=wt*j[x]*j[y];
     }
    }
   }
   const step=solve(a,b);if(!step)return null;
   for(let i=0;i<3;i++)p[i]=Math.max(-1,Math.min(1,p[i]+step[i]));
   if(norm(step)<1e-8)break;
  }
  return p;
 }
 // Source brightness cancels from each unit bearing. Find the point nearest
 // the lines incident at the known receiver offsets. No power prior or clock.
 function bearings(inputs){
  const a=[0,0,0,0,0,0],b=[0,0,0];
  for(const {s,v} of inputs){
   const r=norm(v);if(r<.2)continue;
   let k=0;
   for(let i=0;i<3;i++)for(let j=i;j<3;j++){
    const h=(i===j?1:0)-v[i]*v[j]/(r*r);
    a[k++]+=h;b[i]+=h*s[j];if(i!==j)b[j]+=h*s[i];
   }
  }
  return solve(a,b);
 }
 function estimate(scene,data,offsets,one=false){
  if(!scene.sources.length||(!scene.known&&one))return null;
  if(!scene.known&&scene.sources.length===1&&
     !offsets.some(o=>norm(diff(o,offsets[0]))>0))return null;
  const inputs=[];
  data.forEach((block,k)=>scene.sources.forEach((source,j)=>{
   const m=block[j],s=diff(source,offsets[k]);
   const v=one?[0,0,m[4]]:xyz(i=>m[2*i]-m[2*i+1]);
   inputs.push({s,v});
  }));
  return scene.known?intensity(inputs,one):bearings(inputs);
 }
 function run({scenario='multi',seed=603,span=1.2,noise=1,spanError=0}={}){
  if(!Number.isSafeInteger(seed)||!Number.isFinite(span)||span<0||span>3||
    !Number.isFinite(noise)||noise<0||noise>3||!Number.isFinite(spanError)||Math.abs(spanError)>.3)
   throw Error('基線・ノイズ・シードを確認してください。');
  const scene=setup(scenario),rand=random(seed);
  const receivers=xyz(()=>receiver(rand,noise));
  const offsets=[-1,1].map(sign=>axis.map(x=>sign*x*span/2));
  const assumed=offsets.map(o=>o.map(x=>x*(1+spanError)));
  const rows=[],summary={};
  for(let i=0;i<=120;i++){
   const a=i*2*Math.PI/120;
   // The trajectory is for testing only; no solver consumes it or its time.
   const truth=[.56*Math.sin(a+.37),.47*Math.sin(1.7*a+.6),.41*Math.cos(1.3*a-.3)];
   const ends=offsets.map(o=>xyz(j=>truth[j]+o[j]));
   const watts=scene.sources.map(()=>scene.known?1:Math.exp(.28*rand()));
   const center=observe(receivers[0],scene,truth,watts);
   const left=observe(receivers[1],scene,ends[0],watts),right=observe(receivers[2],scene,ends[1],watts);
   const one=estimate(scene,[center],[origin],true);
   const cube=estimate(scene,[center],[origin]);
   const pair=estimate(scene,[left,right],assumed);
   rows.push({t:10*i,truth,ends,one,cube,pair,center,left,right});
  }
  for(const key of names){
   const err=rows.filter(r=>r[key]).map(r=>norm(diff(r[key],r.truth)));
   summary[key]={n:rows.length,valid:err.length,passed:err.filter(e=>e<=limit).length,
    rms:err.length?Math.sqrt(err.reduce((a,x)=>a+x*x,0)/err.length):null,max:err.length?Math.max(...err):null};
  }
  return {rows,summary,sources:scene.sources,axis:axis.slice(),limit,span,seed,scenario,noise,spanError};
 }
 return {run,modes,setup,signal,estimate};
})();
if(typeof module!=='undefined')module.exports=ArrayNav;
