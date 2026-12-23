'use strict';
// Two-body planar Moon, length unit R and time unit R/v. Sunlight rotates uniformly in the orbital plane, initially along +x.
// Sensors never receive true along-track or radial errors. No terrestrial or lunar beacons.
const fs=require('node:fs'),path=require('node:path');
const N=32,moon=1737400,R=moon+100000,mu=4.9028e12,V=Math.sqrt(mu/R),tau=2*Math.PI,T=R/V*tau;
const limb=moon/R,alpha=Math.asin(limb),area=.0512**2,mass=.010,a0=1361*area/(299792458*mass);
const authority=3*.6*a0*(1+Math.cos(alpha))/tau,accUnit=V*V/R;
const output=path.resolve(__dirname,'../../../../verify-sun097/noon-flood-20261223');
const wrap=x=>x-tau*Math.round(x/tau);
const clamp=x=>Math.min(1,Math.max(-1,x));
const inv3=(x,y)=>{let r2=x*x+y*y;return -1/(r2*Math.sqrt(r2))};
// Earth third-body acceleration, subtract the acceleration of the lunar centre.
const gmE=398600.436e9,orbitE=384400000,D=orbitE/R,eta=Math.sqrt((gmE+mu)/orbitE**3)*T/tau;
function earthAt(e){
 const x=D*Math.cos(e),y=D*Math.sin(e);
 return {x,y,ax:x/D**3,ay:y/D**3};
}
function rk(p,h,a,b,tide,E0,Em,E1){
 const {x,y,u,v}=p;
 const g1=tide===0?0:-tide*inv3(E0.x-x,E0.y-y);
 const k1=inv3(x,y),ax1=x*k1+a+(E0.x-x)*g1-tide*E0.ax,ay1=y*k1+b+(E0.y-y)*g1-tide*E0.ay,half=h/2;
 const x2=x+half*u,y2=y+half*v,u2=u+half*ax1,v2=v+half*ay1,k2=inv3(x2,y2),g2=tide===0?0:-tide*inv3(Em.x-x2,Em.y-y2),ax2=x2*k2+a+(Em.x-x2)*g2-tide*Em.ax,ay2=y2*k2+b+(Em.y-y2)*g2-tide*Em.ay;
 const x3=x+half*u2,y3=y+half*v2,u3=u+half*ax2,v3=v+half*ay2,k3=inv3(x3,y3),g3=tide===0?0:-tide*inv3(Em.x-x3,Em.y-y3),ax3=x3*k3+a+(Em.x-x3)*g3-tide*Em.ax,ay3=y3*k3+b+(Em.y-y3)*g3-tide*Em.ay;
 const x4=x+h*u3,y4=y+h*v3,u4=u+h*ax3,v4=v+h*ay3,k4=inv3(x4,y4),g4=tide===0?0:-tide*inv3(E1.x-x4,E1.y-y4);
 p.x=x+h/6*(u+2*(u2+u3)+u4);p.y=y+h/6*(v+2*(v2+v3)+v4);
 p.u=u+h/6*(ax1+2*(ax2+ax3)+x4*k4+a+(E1.x-x4)*g4-tide*E1.ax);p.v=v+h/6*(ay1+2*(ay2+ay3)+y4*k4+b+(E1.y-y4)*g4-tide*E1.ay);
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
    dv=0,ripple=300,light=1,lag=1,controlTime=180000,trace=false,sunMotion=1,responseS=0,rangeBias=0,absorb=null,rhoMax=.3,radiusM=0,kick=0,release=0,earthStrength=1,earthLongitude=0,network=null}={}){
 if(!['off','range','shadow','shared','averaged','corrected','meanRange'].includes(mode)||!Number.isInteger(lag)||lag<1||steps%64)throw Error('Options');
 if(absorb!==null&&(!Number.isFinite(absorb)||absorb<0||rhoMax<=0||rhoMax+absorb>1))throw Error('Optical fractions');
 const normal=random(seed),gapNormal=random(seed+98711),h=tau/steps,beta=V/R;
 const omega=T*sunMotion/(86400*365.25),dt=T/steps;
 const relax=responseS>0?-Math.expm1(-dt/responseS):1;
 const net=network?require('./flood.cjs').makeNetwork({...network,seed:seed+528713}):null;
 if(net&&(lag<2||mode!=='corrected'))throw Error('Allow a full lap for peer forwarding');
 const localSignal=new Float64Array(N);
 const tide=earthStrength*gmE/mu;
 const ps=Array.from({length:N},(_,i)=>{
  const target=tau*i/N,phi=target+(common+ripple*Math.cos(target))/R,w=1+dv*Math.sin(target)/V;
  const ca=Math.cos(phi),sa=Math.sin(phi),scale=1+radiusM/R;
  return {target,tx:Math.cos(target),ty:Math.sin(target),x:scale*ca,y:scale*sa,u:-sa*(w+kick/V)+ca*release/V,v:ca*(w+kick/V)+sa*release/V,signal:0,modulation:0,prev:0,fd:0,initialized:false,ingress:null,mid:null,pairs:0};
 });
 const queue=[],series=[];
 const normal64=random(82311+seed),c=Math.cos(alpha),h1=Math.sin(tau/N);
 const nominalChord=2*R*Math.sin(Math.PI/N),margins=new Float64Array(N);
 const totals=new Float64Array(N);let rawSq=0,fixedSq=0,pairsCount=0;
 let stableSteps=0,maxStepStreak=0,final30worst=0,final30speed=0,insideSteps=0;
 let maxVelLast=0,maxVelEver=0,allStable=0,maxStable=0,lastWorst=0,allInside=0,maxIndividual=0,allInsidePeak=0,sqPos=0,sqArc=0,sqS=0,sqR=0,sqG=0,sqCommon=0,n=0,worst=0,peakR=0,total=0,blocked=0,events=0,updates=0;
 const span=Math.min(30,laps);
 for(let k=0;k<laps;k++){
  // All paired records must have been acquired and relayed. lag=1 applies the last complete sample batch; lag=2 adds an orbit of transmission time.
  if(queue.length>=lag){
   const obs=queue.shift();
   if(obs&&mode!=='off'){
    updates++;
    for(let i=0;i<N;i++){
     const p=ps[i],val=obs[i];if(val===null){p.signal=0;p.initialized=false;p.fd=0;continue}
     if(!p.initialized){p.prev=val;p.initialized=true}
     const smooth=p.prev+.4*(val-p.prev);
     p.fd+=.22*((smooth-p.prev)/T-p.fd);
     p.prev=smooth;
     // Desired second derivative of mean arc error. Increased tangential velocity
     // raises the mean orbit, decreasing mean motion (near-circular approximation).
     const cmd=-(smooth/controlTime+1.7*p.fd)/controlTime;
     p.signal=clamp(cmd/(absorb===null?authority:authority*rhoMax/.3));
    }
   }
  }
  let harmonic=0;
  totals.fill(0);localSignal.fill(0);
  let lapD=0,lapSq=0,lapRad=0,lapMu=0,lapCount=0;
  for(let j=0;j<steps;j++){
   const a=j*h,instant=k*tau+a,gamma=instant*omega,cg=Math.cos(gamma),sg=Math.sin(gamma);
   const cg1=Math.cos(gamma+h*omega),sg1=Math.sin(gamma+h*omega);
   const cm=Math.cos(gamma+.5*h*omega),sm=Math.sin(gamma+.5*h*omega);
   const earth=earthLongitude+eta*instant,E0=earthAt(earth),Em=earthAt(earth+.5*h*eta),E1=earthAt(earth+h*eta);
   const tc=Math.cos(a+h),ts=Math.sin(a+h);let d2=0,v2=0;
   for(let i=0;i<N;i++){
    const p=ps[i],x=cg*p.x+sg*p.y,y=-sg*p.x+cg*p.y;
    const vx0=cg*p.u+sg*p.v+omega*y,vy0=-sg*p.u+cg*p.v-omega*x;
    // Fixed Sun-facing normal. Fraction of this time step outside the cylindrical shadow.
    let lit=1;
    if(x>0){
     const ddy=y*inv3(x,y)-2*omega*vx0+omega*omega*y;
     const y1=y+vy0*h+.5*ddy*h*h;
     if(y1>y){
      const ve=vy0+ddy*h;
      const enter=y<=-limb?(y1<=-limb?1:crossing(y,y1,vy0,ve,-limb,h)/h):0;
      const exit=y>=limb?0:(y1<=limb?1:crossing(y,y1,vy0,ve,limb,h)/h);
      lit=1-Math.max(0,Math.min(1,exit-enter));
     }
     else if(Math.abs(y)<limb)lit=0;
    }
    // Track the Sun with the hypothetical reflector. The optical command is
    // scheduled by the predicted epoch and clock only, not the truth position.
    const w=(1-omega)*h,delta=(1-omega)*(instant+clock*beta)+p.target;
    const local=delta-tau*Math.floor(delta/tau);
    const side=local<Math.PI?1:-1;
    const frac=Math.min(1,((side===1?Math.PI:tau)-local)/w);
    // Transparent version only reflects power in the favorable half orbit.
    // Absorb + reflect + transmit = 1; normal momentum coefficient = absorb + 2*reflect.
    const wanted=absorb===null?p.signal*side*(2*frac-1):
      frac*Math.max(0,p.signal*side)+(1-frac)*Math.max(0,-p.signal*side);
    const avg=responseS>0?wanted+(p.modulation-wanted)*(responseS/dt)*relax:wanted;
    p.modulation+=relax*(wanted-p.modulation);
    const coefficient=absorb===null?1.5+.3*avg:absorb+2*rhoMax*avg;
    const accel=light*lit*a0*coefficient/accUnit;
    rk(p,h,accel*cm,accel*sm,tide,E0,Em,E1);
    const ex=p.x-(p.tx*tc-p.ty*ts),ey=p.y-(p.tx*ts+p.ty*tc);
    const evx=p.u+p.y,evy=p.v-p.x;
    d2=Math.max(d2,ex*ex+ey*ey);v2=Math.max(v2,evx*evx+evy*evy);
    const xf=cg1*p.x+sg1*p.y,yf=-sg1*p.x+cg1*p.y;
    const vy1=-sg1*p.u+cg1*p.v-omega*xf;
    if(x>0&&xf>0&&yf>y){
     if(y<=-limb&&yf> -limb)p.ingress=k*tau+a+crossing(y,yf,vy0,vy1,-limb,h)+beta*(clock+noise*normal());
     if(y<=limb&&yf>limb&&p.ingress!==null){
      const out=k*tau+a+crossing(y,yf,vy0,vy1,limb,h)+beta*(clock+noise*normal());
      p.mid=-R*wrap((1-omega)*(p.ingress+out)/2+p.target);p.ingress=null;p.pairs++;events++;
     }
    }
   }
   const dm=R*Math.sqrt(d2),vm=V*Math.sqrt(v2);
   if((laps-k-(j+1)/steps)*T<=30*86400){
    final30worst=Math.max(final30worst,dm);final30speed=Math.max(final30speed,vm);
   }
   insideSteps=dm<=1000?insideSteps+1:0;
   stableSteps=dm<=1000&&vm<=.05?stableSteps+1:0;maxStepStreak=Math.max(maxStepStreak,stableSteps);
   if((j+1)%(steps/64)===0){
    const theta=(j+1)*h;
    let velNow=0,worstNow=0,mean=0,arcSq=0,radialSq=0,posSq=0,slotSq=0,prev=0,initial=0;
    for(let i=0;i<N;i++){
     const p=ps[i],v=theta+p.target;
     const e=R*wrap(Math.atan2(p.y,p.x)-v),er=R*(Math.hypot(p.x,p.y)-1);
     const xx=R*(p.x-Math.cos(v)),yy=R*(p.y-Math.sin(v));
     if(i===0)initial=e;else slotSq+=(e-prev)**2;
     prev=e;mean+=e/N;arcSq+=e*e;radialSq+=er*er;posSq+=xx*xx+yy*yy;
     peakR=Math.max(peakR,Math.abs(er));worstNow=Math.max(worstNow,xx*xx+yy*yy);
     const ux=V*(p.u+p.y),uy=V*(p.v-p.x);velNow=Math.max(velNow,ux*ux+uy*uy);
    }
    slotSq+=(initial-prev)**2;
    lapSq+=posSq/N;lapRad+=radialSq/N;lapMu+=mean;lapD+=slotSq/N;lapCount++;
    maxVelEver=Math.max(maxVelEver,velNow);allStable=worstNow<=1e6&&velNow<=.05**2?allStable+1:0;maxStable=Math.max(maxStable,allStable);
    maxIndividual=Math.max(maxIndividual,worstNow);allInside=worstNow<=1e6?allInside+1:0;allInsidePeak=Math.max(allInsidePeak,allInside);
    if(k>=laps-span){lastWorst=Math.max(lastWorst,worstNow);maxVelLast=Math.max(maxVelLast,velNow);
     sqPos+=posSq/N;sqArc+=arcSq/N;sqR+=radialSq/N;sqG+=slotSq/N;
     sqCommon+=mean**2;sqS+=Math.max(0,arcSq/N-mean**2);n++;
     worst=Math.max(worst,Math.abs(mean));
    }
    for(let i=0;i<N;i++){
     const p=ps[i],q=ps[(i+1)%N],dx=q.x-p.x,dy=q.y-p.y;
     // One scalar chord per nearest link per sample. Reference direction uses the
     // predicted phase and local clock. Project all 64 samples per lap.
     const d=R*Math.sqrt(dx*dx+dy*dy)+rangeSigma*normal64()+rangeBias*Math.sin(theta+p.target+Math.PI/N-omega*(k*tau+theta));
     const err=d-nominalChord;
     totals[i]+=err/64;
     const projected=2*err*Math.sin(theta+p.target+Math.PI/N-omega*(k*tau+theta)+(1-omega)*beta*clock)/(64*N*h1);
     harmonic+=projected;localSignal[i]+=projected;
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
  // Only the individual chord summary, local paired timing and local projection are sent.
  // The global estimator above is retained for diagnostic comparison only.
  if(net&&complete){
    const local=net.apply(ps.map((p,i)=>[totals[i],p.mid,localSignal[i]*(c+1/c)]));
    queue.push(local);
  }else queue.push(net?null:snapshot);
  if(trace)series.push({lap:k+1,days:T*(k+1)/86400,commonM:lapMu/lapCount,rmsM:Math.sqrt(lapSq/lapCount),gapM:Math.sqrt(lapD/lapCount),radialM:Math.sqrt(lapRad/lapCount),measuredM:mean,correctedM:corrected,harmonic,avgSignal:ps.reduce((s,p)=>s+p.signal/N,0)});
 }
 if(!Number.isFinite(sqPos)||peakR>=100000||blocked)throw Error('Out of model domain');
 return {...(net?net.metrics():{}),earthStrength,earthLongitude,final30worst,final30speed,
  stableEndDays:Math.max(0,stableSteps-1)*dt/86400,bestStableDays:Math.max(0,maxStepStreak-1)*dt/86400,
  inEndDays:Math.max(0,insideSteps-1)*dt/86400,radiusM,kick,release,absorb,rhoMax,maxVelLast:Math.sqrt(maxVelLast),maxVelEver:Math.sqrt(maxVelEver),stableTailD:Math.max(0,allStable-1)*T/(64*86400),maxStableD:Math.max(0,maxStable-1)*T/(64*86400),sunMotion,responseS,rangeBias,mode,common,noise,clock,rangeSigma,dv,seed,steps,laps,span,light,lag,controlTime,ripple,events,updates,
  rawRmsM:Math.sqrt(rawSq/pairsCount),correctedRmsM:Math.sqrt(fixedSq/pairsCount),targetRmsM:Math.sqrt(sqPos/n),alongRmsM:Math.sqrt(sqArc/n),commonRmsM:Math.sqrt(sqCommon/n),relativeRmsM:Math.sqrt(sqS/n),
  gapRmsM:Math.sqrt(sqG/n),radialRmsM:Math.sqrt(sqR/n),worstTargetLastM:Math.sqrt(lastWorst),worstTargetEverM:Math.sqrt(maxIndividual),terminalUnderKmLaps:Math.max(0,allInside-1)/64,longestUnderKmLaps:Math.max(0,allInsidePeak-1)/64,peakR,worstCommonM:worst,blocked,total,...(trace?{series}:{})};
}
module.exports={run,T,N,mu,V,authority,output,gaps,wrap,R};