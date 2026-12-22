/* Read-only 60 GHz inspector. Forces follow the same incoherent 4x4 tiles
   as ClayPlate. The section viewer also resolves a coherent scalar field
   through the finite two-screen aperture. See waveProbe.md. */
const WaveProbe=(()=>{
 'use strict';
 const P=typeof FlightPhysics==='undefined'?require('../../WaveLab-Studio/physics.js'):FlightPhysics;
 const Q=[0,0,0,1],ZERO=[0,0,0],D=P.defaults;
 const TAU=Math.PI*2,wave=299.792458/D.ghz,k=TAU/wave;
 const valid=x=>Number.isFinite(x)&&x>=0&&x<=1;
 function source(h,angle,watts){
  if(h?.length!==512||!Array.from(h).every(valid)||!Number.isFinite(angle)||
     !Number.isFinite(watts)||watts<0||watts>5)throw Error('形状・入射角・電力を確認してください。');
  let a=angle%360;
  if(a>180)a-=360;
  if(a<=-180)a+=360;
  // Avoid a spurious field from sin(pi) at exact grazing.
  const side=Math.abs(a)===90?0:Math.abs(a)<90?1:-1;
  const incident=[a===0||a===180?0:Math.sin(a*Math.PI/180),0,side?Math.cos(a*Math.PI/180):0];
  return {a,side,incident};
 }
 function simulate({h,angle=0,watts=2,target=1}){
  const {a,side,incident}=source(h,angle,watts);
  if(![-1,1].includes(target))throw Error('目標方向を確認してください。');
  const c={...D,solar:false,gravity:false,gg:false,free:false,beam:true,beamAz:0,
    roll:0,pitch:0,yaw:0,tilt:a,watts,comX:0,comY:0,comZ:0};
  const e=P.env(c,h),o=e.opt,force=[0,0,0],torque=[0,0,0],modes=new Map();
  // Keep exactly the old incidence convention at game angles. Outside
  // that range use the same transfer, with an exact zero for 90 / 270.
  if(!side||a===180)e.beam=incident;
  let scatter=0,hit,abs,spot;
  for(const sx of [-1,1])for(const sy of [-1,1]){
   const dx=o.dx.map((x,i)=>(i&3)===2?Math.abs(x)*sx:x);
   const dy=o.dy.map((y,i)=>(i>>2)===2?Math.abs(y)*sy:y);
   // P.loads uses o.coeff[2*tile+1] for light from +Z: upper screen first.
   const r=P.loads({...e,opt:{...o,dx,dy}},0,ZERO,ZERO,Q,ZERO,true);
   for(let i=0;i<3;i++){force[i]+=r.force[i]*.25e9;torque[i]+=r.tor[i]*.25e12}
   hit=r.B;abs=r.abs;spot=r.spot;scatter+=r.scattered*.25;
   for(const beam of r.rays){
    if(beam.power<=0)continue;
    const key=beam.dir.join(',');
    if(!modes.has(key))modes.set(key,{...beam,power:0});
    modes.get(key).power+=beam.power*.25;
   }
  }
  const [fx,fy,fz]=force,rays=[...modes.values()].sort((a,b)=>b.power-a.power);
  const reflect=rays.find(r=>r.k===16)?.power||0;
  const out=rays.reduce((s,r)=>s+(r.k!==16?r.power:0),0);
  const goal=.15,passed=target*fx>=goal;
  const reason=passed?'横推力が目標に到達':!hit?'照射なし':target*fx<-1e-9?'目標と逆向き':'横推力が不足';
  return {passed,reason,hint:'入射角を変えて比較できます。',goal,fx,fy,fz,force,torque,hit,out,
    reflect,abs,scatter,incident:e.beam,spot,rays,side};
 }

 // A 51.2 mm square, 0.8 mm pixels, zero-padded to twice the side.
 // Reuse an FFT plan and the propagation kernel for the constant slice step.
 const N=64,W=N*2,start=(W-N)/2,NZ=33,face=8,last=24,step=D.gap/(last-face);
 const pitch=D.side/N,rad=k*(D.n-1)*D.depth;
 let plan;
 function makePlan(){
  const bit=new Int16Array(W),s=new Float64Array(W),c=new Float64Array(W);
  const mult=new Float64Array(2*W*W);
  for(let i=0;i<W;i++){
   bit[i]=(bit[i>>1]>>1)|((i&1)*(W>>1));
   c[i]=Math.cos(TAU*i/W);s[i]=Math.sin(TAU*i/W);
  }
  const spacing=TAU/(W*pitch);
  for(let v=0;v<W;v++)for(let u=0;u<W;u++){
   const j=2*(v*W+u);
   const kz2=k*k-spacing**2*(Math.min(u,W-u)**2+Math.min(v,W-v)**2);
   if(kz2>=0){
    const phase=step*Math.sqrt(kz2);
    mult[j]=Math.cos(phase);mult[j+1]=Math.sin(phase);
   }else mult[j]=Math.exp(-step*Math.sqrt(-kz2));
  }
  return {bit,s,c,mult};
 }
 function fft(values,inverse){
  const {bit,c,s}=plan,sign=inverse?1:-1;
  for(let pass=0;pass<2;pass++){
   const stride=pass?2*W:2;
   for(let line=0;line<W;line++){
    const offset=pass?2*line:2*line*W;
    for(let i=0;i<W;i++){
     if(bit[i]<=i)continue;
     const u=offset+i*stride,v=offset+bit[i]*stride;
     const x=values[u],y=values[u+1];
     values[u]=values[v];values[u+1]=values[v+1];
     values[v]=x;values[v+1]=y;
    }
    for(let n=1;n<W;n*=2){
     const gap=stride*n,indexStep=W/(2*n);
     for(let j=offset;j<offset+W*stride;j+=2*gap){
      for(let u=j,i=0;u<j+gap;u+=stride,i+=indexStep){
       const v=u+gap,x=values[v],y=values[v+1];
       const a=c[i]*x-sign*s[i]*y,b=sign*s[i]*x+c[i]*y;
       values[v]=values[u]-a;values[v+1]=values[u+1]-b;
       values[u]+=a;values[u+1]+=b;
      }
     }
    }
   }
  }
  if(inverse)for(let j=0;j<values.length;j++)values[j]/=W*W;
 }
 function multiply(values,weights){
  for(let i=0;i<values.length;i+=2){
   const x=values[i],y=values[i+1];
   values[i]=x*weights[i]-y*weights[i+1];
   values[i+1]=y*weights[i]+x*weights[i+1];
  }
 }

 // Re(E exp(-i ωt)), interleaved real and imaginary components. Output
 // always follows world +Z. Back incidence reverses the traversal, never X or Y.
 function field({h,angle=0,watts=2}){
  const {side,incident}=source(h,angle,watts);
  const amp=new Float32Array(2*N*N*NZ);
  const out={nx:N,ny:N,nz:NZ,sideMM:D.side,zMin:-D.gap,zMax:D.gap,side,amp,peak:0};
  if(!side||!watts)return out;
  plan??=makePlan();
  const state=new Float64Array(2*W*W),spectrum=state.slice();
  const [sx,,sz]=incident,incidentGain=Math.sqrt(watts*.5*Math.abs(sz));
  const inverseWidth=1/(4*D.sigma**2),transmit=Math.sqrt(1-D.refl-D.absorb);
  let peak2=0;
  const index=(x,y)=>2*((start+y)*W+start+x);
  // Pixel samples use the center of each subcell, as in the design lattice.
  function illuminate(z){
   const alongY=Float64Array.from({length:N},(_,y)=>Math.exp(-inverseWidth*((y+.5-N*.5)*pitch)**2));
   for(let x=0;x<N;x++){
    const dx=(x+.5-N*.5)*pitch;
    const phase=k*(dx*sx+z*sz),t=dx*sz-z*sx,gain=incidentGain*Math.exp(-t*t*inverseWidth);
    const re=gain*Math.cos(phase),im=gain*Math.sin(phase);
    for(let y=0;y<N;y++){
     const i=index(x,y);
     state[i]=re*alongY[y];state[i+1]=im*alongY[y];
    }
   }
  }
  function snapshot(layer){
   let o=(side<0?NZ-1-layer:layer)*2*N*N;
   for(let y=0;y<N;y++){
    let i=index(0,y);
    for(let x=0;x<N;x++){
     const re=state[i++],im=state[i++];
     amp[o++]=re;amp[o++]=im;
     peak2=Math.max(peak2,re*re+im*im);
    }
   }
  }
  // Mask the padded part on the second plane. The boundary condition is a
  // finite transmitted aperture, not a periodically repeated array of plates.
  function screen(screenIndex){
   const offset=(side<0?1-screenIndex:screenIndex)*256;
   const gain=screenIndex?1:transmit;
   spectrum.fill(0);
   for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const col=x>>2,row=y>>2,i=index(x,y);
    const tile=(col>>2)+4*(row>>2),cell=(col&3)+4*(row&3);
    const phase=rad*h[offset+tile*16+cell],c=gain*Math.cos(phase),s=gain*Math.sin(phase);
    spectrum[i]=c*state[i]-s*state[i+1];
    spectrum[i+1]=s*state[i]+c*state[i+1];
   }
   state.set(spectrum);
   fft(spectrum,false);
  }
  for(let iz=0;iz<NZ;iz++){
   if(iz<=face)illuminate(side*(iz-16)*step);
   else{
    multiply(spectrum,plan.mult);
    state.set(spectrum);fft(state,true);
   }
   if(iz===face)screen(0);
   if(iz===last)screen(1);
   snapshot(iz);
  }
  out.peak=Math.sqrt(peak2);
  return out;
 }
 return {simulate,field};
})();
if(typeof module!=='undefined')module.exports=WaveProbe;
