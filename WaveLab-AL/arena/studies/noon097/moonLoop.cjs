'use strict';
// Two-body planar Moon, length unit R and time unit R/v. Inertial sunlight along +x.
// Sensors never receive true along-track or radial errors. No terrestrial or lunar beacons.
const fs=require('node:fs'),path=require('node:path');
const N=32,moon=1737400,R=moon+100000,mu=4.9028e12,V=Math.sqrt(mu/R),tau=2*Math.PI,T=R/V*tau;
const limb=moon/R,alpha=Math.asin(limb),area=.0512**2,mass=.010,a0=1361*area/(299792458*mass);
const authority=3*.6*a0*(1+Math.cos(alpha))/tau,accUnit=V*V/R;
const output=path.resolve(__dirname,'../../../../verify-sun097/noon-loop-20261223');
const wrap=x=>x-tau*Math.round(x/tau);
const clamp=x=>Math.min(1,Math.max(-1,x));
const inv3=(x,y)=>{let r2=x*x+y*y;return -1/(r2*Math.sqrt(r2))};
function rk(p,h,a){
 const {x,y,u,v}=p;
 const k1=inv3(x,y),ax1=x*k1+a,ay1=y*k1,half=h/2;
 const x2=x+half*u,y2=y+half*v,u2=u+half*ax1,v2=v+half*ay1,k2=inv3(x2,y2),ax2=x2*k2+a,ay2=y2*k2;
 const x3=x+half*u2,y3=y+half*v2,u3=u+half*ax2,v3=v+half*ay2,k3=inv3(x3,y3),ax3=x3*k3+a,ay3=y3*k3;
 const x4=x+h*u3,y4=y+h*v3,u4=u+h*ax3,v4=v+h*ay3,k4=inv3(x4,y4);
 p.x=x+h/6*(u+2*(u2+u3)+u4);p.y=y+h/6*(v+2*(v2+v3)+v4);
 p.u=u+h/6*(ax1+2*(ax2+ax3)+x4*k4+a);p.v=v+h/6*(ay1+2*(ay2+ay3)+y4*k4);
}
function crossing(y0,y1,v0,v1,limit,h){
 let u=(limit-y0)/(y1-y0);
 for(let k=0;k<3;k++){
  const m0=h*v0,m1=h*v1,delta=y1-y0;
  const a=m0+m1-2*delta,b=3*delta-2*m0-m1;
  u-=(y0-limit+u*(m0+u*(b+u*a)))/(m0+u*(2*b+3*a*u));
 }
 return h*u;
}
function random(seed){
 let s=seed>>>0;
 function r(){s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}
 return ()=>Math.sqrt(-2*Math.log(1-r()))*Math.cos(tau*r());
}
function gaps(positions,normal,sigma){
 // Ordering is known; signed short arcs are estimated from scalar ranges.
 const raw=positions.map((p,i)=>{
  const q=positions[(i+1)%N];
  const d=R*Math.hypot(q.x-p.x,q.y-p.y)+sigma*normal();
  if(!(d>0&&d<2*R))throw Error('Invalid link');
  return R*(2*Math.asin(d/(2*R))-tau/N);
 });
 const correction=raw.reduce((s,x)=>s+x,0)/N;
 const phase=[0];
 for(let i=1;i<N;i++)phase.push(phase[i-1]+raw[i-1]-correction);
 const mean=phase.reduce((s,x)=>s+x,0)/N;
 return phase.map(x=>x-mean);
}
function run({mode='shared',common=2000,steps=2048,laps=180,noise=.1,clock=0,rangeSigma=1,seed=551,
    dv=0,ripple=300,light=1,lag=1,controlTime=180000,trace=false}={}){
 if(!['off','range','shadow','shared','averaged','corrected','meanRange'].includes(mode)||!Number.isInteger(lag)||lag<1||steps%N)throw Error('Options');
 const normal=random(seed),gapNormal=random(seed+98711),h=tau/steps,beta=V/R;
 const ps=Array.from({length:N},(_,i)=>{
  const target=tau*i/N,phi=target+(common+ripple*Math.cos(target))/R,w=1+dv*Math.sin(target)/V;
  const x=Math.cos(phi),y=Math.sin(phi);
  return {target,x,y,u:-y*w,v:x*w,signal:0,prev:0,fd:0,initialized:false,ingress:null,mid:null,pairs:0};
 });
 const queue=[],series=[];
 const normal64=random(82311+seed),c=Math.cos(alpha),h1=Math.sin(tau/N);
 const nominalChord=2*R*Math.sin(Math.PI/N),margins=new Float64Array(N);
 const totals=new Float64Array(N);let rawSq=0,fixedSq=0,pairsCount=0;
 let sqPos=0,sqArc=0,sqS=0,sqR=0,sqG=0,sqCommon=0,n=0,worst=0,peakR=0,total=0,blocked=0,events=0,updates=0;
 const span=Math.min(30,laps);
 for(let k=0;k<laps;k++){
  // All paired records must have been acquired and relayed. One lap delay in shared cases.
  if(queue.length>=lag){
   const obs=queue.shift();
   if(obs&&mode!=='off'){
    updates++;
    for(let i=0;i<N;i++){
     const p=ps[i],val=obs[i];
     if(!p.initialized){p.prev=val;p.initialized=true}
     const smooth=p.prev+.4*(val-p.prev);
     p.fd+=.22*((smooth-p.prev)/T-p.fd);
     p.prev=smooth;
     // Desired second derivative of mean arc error. Increased tangential velocity
     // raises the mean orbit, decreasing mean motion (near-circular approximation).
     const cmd=-(smooth/controlTime+1.7*p.fd)/controlTime;
     p.signal=clamp(cmd/authority);
    }
   }
  }
  let harmonic=0;
  totals.fill(0);
  let lapD=0,lapSq=0,lapRad=0,lapMu=0,lapCount=0;
  for(let j=0;j<steps;j++){
   const a=j*h;
   for(let i=0;i<N;i++){
    const p=ps[i],x=p.x,y=p.y,vy0=p.v;
    // Fixed Sun-facing normal. Fraction of this time step outside the cylindrical shadow.
    let lit=1;
    if(x>0){
     const y1=y+p.v*h+.5*y*inv3(x,y)*h*h;
     if(y1>y){
      const ve=p.v+y*inv3(x,y)*h;
      const enter=y<=-limb?(y1<=-limb?1:crossing(y,y1,p.v,ve,-limb,h)/h):0;
      const exit=y>=limb?0:(y1<=limb?1:crossing(y,y1,p.v,ve,limb,h)/h);
      lit=1-Math.max(0,Math.min(1,exit-enter));
     }
     else if(Math.abs(y)<limb)lit=0;
    }
    const side=((j+i*(steps/N)+steps*clock/T)%steps)<steps/2?1:-1;
    const reflectance=.5+.3*p.signal*side;
    const ax=light*lit*a0*(1+reflectance)/accUnit;
    rk(p,h,ax);
    if(x>0&&p.x>0&&p.y>y){
     if(y<=-limb&&p.y> -limb)p.ingress=k*tau+a+crossing(y,p.y,vy0,p.v,-limb,h)+beta*(clock+noise*normal());
     if(y<=limb&&p.y>limb&&p.ingress!==null){
      const out=k*tau+a+crossing(y,p.y,vy0,p.v,limb,h)+beta*(clock+noise*normal());
      p.mid=-R*wrap((p.ingress+out)/2+p.target);p.ingress=null;p.pairs++;events++;
     }
    }
   }
   if((j+1)%(steps/64)===0){
    const theta=(j+1)*h;
    let mean=0,arcSq=0,radialSq=0,posSq=0,slotSq=0,prev=0,initial=0;
    for(let i=0;i<N;i++){
     const p=ps[i],v=theta+p.target;
     const e=R*wrap(Math.atan2(p.y,p.x)-v),er=R*(Math.hypot(p.x,p.y)-1);
     const xx=R*(p.x-Math.cos(v)),yy=R*(p.y-Math.sin(v));
     if(i===0)initial=e;else slotSq+=(e-prev)**2;
     prev=e;mean+=e/N;arcSq+=e*e;radialSq+=er*er;posSq+=xx*xx+yy*yy;
     peakR=Math.max(peakR,Math.abs(er));
    }
    slotSq+=(initial-prev)**2;
    lapSq+=posSq/N;lapRad+=radialSq/N;lapMu+=mean;lapD+=slotSq/N;lapCount++;
    if(k>=laps-span){
     sqPos+=posSq/N;sqArc+=arcSq/N;sqR+=radialSq/N;sqG+=slotSq/N;
     sqCommon+=mean**2;sqS+=Math.max(0,arcSq/N-mean**2);n++;
     worst=Math.max(worst,Math.abs(mean));
    }
    for(let i=0;i<N;i++){
     const p=ps[i],q=ps[(i+1)%N],dx=q.x-p.x,dy=q.y-p.y;
     // One scalar chord per nearest link per sample. Reference direction uses the
     // predicted phase and local clock. Project all 64 samples per lap.
     const d=R*Math.sqrt(dx*dx+dy*dy)+rangeSigma*normal64();
     const err=d-nominalChord;
     totals[i]+=err/64;
     harmonic+=2*err*Math.sin(theta+p.target+Math.PI/N+beta*clock)/(64*N*h1);
     const c=clamp(-(p.x*dx+p.y*dy)/(dx*dx+dy*dy)),u=Math.max(0,c);
     if((p.x+u*dx)**2+(p.y+u*dy)**2<=limb**2)blocked++;
     total++;
    }
   }
  }
  const rel=gaps(ps,gapNormal,rangeSigma),complete=ps.every(p=>p.mid!==null);
  const mean=complete?ps.reduce((s,p)=>s+p.mid/N,0):null;
  // First-order correction for a nearly circular common eccentricity.
  // Eclipse midpoint bias is -R e_y (cos(alpha)+1/cos(alpha)).
  const corrected=complete?mean+(c+1/c)*harmonic:null;
  const closure=totals.reduce((a,b)=>a+b,0)/N;
  margins[0]=0;
  for(let i=1;i<N;i++)margins[i]=margins[i-1]+(totals[i-1]-closure)/Math.cos(Math.PI/N);
  const avg=margins.reduce((s,x)=>s+x,0)/N;
  const avgRel=Array.from(margins,x=>x-avg);
  if(complete){
   const truth=lapMu/lapCount; // Scoring only.
   rawSq+=(mean-truth)**2;fixedSq+=(corrected-truth)**2;pairsCount++;
  }
  const snapshot=mode==='range'?rel:mode==='meanRange'?avgRel:!complete?null:
   mode==='shadow'?ps.map(p=>p.mid):mode==='shared'?rel.map(v=>v+mean):
   avgRel.map(v=>v+(mode==='corrected'?corrected:mean));
  queue.push(snapshot);
  if(trace)series.push({lap:k+1,days:T*(k+1)/86400,commonM:lapMu/lapCount,rmsM:Math.sqrt(lapSq/lapCount),gapM:Math.sqrt(lapD/lapCount),radialM:Math.sqrt(lapRad/lapCount),measuredM:mean,correctedM:corrected,harmonic,avgSignal:ps.reduce((s,p)=>s+p.signal/N,0)});
 }
 if(!Number.isFinite(sqPos)||peakR>=100000||blocked)throw Error('Out of model domain');
 return {mode,common,noise,clock,rangeSigma,dv,seed,steps,laps,span,light,lag,controlTime,ripple,events,updates,
  rawRmsM:Math.sqrt(rawSq/pairsCount),correctedRmsM:Math.sqrt(fixedSq/pairsCount),targetRmsM:Math.sqrt(sqPos/n),alongRmsM:Math.sqrt(sqArc/n),commonRmsM:Math.sqrt(sqCommon/n),relativeRmsM:Math.sqrt(sqS/n),
  gapRmsM:Math.sqrt(sqG/n),radialRmsM:Math.sqrt(sqR/n),peakR,worstCommonM:worst,blocked,total,...(trace?{series}:{})};
}
module.exports={run,T,N,mu,V,authority,output,gaps,wrap,R};