// Reproduce the saved case, then integrate in inertial heliocentric Cartesian
// coordinates without the game's relative dynamics or optical lookup table.
// Run with Node from any directory. Prints results without writing game data.
'use strict';
const assert=require('node:assert/strict');
const E=require('../evoOrbit.js'), F=require('../evoFaces.js');
const line=require('../evoHistory.json').sunBody, g=line.entries[96].g;
assert.equal(g.kind,'pyramid');
const body=F.build(g), mu=132712440041279420000, R=149597870700;
const vc=Math.sqrt(mu/R), n=vc/R, T=2*Math.PI/n, day=86400, tol=1e7;
const model=E.compile(g,720,8);
function runGame(sign,mode,ablation='none'){
 const a=E.run(g,{world:'sun',laps:3,sign,mode,ablation,steps:720,substeps:2,model,seed:603});
 const i=Math.round(a.first*720);
 const result={sign,mode,ablation,step:i,first:a.first,days:T*a.first/day,
  previous_km:a.rows[i-1].x/1000,crossing_km:a.rows[i].x/1000};
 assert(result.previous_km<=10000&&result.crossing_km>10000);
 return result;
}
// Axes at launch: inertial X outward, Y prograde. Body axes follow the
// ideal reference orbit, NOT free attitude. +x in the game is prograde.
function integrate(dv,kind,steps){
 const dt=T/steps;
 let q=[R,0,0,vc+dv],memory=0,min=1,max=-1,prev=0;
 const initial=E.response(g,[0,0,1],1361,0);
 function light(t,[x,y]){
  const a=n*t,r=Math.hypot(x,y),c=Math.cos(a),s=Math.sin(a);
  return {r,c,s,d:[(c*y-s*x)/r,0,(c*x+s*y)/r],flux:1361*(R/r)**2};
 }
 function derivative(t,state,action){
  const {r,c,s,d,flux}=light(t,state);
  const [x,y,u,v]=state,k=-mu/r**3;
  const [fx,fy,fz]=kind==='gravity'?[0,0,0]:F.load(body,d,flux,action).force;
  assert(Math.abs(fy)<1e-9);
  const scale=1e-9/body.mass;
  return [u,v,k*x+scale*(c*fz-s*fx),k*y+scale*(s*fz+c*fx)];
 }
 const add=(q,k,h)=>q.map((x,i)=>x+h*k[i]);
 for(let i=0;i<=steps*3;i++){
  const t=i*dt,L=light(t,q);
  const distance=Math.hypot(q[0]-R*L.c,q[1]-R*L.s);
  if(distance>tol){
   const fraction=(tol-prev)/(distance-prev);
   return {dv,kind,steps,days:(i-1+fraction)*dt/day,minAction:kind==='gravity'?null:min,maxAction:kind==='gravity'?null:max};
  }
  prev=distance;
  const a=kind==='frozen'?initial:kind==='neutral'?0:E.response(g,L.d,L.flux,memory);
  min=Math.min(a,min);max=Math.max(a,max);
  const k1=derivative(t,q,a),k2=derivative(t+dt/2,add(q,k1,dt/2),a);
  const k3=derivative(t+dt/2,add(q,k2,dt/2),a),k4=derivative(t+dt,add(q,k3,dt),a);
  q=q.map((x,j)=>x+dt*(k1[j]+2*k2[j]+2*k3[j]+k4[j])/6);
  if(kind==='dynamic')memory=E.warm(g,memory,F.load(body,L.d,L.flux,a).abs,dt);
 }
 throw Error('No crossing in three years');
}
const saved=[runGame(-1,'material'),runGame(-1,'material','frozen'),runGame(-1,'fixed'),runGame(1,'material')];
assert.equal(saved[0].step,1912);
const independent=[];
for(const steps of [1440,3600]){
 for(const kind of ['gravity','neutral','frozen','dynamic'])independent.push(integrate(-.4,kind,steps));
 independent.push(integrate(.4,'dynamic',steps));
}
for(let i=0;i<5;i++)assert(Math.abs(independent[i].days-independent[i+5].days)<.01);
for(const [j,i] of [3,2,1,4].entries())assert(Math.abs(independent[i+5].days-saved[j].days)<T/720/day);
assert(Math.abs(independent[5].days-131.867)<.01);
// First sampled crossing at three tolerance radii. Same genome, same orbit.
const sensitivity=[.8,1,1.2].map(delta=>{
 const {rows}=E.run(g,{world:'sun',sign:-1,delta,mode:'material',steps:720,substeps:2,model,laps:3});
 const days={};
 for(const km of [100,1000,10000])days[km]=rows.find(row=>row.x>km*1000).t/day;
 return {dv_mps:+(-.4*delta).toFixed(3),firstDaysByToleranceKm:days};
});
assert.equal(sensitivity[1].firstDaysByToleranceKm[10000],saved[0].days);
const optical=F.load(body,[0,0,1],1361,E.response(g,[0,0,1],1361,0));
console.log(JSON.stringify({period_days:T/day,initial_optics:optical,saved,independent,sensitivity,
 minutesDynamicMinusFrozen:(independent[8].days-independent[7].days)*1440},null,2));
