'use strict';
const {make,compile,step,refresh}=require('./body.cjs');
const {shape:build,newSensor}=require('./peer.cjs');
const cable=require('./longCable.cjs');
const day=86400,cache=new Map();
const axes={ahead:[1,0],behind:[-1,0],sunward:[0,-1],outward:[0,1],center:[0,0],aheadOut:[Math.SQRT1_2,Math.SQRT1_2],behindIn:[-Math.SQRT1_2,-Math.SQRT1_2],aheadIn:[Math.SQRT1_2,-Math.SQRT1_2],behindOut:[-Math.SQRT1_2,Math.SQRT1_2]};
function model(g,res,levels){
 const k=JSON.stringify([g,res,levels]);
 if(!cache.has(k)){
  if(cache.size>=20)cache.delete(cache.keys().next().value);
  cache.set(k,compile(g,res,levels));
 }
 return cache.get(k);
}
function fly(job,signal){
 const {cfg,days=365,dt=30,res=720,levels=4,mode='free',dir,dv=0,radial=0,shiftKm=2000,light=1,track=false}=job;
 if(!axes[dir]||!Number.isInteger(days*day/dt)||day%dt!==0)throw Error('Invalid trial');
 const {layout,spacingM,lineMg,genomes,pitch=0,spin=0,ballast=false}=cfg;
 const shape=build(ballast?layout.slice(1):layout,spacingM,lineMg);
 const dx=shiftKm*1000*axes[dir][0],dz=shiftKm*1000*axes[dir][1];
 const ps=shape.points.map(({x,z,extraMass},i)=>{
  const g=genomes[i%genomes.length];const sign=i%2?-1:1;
  return make({g,model:model(g,res,levels),x:dx+x,z:dz+z,vx:dv,vz:radial,mode,extraMass,
   pitch:pitch*sign,spin:spin*sign,light});
 });
 const n=ps.length,mass=ps.reduce((s,p)=>s+p.mass,0),edges=ballast?[]:shape.edges;
 const local=newSensor(ps,cfg,job.peer||{});
 const line=edges.length?cable.create(ps,edges):null;
 const count=days*day/dt,px=new Float64Array(n),pz=new Float64Array(n);
 let minPair2=Infinity,maxSpan2=0,startSpan2=0,min=Infinity,max=0,entry=null,enterAt=null,prevD=Infinity,exits=0;
 let longest=0,slowStart=null,maxSlow=0,minSpeed=Infinity,endD=0,endV=0,firstSlow=null;
 let endX=0,endZ=0,maxSpin=0,cut=null,t=0,closestDay=0,everWide=false,trace=[],insideAllStart=null,longestAll=0;
 const threshold=1000;
 for(let k=0;k<=count;k++){
  if((k&8191)===0&&signal&&Atomics.load(signal,0)!==0){cut='stop';break}
  t=k*dt;
  if(k>0){
   for(let i=0;i<n;i++)step(ps[i],dt);
   if(line&&cable.project(line,dt))for(let i=0;i<n;i++)refresh(ps[i]);
   if(line&&line.failed){cut='projection';break}
  }
  let sx=0,sz=0,svx=0,svz=0,allIn=true;
  for(let i=0;i<n;i++){
   const p=ps[i],w=p.mass;
   sx+=p.x*w;sz+=p.z*w;svx+=p.vx*w;svz+=p.vz*w;
   maxSpin=Math.max(maxSpin,Math.abs(p.omega));
   if(p.x*p.x+p.z*p.z>1e12)allIn=false;
   for(let j=0;j<i;j++){
    const x=p.x-ps[j].x,z=p.z-ps[j].z,r2=x*x+z*z;
    if(r2>maxSpan2)maxSpan2=r2;
    if(r2<minPair2)minPair2=r2;
    // Closest approach on the chord, including a transit between two steps.
    if(k>0){
     const u=px[i]-px[j],v=pz[i]-pz[j],a=x-u,b=z-v,ab=u*a+v*b;
     if(ab<0&&ab+a*a+b*b>0){
      const f=-ab/(a*a+b*b),nx=u+f*a,nz=v+f*b;
      minPair2=Math.min(minPair2,nx*nx+nz*nz);
     }
    }
   }
  }
  if(!k)startSpan2=maxSpan2;
  for(let i=0;i<n;i++){px[i]=ps[i].x;pz[i]=ps[i].z}
  const x=sx/mass,z=sz/mass,vx=svx/mass,vz=svz/mass;
  const d=Math.sqrt(x*x+z*z)/1000,v=Math.sqrt(vx*vx+vz*vz);
  if(!Number.isFinite(d+v+maxSpin)){cut='nonfinite';break}
  if(maxSpin>.015){cut='spin';break}
  if(minPair2<.1*.1){cut='close';break}
  if(maxSpan2>9*startSpan2)everWide=true;
  if(d<min){min=d;closestDay=t/day}
  max=Math.max(d,max);minSpeed=Math.min(minSpeed,v);endD=d;endV=v;endX=x/1000;endZ=z/1000;
  if(track&&t%day===0)trace.push([t/day,endX,endZ,v,Math.sqrt(maxSpan2)/1000]);
  if(d<=threshold&&enterAt===null){
   enterAt=k===0?0:t-dt+dt*(prevD-threshold)/(prevD-d);
   if(entry===null)entry=enterAt/day;
  }
  if(d>threshold&&enterAt!==null){
   const left=t-dt+dt*(threshold-prevD)/(d-prevD);
   longest=Math.max(longest,left-enterAt);enterAt=null;exits++;
  }
  if(enterAt!==null)longest=Math.max(longest,t-enterAt);
  if(d<=threshold&&v<=.05){
   if(slowStart===null)slowStart=t;
   maxSlow=Math.max(maxSlow,t-slowStart);
   if(firstSlow===null&&maxSlow>=30*day)firstSlow=t/day;
  }else slowStart=null;
  if(allIn){
   if(insideAllStart===null)insideAllStart=t;
   longestAll=Math.max(longestAll,t-insideAllStart);
  }else insideAllStart=null;
  prevD=d;
  if(t%1800===0&&k<count)local.tick();
 }
 const tail=enterAt===null?0:(t-enterAt)/day,tailSlow=slowStart===null?0:(t-slowStart)/day;
 const held=longest>=30*day,settled=tailSlow>=30&&!everWide&&insideAllStart!==null&&t-insideAllStart>=30*day;
 return {...local.metrics(),dir,dv,radial,mode,shiftKm,light,days,dt,res,levels,n,mass,cut,elapsed:t/day,
  minKm:min,closestDay,maxKm:max,endKm:endD,endX,endZ,endMps:endV,minMps:minSpeed,entry,longestD:longest/day,tailD:tail,
  exits,firstSlow,maxSlowD:maxSlow/day,slowTailD:tailSlow,allD:longestAll/day,
  held:cut?null:held,settled:cut?null:settled,wide:everWide,maxSpin,spanKm:Math.sqrt(maxSpan2)/1000,
  spread:n>1?Math.sqrt(maxSpan2/startSpan2):1,closestM:n>1?Math.sqrt(minPair2):null,
  projectionReason:line?.reason||null,maxVelErr:line?.maxVelocityError||0,peakN:line?.peakN||0,errM:line?.maxErrorM||0,taut:line?.tautSteps/(t/dt||1)||0,...(track?{trace}:{})};
}
module.exports={fly,axes};