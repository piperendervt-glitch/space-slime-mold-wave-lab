/* Intermediate samples of FlightPhysics.spectrum's scalar tile model.
   Each tile has its own unit input and phase origin. The screens have no
   mutual coherence between tiles and no absolute electric-field calibration. */
const WaveFlowCore=(()=>{
'use strict';
const P=typeof FlightPhysics!=='undefined'?FlightPhysics:require('./physics.js');
const tau=2*Math.PI;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const add=(u,v)=>u.map((x,i)=>x+v[i]);
const scale=(u,k)=>u.map(x=>x*k);

// Unitary 4×4 DFT, interleaved real and imaginary components.
const basis=Array.from({length:256},(_,i)=>{
 const j=i>>4,k=i%16,phase=Math.PI/2*((j%4)*(k%4)+(j>>2)*(k>>2));
 return [.25*Math.cos(phase),.25*Math.sin(phase)]
});
function transform(src,sign){
 const dst=Array(32).fill(0);
 for(let j=0;j<16;j++)for(let k=0;k<16;k++){
  const factor=basis[16*j+k],x=factor[0],y=sign*factor[1];
  dst[2*j]+=x*src[2*k]-y*src[2*k+1];
  dst[2*j+1]+=x*src[2*k+1]+y*src[2*k]
 }
 return dst
}
function advance(field,k,phase){
 const i=2*k,x=field[i],y=field[i+1],c=Math.cos(phase),s=Math.sin(phase);
 field[i]=x*c-y*s;field[i+1]=x*s+y*c
}
function samples({c,opt},h,side){
 const wavelength=299.792458/c.ghz,phi=tau*(c.n-1)*c.depth/wavelength;
 // The flight model uses normal incidence in the gap. It applies the
 // incidence angle to the outgoing orders only, in FlightPhysics.loads.
 const gate=opt.dx.map((x,k)=>{
  const y=opt.dy[k],z=1-x*x-y*y;
  return z>0?tau*c.gap*Math.sqrt(z)/wavelength:null
 });
 return Array.from({length:16},(_,i)=>{
  const first=side*256+i*16,second=(1-side)*256+i*16;
  const afterFirst=Array(32).fill(0);
  for(let k=0;k<16;k++){
   afterFirst[2*k]=.25;
   advance(afterFirst,k,h[first+k]*phi)
  }
  const modes=transform(afterFirst,-1);
  for(let k=0;k<16;k++){
   if(gate[k]===null)modes[2*k]=modes[2*k+1]=0;
   else advance(modes,k,gate[k])
  }
  const beforeSecond=transform(modes,1),afterSecond=beforeSecond.slice();
  for(let k=0;k<16;k++)advance(afterSecond,k,h[second+k]*phi);
  return [afterFirst,beforeSecond,afterSecond]
 })
}
// loads() exposes total power, centroid and outgoing orders. Reconstruct
// its individual Gaussian weights with the same cap and per-tile cutoff.
function illumination({c,l,opt},row,loads,u){
 if(!loads.B)return Array(16).fill(0);
 const from=P.rot(row.q,add(row.d,scale(loads.center,-1)),true),sigma=c.sigma*.001;
 const area=Math.abs(u[2])*l*l/(16*tau*sigma*sigma),inv=.5/(sigma*sigma);
 const weights=opt.nodes.map(node=>{
  const pos=add(from,node),along=dot(pos,u);
  return Math.exp(-Math.max(0,dot(pos,pos)-along*along)*inv)*area
 });
 const cap=Math.max(1,weights.reduce((s,x)=>s+x,0));
 return weights.map(x=>{
  const power=c.watts*x/cap;
  return power<1e-16?0:power
 })
}
function positive(rays){
 return rays.filter(ray=>ray.power>0).sort((a,b)=>b.power-a.power)
}
function sample(env,h,row){
 const {c}=env,{t,d,v,q,w}=row,a=P.loads(env,t,d,v,q,w,true);
 const beamIn=P.rot(q,a.beamDir,true),solarIn=P.rot(q,scale(a.sunDir,-1),true);
 const powers=illumination(env,row,a,beamIn);
 // +Z traverses plate 0 then plate 1. Reversing Z swaps the screens
 // without mirroring their body-fixed XY indices. Multiply these unit
 // responses by sqrt(power) for incident-weighted amplitudes.
 const tiles=samples(env,h,beamIn[2]>0?0:1).map((phases,i)=>({power:powers[i],phases}));
 // k=0 includes the undiffracted beam and its zeroth order. k=16 is
 // the specular reflection. Do not truncate orders for the momentum sum.
 // Near grazing incidence rounding can close order 0 (dir=[0,0,0]) while
 // its undiffracted share still goes straight through in the force law.
 const straight=a.rays[0];
 if(straight?.power>0&&!P.len(straight.dir))straight.dir=beamIn.slice();
 const paths={beam:positive(a.rays),solar:positive([
  {dir:solarIn.slice(),power:a.S*(1-c.reflect-c.sAbs),k:0},
  {dir:[solarIn[0],solarIn[1],-solarIn[2]],power:a.S*c.reflect,k:16}
 ])};
 // The model assigns zero net momentum to unresolved scattering. Compare
 // only radiation forces, excluding drag, even when the latter is enabled.
 const flux=add(scale(beamIn,a.B),scale(solarIn,a.S));
 for(const {power,dir} of [...paths.beam,...paths.solar]){
  for(let i=0;i<3;i++)flux[i]-=power*dir[i]
 }
 const force=row.Fbeam&&row.Fsolar?P.rot(q,add(row.Fbeam,row.Fsolar),true):add(a.beamForce,a.solarForce);
 const residual=P.len(flux.map((x,i)=>(x/299792458-force[i])*1e9));
 return {tiles,beamIn,solarIn,paths,residual}
}
return {sample}
})();
if(typeof module!=='undefined')module.exports=WaveFlowCore;
