'use strict';
// EV11. Planar hierarchical three-star dynamics. Attitude stays fixed in
// inertial space. No pose computer. All three light sources are independent.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const E=require('./evoOrbit.js'),F=require('./evoFaces.js'),history=require('./evoHistory.json');
const mu=require('../../WaveLab-Studio/physics.js').planets.sun.mu;
const AU=149597870700,T=Math.sqrt(AU**3/mu),K=T*T/AU,TAU=2*Math.PI;
const stars=[1,.65,.4],brightness=[1,.17,.04],M=stars.reduce((a,b)=>a+b);
const phases=[[.31,1.71],[2.3,-1.4],[-1,.4],[.7,-2.1]];
const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1]],scale=(a,k)=>[k*a[0],k*a[1]];
const norm=p=>Math.hypot(...p);
function initial(phase){
 const [a,b]=phases[phase];
 function orbit(r,t,m){
  const c=Math.cos(t),s=Math.sin(t);
  return [[r*c,r*s],scale([-s,c],Math.sqrt(m/r))];
 }
 // Jacobi initialization, circular osculating elements. Subsequent star
 // trajectories are determined by mutual acceleration, never prescribed.
 const inner=orbit(5,a,1.65),outer=orbit(28,b,M),sat=orbit(1,0,1);
 return [0,1].map(i=>{
  const pair=scale(outer[i],-stars[2]/M),primary=add(pair,inner[i],-stars[1]/1.65);
  const p=add(primary,sat[i]);
  return [primary,add(primary,inner[i]),add(pair,outer[i]),p,p.slice(),p.slice()];
 });
}
function invariants(p,v){
 let potential=0,kinetic=0,angular=0;
 for(let i=0;i<3;i++){
  kinetic+=stars[i]*norm(v[i])**2/2;
  angular+=stars[i]*(p[i][0]*v[i][1]-p[i][1]*v[i][0]);
  for(let j=0;j<i;j++)potential-=stars[i]*stars[j]/norm(add(p[i],p[j],-1));
 }
 return [kinetic+potential,angular];
}
function trial(g,phase,steps){
 const body=F.build(g),dt=TAU/steps,seconds=T*dt,toAccel=K*1e-9/body.mass;
 const [p,v]=initial(phase),start=invariants(p,v);
 let heat=0,fixed=0,live=0,ed=0,ld=0;
 const error=i=>norm(add(p[i],p[3],-1))*AU/1e3;
 const drift=()=>{for(let i=0;i<6;i++)p[i]=add(p[i],v[i],dt/2)};
 for(let k=0;k<steps;k++){
  drift();
  for(let i=0;i<6;i++){
   let flux=0,gx=0,gz=0;
   const rays=[];
   for(let j=0;j<3;j++)if(i!==j){
    const d=add(p[i],p[j],-1),r=norm(d);
    assert.ok(r>.1,'near encounter beyond resolution');
    v[i]=add(v[i],d,-dt*stars[j]/(r*r*r));
    if(i>=4){
     const e=1361*brightness[j]/(r*r),x=d[0]/r,z=d[1]/r;
     flux+=e;gx+=e*x;gz+=e*z;rays.push([[x,0,z],e]);
    }
   }
   if(i<4)continue;
   // The receptor sums directional irradiances before its nonlinearity.
   // This vector is a first moment. Each optical load uses a separate unit ray.
   const signal=[gx/flux,0,gz/flux];
   let hx=heat,fx,fz,abs;
   for(let n=0;;n++){
    assert.ok(n<18,'non-convergent thermal midpoint');
    const action=i===5?E.response(g,signal,flux,hx):0;
    fx=0;fz=0;abs=0;
    for(const [dir,e] of rays){
     const optical=F.load(body,dir,e,action);
     fx+=optical.force[0];fz+=optical.force[2];abs+=optical.abs;
    }
    if(i===4)break;
    const half=E.warm(g,heat,abs,seconds/2);
    if(Math.abs(half-hx)<1e-10){heat=E.warm(g,heat,abs,seconds);break}
    hx=half;
   }
   v[i]=add(v[i],[fx,fz],dt*toAccel);
  }
  drift();
  fixed=Math.max(fixed,error(4));live=Math.max(live,error(5));
  const [e,l]=invariants(p,v);
  ed=Math.max(ed,Math.abs(e/start[0]-1));ld=Math.max(ld,Math.abs(l/start[1]-1));
 }
 assert.ok(ed<2e-7&&ld<1e-10&&Number.isFinite(fixed+live));
 return {fixed,live,endFixed:error(4),endLive:error(5),ed,ld};
}
const lines=['world,id,phase,steps,fixed_km,live_km,delta_km,end_fixed_km,end_live_km,energy_drift,angular_drift'];
let emax=0,lmax=0,change=0;
for(const world of ['earth','sun']){
 const a=history[world],{g,id}=a.entries[a.winners.at(-1)];
 for(let phase=0;phase<phases.length;phase++){
  let prior;
  for(const steps of [1440,2880,5760]){
   const r=trial(g,phase,steps);
   if(steps===5760){
    emax=Math.max(emax,r.ed);lmax=Math.max(lmax,r.ld);
    change=Math.max(change,Math.abs(r.fixed-prior.fixed),Math.abs(r.live-prior.live));
    console.log(world,id,phase,r.fixed.toFixed(4),r.live.toFixed(4),(r.fixed-r.live).toFixed(4));
   }
   const d=Math.abs(r.fixed-r.live)<.01?0:r.fixed-r.live;
   lines.push([world,id,phase,steps,...[r.fixed,r.live,d,r.endFixed,r.endLive].map(x=>x.toFixed(3)),r.ed.toExponential(5),r.ld.toExponential(5)].join(','));
   prior=r;
  }
 }
}
assert.ok(change<1,'resolution-sensitive. Refine the step and re-evaluate the observed differences.');
console.log({emax,lmax,change});
const file=path.join(__dirname,'evoTriple.csv'),table=lines.join('\n')+'\n';
if(process.argv.includes('--check'))assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===table,'evoTriple.csv mismatch');
else fs.writeFileSync(file,table);
