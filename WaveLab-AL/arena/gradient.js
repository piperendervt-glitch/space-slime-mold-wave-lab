/* Instantaneous, noiseless two-body gravity signals. SI, except angle in degrees.
   See gradient.md for the observability and instrumentation assumptions. */
const Gradient=(()=>{
'use strict';
const P=typeof FlightPhysics==='undefined'?require('../../WaveLab-Studio/physics.js'):FlightPhysics;
const references={earth:P.planets.earth.R+550000,sun:149597870700};
const independent=1e-13,floor=1e-15,gainError=1e-5,mass=.010;
function axes(mu,r,L){
 const u=(L/(2*r))**2,g=mu*L/r**3;
 // Signed endpoint difference, projected onto the corresponding baseline.
 const radialAccel=2*g/(1-u)**2,transverseAccel=-g/(1+u)**1.5;
 const slope=-g/r*(2*(3+u)/(1-u)**3+3/(1+u)**2.5);
 return {u,radialAccel,transverseAccel,slope,contrast:radialAccel-transverseAccel};
}
function invert(mu,length,contrast){
 if(![mu,length,contrast].every(v=>Number.isFinite(v)&&v>0))
  throw Error('重力定数・基線長・加速度差を確認してください。');
 let lo=length/2,hi=Math.max(2*length,2*Math.cbrt(3*mu*length/contrast));
 while(axes(mu,hi,length).contrast>contrast)hi*=2;
 for(let i=0;i<80;i++){
  const mid=(lo+hi)/2;
  if(mid===lo||mid===hi)break;
  if(axes(mu,mid,length).contrast>contrast)lo=mid;else hi=mid;
 }
 return (lo+hi)/2;
}
// Exact point-mass torque about a central, frictionless pin. Rationalising
// the inverse-cube difference avoids subtracting two large accelerations.
function shape(r,L,c){
 const q=L/(2*r);
 const a=Math.sqrt(1+q*q+2*q*c),b=Math.sqrt(1+q*q-2*q*c);
 return 2*(a*a+a*b+b*b)/((a+b)*(a*b)**3);
}
function sample({world='earth',length=100,radial=0,count=1,angle=45,phase=0}={}){
 if(!Object.hasOwn(references,world))throw Error('地球または太陽を選択してください。');
 const reference=references[world],radius=reference+radial,{mu,R}=P.planets[world];
 if(![length,radial,angle,phase].every(Number.isFinite)||!Number.isSafeInteger(count)||count<1||
    !(length>0)||Math.min(reference,radius)-length/2<=R)
  throw Error('各端点が天体の外にある正の基線長と、1 以上の計器数を指定してください。');
 const a=axes(mu,radius,length),b=axes(mu,reference,length);
 const {radialAccel,transverseAccel,slope,contrast}=a;
 // Stable difference from the nominal formation, even for short sensors.
 const q=Math.log1p(radial/reference),du=b.u*Math.expm1(-2*q);
 const radialSignal=b.radialAccel*Math.expm1(-3*q-2*Math.log1p(-du/(1-b.u)));
 const transverseSignal=b.transverseAccel*Math.expm1(-3*q-1.5*Math.log1p(du/(1+b.u)));
 const signal=radialSignal-transverseSignal;
 const estimatedRadius=invert(mu,length,contrast),estimate=estimatedRadius-reference;
 const noise=Math.hypot(independent/Math.sqrt(count),floor),snr=Math.abs(signal)/noise;
 const sigmaR=noise/Math.abs(slope);
 const systematicR=Math.abs(invert(mu,length,contrast*(1+gainError))-estimatedRadius);
 const n=Math.sqrt(mu/radius**3),theta=(angle%180)*Math.PI/180;
 const cos=Math.abs(angle%180)===90?0:Math.cos(theta),sin=Math.sin(theta);
 const k=shape(radius,length,cos),k0=shape(reference,length,cos);
 const angularAccel=-n*n*sin*cos*k,angularReference=-mu/reference**3*sin*cos*k0;
 const angularSignal=angularReference*Math.expm1(-3*q+Math.log1p((k-k0)/k0));
 // Illustrative angular readout uncertainty in rad/s². It is a separate
 // instrument assumption, not a conversion from acceleration to angle.
 const angularNoise=Math.hypot(1e-13/Math.sqrt(count),1e-15);
 const angularSnr=Math.abs(angularSignal)/angularNoise;
 const inertia=mass*(length/2)**2,torque=inertia*angularAccel;
 return {world,reference,radius,length,radial,count,phase,rotation:phase/reference,angle,mu,n,
  radialAccel,transverseAccel,radialSignal,transverseSignal,contrast,nominal:b.contrast,
  signal,noise,independent,floor,snr,estimatedRadius,estimate,slope,sigmaR,gainError,systematicR,
  angularAccel,angularReference,angularSignal,angularNoise,angularSnr,mass,inertia,torque};
}
return {sample,invert};
})();
if(typeof module!=='undefined')module.exports=Gradient;
