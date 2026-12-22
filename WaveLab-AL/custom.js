// Power-normalized thin phase screen optimizer. Uses the Wave Lab FFT, never the receive score.
function customScreen(model,target,optimize=true,probe={}){
 const Q=16384,PI=Math.PI,K=1e9/299792458,wl=299.792458/60,theta=2*PI*(Math.sqrt(2.9)-1+(probe.dn||0))*3.2/wl;
 const idx=k=>((k>>6)+32)*128+(k%64)+32;
 const arr=()=>new Float64Array(Q),U=arr(),V=arr(),Z=arr(),beam=arr(),field=()=>({re:arr(),im:arr()});
 let mask=Array.from(model.mask),power=0,L=Math.hypot(...target)||1,dir=target.map(v=>v/L);
 for(let i=0;i<Q;i++){
  const x=i%128,y=i>>7;
  U[i]=(x<64?x:x-128)*wl/102.4;V[i]=(y<64?y:y-128)*wl/102.4;
  Z[i]=Math.sqrt(Math.max(0,1-U[i]**2-V[i]**2));
 }
 for(let k=0;k<4096;k++){
  let q=idx(k),x=k%64-31.5,y=(k>>6)-31.5;
  power+=Math.exp(-.0064*(x*x+y*y));
  const sector=(x>0?1:0)+(y>0?2:0);
  if(probe.sector===undefined||probe.sector===sector)beam[q]=Math.exp(-.0032*((x+(probe.x||0)/.8)**2+(y+(probe.y||0)/.8)**2));
 }
 const angle=(probe.angle||0)*PI/180;
 const incoming=[Math.sin(angle),0,Math.cos(angle)];
 let intercept=0,px=0,py=0;
 for(let k=0;k<4096;k++){const w=beam[idx(k)]**2/power*incoming[2];intercept+=w;px+=w*.8*(k%64-31.5);py+=w*.8*((k>>6)-31.5)}
 let best=null;
 function calc(a){
  const b=field(),back=field();
  for(let k=0;k<4096;k++){
   const i=idx(k),phase=a[k]*theta+2*PI*.8*(k%64-31.5)*incoming[0]/wl,amp=beam[i]*Math.sqrt(incoming[2]/power);
   b.re[i]=amp*Math.cos(phase);b.im[i]=amp*Math.sin(phase)
  }
  modalFFT(b,-1);
  let f=incoming.map(x=>x*K*intercept),total=0;
  for(let i=0;i<Q;i++)if(Z[i]){
   const p=(b.re[i]**2+b.im[i]**2)/Q;
   f[0]-=K*p*U[i];f[1]-=K*p*V[i];f[2]-=K*p*Z[i];total+=p;
   let w=-dir[0]*U[i]-dir[1]*V[i]-dir[2]*Z[i]+.45;
   back.re[i]=b.re[i]*w;back.im[i]=b.im[i]*w;
  }
  modalFFT(back,1);
  const grad=a.map((h,k)=>{
   let i=idx(k);
   return model.locks[k]?0:2*theta*beam[i]/Math.sqrt(power)*(Math.cos(h*theta)*back.im[i]-Math.sin(h*theta)*back.re[i])
  });
  return {f,grad,total,score:f.reduce((r,v,i)=>r+dir[i]*v/K,0)+.45*total,a}
 }
 const initial=calc(mask);best=initial;
 if(optimize){
  for(let start of [initial,calc(mask.map((h,k)=>model.locks[k]?h:(((-(dir[0]*(k%64)+dir[1]*(k>>6))*.8*.64/wl)%1+1)%1)))]){
   let now=start;
   for(let it=0;it<32;it++){
    let step=100;
    while(step>0.1){
     const trial=calc(now.a.map((v,i)=>Math.min(1,Math.max(0,v+step*now.grad[i]))));
     if(trial.score>now.score){now=trial;break}step/=2;
    }
    if(step<=.1)break;
   }
   if(now.score>best.score)best=now;
  }
 }
 if(best.a.some((v,k)=>model.locks[k]&&v!==model.mask[k]))throw Error('fixed mask changed');
 if(probe.only)return {f:initial.f,intercept,px:px/intercept,py:py/intercept,unresolved:intercept-initial.total}; const binary=calc(best.a.map(x=>+(x>.5)));
 return {mask:best.a,locks:model.locks,initial:initial.f,f:best.f,binary:binary.f,total:best.total}
}

