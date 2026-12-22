// Fixed laboratory beam and a passive plate. Coordinates in mm, g and seconds.
// Forces are nN, torques nN mm. Translation and the one permitted rotation
// (right-handed X gimbal through the mass center) are independently constrained.
// Only the angular dynamics are approximate; impulse is the change in wave
// momentum. Rotational Doppler shifts and finite beam edges are neglected.
const BenchMotion=(()=>{
 'use strict';
 const E=typeof ExternalLab==='undefined'?require('./external.js'):ExternalLab;
 const D=Math.PI/180,K=1e9/299792458,dt=2.5,T=600;
 const norm=v=>Math.hypot(...v),scale=(v,s)=>v.map(x=>x*s);
 const dot=(v,w)=>v.reduce((a,x,i)=>a+x*w[i],0);
 const axis=a=>[0,Math.sin(D*a),Math.cos(D*a)];
 const wrap=a=>a>180||a< -180?((a%360+540)%360)-180:a;
 function rot(v,degrees){
  const c=Math.cos(D*degrees),s=Math.sin(D*degrees);
  return [v[0],c*v[1]-s*v[2],s*v[1]+c*v[2]]
 }
 // First-moment approximation. Replace the transmitted distribution by its
 // vector sum at the intensity centroid on the last aperture; no intrinsic
 // angular momentum, polarization or force-distribution correlations modeled.
 function centroid(m,res){
  const f=res.planes.at(-1);
  let power=0,y=0;
  for(let j=0;j<f.re.length;j++){
   const u=f.re[j]**2+f.im[j]**2;
   power+=u;y+=u*((j/m.n|0)-(m.n-1)/2)
  }
  return power>0?m.dx*y/power:0
 }
 // Sample the body-frame transfer at lazily visited angular knots. Rotate
 // outgoing momentum into an incidence-aligned basis BEFORE interpolation.
 // Convex weights preserve passivity and exactly unchanged transmission.
 function transfer(m,step){
  const grid=new Map();
  function knot(a){
   if(!grid.has(a)){
    const r=E.measure(m,a);
    grid.set(a,{out:rot(r.outgoing,a),y:centroid(m,r.res),fraction:r.fraction})
   }
   return grid.get(a)
  }
  return function at(a,exact){
   if(exact)return knot(a);
   const l=Math.floor(a/step)*step,r=Math.ceil(a/step)*step;
   if(l===r)return knot(a);
   // Never mix forward and reverse layer order across a grazing attitude.
   // At exact grazing intercepted power is zero, handled before interpolation.
   const near=q=>Math.abs(q)===90?q+Math.sign(a-q)*1e-6:q;
   const p=knot(near(l)),q=knot(near(r)),t=(a-l)/step;
   return {out:p.out.map((v,i)=>v+t*(q.out[i]-v)),y:p.y+t*(q.y-p.y),
           fraction:p.fraction+t*(q.fraction-p.fraction)}
  }
 }
 function angle(v,u){
  if(Math.min(norm(v),norm(u))<=1e-14)return null;
  const [x,y,z]=v,[a,b,c]=u;
  return Math.atan2(Math.hypot(y*c-z*b,z*a-x*c,x*b-y*a),dot(v,u))/D
 }
 function grade(path,c){
  const a=path[c.switchTime/dt],b=path.at(-1);
  const u=axis(c.targetA),v=axis(c.targetB);
  const heading=w=>norm(w)>1e-14?Math.atan2(w[1],w[2])/D:null;
  const angleA=heading(a.v),angleB=heading(b.v),turn=angle(a.v,b.v);
  const errorA=angle(a.v,u),errorB=angle(b.v,v);
  const alongA=dot(a.p,u),alongB=dot(b.p,v);
  return {angleA,angleB,turn,errorA,errorB,alongA,alongB,
   ok:errorA!==null&&errorB!==null&&errorA<=5&&errorB<=5&&alongB>=1&&(!c.switched||alongA>=.25)}
 }
 function run(m,cfg={},options={}){
  const c={angleA:0,angleB:30,wattsA:2,wattsB:2,switchTime:300,mass:10,
   targetA:0,targetB:15,switched:true,...cfg};
  if(!c.switched)Object.assign(c,{angleB:c.angleA,wattsB:c.wattsA,targetB:c.targetA,switchTime:T});
  const {angleA,angleB,wattsA,wattsB,mass,switchTime,targetA,targetB}=c;
  const {move=false,rotate=false,duration=T,angularStep=1,substeps=10}=options;
  if(m.config.mode!=='em'||![angleA,angleB,wattsA,wattsB,mass,switchTime,targetA,targetB,duration].every(Number.isFinite)||
     mass<=0||Math.min(wattsA,wattsB)<0||
     Math.max(Math.abs(targetA),Math.abs(targetB))>180||switchTime<=0||switchTime>T||
     (c.switched&&switchTime===T)||!Number.isInteger(switchTime/dt)||
     duration<=0||duration>T||!Number.isInteger(duration/dt)||![1,.5,.25,.125].includes(angularStep)||
     !Number.isInteger(substeps)||substeps<1||substeps>100)throw Error('照射条件と計算範囲を確認してください');
  // Uniform box spanning mask and last phase plate. Zero depth for a bare sheet.
  const depth=m.phases.length*m.gap,com=depth/2,inertia=mass*(m.size**2+depth**2)/12;
  const lookup=transfer(m,angularStep);
  const clean=x=>Math.abs(x)<1e-12?0:x;
  function load(theta,part){
   const alpha=wrap(part?angleB:angleA),base=part?wattsB:wattsA;
   // R_x(-theta) maps a +Z to +Y lab incidence alpha to alpha+theta.
   const relative=wrap(alpha+theta);
   // Constant incident irradiance. Retain nominal intercepted watts within
   // ±60° of either side's normal. Near grazing, limit the incident flux.
   const normal=a=>Math.abs(Math.cos(D*a));
   const watts=normal(relative)<1e-12?0:base*(normal(relative)/Math.max(.5,normal(alpha)));
   if(!watts)return {part,relative,watts,f:[0,0,0],torque:0,fraction:0};
   const {out,y,fraction}=lookup(relative,!rotate);
   const incoming=axis(relative),outgoing=rot(out,-relative);
   const body=incoming.map((v,j)=>clean(v-outgoing[j]));
   const f=scale(rot(body,theta),K*watts);
   // r_in=(0,0,-z), r_out=(x_c,y_c,+z). Reverse the two faces for rear light.
   // (r × p)_x=y p_z-z p_y. Energy not transmitted is assumed absorbed.
   const z=Math.abs(relative)>90?-com:com;
   const torque=K*watts*clean(z*incoming[1]-y*outgoing[2]+z*outgoing[1]);
   return {part,relative,watts,f,torque,fraction}
  }
  const path=[],n=rotate?substeps:1,h=dt/n;
  let p=[0,0,0],v=[0,0,0],theta=0,omega=0,q=load(0,0);
  for(let i=0;i<=duration/dt;i++){
   const t=i*dt;
   // Finish the full preceding segment under A, then change only the force.
   if(c.switched&&t===switchTime)q=load(theta,1);
   path.push({t,p:p.slice(),v:v.slice(),theta,omega,...q,f:q.f.slice()});
   if(t===duration)break;
   // Velocity Verlet. Force/torque depend on pose only for each source.
   // 1 nN/g = 0.001 mm/s². 1 nN mm/(g mm²) = 0.001 rad/s².
   for(let s=0;s<n;s++){
    let next=q;
    if(rotate){
     omega+=.5*h*.001*q.torque/(inertia*D);
     theta+=h*omega;
     next=load(theta,q.part);
     omega+=.5*h*.001*next.torque/(inertia*D)
    }
    if(move)for(let j=0;j<3;j++){
     v[j]+=.5*h*.001*q.f[j]/mass;p[j]+=h*v[j];
     v[j]+=.5*h*.001*next.f[j]/mass
    }
    q=next
   }
  }
  return {path,stopped:false,reason:'',com,inertia,grade:move&&duration===T?grade(path,c):null}
 }
 return {run}
})();
if(typeof module==='object'&&module.exports)module.exports=BenchMotion;
