'use strict';
// Phase 102. Formation navigation only. No controller receives truth positions.
const O=require('../../scales097/orbit.js');
const C=require('../../noon097/cable.cjs');
const fs=require('node:fs'),path=require('node:path');
const count=9,spacing=500,slack=.1,R=O.radius,T=O.period,v=2*Math.PI*R/T;
const ids=Array.from({length:count},(_,i)=>i),nom=i=>(i-4)*spacing;
const chord=s=>2*R*Math.sin(s/(2*R)),arc=d=>2*R*Math.asin(d/(2*R));
const configs=[
 {id:'solo'},
 {id:'tether',tether:true},
 {id:'relative',link:'radio',relative:true},
 {id:'radio',link:'radio'},
 {id:'optical',link:'optical'},
 {id:'tetherRadio',link:'radio',tether:true},
 {id:'independentClocks',link:'radio',clock:'independent'},
 {id:'sharedClockError',link:'radio',clock:'common'},
 {id:'sensorLoss',link:'radio',failed:true},
 {id:'relayLoss',link:'radio',failed:true,cut:true},
 {id:'tetherBearing',link:'radio',tether:true,bearing:true}
];
const links={radio:{sigmaM:.5,drop:.02},optical:{sigmaM:.05,drop:.15}};
const noiseS=.010;
function rng(state){
 return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0; return (state+.5)/4294967296};
}
function gauss(r){return Math.sqrt(-2*Math.log(r()))*Math.cos(2*Math.PI*r())}
function trajectory(offset,{tether=false,step=2,laps=4,kick=true}={}){
 const state=ids.map(i=>{
  const phi=(nom(i)+offset)/R;
  return {r:-2*R*Math.sin(phi/2)**2,s:R*Math.sin(phi),u:0,v:0};
 });
 // Cable coordinates are a common rotating orthonormal frame, with the
 // rotating derivative. The frame spin adds no endpoint separation speed.
 const length=chord(spacing)+slack;
 const bodies=ids.map(i=>({mass:.010+(tether?(i===0||i===8 ? .5:1)*length*.000001:0),x:0,z:0,vx:0,vz:0}));
 const edges=ids.slice(1).map(i=>[i-1,i,length]);
 let cable=C.create(bodies,tether?edges:[]),peak=0,worst=0;
 const N=4*Math.ceil(T/(4*step)),dt=T/N;
 const events=ids.map(()=>null),frames=[];
 for(let j=0;j<laps*N+Math.ceil(8/dt);j++){
  const t=j*dt;
  if(kick&&j===N/4){
   // A prescribed velocity change on the central member only.
   const a=state[4],angle=Math.atan2(a.s,R+a.r);
   a.u-=.001*Math.sin(angle); a.v+=.001*Math.cos(angle);
  }
  const old=state.map(a=>O.sample(a,t).y);
  for(const a of state)O.step(a,t,dt,0,0);
  if(tether){
   for(const i of ids){
    const a=state[i],b=bodies[i];
    b.x=a.r;b.z=a.s;b.vx=a.u;b.vz=a.v;
   }
   C.project(cable,dt);
   if(cable.failed)throw Error('unconverged cable step');
   peak=Math.max(peak,cable.peakN);worst=Math.max(worst,cable.maxErrorM);
   for(const i of ids){
    const a=state[i],b=bodies[i];
    a.r=b.x;a.s=b.z;a.u=b.vx;a.v=b.vz;
   }
  }
  for(const i of ids){
   const p=O.sample(state[i],(j+1)*dt);
   if(old[i]>0&&p.y<=0&&p.x<0)events[i]=t+dt*old[i]/(old[i]-p.y);
  }
  if(j+1>N&&(j+1)%N===Math.ceil(8/dt)){
   const lap=Math.floor((j+1)/N);
   if(events.some(x=>x===null||Math.abs(x-lap*T)>7))throw Error('missing passage lap '+lap+' '+JSON.stringify(events));
   const truth=state.map((a,i)=>R*Math.atan2(a.s,R+a.r)-nom(i));
   const distances=state.slice(1).map((a,i)=>Math.hypot(a.r-state[i].r,a.s-state[i].s));
   const bearings=state.slice(1).map((a,i)=>Math.atan2(a.r-state[i].r,a.s-state[i].s)+Math.atan2(state[i].s,R+state[i].r));
   frames.push({lap,truth,distances,bearings,events:events.slice()});
   events.fill(null);
  }
 }
 if(frames.length!==laps)throw Error('epoch count');
 return {frames,peakN:peak,maxViolationM:worst};
}
// Exact Gaussian message passes on a path. An absent anchor remains absent.
function combine(a,b){
 if(!a||!b)return a||b;
 const w=b.var/(a.var+b.var);
 return {mean:a.mean*w+b.mean*(1-w),var:a.var*w};
}
function forward(a,range,dir){
 return !a||!range?null:{mean:a.mean+dir*range.d,var:a.var+range.var};
}
function infer(obs,edges){
 const left=obs.map(()=>null),right=obs.map(()=>null);
 for(let i=1;i<obs.length;i++)left[i]=forward(combine(obs[i-1],left[i-1]),edges[i-1],1);
 for(let i=obs.length-2;i>=0;i--)right[i]=forward(combine(obs[i+1],right[i+1]),edges[i],-1);
 return obs.map((z,i)=>combine(combine(left[i],right[i]),z)?.mean??null);
}
function scenario(c,tracks,seeds=64){
 let sum=0,n=0,common=0,k=0,rel=0,r=0,attempts=0,ok=0,all=0,pairs=0,gap=0,peakN=0,maxViolationM=0,inversions=0;
 for(const track of tracks){
  peakN=Math.max(peakN,track.peakN);maxViolationM=Math.max(maxViolationM,track.maxViolationM);
  for(let seed=0;seed<seeds;seed++){
   // Paired noise across scenarios and the two signs of phase error.
   const g=rng(102123+seed*37),u=rng(56017+seed*1859),h=rng(84265+seed*1951);
   const angles=rng(102456+seed*131);
   const clocks=ids.map(()=>c.clock==='independent'?[.2*h()-.1,2*h()-1]:c.clock==='common'?[.1,1]:[0,0]);
   for(const f of track.frames){
    const obs=f.events.map((t,i)=>{
     const stamp=t*(1+clocks[i][1]*1e-6)+clocks[i][0]+noiseS*gauss(g);
     return c.relative||(c.failed&&i===4)?null:{mean:-v*(stamp-f.lap*T)-nom(i),var:(noiseS*v)**2};
    });
    const edges=f.distances.map((d,i)=>{
     const spec=links[c.link],loss=u(),noise=gauss(u);
     if(!spec||c.cut&&(i===3||i===4))return null;
     attempts++;
     if(loss<spec.drop)return null;
     ok++;
     const measured=d+spec.sigmaM*noise;
     if(c.bearing){
      const a=f.bearings[i]+.001*gauss(angles);
      return {d:measured*Math.cos(a)-spacing,var:(spec.sigmaM*Math.cos(a))**2+(.001*measured*Math.sin(a))**2};
     }
     return {d:arc(measured)-spacing,var:spec.sigmaM**2};
    });
    const est=infer(obs,edges);
    let e=0,m=0;
    for(const i of ids){
     all++;
     if(est[i]!==null){const err=est[i]-f.truth[i];sum+=err**2;n++;e+=err;m++}
     if(!i)continue;
     const ref=f.truth[i]-f.truth[i-1];
     gap+=ref**2;pairs++;if(ref<=-spacing)inversions++;
     const diff=c.relative?edges[i-1]?.d:(est[i]!==null&&est[i-1]!==null?est[i]-est[i-1]:null);
     if(Number.isFinite(diff)){rel+=(diff-ref)**2;r++}
    }
    if(m===count){common+=(e/m)**2;k++}
   }
  }
 }
 return {id:c.id,absoluteRMSE_m:n?Math.sqrt(sum/n):null,absoluteCoverage:n/all,
   groupMeanRMSE_m:k?Math.sqrt(common/k):null,completeEpochFraction:k/(all/count),
   relativeRMSE_m:r?Math.sqrt(rel/r):null,relativeCoverage:r/pairs,
   trueSpacingRMSE_m:Math.sqrt(gap/pairs),reversedPairFraction:inversions/pairs,cablePeakStepMean_N:peakN,maxCableViolation_m:maxViolationM,
   attemptedEdgesPerEpoch:attempts*count/all,usableEdgesPerEpoch:ok*count/all};
}
function run(){
 const cache=new Map();
 const rows=configs.map(c=>{
  const key=c.tether?'cable':'free';
  if(!cache.has(key))cache.set(key,[2000,-2000].map(d=>trajectory(d,c)));
  return scenario(c,cache.get(key));
 });
 const sensitivity=[1,.5].map(stepLimit_s=>{
  const tracks=[2000,-2000].map(offset=>trajectory(offset,{tether:true,step:stepLimit_s}));
  return {stepLimit_s,rows:configs.filter(c=>c.tether).map(c=>scenario(c,tracks))};
 });
 const result={model:'along-track estimation, no steering',count,spacing_m:spacing,initialSlack_m:slack,laps:4,impulseLap:.25,sensitivity,
  stepLimit_s:2,starts_m:[2000,-2000],seeds:64,noiseS,links,configs,rows};
 fs.writeFileSync(path.join(__dirname,'summary.json'),JSON.stringify(result,null,2)+'\n');
 const flat=[{stepLimit_s:2,rows},...sensitivity].flatMap(s=>s.rows.map(r=>({stepLimit_s:s.stepLimit_s,...r})));
 fs.writeFileSync(path.join(__dirname,'groups102.csv'),[Object.keys(flat[0]),...flat.map(Object.values)].map(q=>q.join(',')).join('\r\n')+'\r\n');
 console.log(JSON.stringify(rows.map(({id,absoluteRMSE_m,relativeRMSE_m,absoluteCoverage,trueSpacingRMSE_m})=>[id,absoluteRMSE_m,relativeRMSE_m,absoluteCoverage,trueSpacingRMSE_m])));
}
module.exports={trajectory,infer,configs,scenario,R,v,T,spacing};
if(require.main===module)run();
