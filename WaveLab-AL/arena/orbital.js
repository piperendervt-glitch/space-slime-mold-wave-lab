/* Orbital transfer experiment. Relative two-body equations in a rotating
   tangent / orbit normal / outward frame. SI internally. See orbital.md. */
const Orbital=(()=>{
'use strict';
const Plate=typeof ClayPlate==='undefined'?require('../clay/plate.js'):ClayPlate;
const P=typeof FlightPhysics==='undefined'?require('../../WaveLab-Studio/physics.js'):FlightPhysics;
const PI=Math.PI,TAU=2*PI,C=299792458,AU=149597870700,AREA=.0512**2,MASS=.010;
const angles=[0,-30,30,-60,60],N=720,deg=PI/180;
const zero=[0,0,0],scale=(a,k)=>a.map(x=>x*k),sub=(a,b)=>a.map((x,i)=>x-b[i]);
const plus=(a,b)=>a.map((x,i)=>x+b[i]),dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=a=>Math.sqrt(dot(a,a)),mm=a=>scale(a,1000);
const spin=(a,b)=>[Math.cos(b)*a[0]+Math.sin(b)*a[2],a[1],-Math.sin(b)*a[0]+Math.cos(b)*a[2]];
const worlds={
 earth:{radius:6371000+550000,dv:.001,pitch:40,tol:20},
 sun:{radius:AU,dv:.4,pitch:10000000,tol:10000000}
};
function field(world,sign,policy,steps=N,horizonScale=1){
 if(!Number.isInteger(steps)||steps<1)throw Error('軌道の分割数が不正です');
 const cfg=worlds[world],n=Math.sqrt(P.planets[world].mu/cfg.radius**3);
 const step=TAU/(n*steps),arc=(world==='earth'?PI:PI/2)*horizonScale;
 const h=n*step,s=Math.sin(arc),c=Math.cos(arc);
 const b=Math.cos(arc-h)-c;
 const pulse={s,c,arc,xx:(4*b-1.5*h*(2*arc-h))/(n*n),
              xz:2*(h-s+Math.sin(arc-h))/(n*n),zz:b/(n*n)};
 return {...cfg,n,world,policy,dv:sign*cfg.dv,period:TAU/n,step,pulse,horizon:arc/n};
}
function optics(h,beam,limit60){
 if(!Array.isArray(h)||h.length!==512||!h.every(x=>Number.isFinite(x)&&x>=0&&x<=1))
  throw Error('2 層の位相板が必要です。');
 return (beam||limit60?angles:angles.concat([-75,75,-85,85,-89,89])).map(angle=>{
  const a=angle*deg,normal=spin([0,0,1],a);
  const r=beam?Plate.simulate({h,angle:-angle,watts:2}):{force:zero,hit:0};
  return {angle,normal,beamForce:spin(r.force,a),hit:r.hit};
 });
}
function illumination(f,phase,p){
 const [x,y,z]=p,rz=f.radius+z;
 if(f.world==='sun'){
  const d=Math.hypot(x,y,rz);
  return {shade:false,sunDir:[x/d,y/d,rz/d],flux:1361*(AU/d)**2};
 }
 const sx=-Math.sin(phase),sz=Math.cos(phase);
 // Cylinder with a point Sun at infinity. Use actual, not nominal, position.
 const shade=x*sx+rz*sz>0&&(x*sz-rz*sx)**2+y*y<P.planets.earth.R**2;
 return {shade,sunDir:[sx,0,sz],flux:shade?0:1361};
}
function load(env,opt){
 if(opt.solarLoad)return opt.solarLoad(env,opt);
 const {sunDir,flux}=env,{normal,beamForce}=opt;
 const cosine=dot(sunDir,normal),light=flux*AREA*Math.abs(cosine);
 // Symmetric coating on the two faces. Undeviated transmission transfers
 // no momentum. Thermal re-emission has zero net recoil in this model.
 const sunForce=scale(plus(scale(sunDir,.42),scale(normal,.56*cosine)),light*1e9/C);
 return {light,sunForce,force:plus(sunForce,beamForce)};
}
function drift(f,p,v){
 const [x,y,z]=p,{radius:R,n}=f,w=n*n;
 const d=-Math.expm1(-1.5*Math.log1p(2*z/R+dot(p,p)/(R*R)));
 return [w*d*x-2*n*v[2],-w*(1-d)*y,w*d*(R+z)+2*n*v[0]];
}
// An exit from the assigned window is a measurement, never a stop condition.
// Propagation through the central body or a non-finite state is not modelled.
function checkState(f,p,v){
 const r2=p[0]**2+p[1]**2+(f.radius+p[2])**2,speed2=dot(v,v);
 if(!Number.isFinite(r2+speed2))throw Error('位置または速度が数値計算の範囲を超えました。');
 if(r2<=P.planets[f.world].R**2)throw Error('個体または比較機が中心天体に到達しました。衝突後は計算できません。');
}
function propagate(f,state,phase,opt,substeps){
 const dt=f.step/substeps;
 let {p,v}=state;
 function accel(q,u,ph){
  const force=load(illumination(f,ph,q),opt).force;
  return plus(drift(f,q,u),scale(force,1e-9/MASS));
 }
 const add=(u,j,k)=>[u[0]+j[0]*k,u[1]+j[1]*k,u[2]+j[2]*k];
 for(let j=0;j<substeps;j++){
  const q=phase+f.n*dt*j,mid=q+f.n*dt/2;
  const k1=accel(p,v,q),v2=add(v,k1,dt/2);
  const k2=accel(add(p,v,dt/2),v2,mid),v3=add(v,k2,dt/2);
  const k3=accel(add(p,v2,dt/2),v3,mid),v4=add(v,k3,dt);
  const k4=accel(add(p,v3,dt),v4,q+f.n*dt);
  const rk=(u,a,b,c,d)=>u.map((x,i)=>x+dt*(a[i]+2*b[i]+2*c[i]+d[i])/6);
  p=rk(p,v,v2,v3,v4);v=rk(v,k1,k2,k3,k4);
  checkState(f,p,v);
 }
 return {p,v};
}
// Transform b's local position into the rotating coordinates of a's slot.
// cos(delta)-1 is evaluated without subtracting nearly equal numbers.
function across(f,a,b,p,v){
 const d=(b.slot-a.slot)/f.radius;
 const shift=[f.radius*Math.sin(d),0,-2*f.radius*Math.sin(d/2)**2];
 return {p:plus(shift,spin(p,d)),v:spin(v,d)};
}
// Closest point on the circular track can differ from the timed target.
// Rationalise the radial difference to resolve millimetres at one AU.
function trackError(f,[x,y,z]){
 const dr=(2*f.radius*z+z*z+x*x)/(Math.hypot(f.radius+z,x)+f.radius);
 return 1000*Math.hypot(y,dr);
}
function telemetry(f,a,t){
 const {p,v}=a.live,error=norm(p)*1000;
 return {id:a.id,t,p:mm(p),v:mm(v),error,trackError:trackError(f,p),inside:error<=f.tol*1000};
}
function sense(f,a,agents,radio,sensors){
 if(!sensors)return null;
 if(a.scout)return {p:a.live.p,v:a.live.v,source:a.id,received:null};
 if(!radio)return null;
 let closest=null;
 for(const b of agents)if(b.scout){
  const view=across(f,a,b,b.live.p,b.live.v);
  const dp=sub(view.p,a.live.p),dv=sub(view.v,a.live.v);
  const d=norm(dp);
  if(d>1.5*f.pitch||closest&&d>=closest.received.distance*.001)continue;
  // Simulated relative ranging + an absolute fix from one nearby scout.
  const received={...b.broadcast,distance:d*1000,
                  relativeP:mm(dp),relativeV:mm(dv)};
  const fix=across(f,a,b,scale(received.p,.001),scale(received.v,.001));
  closest={source:b.id,p:sub(fix.p,dp),v:sub(fix.v,dv),received};
 }
 return closest;
}
// CW pulse response: one interval of constant local acceleration followed
// by free drift to the fixed look-ahead time. The analytic predictor is
// used only for steering. Neither the Sun nor the beam is actually stopped.
function predict(f,p,v,a){
 const {n,pulse:{s,c,arc,xx,xz,zz}}=f;
 return [
  p[0]+6*(s-arc)*p[2]+((4*s-3*arc)*v[0]-2*(1-c)*v[2])/n+xx*a[0]-xz*a[2],
  c*p[1]+s*v[1]/n+zz*a[1],
  (4-3*c)*p[2]+(s*v[2]+2*(1-c)*v[0])/n+xz*a[0]+zz*a[2]
 ];
}
function choose(f,estimate,env,options){
 if(!estimate)return {opt:options[0],decision:'位置不明・基準姿勢'};
 if(env.shade&&!options[0].hit)return {opt:options[0],decision:'日陰・自由落下'};
 const {p,v}=estimate,omega=3*f.n;
 // 'instant' reproduces the rejected local PD controller for comparison.
 const pd=f.policy==='instant'?sub(plus(scale(p,-(omega**2)),scale(v,-1.6*omega)),drift(f,p,v)):null;
 let best=Infinity,opt;
 const scores=[];
 for(const o of options){
  const a=scale(load(env,o).force,1e-9/MASS);
  const cost=pd?norm(sub(a,pd)):norm(predict(f,p,v,a))*1000;
  scores.push(cost);
  if(cost<best){best=cost;opt=o}
 }
 const decision=opt.angle===0?'正面を保つ':opt.angle>0?'＋X 側に傾ける':'−X 側に傾ける';
 return {opt,decision,scores:pd?null:scores};
}
// At a lap boundary, the controller and radio are memoryless. Retain the SI
// live/control states and exact integer occupancy counts, never rounded UI data.
function snapshot({p,v}){
 return Object.freeze({p:Object.freeze(p.slice()),v:Object.freeze(v.slice())});
}
function restore(f,agents,setup,resume){
 if(resume==null)return 0;
 const corrupt=()=>{throw Error('周回の継続データと投入条件を確認してください。')};
 const {version,lap,bodies}=resume;
 if(version!==1||resume.setup!==setup||!Number.isSafeInteger(lap)||lap<1||
    !Number.isSafeInteger((lap+1)*N)||!Array.isArray(bodies)||bodies.length!==agents.length)corrupt();
 const vector=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
 for(const [i,a] of agents.entries()){
  const b=bodies[i];
  for(const key of ['live','base']){
   const state=b?.[key];
   if(!vector(state?.p)||!vector(state.v))corrupt();
   checkState(f,state.p,state.v);
   a[key]=snapshot(state);
  }
  for(const [max,inside,exit,state] of [[b.max,b.inside,b.firstExit,b.live],[b.baseMax,b.baseInside,b.baseFirstExit,b.base]]){
   if(!Number.isFinite(max)||max<norm(state.p)*1000||!Number.isSafeInteger(inside)||inside<0||inside>lap*N||
      (exit===null)!==(max<=f.tol*1000)||exit!==null&&(!Number.isFinite(exit)||exit<0||exit>lap*N*f.step))corrupt();
  }
 }
 return lap;
}
function run({world='earth',units,beam=false,radio=true,sensors=true,sign=1,substeps=2,policy='forecast',limit60=false,resume=null}){
 if(!Object.hasOwn(worlds,world)||![1,-1].includes(sign)||!['forecast','instant'].includes(policy)||
    !Number.isInteger(substeps)||substeps<1||substeps>16||
    !Array.isArray(units)||!units.length||units.length>12||
    units.some(u=>u?.id==null)||new Set(units.map(u=>u.id)).size!==units.length)
  throw Error('天体・初期速度・個体数・識別番号を確認してください。');
 const f=field(world,sign,policy),init=()=>({p:zero,v:[f.dv,0,0]});
 const agents=units.map((u,i)=>({
  id:u.id,slot:(i-(units.length-1)/2)*f.pitch,scout:i%2===0,
  options:optics(u.h,beam,limit60||policy==='instant'),live:init(),base:init()
 }));
 // Match observable optical responses rather than duplicating the 512
 // heights per body. Sunlight-only flight intentionally ignores those heights.
 const setup=JSON.stringify([world,sign,policy,substeps,beam,radio,sensors,limit60,
  agents.map(a=>[a.id,...(beam?a.options.map(o=>[o.hit,...o.beamForce]):[])])]);
 const lap=restore(f,agents,setup,resume)+1,start=(lap-1)*N;
 const rows=[];
 const summary=agents.map(a=>({id:a.id,max:0,baseMax:0,inside:0,baseInside:0,firstExit:null,baseFirstExit:null}));
 for(let k=0;k<=N;k++){
  const phase=(world==='earth'?PI:0)+TAU*k/N,t=(start+k)*f.step;
  // Use identical lighting and steering on both sides of a shared endpoint.
  const localPhase=k===N?(world==='earth'?PI:0):phase;
  for(const a of agents)a.broadcast=radio&&sensors&&a.scout?telemetry(f,a,t):null;
  const next=[],frame=agents.map((a,i)=>{
   const ph=localPhase+a.slot/f.radius;
   const env=illumination(f,ph,a.live.p),baseEnv=illumination(f,ph,a.base.p);
   const estimate=sense(f,a,agents,radio,sensors);
   const {opt,decision,scores}=choose(f,estimate,env,a.options);
   const light=load(env,opt),baseForce=load(baseEnv,a.options[0]).force;
   const error=norm(a.live.p)*1000,baseError=norm(a.base.p)*1000;
   const s=summary[i];
   s.max=Math.max(s.max,error);s.baseMax=Math.max(s.baseMax,baseError);
   if(error>f.tol*1000)s.firstExit??=t;
   if(baseError>f.tol*1000)s.baseFirstExit??=t;
   if(k<N){
    s.inside+=+(error<=f.tol*1000);s.baseInside+=+(baseError<=f.tol*1000);
    next.push({live:propagate(f,a.live,ph,opt,substeps),
               base:propagate(f,a.base,ph,a.options[0],substeps)});
   }else{
    s.final=error;s.baseFinal=baseError;
    s.passed=s.max<=f.tol*1000;s.basePassed=s.baseMax<=f.tol*1000;
   }
   return {id:a.id,origin:[a.slot*1000,0,0],scout:a.scout,
    broadcast:a.broadcast,inside:error<=f.tol*1000,trackError:trackError(f,a.live.p),baseTrackError:trackError(f,a.base.p),
    source:estimate?.source??null,observed:!!estimate,received:estimate?.received??null,
    decision,scores:scores||null,angle:opt.angle,error,baseError,p:mm(a.live.p),base:mm(a.base.p),
    v:mm(a.live.v),baseV:mm(a.base.v),...light,beamForce:opt.beamForce,sunDir:env.sunDir,
    beamDir:[0,0,1],hit:opt.hit,shade:env.shade,baseForce};
  });
  rows.push({t,phase,shade:illumination(f,localPhase,zero).shade,units:frame});
  for(let i=0;i<next.length;i++)Object.assign(agents[i],next[i]);
 }
 const bodies=agents.map((a,i)=>{
  const s=summary[i],b=resume?.bodies[i];
  return Object.freeze({live:snapshot(a.live),base:snapshot(a.base),
   max:Math.max(b?.max??0,s.max),baseMax:Math.max(b?.baseMax??0,s.baseMax),
   inside:(b?.inside??0)+s.inside,baseInside:(b?.baseInside??0)+s.baseInside,
   firstExit:b?.firstExit??s.firstExit,baseFirstExit:b?.baseFirstExit??s.baseFirstExit});
 });
 const cumulative=summary.map((s,i)=>{
  const b=bodies[i];
  s.inside/=N;s.baseInside/=N;
  return {...s,max:b.max,baseMax:b.baseMax,firstExit:b.firstExit,baseFirstExit:b.baseFirstExit,
   inside:b.inside/(lap*N),baseInside:b.baseInside/(lap*N),
   passed:b.firstExit===null,basePassed:b.baseFirstExit===null};
 });
 const nextLap=Object.freeze({version:1,lap,setup,bodies:Object.freeze(bodies)});
 return {lap,cumulative,resume:nextLap,world,policy,angles:agents[0].options.map(o=>o.angle),horizon:f.horizon,radius:f.radius,period:f.period,duration:f.period,tolerance:f.tol*1000,
  pitch:f.pitch*1000,range:1.5*f.pitch*1000,step:f.step,deltaV:f.dv*1000,rows,summary};
}
return {run,navigation:Object.freeze({N,field,optics,illumination,load,propagate,choose,predict})};
})();
if(typeof module!=='undefined')module.exports=Orbital;
