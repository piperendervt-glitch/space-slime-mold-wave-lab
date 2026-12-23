'use strict';
// Per-cell version of ../../sunFlight.js, in the same rotating frame and SI units.
// x along track, z radially outward. The cable applies no torque and its
// lumped mass is at the optical body's center. No cable illumination or drag.
const {compile}=require('../../sunFlight.js');
const R=149597870700,mu=132712440041279420000,n2=mu/R**3,n=Math.sqrt(n2);
const turn=2*Math.PI,degree=turn/360;
function make({g,model=compile(g),mode='free',x=0,z=0,vx=0,vz=0,pitch=0,spin=0,extraMass=0,light=1}){
 if(!['free','frozen','gravity','memoryOff'].includes(mode)||
    ![x,z,vx,vz,pitch,spin,extraMass,light,g.tau,...g.w].every(Number.isFinite)||
    extraMass<0||light<0||g.tau<=0||g.w.length!==4)throw Error('invalid cell');
 const {body,data,res,levels,width}=model,I=body.inertia;
 const mass=body.mass+extraMass;
 const p={x,z,vx,vz,theta:pitch*degree,omega:spin*degree,heat:0,action:0,mass,t:0,
   ax:0,az:0,alpha:0,heatGoal:0,initial:0,irr:0,torque:0,
   forceScale:1e-9/mass,rotScale:1e-12/I[1][1],
   ggx:3*n2*(I[0][0]-I[2][2])/I[1][1],ggz:3*n2*I[0][2]/I[1][1],
   w0:g.w[0],w1:g.w[1],wh:mode==='memoryOff'?0:g.w[2],bias:g.w[3],
   light,dark:mode==='gravity',frozen:false,tau:g.tau,dt:0,relax:0,
   data,res,levels,width};
 refresh(p);
 p.initial=p.action;
 p.frozen=mode==='frozen';
 return p;
}
// Reevaluate after a tether projection. This does not age the thermal
// memory, update the spin or resample the launch response for frozen cells.
function refresh(p){
 const x=p.x,z=p.z,y=R+z,q=(x*x+z*z)/(R*R)+2*z/R,k=1/(1+q),inv=Math.sqrt(k);
 const diff=q*(3+q*(3+q))*k*k*k/(1+k*inv);
 const angle=Math.atan2(x,y)-p.theta,s=Math.sin(angle),c=Math.cos(angle);
 const gravityTorque=k*inv*(p.ggx*s*c+p.ggz*(c*c-s*s));
 if(p.dark){
  p.ax=n2*diff*x;p.az=n2*diff*y;p.alpha=gravityTorque;
  return p;
 }
 const dx=x/R*inv,dz=y/R*inv;
 const irr=p.irr=p.light*k;
 const action=p.action=p.frozen?p.initial:Math.tanh((p.w0*s+p.w1*c)*irr+p.wh*p.heat+p.bias);
 const data=p.data,res=p.res,levels=p.levels,W=p.width;
 let j=angle*(res/turn);j-=res*Math.floor(j/res);
 const a=(action+1)*levels*.5,i=Math.min(levels-1,a|0),b=Math.min(res-1,j|0),u=a-i,v=j-b;
 const l=(1-u)*(1-v)*irr,m=u*(1-v)*irr,h=(1-u)*v*irr,r=u*v*irr;
 let o=b*W+i*5;
 const ft=l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5];o++;
 const fr=l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5];o++;
 const torque=p.torque=l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5];o++;
 p.heatGoal=Math.min(1,(l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5])/(1361*.0512**2));
 p.ax=n2*diff*x+p.forceScale*(ft*dz+fr*dx);
 p.az=n2*diff*y+p.forceScale*(fr*dz-ft*dx);
 p.alpha=p.rotScale*torque+gravityTorque;
 return p;
}
function step(p,dt){
 if(p.dt!==dt||dt===0){
  if(!(dt>0&&dt<=120))throw Error('invalid step (s)');
  p.dt=dt;p.relax=-Math.expm1(-dt/(2*p.tau));
 }
 const half=dt*.5;
 const ux=p.vx+half*(p.ax-2*n*p.vz),uz=p.vz+half*(p.az+2*n*p.vx);
 p.x+=dt*ux;p.z+=dt*uz;
 p.omega+=half*p.alpha;p.theta+=dt*p.omega;
 if(p.theta>Math.PI)p.theta-=turn;else if(p.theta< -Math.PI)p.theta+=turn;
 p.heat+=p.relax*(2-p.relax)*(p.heatGoal-p.heat);p.t+=dt;
 refresh(p);
 const a=ux+half*p.ax,b=uz+half*p.az,beta=n*dt,den=1+beta*beta;
 p.vx=(a-beta*b)/den;p.vz=(b+beta*a)/den;
 p.omega+=half*p.alpha;
 return p;
}
module.exports={compile,make,step,refresh};