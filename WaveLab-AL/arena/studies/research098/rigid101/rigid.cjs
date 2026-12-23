'use strict';
// SI, Moon-centred nonrotating axes, body X initially parallel to photon propagation.
// θ-dependent TWO-sided mirror model extends the normal-incidence equations in scales097.
// Fixed split isolates what happens when the Sun lock is removed.
const B=require('../../scales097/model.js');
const O=require('../../scales097/orbit.js');
const {sin,cos,abs,sqrt,hypot,acos,PI}=Math;
const R=O.radius,moon=1737400,mu=4.9028e12,T=O.period,V=sqrt(mu/R);
const gmE=398600.436e9,DE=384400000,omegaE=sqrt((gmE+mu)/DE**3),omegaS=2*PI/(365.25*86400);
const side=sqrt(B.area),J=B.mass*side**2/12,I=[2*J,J,J],D=B.rad;
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const mul=(s,a)=>[s*a[0],s*a[1],s*a[2]];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const norm=a=>sqrt(dot(a,a));
const vec=(s,i)=>[s[i],s[i+1],s[i+2]];
const fill=(s,i,v)=>{s[i]=v[0];s[i+1]=v[1];s[i+2]=v[2]};
const angle=x=>acos(Math.max(-1,Math.min(1,x)))/D;
const sun=(t,p)=>[cos(p.moving*omegaS*t),sin(p.moving*omegaS*t),0];
const earth=t=>[DE*cos(omegaE*t),DE*sin(omegaE*t),0];
const inv3=r=>1/(dot(r,r)*norm(r));
const unit=r=>mul(1/norm(r),r);
const defaults={locked:false,gravityGradient:true,pressureTorque:true,earth:false,moving:false,
  route:52,web:.5,flux:1361,tiltDeg:[0,0,0],spinDegS:[0,0,0],normalKickMMs:0,laps:6,step:2};
