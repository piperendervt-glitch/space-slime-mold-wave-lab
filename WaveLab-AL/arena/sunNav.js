/* One unknown at launch: the tangential velocity offset. Natural light only.
   No position or velocity reading enters the estimator. All distances in m. */
const SunNav=(()=>{
 'use strict';
 const {N,field,optics,illumination,propagate,choose,load}=
  (typeof Orbital==='undefined'?require('./orbital.js'):Orbital).navigation;
 const P=typeof FlightPhysics==='undefined'?require('../../WaveLab-Studio/physics.js'):FlightPhysics;
 const TAU=2*Math.PI,earthR=P.planets.earth.R;
 const options=optics(Array(512).fill(0),false,false);
 const initial=d=>({p:[0,0,0],v:[d,0,0]});
 const distance=({p})=>Math.hypot(...p);
 function gaussian(seed){
  let a=seed>>>0;
  function uniform(){
   a=(1664525*a+1013904223)>>>0;
   return (a+.5)/4294967296;
  }
  return ()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(TAU*uniform());
 }
 // The Sun is a point at infinity in the Earth test. Only the two times
 // of the shadow transitions vary with the trajectory in this model.
 // Solve the analytic shadow boundary at the two endpoints, then interpolate
 // its offset from the reference ephemeris. Leave the central shadow angle
 // unwrapped across the local phase seam.
 function earthTiming(f,last,next,phase,edge){
  const beta=Math.asin(earthR/f.radius),center=TAU+edge*beta;
  function offset({p:[x,,z]}){
   const d=f.radius+z;
   return (edge*(Math.asin(earthR/Math.hypot(x,d))-beta)-Math.atan2(x,d))/f.n;
  }
  const a=offset(last),b=offset(next),relative=(phase-center)/f.n;
  return a+(b-a)*(a-relative)/(f.step-(b-a));
 }
 function solarReading(f,{p}){
  const light=illumination(f,0,p);
  return [Math.atan2(light.sunDir[0],light.sunDir[2]),light.flux/1361-1];
 }
 // Scalar sequential least-squares estimator. A nearby orbit following the
 // SAME chosen commands provides the state and observation sensitivities.
 function observer(f,prior){
  let state=initial(0),delta=0,varD=prior**2;
  const eps=prior*.002;
  let perturbed=initial(eps);
  function predict(opt,phase,substeps){
   const prev=state,previousTest=perturbed;
   state=propagate(f,state,phase,opt,substeps);
   perturbed=propagate(f,perturbed,phase,opt,substeps);
   function update(channel,value,sigma){
    const h=(last,next)=>channel==='entry'||channel==='exit'?
      earthTiming(f,last,next,phase,channel==='entry'?-1:1):solarReading(f,next)[channel==='direction'?0:1];
    const expected=h(prev,state),gradient=(h(previousTest,perturbed)-expected)/eps;
    const variance=sigma*sigma+varD*gradient*gradient;
    const change=varD*gradient/variance*(value-expected);
    const dp=state.p.map((z,i)=>(perturbed.p[i]-z)*(change/eps));
    const dv=state.v.map((z,i)=>(perturbed.v[i]-z)*(change/eps));
    for(const candidate of [state,perturbed]){
     candidate.p=candidate.p.map((z,i)=>z+dp[i]);
     candidate.v=candidate.v.map((z,i)=>z+dv[i]);
    }
    delta+=change;varD*=sigma*sigma/variance;
   }
   return update;
  }
  return {predict,get state(){return state},get dv(){return delta},get sigma(){return Math.sqrt(varD)}};
 }
 function run({world='earth',sign=1,seed=603,laps=1,noise=1,bias=0,substeps=2}={}){
  if(!['earth','sun'].includes(world)||![1,-1].includes(sign)||!Number.isSafeInteger(seed)||
     !Number.isInteger(laps)||laps<1||laps>10||!Number.isFinite(noise)||noise<0||noise>100||
     !Number.isFinite(bias)||Math.abs(bias)>10||!Number.isInteger(substeps)||substeps<1||substeps>16)
   throw Error('自然光航法の実験条件を確認してください。');
  const earth=world==='earth',g=gaussian(seed),f=field(world,1,'forecast');
  const origin=earth?Math.PI:0,obs=observer(f,2*f.dv);
  let live=initial(sign*f.dv),fixed=initial(sign*f.dv),aid=initial(sign*f.dv);
  let dead=initial(sign*f.dv),blind=initial(0),updates=0,lastSignal=null;
  const max={x:0,base:0,aid:0,dead:0},rows=[];
  let sse=0;
  const command=(a,phase)=>choose(f,a,illumination(f,phase,a.p),options).opt;
  function observe(update,channel,reading,sigma){
   const sampled=reading+sigma*(noise*g()+bias);
   // Small numerical floor for the ideal sensor mode.
   update(channel,sampled,sigma*Math.max(.001,noise));
   lastSignal={channel,value:sampled};updates++;
  }
  for(let k=0;k<=laps*N;k++){
   const phase=origin+TAU*(k%N)/N;
   const opt=command(obs.state,phase),direct=command(aid,phase),inertial=command(blind,phase);
   const light=illumination(f,phase,live.p),{force}=load(light,opt);
   const error=Math.hypot(...live.p.map((z,i)=>z-obs.state.p[i]));
   const r={t:k*f.step,x:distance(live),estimate:distance(obs.state),base:distance(fixed),aid:distance(aid),dead:distance(dead),
    error,angle:opt.angle,shade:light.shade,updates,p:live.p,v:live.v,deadP:dead.p,baseP:fixed.p,aidP:aid.p,estP:obs.state.p,dvHat:obs.dv,
    dvSigma:obs.sigma,force,signal:lastSignal};
   for(const key of Object.keys(max))max[key]=Math.max(max[key],r[key]);
   sse+=error**2;rows.push(r);
   if(k===laps*N)break;
   const advance=(body,o)=>propagate(f,body,phase,o,substeps);
   const start=live;
   live=advance(live,opt);fixed=advance(fixed,options[0]);aid=advance(aid,direct);
   dead=advance(dead,inertial);blind=advance(blind,inertial);
   const update=obs.predict(opt,phase,substeps);
   if(earth){
    const after=illumination(f,phase+f.n*f.step,live.p);
    if(after.shade!==light.shade){
     const time=earthTiming(f,start,live,phase,after.shade?-1:1);
     observe(update,after.shade?'entry':'exit',time,.001);
    }
   }else{
    const [direction,flux]=solarReading(f,live);
    observe(update,'direction',direction,1e-5);
    observe(update,'flux',flux,2e-5);
   }
  }
  return {world,sign,laps,noise,bias,seed,limit:f.tol,period:f.period,radius:f.radius,rows,max,
   rmse:Math.sqrt(sse/rows.length),observations:updates,passed:max.x<=f.tol};
 }
 return {run,sensing:Object.freeze({observer,earthTiming,solarReading,gaussian})};
})();
if(typeof module!=='undefined')module.exports=SunNav;
