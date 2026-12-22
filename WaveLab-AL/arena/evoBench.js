/* Evolution Lab: short, uniform solar exposures before orbital trials.
   SI internally. Local optical output in nN, nN mm. Quaternion [w,x,y,z]
   maps body to inertial axes. The attitude clamp carries reaction torque
   for stages 1–4. Stage 5 integrates the full inertial angular momentum. */
const EvoBench=(()=>{
 'use strict';
 const F=typeof EvoFaces==='undefined'?require('./evoFaces.js'):EvoFaces;
 const O=typeof EvoOrbit==='undefined'?require('./evoOrbit.js'):EvoOrbit;
 const zero=()=>[0,0,0],norm=a=>Math.hypot(...a);
 const add=(a,b,h=1)=>a.map((v,j)=>v+h*b[j]);
 const scale=(a,h)=>a.map(v=>v*h),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
 const multiply=(m,v)=>m.map(row=>dot(row,v));
 function inverse([x,y,z]){
  const n=cross(y,z),det=dot(x,n);
  if(!(det>0))throw Error('慣性テンソルを確認してください');
  // The inertia tensor is symmetric.
  return [n,cross(z,x),cross(x,y)].map(row=>scale(row,1/det));
 }
 function rotate([a,...u],v,reverse=false){
  const d=cross(u,v);
  return add(add(v,d,reverse?-2*a:2*a),cross(u,d),2);
 }
 function turn([a,...u],omega,h){
  const r=norm(omega),b=Math.cos(.5*h*r),v=scale(omega,r?Math.sin(.5*h*r)/r:0);
  const q=[a*b-dot(u,v),...add(add(scale(v,a),u,b),cross(u,v))];
  return scale(q,1/norm(q));
 }
 const duration=300;
 function run(genome,{stage=1,mode='live',flux=1361,parts=2,kick=5e-5,spin=zero()}={}){
  const g={...O.defaults,...genome};
  if(![1,2,3,4,5].includes(stage)||!['live','fixed','locked','material','blind'].includes(mode)||
     !Number.isFinite(flux)||flux<0||flux>1e4||!Number.isInteger(parts)||parts<1||parts>32||
     !Number.isFinite(kick)||!Array.isArray(spin)||spin.length!==3||!spin.every(Number.isFinite)||
     !Number.isFinite(g.tau)||g.tau<=0||!Array.isArray(g.w)||g.w.length!==4||!g.w.every(Number.isFinite))
    throw Error('光圧試験の条件を確認してください');
  const body=F.build(g),inv=inverse(body.inertia),h=1/parts,m=body.mass,rows=[];
  const free=stage===5,aided=stage===3&&mode==='live',locked=mode==='fixed'||mode==='locked';
  let p=zero(),v=zero(),q=[1,0,0,0],L=free?multiply(body.inertia,spin):zero(),heat=0;
  const L0=L,impulse=stage>=3?kick:0;
  let photonImpulse=zero(),angularImpulse=zero(),energy=0,incident=0,reflected=0,transmitted=0,maxX=0,maxTilt=0;
  const omega=(q,L)=>multiply(inv,rotate(q,L,true));
  const calls=new Map();
  function input(t){
   const d=stage===1||t<100?0:t<200?Math.PI/6:-Math.PI/6;
   return [Math.sin(d),0,Math.cos(d)];
  }
  function evaluate(d,q,heat){
   const dir=rotate(q,d,true);
   // Only this explicit upper-information comparison receives p and v.
   if(aided){
    const key=d[0];
    if(!calls.has(key))calls.set(key,[-1,0,1].map(action=>({
     ...F.load(body,dir,flux,action),action,dir
    })));
    const desired=-m*1e9*(p[0]/3600+2*v[0]/60);
    const cost=r=>Math.abs(r.force[0]-desired);
    return calls.get(key).reduce((best,row)=>cost(row)<cost(best)?row:best,calls.get(key)[1]);
   }
   const action=locked?0:O.response(g,dir,flux,heat);
   return {dir,action,...F.load(body,dir,flux,action)};
  }
  for(let t=0;t<=duration;t++){
   if(t===150)v=add(v,[impulse,0,0]);
   // A sun direction change is instantaneous at each segment boundary.
   const d=input(t),a=evaluate(d,q,heat);
   const axis=rotate(q,[0,0,1]);
   const tilt=Math.atan2(Math.hypot(axis[0],axis[1]),axis[2])*180/Math.PI;
   maxTilt=Math.max(maxTilt,tilt);maxX=Math.max(maxX,Math.abs(p[0]));
   rows.push({t,p,v,q,L,omega:omega(q,L),tilt,flux,shade:!flux,heat,
    dir:a.dir,action:a.action,force:a.force,torque:a.torque,abs:a.abs,hit:a.hit,reflect:a.reflect,transmit:a.transmit,
    worldDir:d,worldForce:rotate(q,a.force),worldTorque:rotate(q,a.torque)});
   if(t===duration)break;
   for(let i=0;i<parts;i++){
    const start=i===0||aided?a:evaluate(d,q,heat);
    const qm=free?turn(q,omega(q,L),h/2):q;
    const Lm=free?add(L,rotate(q,start.torque),.5e-12*h):L;
    const midHeat=O.warm(g,heat,start.abs,h/2);
    const mid=aided||locked&&!free?start:evaluate(d,qm,midHeat);
    const force=rotate(qm,mid.force),torque=rotate(qm,mid.torque);
    p=add(add(p,v,h),force,.5e-9*h*h/m);
    v=add(v,force,1e-9*h/m);
    heat=O.warm(g,heat,mid.abs,h);
    if(free){
     q=turn(q,omega(qm,Lm),h);
     L=add(L,torque,1e-12*h);
    }
    photonImpulse=add(photonImpulse,force,1e-9*h);
    angularImpulse=add(angularImpulse,torque,1e-12*h);
    energy+=mid.abs*h;incident+=mid.hit*h;reflected+=mid.reflect*h;transmitted+=mid.transmit*h;
   }
  }
  return {stage,mode,body,rows,duration,period:duration,maxX,maxTilt,endZ:p[2],energy,incident,reflected,transmitted,
   free,aided,impulse,photonImpulse,angularImpulse,clampImpulse:free?zero():scale(angularImpulse,-1),L0};
 }
 return {run,duration};
})();
if(typeof module!=='undefined')module.exports=EvoBench;
