/* Optical response and orbit of a candidate. SI except for nN, nN mm and degrees.
   Physical readout and the optional pose computer are independent toggles. */
const EvoOrbit=(()=>{
 'use strict';
 const F=typeof EvoFaces==='undefined'?require('./evoFaces.js'):EvoFaces;
 const O=(typeof Orbital==='undefined'?require('./orbital.js'):Orbital).navigation;
 const S=(typeof SunNav==='undefined'?require('./sunNav.js'):SunNav).sensing;
 const {PI,sin,cos,exp,hypot}=Math,TAU=2*PI,D=PI/180;
 const defaults={kind:'fold',fold:35,aspect:1,twist:0,absorb:.32,reflect:.38,contrast:.9,w:[2,1.2,-2,.1],tau:480,horizon:1};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 // Two opposing pairs of cosine receptors and one saturating readout.
 function response(g,dir,flux,heat){
  const e=flux/1361,w=g.w;
  return Math.tanh(w[0]*dir[0]*e+w[1]*dir[2]*e+w[2]*heat+w[3]);
 }
 function warm(g,heat,absWatts,dtSeconds){
  const target=clamp(absWatts/(1361*.0512**2),0,1);
  return heat+(target-heat)*(-Math.expm1(-dtSeconds/g.tau));
 }
 const tilt=(p,s,c)=>[p[0]*c+p[2]*s,p[1],p[2]*c-p[0]*s];
 // Tabulate in the ray frame so interpolation preserves the photon direction.
 // Interpolate powers and impulses as a convex mixture of passive responses.
 function compile(g,res=180,levels=2){
  if(!Number.isInteger(res)||res<16||res>3600||!Number.isInteger(levels)||levels<2||levels>64)throw Error('応答表の分割数を確認してください');
  const width=(levels+1)*8;
  const body=F.build(g),lut=new Float64Array((res+1)*width);
  for(let j=0;j<res;j++){
   const a=j*TAU/res,s=sin(a),c=cos(a),d=[s,0,c];
   for(let i=0;i<=levels;i++){
    const u=F.load(body,d,1361,2*i/levels-1),v=tilt(u.force,-s,c),b=j*width+i*8;
    lut.set([v[0],v[1],v[2],u.abs,u.hit,...u.torque],b);
   }
  }
  lut.set(lut.subarray(0,width),res*width);
  function read(dir,flux,action,full=false){
   const a=Math.atan2(dir[0],dir[2]),q=(a<0?a+TAU:a)*(res/TAU),j=Math.min(res-1,Math.floor(q));
   const a0=(1+action)*levels*.5,j0=Math.min(levels-1,Math.floor(a0));
   const b=width*j+8*j0,u=a0-j0,v=q-j,k=flux/1361;
   const l=(1-u)*(1-v)*k,m=u*(1-v)*k,n=(1-u)*v*k,r=u*v*k;
   const get=i=>lut[b+i]*l+lut[b+i+8]*m+lut[b+i+width]*n+lut[b+i+width+8]*r;
   const force=tilt([get(0),get(1),get(2)],dir[0],dir[2]);
   return full?{force,dir,flux,action,abs:get(3),hit:get(4),torque:[get(5),get(6),get(7)]}:force;
  }
  return {body,read,res,levels};
 }
 const angles=[0,-30,30,-60,60,-75,75,-85,85,-89,89];
 const commandBank=angles.map(angle=>({angle,s:sin(angle*D),c:cos(angle*D)}));
 const blank=()=>[0,0,0];
 // Pilot, kinematics and observer all use the same light-pressure law.
 // Neither the onboard pose selection nor the learned optical readout sees
 // true position/velocity, initial error, seed, next observation or score.
 function run(g,{world='earth',sign=1,laps=1,mode='live',seed=603,noise=1,bias=0,
  steps=180,substeps=1,record=true,stop=false,recordEvery=1,model=compile(g),delta=1,ablation='none'}={}){
  if(!['earth','sun'].includes(world)||![-1,1].includes(sign)||!Number.isInteger(laps)||laps<1||laps>100||
    !['live','fixed','material','locked','blind'].includes(mode)||!Number.isInteger(steps)||steps<90||
    !Number.isInteger(substeps)||substeps<1||substeps>16||steps>3600||!Number.isInteger(recordEvery)||recordEvery<1||
    !(noise>=0&&noise<=100)||!Number.isFinite(bias)||!Number.isInteger(seed)||!(delta>=0&&delta<=3))throw Error('周回条件を確認してください');
  const earth=world==='earth',f=O.field(world,1,'forecast',steps,g.horizon),origin=earth?PI:0;
  const material=mode!=='fixed'&&mode!=='locked',pilot=mode!=='fixed'&&mode!=='material',observe=pilot&&mode!=='blind';
  const obs=pilot?S.observer(f,2*f.dv):null,gauss=S.gaussian(seed),dt=f.step,T=steps*laps;
  if(!['none','memoryOff','frozen'].includes(ablation))throw Error('光応答の対照条件を確認してください');
  if(ablation==='memoryOff')g={...g,w:[g.w[0],g.w[1],0,g.w[3]]};
  let live={p:blank(),v:[sign*f.dv*delta,0,0]},heat=0,updates=0,first=null,max=0,sse=0,inside=0,end=0;
  const rows=[],scale=1e-9/model.body.mass;
  function solarLoad({sunDir,flux},{s,c,action}){
   if(!flux)return {force:blank()};
   return {force:tilt(model.read(tilt(sunDir,-s,c),flux,action),s,c)};
  }
  function command(phase){
   if(!pilot)return commandBank[0];
   const p=obs.state.p,v=obs.state.v,light=O.illumination(f,phase,p);
   if(!light.flux)return commandBank[0];
   let best=Infinity,pick;
   for(const o of commandBank){
    const local=tilt(light.sunDir,-o.s,o.c);
    const a=material?response(g,local,light.flux,heat):0;
    const force=tilt(model.read(local,light.flux,a),o.s,o.c);
    const [x,y,z]=O.predict(f,p,v,[force[0]*scale,force[1]*scale,force[2]*scale]);
    const cost=x*x+y*y+z*z;
    if(cost<best){pick=o;best=cost}
   }
   return pick;
 }
  for(let i=0;i<=T;i++){
   const phase=origin+TAU*(i%steps)/steps,light=O.illumination(f,phase,live.p);
   const o=command(phase),dir=tilt(light.sunDir,-o.s,o.c);
   const action=material?response(g,dir,light.flux,heat):0;
   // Control: keep the material output at its actual launch value. Future
   // pilot predictions must use the same constant characteristic.
   if(i===0&&ablation==='frozen')g={...g,w:[0,0,0,Math.atanh(clamp(action,-1+1e-15,1-1e-15))]};
   const opt={s:o.s,c:o.c,action,solarLoad},r=model.read(dir,light.flux,action,true);
   end=hypot(...live.p);
   if(!Number.isFinite(end))throw Error('軌道を積分できません');
   max=Math.max(max,end);sse+=end*end;
   if(end>f.tol){if(first===null)first=i/steps}else inside++;
   if(record&&(i%recordEvery===0||i===T))rows.push({...r,heat,t:i*dt,phase,angle:o.angle,shade:light.shade,
    p:live.p,v:live.v,x:end,estimate:obs?hypot(...obs.state.p):null,dvHat:obs?obs.dv:null,updates,lap:i/steps});
   if(i===T||(stop&&first!==null))break;
   heat=warm(g,heat,r.abs,dt);
   const before=live;
   live=O.propagate(f,live,phase,opt,substeps);
   if(!pilot)continue;
   const update=obs.predict(opt,phase,substeps);
   if(!observe)continue;
   function sense(key,value,sigma){
    update(key,value+sigma*(gauss()*noise+bias),sigma*Math.max(.001,noise));updates++;
   }
   if(earth){
    const after=O.illumination(f,phase+dt*f.n,live.p);
    if(after.shade!==light.shade)sense(after.shade?'entry':'exit',S.earthTiming(f,before,live,phase,after.shade?-1:1),.001);
   }else{
    const [a,b]=S.solarReading(f,live);
    sense('direction',a,1e-5);sense('flux',b,2e-5);
   }
  }
  const n=stop&&first!==null?Math.round(first*steps)+1:T+1;
  return {world,sign,mode,laps,seed,rows,first,max,end,limit:f.tol,period:f.period,radius:f.radius,steps,updates,
   rms:Math.sqrt(sse/n),inside:inside/n,passed:first===null,survival:first??laps};
 }
 return {defaults,compile,response,warm,run};
})();
if(typeof module!=='undefined')module.exports=EvoOrbit;
