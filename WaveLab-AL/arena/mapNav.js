/* Fixed-axis 60 GHz lab. No position or velocity is passed to the optical
   controller. Coordinates in mm, seconds and nN; angle and mass held fixed. */
const MapNav=(()=>{
 'use strict';
 const P=typeof FlightPhysics==='undefined'?require('../../WaveLab-Studio/physics.js'):FlightPhysics;
 const F=typeof FieldFlight==='undefined'?require('./fieldFlight.js'):FieldFlight;
 const cfg={...P.defaults,comX:0,comY:0,comZ:0},sigma=cfg.sigma,step=cfg.side/4;
 const scale=1e9/299792458,dt=15,steps=120,limit=5,goal=50,accel=1e-4;
 const sum=a=>a.reduce((s,x)=>s+x,0),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const cache=new Map(),normal=Math.exp;
 const axes=[-1.5,-.5,.5,1.5].map(x=>x*step);
 // Incoming and outgoing momentum per watt at each tile, normal incidence.
 // Average the ambiguous +/- Nyquist bin as in WaveProbe.
 function optics(id){
  if(cache.has(id))return cache.get(id);
  const all=F.bank.actions.map((a,j)=>{
   const o=P.spectrum(cfg,F.shape(id,j));
   const T=1-cfg.absorb-cfg.refl,dif=T*cfg.eff;
   return Array.from({length:16},(_,i)=>{
    let x=0,y=0,z=0,out=0;
    o.coeff[2*i].forEach((w,k)=>{
     const u=o.dx[k],v=o.dy[k],q=1-u*u-v*v;
     if(q<=0)return;
     if(k%4!==2)x+=w*u;
     if((k>>2)!==2)y+=w*v;
     z+=w*Math.sqrt(q);out+=w;
    });
    return [-scale*dif*x,-scale*dif*y,scale*(1+cfg.refl-(T-dif)-dif*z),dif*(1-out)];
   });
  });
  cache.set(id,all);return all;
 }
 function power(x,y,watts,flat=false){
  const a=step*step/(2*Math.PI*sigma*sigma),d=-.5/(sigma*sigma);
  const sx=axes.map(u=>normal(d*(x+u)**2)),sy=axes.map(v=>normal(d*(y+v)**2));
  const tiles=Array.from({length:16},(_,i)=>watts*a*sx[i%4]*sy[i>>2]);
  // Uniform plane wave at the centred beam's *mean* irradiance.
  if(flat)tiles.fill(watts*centre/16);
  return tiles;
 }
 const centre=sum(power(0,0,1));
 function load(c,p){
  const f=[0,0,0,0];for(let i=0;i<16;i++)for(let j=0;j<4;j++)f[j]+=p[i]*c[i][j];
  return f;
 }
 function signal(p){
  const t=sum(p);
  return t<1e-10?null:p.reduce((s,z,i)=>s+(i%4<2?z:-z),0)/t;
 }
 // Teach the inverse of the physical left/right detector on a translation stage.
 // The calibration axis is in the beam frame, never an inertial reference.
 const contrast=r=>Math.tanh(r/.22);
 function calibrate(){
  return Array.from({length:51},(_,i)=>{
   const x=i-25;
   return {x,q:contrast(signal(power(x,0,2)))};
  });
 }
 const knots=calibrate();
 function decode(q,table=knots){
  if(q==null)return null;
  let lo=0,hi=table.length-1;
  while(hi-lo>1){const m=(lo+hi)>>1;if(q<table[m].q)hi=m;else lo=m}
  const a=table[lo],b=table[hi];
  return a.x+(b.x-a.x)*clamp((q-a.q)/(b.q-a.q),0,1);
 }
 function random(seed){let x=seed>>>0;return ()=>{x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296}}
 function run({id='lens',scenario='beam',seed=603,kick=1,noise=.01,tau=45,strength=.02,parts=3}={}){
  if(!['beam','shift','uniform'].includes(scenario)||![-1,1].includes(kick)||!Number.isSafeInteger(seed)||
     !(tau>=1&&tau<=600&&strength>=0&&strength<=.05&&noise>=0&&noise<=.25&&Number.isInteger(parts)&&parts>=1&&parts<=30))throw Error('実験条件を確認してください');
  const bank=optics(id),rng=random(seed),jitter=random(seed^0x510a4d27),flat=scenario==='uniform';
  const levels=Array.from({length:12},()=>[1.2,1.6,2.4,2.8][Math.floor(rng()*4)]);
  const methods=['fixed','map','memory','aid'];
  const init=()=>({p:[0,0,0],v:[0,0,0],max:0,sse:0,ev:0,m:null,first:null,absorbed:0,changes:0,act:0});
  const agents=Object.fromEntries(methods.map(k=>[k,init()])),rows=[];
  const alpha=1-Math.exp(-dt/tau),lag=dt/alpha;
  for(let k=0;k<=steps;k++){
   const t=k*dt,watts=levels[Math.min(11,Math.floor(k/10))],offset=scenario==='shift'&&t>=900?8:0;
   const gains=Array.from({length:16},()=>1+(2*jitter()-1)*noise);
   const row={t,watts,offset};
   for(const method of methods){
    const a=agents[method],{p,v}=a;
    if(t===900)v[0]+=kick*strength;
    const tiles=power(p[0]-offset,p[1],watts,flat),readings=tiles.map((w,i)=>w*gains[i]);
    const r=signal(readings),q=r===null?null:contrast(r);
    const x=decode(q),old=decode(a.m);
    const speed=x==null||old==null?0:(x-old)/lag;
    // Sample-and-hold of the saturating differential signal, then passive relaxation.
    if(q!==null)a.m=a.m===null?q:a.m+alpha*(q-a.m);
    const estimate=method==='aid'?p[0]:x;
    const vHat=method==='aid'?v[0]:method==='memory'?speed:0;
    const target=estimate===null?0:-(estimate/(105*105)+2*vHat/105)/accel;
    let act=0,err=Infinity;
    if(method!=='fixed'&&estimate!==null)for(let j=0;j<bank.length;j++){
     const delta=Math.abs(load(bank[j],readings)[0]-target);
     if(delta<err){err=delta;act=j}
    }
    if(k===steps)act=a.act;
    if(k&&act!==a.act)a.changes++;
    a.act=act;
    const f=load(bank[act],tiles);
    if(x!==null){a.sse+=(x-p[0])**2;a.ev++}
    row[method]={p:p.slice(),v:v.slice(),estimate,old,vHat,act,f:f.slice(0,3),hit:sum(tiles),q,readings};
    if(k===steps)continue;
    const h=dt/parts;
    // The controller is held, but the received field changes with position.
    for(let s=0;s<parts;s++){
     const w=power(p[0]+v[0]*h/2-offset,p[1]+v[1]*h/2,watts,flat),force=load(bank[act],w);
     a.absorbed+=sum(w)*cfg.absorb*h;
     const turn=-v[0]/(accel*force[0]);
     if(turn>0&&turn<h)a.max=Math.max(a.max,Math.abs(p[0]+v[0]*turn*.5));
     for(let j=0;j<3;j++){
      const dv=force[j]*accel*h;p[j]+=h*(v[j]+dv/2);v[j]+=dv;
     }
     a.max=Math.max(a.max,Math.abs(p[0]));
     if(a.first===null&&a.max>limit)a.first=t+(s+1)*h;
    }
   }
   rows.push(row);
  }
  const summary={};
  for(const method of methods){
   const a=agents[method];
   summary[method]={max:a.max,first:a.first,pass:a.max<=limit&&a.p[2]>=goal,end:a.p[0],z:a.p[2],
    rmse:a.ev?Math.sqrt(a.sse/a.ev):null,absorbed:a.absorbed,changes:a.changes};
  }
  return {id,scenario,seed,kick,tau,strength,noise,rows,summary,limit,goal};
 }
 return {run,optics,power,signal,load,decode,calibrate,contrast,steps,dt,limit,goal};
})();
if(typeof module!=='undefined')module.exports=MapNav;
