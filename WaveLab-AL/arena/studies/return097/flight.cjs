// Derived from ../../sunFlight.js. Only add radial displacement (km), a read-only step observer and relative module paths.
/* Nonlinear rotating Sun orbit. Mirror symmetry about y=0 leaves one
   unconstrained attitude angle. SI except optical nN and nN mm. */
const SunFlight=(()=>{
 'use strict';
 const G=typeof SunShapes==='undefined'?require('../../sunShapes.js'):SunShapes;
 const F=typeof EvoFaces==='undefined'?require('../../evoFaces.js'):EvoFaces;
 const R=149597870700,mu=132712440041279420000,n2=mu/R**3,n=Math.sqrt(n2);
 const turn=2*Math.PI,degree=turn/360,day=86400,period=turn/n;
 // Store impulse in the transverse/radial basis of the incoming ray.
 // Powers and impulses are interpolated together with non-negative weights.
 function compile(g,res=720,levels=4){
  const body=G.build(g),width=5*(levels+1),data=new Float64Array(width*(res+1));
  for(let j=0;j<res;j++){
   const t=j*turn/res,s=Math.sin(t),c=Math.cos(t),d=[s,0,c];
   for(let k=0;k<=levels;k++){
    const u=F.load(body,d,1361,2*k/levels-1),b=width*j+k*5;
    data[b]=c*u.force[0]-s*u.force[2];data[b+1]=s*u.force[0]+c*u.force[2];
    data[b+2]=u.torque[1];data[b+3]=u.abs;data[b+4]=u.hit;
   }
  }
  data.set(data.subarray(0,width),res*width);
  return {body,data,res,levels,width};
 }
 function run(g,{scenario={},observer=null,mode='free',days=365,limit=10000,dt=30,record=true,stop=false,model=compile(g)}={}){
  const {dv=-.4,pitch=0,spin=0,radial=0,offset=0,outwardKm=0,mass=1,light=1,wave=0,
     phase=0,kick=0,when=90,shift=0}=scenario;
  if(!['free','frozen','neutral','gravity','locked','memoryOff'].includes(mode)||
     ![dv,pitch,spin,radial,offset,outwardKm,mass,light,wave,phase,kick,when,shift,days,limit,dt,g.tau,...g.w].every(Number.isFinite)
     ||mass<=0||days<=0||days>3653||dt<.25||dt>120||limit<=0||g.tau<=0||Math.abs(wave)>1||light<0)throw Error('飛行条件を確認してください');
  const {body,data,res,levels,width:W}=model,rows=[],end=days*day;
  const I=body.inertia,forceScale=1e-9/(body.mass*mass),rotScale=1e-12/(I[1][1]*mass);
  const ggx=3*n2*(I[0][0]-I[2][2])/I[1][1],ggz=3*n2*I[0][2]/I[1][1];
  const w=g.w,wh=mode==='memoryOff'?0:w[2],frozen=mode==='frozen',locked=mode==='locked',dark=mode==='gravity';
  const wind=turn/(27*day),hc=-Math.expm1(-dt/(2*g.tau)),pulse=kick?when*day:Infinity;
  let x=offset*1000,z=outwardKm*1000,vx=dv,vz=radial,theta=pitch*degree,omega=locked?0:spin*degree,heat=0,initial=0,t=0;
  let first=null,tight=null,inside=0,max=0,cut=false,rate=0,actionMin=1,actionMax=-1,turns=0;
  let prev=0,prevTime=0,out=false,returns=0,sq=0,samples=0,next=0;
  let ax=0,az=0,alpha=0,heatGoal=0,action=0,irr=0,torque=0,hit=0,ft=0,fr=0,s=0,c=1;
  function evaluate(){
   const y=R+z,q=(x*x+z*z)/(R*R)+2*z/R,k=1/(1+q),inv=Math.sqrt(k),dx=x/R*inv,dz=y/R*inv;
   // d = 1 - (R/r)^3 without cancellation at metre-scale separations.
   const diff=q*(3+q*(3+q))*k*k*k/(1+k*inv);
   const angle=Math.atan2(x,y)-theta;
   s=Math.sin(angle);c=Math.cos(angle);
   irr=dark?0:light*k*(wave?1+wave*Math.sin(t*wind+phase):1);
   action=mode==='neutral'||dark?0:frozen&&t>0?initial:
    Math.tanh((w[0]*s+w[1]*c)*irr+wh*heat+w[3]+shift);
   if(t===0)initial=action;
   let j=angle*(res/turn);j-=res*Math.floor(j/res);
   const a=(action+1)*levels*.5,i=Math.min(levels-1,a|0),b=Math.min(res-1,j|0),u=a-i,v=j-b;
   const l=(1-u)*(1-v)*irr,m=u*(1-v)*irr,h=(1-u)*v*irr,r=u*v*irr;
   let o=b*W+i*5;
   ft=l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5];o++;
   fr=l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5];o++;
   torque=l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5];o++;
   heatGoal=Math.min(1,(l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5])/(1361*.0512**2));o++;
   hit=l*data[o]+m*data[o+5]+h*data[o+W]+r*data[o+W+5];
   ax=n2*diff*x+forceScale*(ft*dz+fr*dx);
   az=n2*diff*y+forceScale*(fr*dz-ft*dx);
   alpha=locked?0:rotScale*torque+k*inv*(ggx*s*c+ggz*(c*c-s*s));
  }
  evaluate();
  for(;;){
   if(t===pulse)vx+=kick;
   const dist=Math.sqrt(x*x+z*z)/1000;
   if(!Number.isFinite(dist+omega+action))throw Error('積分が不安定です');
   if(observer)observer(t,dist,x,z,vx,vz);
   if(t>0&&prev<=limit&&dist>limit&&first===null)first=(prevTime+(t-prevTime)*(limit-prev)/(dist-prev))/day;
   if(t===0&&dist>limit)first=0;
   if(dist>1000&&tight===null)tight=t?(prevTime+(t-prevTime)*(1000-prev)/(dist-prev))/day:0;
   const outside=dist>limit,change=outside!==out;
   if(out&&!outside)returns++;
   out=outside;
   if(!out)inside++;
   sq+=dist*dist;samples++;
   max=Math.max(max,dist);rate=Math.max(rate,Math.abs(omega));
   actionMin=Math.min(actionMin,action);actionMax=Math.max(actionMax,action);
   // End unresolved fast rotation instead of aliasing it as station keeping.
   if(Math.abs(omega)>.015)cut=true;
   const done=t>=end||cut||stop&&first!==null;
   if(record&&(t>=next||done||change||t===pulse)){
    rows.push({t,angle:theta/degree,spin:omega/degree,p:[x,0,z],v:[vx,0,vz],x:dist*1000,
     force:[ft*c+fr*s,0,fr*c-ft*s],torque:[0,torque,0],dir:[s,0,c],flux:irr*1361,heat,action,phase:n*t,hit});
    next=t+(t<7200?dt:t<day?Math.max(120,dt):Math.max(300,end/3000));
   }
   if(done)break;
   prev=dist;prevTime=t;
   const step=Math.min(dt,end-t,t<pulse?pulse-t:Infinity),half=step*.5;
   const relax=step===dt?hc:-Math.expm1(-half/g.tau);
   const ux=vx+half*(ax-2*n*vz),uz=vz+half*(az+2*n*vx);
   x+=step*ux;z+=step*uz;
   omega+=half*alpha;theta+=step*omega;
   if(theta>Math.PI){theta-=turn;turns++}else if(theta< -Math.PI){theta+=turn;turns--}
   // Exact relaxation over the step for the incident power sampled at its start.
   heat+=relax*(2-relax)*(heatGoal-heat);t+=step;
   evaluate();
   // Complete the second kick, solving the Coriolis terms implicitly.
   const a=ux+half*ax,b=uz+half*az,beta=n*step,den=1+beta*beta;
   vx=(a-beta*b)/den;vz=(b+beta*a)/den;
   omega+=half*alpha;
  }
  return {rows,first,tight,max,days:t/day,cut,returns,limit,period,inside:inside/samples,rms:Math.sqrt(sq/samples),
    rate:rate/degree,turns,end:Math.hypot(x,z)/1000,actionMin,actionMax};
 }
 return {compile,run,period};
})();
if(typeof module!=='undefined')module.exports=SunFlight;
