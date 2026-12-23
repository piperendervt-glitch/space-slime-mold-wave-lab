'use strict';
// Phase 107. Thermal graph on four edges. Local order: +Y, -Y, +Z, -Z.
// Input angles are projected by a slit. No time stamps, angles or controller
// commands enter the thermal state equations. SI except dimensions noted.
const sig=5.670374419e-8, bg4=150**4,rad=Math.PI/180;
const defaults={h:1.25,w:.30,length:.30,receiver:.60,radius:24.8,
  beam:1.5,thick:5.5,alpha:15,reference:250,half:.16,depth:1,
  capMJ:1.0,cp:800,passiveMg:1,ea:.09,link:.12,pair:.03,grid:.04,
  alignment:[0,0,0,0],gainErr:[0,0,0,0],contrast:1,trans:1,
  crossHeat:0,sign:1,blocked:false,flat:false,extraArea:0};
function prepare(p={}){
 const k={...defaults,...p};
 for(const n of ['h','w','length','receiver','radius','beam','thick','alpha','half','depth','capMJ','cp','ea'])
   if(!(k[n]>0 && Number.isFinite(k[n])))throw Error(n);
 for(const n of ['alignment','gainErr'])if(k[n].length!==4||!k[n].every(Number.isFinite))throw Error(n);
 if(!(k.receiver>=k.w&&k.crossHeat>=0&&k.crossHeat<=1&&k.trans>=0&&k.trans<=1&&k.link>=0&&k.pair>=0&&k.grid>=0&&k.passiveMg>=0&&k.extraArea>=0&&k.radius<=25.6&&k.contrast>=0&&k.contrast<=1.5&&k.gainErr.every(x=>Math.abs(x)<1)))throw Error('network parameters');
 k.C=k.capMJ*.001;k.kr=sig*k.ea*1e-6;
 k.G=k.link*1e-6;k.Gp=k.pair*1e-6;k.Gg=k.grid*1e-6;
 k.area=k.w*k.length; // per slit, mm^2
 k.extra_g=8*k.C/k.cp*1000+k.passiveMg*.001;
 k.bend=1.5*k.alpha*1e-6*k.beam/(k.thick*.001);
 k.validAngle=Math.atan((k.receiver-k.w)/2/k.h)/rad;
 return k;
}
// Uniform curvature of two equal layers and equal moduli. Exact tip offset
// L*(1-cos(phi))/phi rather than the small-angle tip approximation.
function tip(T,k){
 const phi=k.bend*(T-k.reference);
 return Math.abs(phi)<1e-5?k.beam*phi*.5:k.beam*(1-Math.cos(phi))/phi;
}
// q12..15 = exposed length change (mm), q16..17 = centre shift (mm).
// q18 = total gain in absorbing area (mm^2), q19 = W per illuminated mm^2.
// Each blade uncovers or covers a transmitting port. The blade stows in the
// shadow of its housing. At rest its exposure is included in the frame area.
function shutters(s,k,q,irradiance){
 let sum=0;
 for(let i=0;i<4;i++){
  const j=29+i*2;
  const u=k.blocked?0:k.sign*(1+k.gainErr[i])*(tip(s[j],k)-tip(s[j+1],k));
  q[12+i]=Math.min(k.half,Math.max(-k.half,u));sum+=q[12+i];
 }
 q[18]=k.depth*sum+k.extraArea;
 q[19]=irradiance;
}
function center(q,k,watts){
 const w=watts>0?k.radius*k.depth*q[19]/watts:0;
 q[16]=w*(q[12]-q[13]);q[17]=w*(q[14]-q[15]);
}
// Optical power on top of the allocated active area is subtracted from
// the budget of the parent net BEFORE being deposited in the thermal graph.
function budget(q,k){
 const per=k.area*k.trans*q[19];
 const blade=q[19]*k.crossHeat*(4*k.half*k.depth+q[18]-k.extraArea);
 return 4*per+blade;
}
function flux(s,k,q,bx,by,bz,d){
 const per=k.trans*k.area*q[19];
 const scale=k.flat?0:k.h/Math.max(1e-5,bx);
 let radW=0,condW=0;
 for(let i=0;i<4;i++){
  const j=29+i*2,adj=i<2?33:29;
  const shift=scale*(i<2?by:bz)*(i%2?-1:1)+k.alignment[i]*.001;
  // Geometrical overlap with the two black halves. Spill is intercepted by
  // the housing; power not assigned to pixels returns to the frame.
  const left=shift-k.w*.5,right=shift+k.w*.5,ext=k.receiver*.5;
  const pos=Math.max(0,Math.min(right,ext)-Math.max(0,left))/k.w;
  const neg=Math.max(0,Math.min(right,0)-Math.max(-ext,left))/k.w;
  const tot=pos+neg,delta=Math.min(tot,Math.max(-tot,k.contrast*(pos-neg)));
  const extra=q[19]*k.crossHeat*k.depth*(k.half+q[12+i]);
  const plus=per*.5*(tot+delta)+extra,minus=per*.5*(tot-delta);
  const A=s[j],B=s[j+1],ca=k.G*(A-s[20]),cb=k.G*(B-s[20]),ab=k.Gp*(A-B);
  const ra=k.kr*(A*A*A*A-bg4),rb=k.kr*(B*B*B*B-bg4);
  const ga=k.Gg*(A-.5*(s[adj]+s[adj+2])),gb=k.Gg*(B-.5*(s[adj+1]+s[adj+3]));
  d[j]=(plus-ca-ab-ga-ra)/k.C;d[j+1]=(minus-cb+ab-gb-rb)/k.C;
  radW+=ra+rb;condW+=ca+cb+per*(1-tot);
  if(!i){q[22]=plus;q[23]=minus}
 }
 q[20]=condW;q[21]=radW;
}
const stored=(s,k)=>{let v=0;for(let i=29;i<37;i++)v+=k.C*(s[i]-190);return v};
module.exports={defaults,prepare,tip,shutters,center,budget,flux,stored,rad};
