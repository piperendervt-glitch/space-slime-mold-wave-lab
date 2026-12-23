'use strict';
// Optical and thermal bench. Fixed frame thermostat. The orbital code evolves
// the actual frame temperature. Shadows here are independently commanded.
const N=require('./network.cjs'), area=12.805944377344002;
function response({mesh={},angle=1,sequence='reverse',sample=10,frame=250,solar=1361}={}){
 const k=N.prepare(mesh),s=new Float64Array(37),q=new Float64Array(24),data=[];
 const [a,b,c,d,z]=Array.from({length:5},()=>new Float64Array(37));
 s.fill(frame);z.fill(frame);
 let x=1,y=0,p=0,theta=0,lit=true;
 function set(deg,on=true){theta=deg;lit=on;x=Math.cos(deg*N.rad);y=Math.sin(deg*N.rad);p=on?solar*x*1e-6:0}
 function slope(r,v){N.shutters(r,k,q,p);N.flux(r,k,q,x,y,0,v)}
 function advance(dt){
  slope(s,a);for(let i=29;i<37;i++)z[i]=s[i]+.5*dt*a[i];
  slope(z,b);for(let i=29;i<37;i++)z[i]=s[i]+.5*dt*b[i];
  slope(z,c);for(let i=29;i<37;i++)z[i]=s[i]+dt*c[i];
  slope(z,d);for(let i=29;i<37;i++)s[i]+=dt/6*(a[i]+2*b[i]+2*c[i]+d[i]);
 }
 // Equilibrate at normal incidence. Uniform node equilibrium is independent of C.
 set(0);
 const dt=Math.min(4,k.capMJ*100);
 for(let i=0;i<Math.ceil(18000*k.capMJ/dt);i++)advance(dt);
 const steps=Math.ceil(sample/dt);
 for(let t=0;t<=10800;t+=sample){
   const second=t>=5400;
   if(sequence==='shadow')set(angle,t<3600||t>=6300);
   else set(!second||sequence==='hold'?angle:sequence==='release'?0:-angle);
   slope(s,a);N.center(q,k,p*(area+q[18]));
   data.push({s:t,deg:theta,lit:+lit,pPlus_uW:q[22]*1e6,pMinus_uW:q[23]*1e6,
    tPlus_K:s[29],tMinus_K:s[30],travel_um:q[12]*1e3,center_mm:lit?q[16]:null,
    pairMinus_um:q[13]*1e3});
   for(let i=0;i<steps;i++)advance(sample/steps);
 }
 return data;
}
function metrics(mesh={},angle=1){
 const r=response({mesh,angle,sequence:'hold',sample:2}),steady=r.at(-1);
 const tau63_s=r.find(x=>Math.abs(x.center_mm)>=Math.abs(steady.center_mm)*(1-Math.exp(-1))).s;
 const rev=response({mesh,angle,sequence:'reverse',sample:2});
 const zero_s=rev.find(x=>x.s>=5400&&Math.sign(angle)*x.center_mm<=0)?.s-5400;
 return {beam:mesh.beam??1.5,angle,delta_uW:steady.pPlus_uW-steady.pMinus_uW,
  delta_K:steady.tPlus_K-steady.tMinus_K,travel_um:steady.travel_um,center_mm:steady.center_mm,tau63_s:angle?tau63_s:null,zero_s:angle?zero_s:null};
}
module.exports={response,metrics};
