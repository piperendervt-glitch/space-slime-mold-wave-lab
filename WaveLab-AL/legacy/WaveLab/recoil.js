// Scalar upper-hemisphere estimate for a self-powered emitter in free space.
// Power not in resolved outgoing modes is assumed to be absorbed internally.
// No incident free-space momentum is added for the on-board feed.
const Recoil=(()=>{
 'use strict';
 const W=typeof WavePhysics==='undefined'?require('./physics.js'):WavePhysics;
 const scale=1e9/299792458, dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0), mag=a=>Math.hypot(...a);
 const mul=(a,k)=>a.map(x=>x*k),unit=a=>mul(a,1/(mag(a)||1));
 const modes=new WeakMap();
 function directions(m){
  if(modes.has(m))return modes.get(m);
  const list=[],n=2*m.n,d=m.lambda/(n*m.dx);
  for(let j=0;j<n*n;j++){
   const col=j%n,row=Math.floor(j/n),x=d*(col<n/2?col:col-n),y=d*(row<n/2?row:row-n);
   const z2=1-x*x-y*y;
   if(z2>0)list.push([j,x,y,Math.sqrt(z2)])
  }
  modes.set(m,list);return list
 }
 // Parseval normalization, multiplied by the normal flux factor cos(theta).
 // Integrate the spectrum of the LAST aperture, not the cropped receiver.
 function analyze(m,res,target,adj){
  if(m.config.mode!=='em')throw Error('この反作用試験は電磁波専用です。');
  const a=W.angularSpectrum(res.planes.at(-1)),outgoing=[0,0,0],points=[];
  let fraction=0;
  const src=directions(m),n=a.re.length;
  for(const [j,x,y,z] of src){
   const w=(a.re[j]**2+a.im[j]**2)*z/n;
   fraction+=w;outgoing[0]+=x*w;outgoing[1]+=y*w;outgoing[2]+=z*w;
   if(!target)points.push([x,y,z,w])
  }
  if(fraction>1+1e-9||mag(outgoing)>fraction+1e-10)throw Error('放射の収支を確認してください');
  if(!target)return {fraction,outgoing,force:mul(outgoing,-scale),points};
  // Favor recoil along the chosen line, penalize off-axis mean momentum.
  const d=dot(target,outgoing),lateral=outgoing.map((v,i)=>v-d*target[i]);
  const penalty=30,score=-d-penalty*dot(lateral,lateral);
  if(adj){
   const g=target.map((v,i)=>-v-2*penalty*lateral[i]);
   const f={re:new Float64Array(n),im:new Float64Array(n)};
   for(const [j,x,y,z] of src){
    const weight=z*(x*g[0]+y*g[1]+z*g[2]);
    f.re[j]=a.re[j]*weight;f.im[j]=a.im[j]*weight
   }
   const v=W.inverseAngularSpectrum(f);
   adj.re.set(v.re);adj.im.set(v.im)
  }
  return score
 }
 function measure(m,channel){return analyze(m,m.forward(channel))}
 function objective(target){
  if(!mag(target))throw Error('目標方向が未設定です');
  const axis=unit(target);return (m,res,adj)=>analyze(m,res,axis,adj)
 }
 function train(m,channel,target,steps=12){
  const active=m.active;
  try{
   m.active=[channel];
   m.step(steps,!m.phases.length,!!m.phases.length,objective(target))
  }finally{m.active=active}
 }
 // Exact integrals of R_y(omega*t) F over the powered segment followed by
 // ballistic coasting. p and v in mm and mm/s. nN / g = 0.001 mm/s².
 function trace(measured,{mass=10,watts=1,duration=600,cut=duration,spin=0}={}){
  if(![mass,watts,duration,cut,spin].every(Number.isFinite)||mass<=0||duration<=0||watts<0||cut<0)
   throw Error('無効な運動条件です');
  const w=spin*Math.PI/180,base=mul(measured.force,watts);
  const combine=(b,c,s,t)=>[base[0]*c+base[2]*s,base[1]*t,base[2]*c-base[0]*s].map(v=>b*v);
  return Array.from({length:241},(_,i)=>{
   const t=duration*i/240,h=Math.min(cut,t),a=w*h,tiny=Math.abs(a)<.001;
   const sinc=tiny?1-a*a/6+a**4/120:Math.sin(a)/a;
   const cosc=tiny?.5-a*a/24+a**4/720:2*(Math.sin(.5*a)/a)**2;
   const ss=tiny?a/6-a**3/120+a**5/5040:(1-sinc)/a;
   const v=combine(.001*h/mass,sinc,a*cosc,1);
   const p=combine(.001*h*h/mass,cosc,ss,.5).map((x,k)=>x+(t-h)*v[k]);
   const f=t<cut?combine(1,Math.cos(a),Math.sin(a),1):[0,0,0];
   return {t,p,v,f}
  })
 }
 function grade(path,target){
  const axis=unit(target);let worst=0,side=0,along=0;
  for(const {p,v} of path){
   along=dot(p,axis);side=Math.max(side,mag(p.map((x,i)=>x-along*axis[i])));
   if(mag(v)>1e-14)worst=Math.max(worst,Math.acos(Math.max(-1,Math.min(1,dot(unit(v),axis))))*180/Math.PI)
  }
  return {worst,side,along,ok:along>=1&&worst<=5}
 }
 return {measure,trace,train,objective,grade}
})();
if(typeof module==='object'&&module.exports)module.exports=Recoil;
