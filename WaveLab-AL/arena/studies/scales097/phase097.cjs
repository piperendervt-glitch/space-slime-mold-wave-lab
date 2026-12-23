'use strict';
// Solar-scale experiment, local clock plus eclipse edges. No external sensors in this experiment.
// Only time stamps pass to the controller. Local noon = the illuminated lunar
// disk centre passes the anti-solar axis (x < 0). Shadow times alone are biased by eccentricity.
const M=require('./model.js'),O=require('./orbit.js');
const period=O.period, n=2*Math.PI/period, circularSpeed=n*O.radius;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const nominal={mode:'sense',offset:2000,laps:80,step:2,bias:52,gain:.026,damp:.36,span:40,unit:5,
  clock:0,ppm:0,jitter:0,seed:8043,fixed:52,web:.5};
const cosine=Math.sqrt(1-(1737400/O.radius)**2), coeff=cosine+1/cosine;
function estimator(p) {
  let cycle=0,prior=null;
  return (tin,tout,noon)=>{
    const mid=(tin+tout)*.5;
    // Counted crossings since deployment at nominal phase zero. Absorb the small timing
    // displacement into an estimate of phase error; this is not a full orbit estimate.
    const shadow=-circularSpeed*(mid-(cycle+.5)*period);
    // For near-circular free motion the oscillatory terms are r=A cos+B sin,
    // s=D-2A sin+2B cos. The noon reading is D+2B, shadow is D-(c+1/c)B.
    // Weighted sum cancels B to first order. Observations are a half-orbit apart.
    const meridian=noon===null?null:-circularSpeed*(noon-cycle*period);
    const e=p.mode==='sense'&&meridian!==null?(2*shadow+coeff*meridian)/(2+coeff):shadow;
    const delta=prior===null?0:e-prior;
    prior=e;cycle++;
    const u=p.mode==='fixed'?p.fixed:clamp(p.bias-p.span*Math.tanh((p.gain*e+p.damp*delta)/p.unit),0,100);
    return {e,delta,u,meridian,shadow};
  };
}
function run(options={}) {
  const p={...nominal,...options};
  if (!['sense','shadow','fixed'].includes(p.mode)||!Number.isInteger(p.laps)||p.laps<10||p.laps>300||
    !(p.step>=.25&&p.step<=2)||!(Math.abs(p.offset)<=5000)||!(p.unit>0)||!(p.jitter>=0)||
    Object.keys(nominal).some(key=>key!=='mode'&&!Number.isFinite(p[key]))) throw Error('Invalid phase trial');
  const N=Math.ceil(period/p.step),dt=period/N;
  const f=p.offset/O.radius;
  const st={r:-2*O.radius*Math.sin(f*.5)**2,s:O.radius*Math.sin(f),u:0,v:0};
  const k=M.prepare({route:p.mode==='fixed'?p.fixed:p.bias,web:p.web});
  const s=M.initial(k),sense=estimator(p),peakW=k.webP*k.p.efficiency*.01;
  let seed=p.seed>>>0;
  const stamp=t=>{
    seed=(Math.imul(1664525,seed)+1013904223)>>>0;
    return t*(1+p.ppm*1e-6)+p.clock+(seed/2147483648-1)*p.jitter;
  };
  let tin=null,noon=null,route=k.p.route,last=null,first=null,tailMax=0,tailSpeed=0,tailStart=null;
  const series=[],events=[],trace=[];
  const move=(t,h,lit)=>{
    if(h<=0)return;
    const m=M.advance(k,s,lit,h);
    O.step(st,t,h,m.fx/M.mass,m.fy/M.mass);
  };
  function measure(t,j) {
    const a=O.sample(st,t);
    if(a.error<=1000) {
      if(first===null) first=t/period;
      if(tailStart===null)tailStart=t/period;
    } else tailStart=null;
    if(t>=(p.laps-10)*period-1e-6) {tailMax=Math.max(tailMax,a.error);tailSpeed=Math.max(tailSpeed,a.speed)}
    if (j%N===0||j%N%Math.ceil(N/24)===0)trace.push([j/N,a.error,a.speed*1000,route,s.a/M.rad,s.b/M.rad]);
    if(j%N===0)series.push({lap:j/N,route,estimate:last?.e??null,along:a.along,radial:a.radial,error:a.error,speed:a.speed,a:s.a/M.rad,b:s.b/M.rad});
  }
  let previousY=O.sample(st,0).y;
  for(let j=0;j<p.laps*N;j++){
    const t=j*dt;
    measure(t,j);
    const lit=O.isLit(st,t),sun=O.lightFraction(st,t,dt);
    const h=dt*(lit?sun:1-sun);
    move(t,h,+lit);
    if (h<dt || O.isLit(st,t+h)!==lit) {
      if(lit)tin=stamp(t+h);
      else if(tin!==null){
        const out=stamp(t+h);last=sense(tin,out,noon);
        route=last.u;
        k.heatA=peakW*route*.01;k.heatB=peakW-k.heatA;
        events.push({tin,tout:out,noon,...last});tin=null;noon=null;
      }
    }
    move(t+h,dt-h,+!lit);
    const next=O.sample(st,t+dt);
    if (next.x<0 && next.y<=0 && previousY>0) {
      noon=stamp(t+dt*previousY/(previousY-next.y));
    }
    previousY=next.y;
  }
  measure(p.laps*period,p.laps*N);
  if(events.length!==p.laps||!Number.isFinite(tailMax+tailSpeed))throw Error('Incomplete orbit data');
  return {p,dt,trace,series,events,first,tailStart,tailMax,tailSpeed,end:series.at(-1)};
}
module.exports={nominal,run,estimator,period,circularSpeed};
