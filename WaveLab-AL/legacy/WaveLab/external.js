// External illumination of a passive plate, independent of the waveguide source.
// SI photon momentum, model distances in mm, input power intercepted by the
// whole sample (W), force in nN/W. Fixed attitude, no gravity or feedback.
const ExternalLab=(()=>{
 'use strict';
 const W=typeof WavePhysics==='undefined'?require('./physics.js'):WavePhysics;
 const D=Math.PI/180,scale=1e9/299792458,T=600,dt=T/240;
 const dot=(a,b)=>a.reduce((r,x,j)=>r+x*b[j],0),mag=a=>Math.hypot(...a);
 const mul=(v,k)=>v.map(x=>x*k),sum=(a,b)=>a.map((x,j)=>x+b[j]);
 const wrap=d=>d>180||d< -180?((d%360)+540)%360-180:d;
 const dir=d=>[0,Math.sin(wrap(d)*D),Math.cos(wrap(d)*D)];
 // Requested intercepted watts are held through 60 degrees from either
 // normal. Outside that cone the incident irradiance is capped, so a plate
 // parallel to the beam receives no energy. No edge area is modeled.
 function powerFactor(angle){
  const z=Math.abs(dir(angle)[2]);
  return z<1e-12?0:z>=.5-1e-12?1:2*z
 }
 const field=n=>({re:new Float64Array(n),im:new Float64Array(n)});
 function beam(m,angle){
  if(m.config.mode!=='em')throw Error('外部照射の反作用試験は電磁波専用です。');
  if(!Number.isFinite(angle))throw Error('入射角を確認してください。');
  const incident=dir(angle),back=incident[2]<-1e-12,n=m.n,feed=field(n*n),modes=[];
  if(m.lambda<=2*m.dx*(1+Math.abs(incident[1])))throw Error('選択した波長は格子の分解能を超えています。');
  for(let j=0;j<n*n;j++){
   const col=j%n,row=(j/n)|0,phase=m.k*incident[1]*(row-(n-1)/2)*m.dx;
   feed.re[j]=Math.cos(phase)/n;feed.im[j]=Math.sin(phase)/n;
   // Project the output onto a basis of tilted plane waves orthogonal
   // on this aperture. Every second padded FFT bin is an N-point bin.
   const step=m.lambda/(n*m.dx);
   const x=(col<n/2?col:col-n)*step;
   const y=incident[1]+(row<n/2?row:row-n)*step,z2=1-x*x-y*y;
   if(z2>0)modes.push([4*row*n+2*col,x,y,(back?-1:1)*Math.sqrt(z2)])
  }
  return {incident,feed,modes,back}
 }
 // Borrow the propagation, mask and layer arrays; never replace the editor's
 // guided inputs, selected ports or objective. All beams share the same design.
 function setup(m,beams){
  const view=Object.create(m);
  view._feeds=beams.map(b=>b.feed);
  view.active=beams.map((_,j)=>j);
  return view
 }
 function rotate(f,feed,n,sign){
  const v=field(n*n);
  for(let j=0;j<n*n;j++){
   const c=n*feed.re[j],s=n*feed.im[j]*sign;
   v.re[j]=c*f.re[j]-s*f.im[j];v.im[j]=s*f.re[j]+c*f.im[j]
  }
  return v
 }
 // A rear beam meets the outermost phase screen first. Keep physical X,Y
 // unchanged, and let propagation distance increase toward negative Z.
 function gate(f,phase,sign){
  const z=field(f.re.length);
  for(let i=0;i<z.re.length;i++){
   const c=Math.cos(phase[i]),s=sign*Math.sin(phase[i]);
   z.re[i]=f.re[i]*c-f.im[i]*s;z.im[i]=f.re[i]*s+f.im[i]*c
  }
  return z
 }
 function reverse(m,input,feed){
  const planes=[];let f=feed;
  for(let j=m.phases.length-1;j>=0;j--){
   const after=gate(f,m.phases[j],1);planes.push(after);
   f=m._propagate(after,m.gap)
  }
  const out=field(m.n*m.n);
  for(let i=0;i<out.re.length;i++){
   out.re[i]=f.re[i]*m.mask[i];out.im[i]=f.im[i]*m.mask[i]
  }
  planes.push(out);
  const emitted=dot(planes[0].re,planes[0].re)+dot(planes[0].im,planes[0].im);
  return {input,feed,planes,preMask:f,rx:m._propagate(out,m.distance),emitted}
 }
 function observe(m,index,{incident,modes,feed,back}){
  const res=back?reverse(m,index,feed):m.forward(index),n=m.n;
  const a=W.angularSpectrum(rotate(res.planes.at(-1),feed,n,-1));
  // Power-normalized channels: |A|²/N² is the normal flux fraction by
  // Parseval. The incidence angle is already accounted for in intercepted W.
  // Missing power (mask loss, clipping by finite layers, unresolved orders)
  // is counted as absorbed with isotropic heat loss; no reflection is modeled.
  const outgoing=[0,0,0];
  let fraction=0;
  for(const [j,x,y,z] of modes){
   const w=(a.re[j]**2+a.im[j]**2)/(n*n);
   fraction+=w;outgoing[0]+=w*x;outgoing[1]+=w*y;outgoing[2]+=w*z
  }
  if(!(fraction<=1+1e-10&&mag(outgoing)<=fraction+1e-10))throw Error('照射の収支を確認してください。');
  // Suppress round-off in the exact uniform, unchanged-beam limit.
  const q=incident.map((x,i)=>Math.abs(x-outgoing[i])<1e-13?0:x-outgoing[i]);
  const item={back,incident,outgoing,fraction:Math.min(1,fraction),force:mul(q,scale),res};
  // dS = 2 Re <adj,dE>. q is the dimensionless momentum delivered.
  function adjoint(dSdq){
   const g=field(a.re.length);
   for(const [j,x,y,z] of modes){
    // Factor 4 converts the (2N)² inverse DFT normalization to N².
    const k=-4*(dSdq[0]*x+dSdq[1]*y+dSdq[2]*z);
    g.re[j]=k*a.re[j];g.im[j]=k*a.im[j]
   }
   return rotate(W.inverseAngularSpectrum(g),feed,n,1)
  }
  return {item,q,adjoint}
 }
 function measure(m,angle=0){
  const b=beam(m,angle);
  return observe(setup(m,[b]),0,b).item
 }
 function configure(m,options){
  const cfg={angleA:0,angleB:30,wattsA:2,wattsB:2,switchTime:300,mass:10,
             targetA:0,targetB:15,switched:true,...options};
  if(!cfg.switched)Object.assign(cfg,{angleB:cfg.angleA,wattsB:cfg.wattsA,targetB:cfg.targetA,switchTime:T});
  const {angleA,angleB,wattsA,wattsB,switchTime,mass,targetA,targetB,switched}=cfg;
  if(![wattsA,wattsB,switchTime,mass,targetA,targetB].every(Number.isFinite)||
     wattsA<0||wattsB<0||mass<=0||switchTime<=0||switchTime>T||
     (switched&&switchTime===T)||!Number.isInteger(switchTime/dt)||
     Math.abs(targetA)>180||Math.abs(targetB)>180)throw Error('照射条件または目標方向を確認してください。');
  cfg.wattsA*=powerFactor(angleA);cfg.wattsB*=powerFactor(angleB);
  const inputs=[beam(m,angleA)];
  if(switched)inputs.push(beam(m,angleB));
  const view=setup(m,inputs);
  const evaluate=()=>inputs.map((b,i)=>observe(view,i,b));
  return {cfg,view,evaluate}
 }
 const heading=v=>mag(v)>1e-14?Math.atan2(v[1],v[2])/D:null;
 function separation(a,b){
  const x=mag(a),y=mag(b);
  if(x<=1e-14||y<=1e-14)return null;
  const cross=Math.hypot(a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]);
  return Math.atan2(cross,dot(a,b))/D
 }
 function run(m,options={}){
  const {cfg,evaluate}=configure(m,options),data=evaluate();
  const a=data[0].item,b=data[1]?.item??a;
  const {wattsA,wattsB,switchTime:s,mass,targetA,targetB,switched}=cfg;
  const f=mul(a.force,wattsA),g=mul(b.force,wattsB),k=.001/mass;
  // Exact constant-acceleration segments, continuous velocity at the switch.
  const path=Array.from({length:241},(_,i)=>{
   const t=i*dt,u=Math.min(t,s),v=t-u;
   return {t,p:sum(mul(f,k*u*(t-u/2)),mul(g,k*v*v/2)),
           v:sum(mul(f,k*u),mul(g,k*v)),f:(t<s?f:g).slice()}
  });
  const A=path[s/dt],B=path.at(-1),u=dir(targetA),v=dir(targetB);
  const angleA=heading(A.v),angleB=heading(B.v),turn=separation(A.v,B.v);
  const errorA=separation(A.v,u),errorB=separation(B.v,v);
  const alongA=dot(A.p,u),alongB=dot(B.p,v);
  const ok=errorA!==null&&errorB!==null&&errorA<=5&&errorB<=5&&
           (!switched||alongA>=.25)&&alongB>=1;
  return {a,b,path,grade:{angleA,angleB,errorA,errorB,turn,ok,alongA,alongB}}
 }
 // Optimize the actual velocity headings, not the force direction in leg B.
 // A second target contributes to both gradients via accumulated impulse.
 // A small axial reward and a regularized speed deter vanishing solutions.
 function objective({cfg,view,evaluate},gradient){
  const results=evaluate(),[a,b]=results;
  const ea=cfg.wattsA*cfg.switchTime,eb=cfg.wattsB*(T-cfg.switchTime);
  const norm=ea+eb||1,wa=ea/norm,wb=eb/norm;
  const v=b?sum(mul(a.q,wa),mul(b.q,wb)):a.q;
  const derivatives=results.map(()=>[0,0,0]);
  let score=0;
  function add(q,angle,weights){
   const u=dir(angle),p=dot(u,q),r=Math.sqrt(dot(q,q)+1e-6);
   score+=p/r+.001*p;
   if(gradient){
    const d=u.map((z,j)=>z*(1/r+.001)-p*q[j]/(r*r*r));
    weights.forEach((w,i)=>derivatives[i]=sum(derivatives[i],mul(d,w)))
   }
  }
  if(b&&ea>0)add(a.q,cfg.targetA,[1,0]);
  if(ea+eb>0)add(v,cfg.targetB,b?[wa,wb]:[1]);
  if(!gradient)return score;
  // Reuse the existing propagation adjoint, including inter-layer diffraction.
  if(results.some(r=>r.item.back)){
   // Reverse-mode derivative through the actual ordering for each side.
   const mask=new Float64Array(view.n*view.n),phases=view.phases.map(()=>new Float64Array(mask.length));
   results.forEach(({item,adjoint},id)=>{
    const {res,back}=item;
    let a=adjoint(derivatives[id]);
    const atMask=f=>{
     for(let i=0;i<mask.length;i++){
      mask[i]+=2*(a.re[i]*f.re[i]+a.im[i]*f.im[i]);
      a.re[i]*=view.mask[i];a.im[i]*=view.mask[i]
     }
    };
    if(back)atMask(res.preMask);
    for(let step=0;step<phases.length;step++){
     const j=back?step:phases.length-step-1,f=res.planes[phases.length-step-(back?1:0)];
     if(back)a=view._propagate(a,-view.gap);
     for(let i=0;i<mask.length;i++)phases[j][i]+=2*(a.im[i]*f.re[i]-a.re[i]*f.im[i]);
     a=gate(a,view.phases[j],-1);
     if(!back)a=view._propagate(a,-view.gap)
    }
    if(!back)atMask(res.feed)
   });
   return {mask,phases,score}
  }
  const cached=Object.create(view);
  cached.forward=i=>results[i].item.res;
  const g=cached.gradient((_,res,adj)=>{
   const i=res.input;
   // WavePhysics.gradient averages its active ports.
   const v=results[i].adjoint(mul(derivatives[i],results.length));
   adj.re.set(v.re);adj.im.set(v.im);
   return score
  });
  return g
 }
 function train(m,options={},steps=12){
  if(!Number.isInteger(steps)||steps<0)throw Error('学習回数を確認してください。');
  const context=configure(m,options),start=m.iteration;
  for(let t=0;t<steps;t++){
   const g=objective(context,true),changes=[];
   function include(values,d,locks,phase){
    let ss=0;
    for(let i=0;i<d.length;i++){
     if(locks[i])d[i]=0;
     ss+=d[i]*d[i]
    }
    if(ss>1e-32)changes.push({values,d,locks,phase,old:values.slice(),
      factor:(phase?.26:.14)*Math.sqrt(values.length/ss)})
   }
   if(m.phases.length)m.phases.forEach((p,i)=>include(p,g.phases[i],m.phaseLocks[i],true));
   else include(m.mask,g.mask,m.locks,false);
   if(!changes.length)break;
   let accepted=false;
   try{
    for(let a=1;a>=1/256;a/=2){
     for(const {values,d,locks,phase,old,factor} of changes){
      for(let i=0;i<values.length;i++)if(!locks[i]){
       const x=old[i]+a*factor*d[i],tau=2*Math.PI;
       values[i]=phase?x-tau*Math.floor(x/tau):Math.min(1,Math.max(0,x))
      }
     }
     if(objective(context,false)>g.score+1e-13){accepted=true;break}
    }
   }finally{
    if(!accepted)for(const {values,old} of changes)values.set(old)
   }
   if(!accepted)break;
   m.iteration++
  }
  return m.iteration-start
 }
 return {measure,run,train,powerFactor,gradient:(m,cfg)=>objective(configure(m,cfg),true),
         score:(m,cfg)=>objective(configure(m,cfg),false)}
})();
if(typeof module==='object'&&module.exports)module.exports=ExternalLab;
