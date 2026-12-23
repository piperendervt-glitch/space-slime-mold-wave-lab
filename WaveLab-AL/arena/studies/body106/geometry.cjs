'use strict';
// Phase 106 mass model. Coordinates in mm, masses in g, inertias returned in SI.
// X=0 at the mirror plane. Photons move along +X; "front" is the sunward sphere at -d.
const B=require('../scales097/model.js'),G=require('../research098/genes100.json');
const width_mm=Math.sqrt(B.area)*1000, hole_mm=width_mm/4;
const mass0_g=B.mass*1000,plate_g=5, nominalBall_g=2.5;
const ballDensity_g_cm3=8, fibreDensity_g_cm3=2.5, rho=fibreDensity_g_cm3/1000;
const r_mm=Math.cbrt(3*nominalBall_g*1000/(4*Math.PI*ballDensity_g_cm3));
const postDiameter_mm=.05, shaftDiameter_mm=.30,frameDiameter_mm=.04,filmThickness_mm=.012;
const post=postDiameter_mm/2,shaft=shaftDiameter_mm/2,frame=frameDiameter_mm/2;
const webArea_mm2=width_mm**2*G.web/100;
// Treat the four rails as slender rods. The web includes the perimeter rails.
const perimeter_mm=4*width_mm, frameArea_mm2=perimeter_mm*frameDiameter_mm;
const strand_g=(webArea_mm2-frameArea_mm2)*filmThickness_mm*rho;
const frame_g=perimeter_mm*Math.PI*frame**2*rho,net_g=strand_g+frame_g;
const plateTransverse=plate_g*(width_mm**2+hole_mm**2)/12;
const netPolar=strand_g*width_mm**2/6+frame_g*(width_mm**2/3+frame**2/4);
const netTransverse=strand_g*(width_mm**2+filmThickness_mm**2)/12+
  frame_g*(width_mm**2/6+3*frame**2/8);
function make({L_mm=4,trim=true,err_um=0,wear=0}={}){
 if(typeof trim!=='boolean'||![L_mm,err_um,wear].every(Number.isFinite)||
    wear<0||wear>1||Math.abs(L_mm)>50||Math.abs(err_um)>5000)throw RangeError('geometry');
 const posts_g=4*Math.PI*post**2*Math.abs(L_mm)*rho;
 const offsetMoment=L_mm*(net_g+posts_g/2);
 const Ix0=2*plateTransverse+netPolar+posts_g*(width_mm**2/2+post**2/2);
 const Iy0=plateTransverse+netTransverse+net_g*L_mm**2+
   posts_g*(width_mm**2/4+L_mm**2/3+post**2/4);
 function shaftMass(d){return 2*(d-r_mm)*Math.PI*shaft**2*rho}
 function diff(d){
   const m=shaftMass(d),ballMass=mass0_g-plate_g-net_g-posts_g-m;
   // Intrinsic sphere inertia cancels for an isotropic sphere.
   return Iy0-Ix0+m*((d-r_mm)**2/3-shaft**2/4)+ballMass*d*d;
 }
 let nominal_d_mm=width_mm/Math.sqrt(12);
 if(trim){
   let lo=r_mm,hi=width_mm/2;
   if(!(diff(lo)<0&&diff(hi)>0))throw RangeError('No equal-inertia solution');
   for(let i=0;i<55;i++){
     const mid=(lo+hi)*.5;
     if(diff(mid)>0)hi=mid;else lo=mid;
   }
   nominal_d_mm=(lo+hi)*.5;
 }
 // No compensating readjustment after a symmetric build error or asymmetric mass loss.
 const d_mm=nominal_d_mm+err_um*.001;
 if(!(d_mm>r_mm))throw RangeError('sphere overlap');
 const shaft_g=shaftMass(nominal_d_mm),shaftLength_mm=2*(d_mm-r_mm);
 const balls=mass0_g-plate_g-shaft_g-net_g-posts_g;
 const adjust=trim?offsetMoment/nominal_d_mm:0;
 const ballFront_g=(balls+adjust)/2,fillRear=(balls-adjust)/2;
 const lost_g=wear*fillRear,ballRear_g=fillRear-lost_g;
 const mass_g=mass0_g-lost_g;
 const com_mm=(offsetMoment+d_mm*(ballRear_g-ballFront_g))/mass_g;
 const intrinsic=.4*(ballFront_g+ballRear_g)*r_mm**2;
 const ix=Ix0+shaft_g*shaft**2/2+intrinsic;
 const iy=Iy0+shaft_g*(shaftLength_mm**2/12+shaft**2/4)+intrinsic+
    (ballFront_g+ballRear_g)*d_mm**2-mass_g*com_mm**2;
 if(!(ballFront_g>0&&fillRear>0&&ix>0&&iy>0))throw RangeError('inertia budget');
 const intersects=Math.abs(Math.abs(L_mm)-d_mm)<r_mm;
 return {L_mm,trim,err_um,wear,width_mm,hole_mm,d_mm,nominal_d_mm,r_mm,
   mass:mass_g*.001,inertia:[ix*1e-9,iy*1e-9,iy*1e-9],com_mm,
   plate_g,ballFront_g,ballRear_g,net_g,frame_g,strand_g,shaft_g,posts_g,lost_g,
   postDiameter_mm,shaftDiameter_mm,frameDiameter_mm,shaftLength_mm,
   webArea_mm2,frameArea_mm2,filmThickness_mm,ballDensity_g_cm3,fibreDensity_g_cm3,
   netIntersectsBall:intersects,netIntersectsShaft:Math.abs(L_mm)<d_mm-r_mm,
   sphereSection_mm2:intersects?Math.PI*(r_mm**2-(Math.abs(L_mm)-d_mm)**2):0};
}
module.exports={make};
