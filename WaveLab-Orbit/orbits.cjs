// Re-run the rolling continuation and reconstruct energy/momentum from every open order.
'use strict';
const P=require('./physics.js'),D=require('./checks/benchmark.json'),fs=require('node:fs'),a=require('node:assert/strict');
const {len,rot}=P,scale=(v,k)=>v.map(t=>t*k),add=(x,y)=>x.map((t,j)=>t+y[j]),sub=(x,y)=>add(x,scale(y,-1)),dot=(x,y)=>x.reduce((s,u,i)=>s+u*y[i],0),C=299792458;
let n=0,maxEnergy=0,maxMomentum=0;
function check(e,v){
 let d=e.c,l=P.loads(e,v.t,v.d,v.v,v.q,v.w,true);
 let sunIn=scale(v.sunDir,-1),normal=rot(v.q,[0,0,1]),mirror=sub(sunIn,scale(normal,2*dot(sunIn,normal)));
 let outgoing=add(scale(sunIn,v.sun*(1-d.reflect-d.sAbs)),scale(mirror,d.reflect*v.sun)),outW=v.sun*(1-d.sAbs);
 for(const m of l.rays){
  if(!m.power)continue;
  a.ok(m.power>=0);a.ok(Math.abs(1-len(m.dir))<1e-12);
  outgoing=add(outgoing,scale(rot(v.q,m.dir),m.power));outW+=m.power
 }
 const incoming=add(scale(sunIn,v.sun),scale(v.beamDir,v.beam));
 let res=len(sub(scale(sub(incoming,outgoing),1/C),add(v.Fsolar,v.Fbeam)));
 maxEnergy=Math.max(maxEnergy,Math.abs(v.beam+v.sun-v.abs-v.scattered-outW));maxMomentum=Math.max(maxMomentum,res);n++
}
const trace=['case,t_s,error_mm,max_error_mm,inside,dx_mm,dy_mm,dz_mm,solar_Wm2,solar_N,beam_N,drag_N,absorbed_W,shadow'];
const tests=[
 ['before',{},D.h],['after',{},D.best],['reentry',{...D.cases.reentry.set},D.h],
 ['pulse',{dt:.75,cycle:41.8,blink:true,duty:57.5,tilt:14.5,beamAz:-20,kick:true,kickTime:180.27,comZ:.23,move:1.3,ghz:36},D.h],
 ['back',{tilt:167,ghz:82,roll:2,beamAz:12,drag:true},D.best],
 ['mass15before',{mass:15},D.h],['mass15after',{mass:15},D.best]
];
for(const [name,set,h] of tests){
 let c={...P.defaults,...set},e=P.env(c,h),r=P.simulate(c,h);
 if(name.startsWith('mass15'))a.ok(Math.abs(r.stats.max-(name.endsWith('after')?105.56672275303141:147.41158785431463))<1e-8);
 let batched=r.rows.slice(),last=batched.at(-1);
 const stop=5700,expected=P.simulate(c,h,{state:last,end:stop});
 let tail=[];
 while(last.t<stop-1e-7){
  let block=P.simulate(c,h,{state:last,end:stop,segmentSteps:300});
  for(let v of block.rows.slice(1)){
   a.ok(v.t>last.t);
   tail.push(v);batched.push(v);last=v
  }
 }
 a.equal(tail.length,expected.rows.length-1);
 let max=0,events=[],prev=true;
 for(let i=0;i<tail.length;i++){
  const x=tail[i],y=expected.rows[i+1];a.equal(x.t,y.t);
  for(let k of ['d','q','v','w','F'])a.deepEqual(x[k],y[k])
 }
 for(let v of batched){
  max=Math.max(max,v.dist);
  if(prev!==v.valid)events.push([v.t,+v.valid]);prev=v.valid;
  check(e,v);
  if(['before','after','reentry'].includes(name))trace.push([name,v.t,v.dist,max,+v.valid,...scale(v.d,1000),v.irradiance,len(v.Fsolar),len(v.Fbeam),len(v.Fdrag),v.abs,v.shadowBy].join(','))
 }
 console.log(name,'900s',r.stats.ok,r.stats.max,'mm; events',JSON.stringify(events.slice(0,8)),'5700s',last.dist,'mm, max',max);
 if(name==='after'){a.deepEqual(events,[[946,0]]);a.ok(Math.abs(max-D.cases.long.stats.max)<1e-8)}
}
let solar=['body,source,shape,au,unshadowed_Wm2,first_exit_s,ok,max_mm,end_mm,nN_sun_initial,nN_beam_initial,avg_sun_nN,eclipse_pct'];
for(let k of Object.keys(P.planets))for(let au of k==='sun'?[.5,1,2]:[P.planets[k].au])for(let beam of [false,true])for(let i of [0,1]){
 let c=P.world(k);c.beam=beam;c.au=au;
 if(k==='sun')c.alt=au*149597870.7-P.planets.sun.R/1000;
 let h=i?D.best:D.h,env=P.env(c,h),s=P.simulate(c,h),r=s.rows,mean=0,shade=0;
 for(let m=0;m<r.length;m++){
  const v=r[m];check(env,v);if(!m)continue;
  const prev=r[m-1],w=.5*(v.t-prev.t)/s.stats.t;
  mean+=(len(prev.Fsolar)+len(v.Fsolar))*1e9*w;shade+=(+prev.shade+Number(v.shade))*100*w
 }
 solar.push([k,beam?'solar+beam':'solar',i?'after':'before',au,c.irr/au**2,s.stats.first,+s.stats.ok,s.stats.max,r.at(-1).dist,len(r[0].Fsolar)*1e9,len(r[0].Fbeam)*1e9,mean,shade].join(','))
}
console.log(n,'rows, worst optical power residual W',maxEnergy,'worst momentum rate residual N',maxMomentum);
a.ok(maxEnergy<1e-11&&maxMomentum<1e-19);
fs.writeFileSync('checks/orbit-5700.csv',trace.join('\n')+'\n');
fs.writeFileSync('checks/solar-compare.csv',solar.join('\n')+'\n');console.log('PASS');

