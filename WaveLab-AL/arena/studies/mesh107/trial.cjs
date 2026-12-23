'use strict';
const {T,R,V,D,make,rk4,initial,energy,radiation}=require('./plant.cjs');
const {zeroTime}=require('../research098/rigid101/closed.cjs');
const {sin,cos,hypot,PI,abs,max,min}=Math;
function trial(opts={}){
 const m=make(opts),{p,ctrl,G}=m,s=initial(m),step=rk4(m);
 const N=Math.ceil(T/p.step),dt=T/N,total=N*p.laps,from=max(0,total-N*10);
 const kick=Math.round(p.at*N);
 const trace=[],profile=[];
 let maxPixel=0,maxTravel=0,inc=0;
 let shift=0,shiftAfter=0,shiftMax=0;
 let peakM=0,peakV=0,maxAxis=0,tailAxis=0,tailRate=0,first=null,lastBad=null,maxNormal=0;
 let tailRoll=0,maxTA=0,maxWeb=0,maxBall=0,axisPeak=0,perLap=0,speedLap=0,angle=0,speed=0,err=0,rate=0;
 const omega=2*PI/T;
 for(let j=0;j<=total;j++){
  const t=j*dt;
  if(j===kick){
    if(p.kickSpin)for(let k=0;k<3;k++)s[10+k]+=p.kickSpin[k]*D;
    const scale=p.dv*.001/hypot(s[0],s[1]);
    s[3]-=scale*s[1];s[4]+=scale*s[0];
    s[5]+=(p.normal||0)*.001;
  }
  const a=omega*((j%N)*dt),c=cos(a),b=sin(a);
  err=hypot(s[0]+R*c,s[1]+R*b,s[2]);speed=hypot(s[3]-V*b,s[4]+V*c,s[5])*1e3;
  angle=2*Math.asin(min(1,Math.sqrt(s[8]*s[8]+s[9]*s[9])))/D;
  rate=Math.sqrt(s[11]*s[11]+s[12]*s[12])/D;
  const roll=2*Math.atan2(s[7]*Math.sign(s[6]),abs(s[6]))/D;
  if(!Number.isFinite(angle+err+speed+s[20]+s[21]))throw Error('nonfinite at '+j);
  if(angle<.1&&first===null)first=j/N;
  if(angle>.1||rate>.0001)lastBad=j/N;
  maxAxis=max(maxAxis,angle);axisPeak=max(axisPeak,angle);perLap=max(perLap,err);speedLap=max(speedLap,speed);
  maxTA=max(maxTA,s[13],s[14]);maxWeb=max(maxWeb,s[20]);maxBall=max(maxBall,s[21]);
  if(j>=from){
    tailAxis=max(tailAxis,angle);tailRate=max(tailRate,rate);tailRoll=max(tailRoll,abs(roll));
    peakM=max(peakM,err);peakV=max(peakV,speed);maxNormal=max(maxNormal,abs(s[2]));
  }
  if(j>0&&j%N===0){profile.push([j/N,axisPeak,perLap,speedLap]);axisPeak=perLap=speedLap=0}
  if(p.measure||p.trace){
    const lit=s[0]<=0||s[1]**2+s[2]**2>=1737400**2;
    const bx=1-2*(s[8]**2+s[9]**2),by=2*(s[7]*s[8]-s[6]*s[9]),bz=2*(s[7]*s[9]+s[6]*s[8]),q=m.flux;
    inc=Math.atan2(by,bx)/D;
    radiation(s,m,+lit,bx,by,bz,q);
    shift=hypot(q[16],q[17]);
    for(let h=29;h<37;h++)maxPixel=max(maxPixel,s[h]);
    for(let h=12;h<16;h++)maxTravel=max(maxTravel,abs(q[h]));
    shiftMax=max(shiftMax,shift);
    if(j>=kick)shiftAfter=max(shiftAfter,shift);
  }
  if(p.trace&&(j%N===0||j===kick||j%Math.ceil(N/48)===0)){
    trace.push([j/N,err,speed,angle,rate,roll,ctrl.route,s[13],s[14],s[16],s[17],(s[18]-s[19])/ctrl.capacity,
      s[20],s[21],+(s[0]<=0||s[1]**2+s[2]**2>=1737400**2),...s.slice(6,10),shift,m.flux[16],m.flux[17],s[29],s[30],m.flux[12],inc].map(x=>+x.toFixed(7)));
  }
  if(j===total)break;
  const y0=s[1],v0=s[4];
  step(s,t,dt);
  if(s[0]<0&&y0>0&&s[1]<=0)ctrl.alignment(t+zeroTime(y0,s[1],v0,s[4],dt));
 }
 if(ctrl.events.length!==p.laps)throw Error('incomplete observations '+ctrl.events.length);
 const delta=ctrl.events.slice(-10).map(v=>abs(v.deltaK));
 const q={peakM,peakV,orbit:peakM<=1000&&peakV<=50,maxAxis,tailAxis,tailRate,tailRoll,first,lastBad,aligned:tailAxis<=.1&&tailRate<=.0001,
  maxNormal,endM:err,endV:speed,endAxis:angle,webJ:s[22],memoryJ:s[23],absorbedJ:s[24],thermalResidual:energy(s,m)-s[24]+s[25],
  opticalResidual:s[26]-s[24]-s[27]-s[28],maxTA,maxWeb,maxBall,minDeltaK:min(...delta),maxDeltaK:max(...delta),
  d_mm:G.d_mm,com_mm:G.com_mm,dt};
 q.both=q.orbit&&q.aligned;
 q.inField=maxAxis<=m.ink.validAngle;
 if(p.measure||p.trace)Object.assign(q,{shiftMax,shiftAfter,maxPixel,maxTravel});
 if(!p.trace)return q;
 return {q,profile,trace,events:ctrl.events,geometry:G};
}
module.exports={trial};
