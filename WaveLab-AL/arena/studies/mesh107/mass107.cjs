'use strict';
// SI mass and inertia at the interface, g and mm inside the geometry budget.
// Each module is represented by a point at (L, ±R, 0) or (L, 0, ±R).
// extra_g is the total NEW mass. net_g excludes all four modules.
const legacy=require('../body106/geometry.cjs');

function make(opts={}){
 const {extra_g=0,radius_mm=24.8}=opts;
 const base=legacy.make(opts);
 const {L_mm,trim,err_um,wear,width_mm:w,hole_mm:h,r_mm:r,plate_g:plate,
   net_g:net,frame_g:frame,strand_g:strand,posts_g:posts}=base;
 if(!Number.isFinite(extra_g)||extra_g<0||!Number.isFinite(radius_mm)||
    radius_mm<=0||radius_mm>w/2)throw RangeError('module geometry');
 const R=radius_mm;
 function report(g){
   // Clearances refer to geometric points/planes and cannot certify a finite module.
   const moduleBallGap_mm=Math.hypot(Math.abs(L_mm)-g.d_mm,R)-r;
   const meshBallGap_mm=Math.abs(Math.abs(L_mm)-g.d_mm)-r;
   const sphere_cm3=4*Math.PI*r**3/3000;
   return {...g,extra_g,module_g:extra_g/4,radius_mm,
     moduleBallGap_mm,meshBallGap_mm,moduleEdgeGap_mm:w/2-R,
     effectiveFrontDensity_g_cm3:g.ballFront_g/sphere_cm3,
     effectiveRearDensity_g_cm3:g.ballRear_g/sphere_cm3};
 }
 if(extra_g===0)return report(base);
 const nominalMass=base.mass*1000+base.lost_g;
 const shaft=base.shaftDiameter_mm/2,post=base.postDiameter_mm/2,rail=base.frameDiameter_mm/2;
 const available=nominalMass-plate-net-posts-extra_g;
 if(!(available>0))throw RangeError('module mass exceeds budget');
 // Each transverse axis sees just two off-axis modules, while X sees all four.
 const Iplate=plate*(w*w+h*h)/12;
 const Ix0=2*Iplate+strand*w*w/6+frame*(w*w/3+rail*rail/4)+
   posts*(w*w/2+post*post/2)+extra_g*R*R;
 const Iy0=Iplate+strand*(w*w+base.filmThickness_mm**2)/12+
   frame*(w*w/6+3*rail*rail/8)+net*L_mm**2+
   posts*(w*w/4+L_mm**2/3+post**2/4)+extra_g*(L_mm**2+R*R/2);
 const first=L_mm*(net+posts/2+extra_g);
 const shaftMass=d=>2*(d-r)*Math.PI*shaft**2*base.fibreDensity_g_cm3/1000;
 function diff(d){
   const m=shaftMass(d);
   return Iy0-Ix0+m*((d-r)**2/3-shaft**2/4)+(available-m)*d*d;
 }
 let d0=base.nominal_d_mm;
 if(trim){
   let lo=r,hi=w/2;
   if(!(diff(lo)<0&&diff(hi)>0))throw RangeError('No equal-inertia solution');
   for(let i=0;i<55;i++){
     const mid=(lo+hi)/2;
     if(diff(mid)>0)hi=mid;else lo=mid;
   }
   d0=(lo+hi)/2;
 }
 // As in 106, apply build error and rear loss only AFTER sizing the two fills.
 const shaft_g=shaftMass(d0),balls=available-shaft_g,delta=trim?first/d0:0;
 const ballFront_g=(balls+delta)/2,rear=(balls-delta)/2;
 if(!(ballFront_g>0&&rear>0))throw RangeError('insufficient ballast');
 const lost_g=wear*rear,ballRear_g=rear-lost_g;
 const d=d0+err_um*.001,shaftLength_mm=2*(d-r);
 if(!(d>r))throw RangeError('sphere overlap');
 const mass_g=nominalMass-lost_g;
 const com_mm=(first+d*(ballRear_g-ballFront_g))/mass_g;
 const sphereI=.4*(ballFront_g+ballRear_g)*r*r;
 const ix=Ix0+shaft_g*shaft**2/2+sphereI;
 const iy=Iy0+shaft_g*(shaftLength_mm**2/12+shaft**2/4)+sphereI+
   (ballFront_g+ballRear_g)*d*d-mass_g*com_mm**2;
 if(!(ix>0&&iy>0))throw RangeError('inertia budget');
 const distance=Math.abs(Math.abs(L_mm)-d);
 return report({...base,d_mm:d,nominal_d_mm:d0,shaft_g,shaftLength_mm,ballFront_g,ballRear_g,
   lost_g,com_mm,mass:mass_g*.001,inertia:[ix*1e-9,iy*1e-9,iy*1e-9],
   netIntersectsBall:distance<r,netIntersectsShaft:Math.abs(L_mm)<d-r,
   sphereSection_mm2:distance<r?Math.PI*(r*r-distance**2):0});
}
module.exports={make};