function axisAngle(a){
  const t=norm(a)*D;
  return t?[cos(.5*t),...mul(sin(.5*t)/norm(a),a)]:[1,0,0,0];
}
function attitude(s){
  const w=s[6],x=s[7],y=s[8],z=s[9],a=2/(w*w+x*x+y*y+z*z);
  // Three body unit vectors in inertial components.
  return [[1-a*(y*y+z*z),a*(x*y+w*z),a*(x*z-w*y)],
    [a*(x*y-w*z),1-a*(x*x+z*z),a*(y*z+w*x)],
    [a*(x*z+w*y),a*(y*z-w*x),1-a*(x*x+y*y)]];
}
const toBody=(A,v)=>[dot(A[0],v),dot(A[1],v),dot(A[2],v)];
const toSpace=(A,v)=>add(add(mul(v[0],A[0]),mul(v[1],A[1])),mul(v[2],A[2]));
function optics(k,h,b,lit){
  const web=lit*k.webP*abs(b[0]);
  let F=mul(web/B.c,b),M=[0,0,0],absorbed=web,reflected=0;
  for(const sign of [1,-1]){
    const q=sign>0?h.a:h.b,n=[sin(q),sign*cos(q),0],d=dot(b,n);
    const W=lit*k.baseFoil*abs(d);
    const f=mul(W/B.c,add(mul(1-k.r,b),mul(2*k.r*d,n)));
    F=add(F,f);M=add(M,cross([0,-sign*side/4,0],f));
    absorbed+=(1-k.r)*W;reflected+=k.r*W;
  }
  return {F,M,absorbed,reflected,ha:lit*k.heatA*abs(b[0]),hb:lit*k.heatB*abs(b[0])};
}
function gravity(r,E){
  const g=mul(-mu*inv3(r),r);
  if(!E)return g;
  const re=sub(E,r);
  return add(g,mul(gmE,sub(mul(inv3(re),re),mul(inv3(E),E))));
}
function gradient(A,r,gm,inertia=I){
  const u=toBody(A,unit(r));
  return mul(3*gm*inv3(r),cross(u,[inertia[0]*u[0],inertia[1]*u[1],inertia[2]*u[2]]));
}
// State 0..5 position/velocity, 6..9 body-to-inertial quaternion, 10..12 body rates,
// 13..17 temperatures and hinge openings, 18..23 passive point-mass target r,v.
function init(k,p){
  const h=B.initial(k),rv=[-R,0,0,0,-V,0];
  return Float64Array.from([...rv,...axisAngle(p.tiltDeg),...mul(D,p.spinDegS),h.ta,h.tb,h.tc,h.a,h.b,...rv]);
}
function deriv(s,t,p,k,lit,d){
  const r=vec(s,0),A=attitude(s),E=p.earth?earth(t):null;
  const b=toBody(A,sun(t,p)),h={ta:s[13],tb:s[14],tc:s[15],a:s[16],b:s[17]};
  const L=optics(k,h,b,lit);
  fill(d,0,vec(s,3));fill(d,3,add(gravity(r,E),mul(1/B.mass,toSpace(A,L.F))));
  fill(d,18,vec(s,21));fill(d,21,gravity(vec(s,18),E));
  if(!p.locked){
    const inertia=p.inertia??I;
    let M=p.pressureTorque?(p.armFraction===undefined?L.M:mul(p.armFraction,L.M)):[0,0,0];
    // Optional: shift only the already absorbed web load along body X.
    // Same collected energy and net force, no fictitious damping.
    if(p.pressureTorque&&p.webOffsetM){
      const webForce=mul(lit*k.webP*abs(b[0])/B.c,b);
      M=add(M,cross([p.webOffsetM,0,0],webForce));
    }
    if(p.gravityGradient){
      M=add(M,gradient(A,r,mu,inertia));
      if(E)M=add(M,gradient(A,sub(E,r),gmE,inertia));
    }
    const w=vec(s,10),a=vec(s,7);
    d[6]=-.5*dot(a,w);fill(d,7,mul(.5,add(mul(s[6],w),cross(a,w))));
    const dw=sub(M,cross(w,[inertia[0]*w[0],inertia[1]*w[1],inertia[2]*w[2]]));
    fill(d,10,[dw[0]/inertia[0],dw[1]/inertia[1],dw[2]/inertia[2]]);
  }else for(let i=6;i<=12;i++)d[i]=0;
  const q=B.rates(k,h,L);
  d[13]=q.ta;d[14]=q.tb;d[15]=q.tc;
  d[16]=(B.target(k,h.ta)-h.a)/k.p.lag;d[17]=(B.target(k,h.tb)-h.b)/k.p.lag;
}
function shadow(s,t,p){
  const r=vec(s,0),v=sun(t,p);
  return Math.max(-dot(r,v),norm(cross(r,v))-moon);
}
function integrator(p,k,onLightSwitch=null){
  const [a,b,c,d,w,tmp]=Array.from({length:6},()=>new Float64Array(24));
  function rk(s,t,h,l,out){
    deriv(s,t,p,k,l,a);
    for(let j=0;j<24;j++)w[j]=s[j]+.5*h*a[j];
    deriv(w,t+.5*h,p,k,l,b);
    for(let j=0;j<24;j++)w[j]=s[j]+.5*h*b[j];
    deriv(w,t+.5*h,p,k,l,c);
    for(let j=0;j<24;j++)w[j]=s[j]+h*c[j];
    deriv(w,t+h,p,k,l,d);
    for(let j=0;j<24;j++)out[j]=s[j]+h*(a[j]+2*b[j]+2*c[j]+d[j])/6;
    const m=hypot(out[6],out[7],out[8],out[9]);
    for(let j=6;j<10;j++)out[j]/=m;
  }
  return (s,t,h)=>{
    const l=+(shadow(s,t,p)>=0);
    rk(s,t,h,l,tmp);
    if(+(shadow(tmp,t+h,p)>=0)===l){s.set(tmp);return false}
    // Bisect the light switch, then advance each segment with its own light state.
    let lo=0,hi=h;
    for(let j=0;j<(onLightSwitch?38:23);j++){
      const mid=.5*(lo+hi);rk(s,t,mid,l,tmp);
      if(+(shadow(tmp,t+mid,p)>=0)===l)lo=mid;else hi=mid;
    }
    const edge=.5*(lo+hi);rk(s,t,edge,l,tmp);
    if(onLightSwitch)onLightSwitch(t+edge,1-l);
    rk(tmp,t+edge,h-edge,1-l,s);
    return true;
  };
}
function run(options={}){
  const p={...defaults,...options};
  if(![p.tiltDeg,p.spinDegS].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))||
    !Number.isInteger(p.laps)||p.laps<1||p.laps>80||!(p.step>=.125&&p.step<=2)||
    !Number.isFinite(p.normalKickMMs)||[p.locked,p.gravityGradient,p.pressureTorque,p.earth,p.moving].some(x=>typeof x!=='boolean')||
    (p.locked&&(p.moving||norm(p.tiltDeg)||norm(p.spinDegS))))throw RangeError('invalid rigid scenario');
  const k=B.prepare({route:p.route,web:p.web,sun:p.flux}),s=init(k,p);
  const N=2*Math.ceil(T/(2*p.step)),dt=T/N,advance=integrator(p,k);
  const metrics={peakAxisDeg:0,peakGapM:0,peakSpeedMMs:0,peakNormalM:0,peakSpinDegS:0,
    firstOver10s:null,firstBacks: null,secondsOver10:0,edges:0};
  const trace=[];
  for(let j=0;j<=p.laps*N;j++){
    const t=j*dt;
    if(j===N/2)s[5]+=p.normalKickMMs*.001;
    const A=attitude(s),pitch=angle(dot(A[0],sun(t,p))),gap=norm(sub(vec(s,0),vec(s,18))),
      speed=1000*norm(sub(vec(s,3),vec(s,21))),normal=s[2]-s[20],omega=norm(vec(s,10))/D;
    if(!Number.isFinite(pitch+gap+speed+normal+omega+s[13]+s[14]))throw Error('non-finite solution');
    metrics.peakAxisDeg=Math.max(metrics.peakAxisDeg,pitch);
    metrics.peakGapM=Math.max(metrics.peakGapM,gap);
    metrics.peakSpeedMMs=Math.max(metrics.peakSpeedMMs,speed);
    metrics.peakNormalM=Math.max(metrics.peakNormalM,abs(normal));
    metrics.peakSpinDegS=Math.max(metrics.peakSpinDegS,omega);
    if(pitch>10){metrics.firstOver10s??=t;if(j<p.laps*N)metrics.secondsOver10+=dt}
    if(pitch>90)metrics.firstBacks??=t;
    if(j%Math.max(1,Math.round(N/48))===0||j%N===0)
      trace.push({lap:j/N,axisDeg:pitch,gapM:gap,speedMMs:speed,normalM:normal,spinDegS:omega});
    if(j<p.laps*N&&advance(s,t,dt))metrics.edges++;
  }
  return {config:p,dt,...metrics,end:trace.at(-1),trace,state:Array.from(s)};
}
module.exports={run,defaults,init,attitude,axisAngle,integrator,optics,gradient,I,T,R,V,sun,gravity,shadow,toSpace,toBody};
