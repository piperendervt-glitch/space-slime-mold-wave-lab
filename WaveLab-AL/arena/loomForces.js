/* SI diagnostics for a completed LoomPhysics run. These read the solver's
   accepted states; they never add forces or change the verdict. */
const LoomForces=(()=>{
 'use strict';
 const S=typeof LoomSearch==='undefined'?require('./loomSearch.js'):LoomSearch;
 const summaries=new WeakMap();
 const minus=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
 const norm=v=>Math.hypot(v[0],v[1],v[2]);
 // Use the same operation order as LoomSearch.score at a threshold.
 const distance=(a,b)=>Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2);
 const strain=(run,t,k)=>t/(run.stiffness*run.restLengths[k]);
 // Cache only the compact time history for a given completed entry. A fleet
 // with 32 designs does not have to keep every vector at every frame.
 function summary(entry){
  if(summaries.has(entry))return summaries.get(entry);
  const {result:r,design}=entry;
  const targets=entry.targets??r.frames[0].points;
  const stage=entry.stage??r.world;
  const score=entry.score??S.score(r,targets,stage);
  const limit=score.limit,strainLimit=S.limits(stage).strain;
  const valid=score.valid!==false;
  let maxError=0,first=null,peak=null,peakPosition=null,reentry=null;
  const events=r.frames.map((f,frame)=>{
   let d=0,unit=0,stretch=0,edge=-1;
   for(let i=0;i<targets.length;i++){
    const dist=distance(f.points[i],targets[i]);
    if(dist>d){d=dist;unit=i}
   }
   // Maximise strain, not tension: the natural lengths can differ.
   for(let k=0;k<r.restLengths.length;k++){
    const v=strain(r,f.peakTensions[k],k);
    if(v>stretch||edge<0){stretch=v;edge=k}
   }
   maxError=Math.max(maxError,d);
   // A tension-to-strain round trip can differ by one ulp from the solver's
   // maxStrain. Match its verdict at equality.
   if(Math.abs(stretch-r.maxStrain)<=4*Number.EPSILON*r.maxStrain)stretch=r.maxStrain;
   const pos=d/limit,wire=stretch/strainLimit;
   const kind=pos>1&&wire>1?'both':wire>pos?'strain':'position';
   let affected=unit;
   if(kind==='strain'&&edge>=0){
    const [a,b]=design.edges[edge];
    affected=distance(f.points[a],targets[a])>=distance(f.points[b],targets[b])?a:b;
   }
   const event={frame,time:f.time,kind,unit:affected,edge,distance:d,strain:stretch,
    worstUnit:unit,ratio:Math.max(pos,wire),positionRatio:pos,strainRatio:wire};
   if(valid&&event.ratio>1&&!first)first=event;
   // Reentry is local to this sample. It never clears an earlier violation.
   if(first&&!reentry&&event.ratio<=1)reentry=event;
   if(!peakPosition||peakPosition.distance<d)peakPosition=event;
   if(!peak||peak.ratio<event.ratio)peak=event;
   return event;
  });
  const data={targets,limit,strainLimit,valid,first,peak,peakPosition,reentry,events,maxError,maxStrain:r.maxStrain};
  summaries.set(entry,data);return data;
 }
 function inspect(entry,frame){
  const {result:r,design}=entry;
  if(!Number.isInteger(frame)||frame<0||frame>=r.frames.length)throw RangeError('保存時刻を指定してください。');
  const f=r.frames[frame],{mass:m,n}=r;
  const {targets,limit,strainLimit,valid,first,peak,peakPosition,reentry,events,maxError,maxStrain}=summary(entry);
  const current=events[frame];
  const mn2=m*n*n;
  // Local X along track, Y orbital normal, Z radial. Gravity here is the
  // first-order spatial difference, excluding the common central acceleration.
  const units=f.points.map((p,i)=>{
   const [x,y,z]=p,v=f.velocities[i],displacement=minus(p,targets[i]);
   const d=distance(p,targets[i]),speed=norm(v);
   const driftRate=d?(displacement[0]*v[0]+displacement[1]*v[1]+displacement[2]*v[2])/d:0;
   const gravity=[-mn2*x,-mn2*y,2*mn2*z];
   const centrifugal=[mn2*x,0,mn2*z];
   const tidal=[0,-mn2*y,3*mn2*z];
   const coriolis=[-2*m*n*v[2],0,2*m*n*v[0]];
   return {position:p.slice(),target:targets[i].slice(),velocity:v.slice(),displacement,
    distance:d,speed,driftRate,gravity,centrifugal,tidal,coriolis,
    tension:[0,0,0],connected:0,taut:0};
  });
  const edges=design.edges.map(([a,b],k)=>{
   const force=f.tensions[k],ab=minus(f.points[b],f.points[a]),length=norm(ab);
   units[a].connected++;units[b].connected++;
   if(force>0&&length>0){
    units[a].taut++;units[b].taut++;
    for(let axis=0;axis<3;axis++){
     const component=force*ab[axis]/length;
     units[a].tension[axis]+=component;
     units[b].tension[axis]-=component;
    }
   }
   return {a,b,length,restLength:r.restLengths[k],tension:force,
    strain:strain(r,force,k),peakStrain:strain(r,f.peakTensions[k],k)};
  });
  for(const u of units)u.net=u.tension.map((v,k)=>v+u.tidal[k]+u.coriolis[k]);
  return {units,edges,frame,time:f.time,limit,strainLimit,valid,first,peak,peakPosition,reentry,current,
   maxError,maxStrain,worstUnit:current.worstUnit,worstEdge:current.edge};
 }
 return {inspect,summary};
})();
if(typeof module!=='undefined')module.exports=LoomForces;
