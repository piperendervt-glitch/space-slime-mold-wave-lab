/* Straight radial chain in steady circular rotation. The offsets enter the
   forward model only. Inversion knows the calibrated chain and measured force. */
const Tether=(()=>{
 'use strict';
 const P=typeof FlightPhysics==='undefined'?require('../../WaveLab-Studio/physics.js'):FlightPhysics;
 const wavelength=299792458/60e9;
 const reference=world=>world==='earth'?6921000:149597870700;
 function balance(mu,r,L,N,density){
  const gap=L/(N-1),mass=.010*N+L*density,weights=[],y=[],g=[];
  let mean=0;
  // Lump half of each line segment's mass at each of its ends.
  for(let i=0;i<N;i++){
   const x=L*((2*i-(N-1))/(2*(N-1))),e=x/r;
   y.push(e);g.push(Math.expm1(-2*Math.log1p(e)));
   weights.push(.010+gap*density*((i===0||i===N-1) ? .5 : 1));
   mean+=weights[i]*g[i]/mass;
  }
  const omega2=mu*(1+mean)/r**3;
  // omega²(r+x)-mu/(r+x)² evaluated without subtracting two large forces.
  const residual=weights.map((m,i)=>m*mu/r**2*(mean+y[i]*(1+mean)-g[i]));
  const segments=[];
  let sum=0;
  for(let i=0;i<N-1;i++){sum-=residual[i];segments.push(sum)}
  return {segments,peak:Math.max(...segments),mass,gap,omega2,residual,
   balanceError:sum-residual[N-1]};
 }
 function sample({world='earth',length=1000,radial=10,phase=0,count=11,lineMg=0}={}){
  if(!['earth','sun'].includes(world)||![length,radial,phase,lineMg].every(Number.isFinite)||
    !Number.isInteger(count)||count<2||count>256||length<=0||lineMg<0)throw Error('鎖の形状が不正です');
  const R=reference(world),r=R+radial,body=P.planets[world],density=lineMg*1e-6;
  if(Math.min(R,r)-length/2<=body.R||Math.abs(radial)>R*.1)throw Error('中心天体と重なります');
  const result=q=>balance(body.mu,q,length,count,density);
  const actual=result(r),nominal=result(R);
  const signal=actual.peak-nominal.peak;
  // Invert the monotone load with a calibrated model, without using truth.
  let lo=Math.max(R*.90,body.R+length/2+.001),hi=R*1.1;
  for(let i=0;i<55;i++){
   const mid=(lo+hi)/2;
   if(result(mid).peak>actual.peak)lo=mid;else hi=mid;
  }
  const dr=R*1e-7,slope=(result(R+dr).peak-result(R-dr).peak)/(2*dr);
  const errorPerPPM=nominal.peak*1e-6/Math.abs(slope);
  // A separate known plane wave perpendicular to the nominal radial direction.
  // The orientation of the chain follows the local vertical at fixed time.
  const dphi=phase/R,path=length*Math.sin(dphi),cycles=path/wavelength;
  const fraction=cycles-Math.round(cycles);
  // A second phase measurement on an adjacent pair gives a coarse fix.
  // The ambiguity bound belongs to the SHORTEST measured spacing.
  const ratio=count-1;
  const shortCycles=cycles/ratio,adj=shortCycles-Math.round(shortCycles);
  const turns=Math.round(adj*ratio-fraction);
  const recovered=R*Math.asin(Math.max(-1,Math.min(1,wavelength*(fraction+turns)/length)));
  const adjacentLimit=R*Math.asin(Math.min(1,wavelength/(2*actual.gap)));
  const wrapped=R*Math.asin(Math.max(-1,Math.min(1,wavelength*fraction/length)));
  const wrapDistance=R*Math.asin(Math.min(1,wavelength/(2*length)));
  return {...actual,world,reference:R,radial,phase,lineMg,length,count,signal,
   nominal:nominal.peak,ppm:signal/nominal.peak*1e6,estimate:(lo+hi)/2-R,errorPerPPM,
   adjDegrees:adj*360,turns,recovered,adjacentLimit,path,cycles,phaseDegrees:fraction*360,wrapped,wrapDistance,wavelength};
 }
 return {sample,reference};
})();
if(typeof module!=='undefined')module.exports=Tether;
