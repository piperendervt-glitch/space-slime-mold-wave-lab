'use strict';
// Coordinates x (prograde), z (outward) in the frame co-rotating with the target.
// Speeds in m/s, distances in km. No state is fed back to the optical controller.
const day=86400;
const directions=[
 ['ahead',2000,0], ['behind',-2000,0], ['outward',0,2000], ['sunward',0,-2000], ['center',0,0]
];
const radius=1000, stayDays=30, days=1096;
function monitor(){
 let prevT=-1, prevD, entered=null, insideSince=null, exits=0, firstHold=null;
 let min=Infinity, atMin, longest=0, total=0, vxEnd,vzEnd, endD;
 const daily=[];
 function visit(t,d,x,z,vx,vz){
  if(t===0){
   if(d<=radius) entered=insideSince=0;
  }else if((d<=radius)!==(prevD<=radius)){
   const at=prevT+(t-prevT)*(radius-prevD)/(d-prevD);
   if(d<=radius){
    if(entered===null)entered=at;
    insideSince=at;
   }else{
    finishInterval(at);insideSince=null;exits++;
   }
  }
  if(d<min){min=d;atMin=t}
  prevT=t;prevD=d;endD=d;vxEnd=vx;vzEnd=vz;
  if(t===daily.length*day)daily.push([x/1000,z/1000,vx,vz]);
 }
 function finishInterval(t){
  const elapsed=t-insideSince;
  total+=elapsed;
  if(elapsed>longest)longest=elapsed;
  if(firstHold===null&&elapsed>=stayDays*day) firstHold=insideSince+stayDays*day;
 }
 function result(cut=false){
  const tail=insideSince===null?0:prevT-insideSince;
  if(insideSince!==null)finishInterval(prevT);
  const complete=!cut&&prevT===days*day;
  return {durationD:prevT/day,complete,firstEntryD:entered===null?null:entered/day,
   minKm:min,minDay:atMin/day,longestD:longest/day,totalD:total/day,exits,tailD:tail/day,
   first30D:firstHold===null?null:firstHold/day,held30:complete?longest>=stayDays*day:null,
   final30:complete?tail>=stayDays*day:null,endKm:endD,endMps:Math.hypot(vxEnd,vzEnd),daily};
 }
 return {visit,result};
}
function pair(a,b){
 // Compare with a simultaneous unperturbed trajectory in the same mode.
 // Daily sampling is diagnostic only. It does not determine entry or dwell.
 if(!a.complete||!b.complete)return {pairEndKm:null,pairLast30RmsKm:null};
 if(a.daily.length!==days+1||b.daily.length!==days+1)throw Error('Incomplete daily history');
 const squares=a.daily.slice(-31).map(([x,z],i)=>{
  const [u,v]=b.daily[days-30+i];return (x-u)**2+(z-v)**2;
 });
 return {pairEndKm:Math.sqrt(squares.at(-1)),pairLast30RmsKm:Math.sqrt(squares.reduce((s,v)=>s+v,0)/31)};
}
module.exports={monitor,pair,day,days,directions,radius,stayDays};