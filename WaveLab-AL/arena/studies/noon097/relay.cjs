'use strict';
// Kinematic relative localization only. Node 0 defines the radial/tangential
// axes at the current epoch. No inertial angle, external fix, force or flight.
const fs=require('node:fs'),path=require('node:path');
const N=32,H=N/2,rm=1737400,R=rm+100000,turn=2*Math.PI,sep=turn/N;
const out=path.resolve(__dirname,'../../../../verify-sun097/noon-relay-20261223');
const common={dt:10,period:6,steps:720,warmup:36,ttl:360,
 rangeSigma:.5,rateSigma:.002,drift:.0005,loss:0,signal:1};
const cases={
 ideal:{rangeSigma:0,rateSigma:0,drift:0},
 nominal:{},
 poorRate:{rateSigma:.04,drift:.03},
 lossy:{loss:.05},
 static:{signal:0},
};
function rng(s){
 return ()=>{s=(s+0x6d2b79f5)>>>0;let t=Math.imul(s^(s>>>15),1|s);
  t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296};
}
function normal(r){return Math.sqrt(-2*Math.log(1-r()))*Math.cos(turn*r())}
// Deviations along the known circle, meters. Common translation of all phases
// and common rotation rate vanish from ranges, rates and target coordinates.
function truth(i,t,signal=1,rotation=0,spin=0){
 const a=turn*i/N,b=turn/3600,c=turn/5700;
 return {s:rotation+spin*t+signal*(36*Math.sin(3*a+b*t)+15*Math.cos(7*a-c*t)+.003*t*Math.sin(a)),
         v:spin+signal*(36*b*Math.cos(3*a+b*t)+15*c*Math.sin(7*a-c*t)+.003*Math.sin(a))};
}
function geometry(a,b){
 const angle=sep+(b.s-a.s)/R, cosine=Math.cos(angle/2);
 if(!(angle>0&&angle<Math.PI&&R*cosine>rm))throw Error('Order or visibility assumption violated');
 return {range:2*R*Math.sin(angle/2),rate:cosine*(b.v-a.v),clearance:R*cosine-rm};
}
// Convert the noisy chord observation into a signed arc-length residual.
// Rate observation is an independent noisy input, not known orbital velocity.
function infer(range,rate){
 if(!(range>0&&range<2*R))throw Error('Invalid range');
 const x=range/(2*R);
 return {arc:R*(2*Math.asin(x)-sep),speed:rate/Math.sqrt(1-x*x)};
}
// Relay packets carry sums in the root's relative phase convention. A hop
// measures one new edge at transmission time and forwards it next slot.
function advance(p,e,slot,dt){
 const delta=(slot-p.at)*dt;
 return {born:p.born,at:slot,hop:p.hop+1,dir:p.dir,stale:p.stale+p.dir*e.arc,
   estimated:p.estimated+delta*p.speed+p.dir*e.arc,speed:p.speed+p.dir*e.speed};
}
function origin(dir,k){return {born:k,at:k,hop:0,dir,stale:0,estimated:0,speed:0}}
function position(i,s){
 const u=i*sep+s/R;return [R*Math.sin(u),R*(Math.cos(u)-1)];
}
function error(a,b){return 2*R*Math.abs(Math.sin((a-b)/(2*R)))}
function run(opts={},visit=()=>{}){
 const cfg={...common,...opts},rand=rng(cfg.seed??9732);
 const {steps,warmup,dt,period,ttl,rangeSigma,rateSigma,drift,loss,signal}=cfg;
 if(![steps,warmup,period].every(Number.isInteger)||steps<=warmup||warmup<0||period<1||
 !(dt>0&&ttl>0&&loss>=0&&loss<=1&&rangeSigma>=0&&rateSigma>=0&&drift>=0))throw Error('Invalid settings');
 const slope=Array.from({length:N},()=>normal(rand)*drift);
 let flights=[],latest=Array(N).fill(null),n=0,attempts=0,received=0,clearance=Infinity;
 for(let k=0;k<steps;k++){
  const t=dt*k;
  const state=Array.from({length:N},(_,i)=>truth(i,t,signal,cfg.rotation,cfg.spin));
  const edges=state.map((a,i)=>{
   const g=geometry(a,state[(i+1)%N]);clearance=Math.min(clearance,g.clearance);
   const reading=infer(g.range+rangeSigma*normal(rand),g.rate+rateSigma*normal(rand)+slope[i]*k/(steps-1));
   return {...reading,lost:rand()<loss};
  });
  // All arrivals came from the preceding slot, never the current slot.
  for(const p of flights){latest[(N+p.dir*p.hop)%N]=p;received++}
  if(k%period===0)flights.push(origin(1,k),origin(-1,k));
  const next=[];
  for(const p of flights){
   if(p.hop>=(p.dir===1?H:H-1))continue;
   const ix=p.dir===1?p.hop:N-p.hop-1;
   attempts++;
   if(!edges[ix].lost)next.push(advance(p,edges[ix],k,dt));
  }
  flights=next;
  if(k<warmup)continue;
  for(const dir of [1,-1]){
   let sync=0;
   for(let h=1;h<=(dir===1?H:H-1);h++){
    const i=(N+dir*h)%N,ix=dir===1?h-1:N-h;
    sync+=dir*edges[ix].arc; // Offline control with instantaneous noisy link readings.
    const p=latest[i],age=p?(k-p.born)*dt:null,ok=p!==null&&age<=ttl;
    const real=state[i].s-state[0].s;
    const stale=ok?p.stale:null,estimated=ok?p.estimated+(k-p.at)*dt*p.speed:null;
    visit({t,i,h,age,ok,real,sync,stale,estimated});
    n++;
   }
  }
 }
 return {n,attempts,received,clearance};
}
function stats(){
 const methods=['sync','stale','estimated'],values=methods.map(()=>[]);
 let possible=0,sumAge=0;
 return {
  add(v){possible++;if(!v.ok)return;sumAge+=v.age;
   for(let i=0;i<3;i++)values[i].push(error(v[methods[i]],v.real));
  },
  finish(){
   const valid=values[0].length,metrics={possible,valid,coverage:valid/possible,meanAgeS:valid?sumAge/valid:null};
   for(let i=0;i<3;i++){
    const a=values[i].sort((x,y)=>x-y);
    metrics[methods[i]]=valid?{rmseM:Math.sqrt(a.reduce((s,d)=>s+d*d,0)/valid),
      p95M:a[Math.ceil(.95*valid)-1],maxM:a.at(-1)}:null;
   }
   return metrics;
  }
 };
}
function study(){
 const seeds=Array.from({length:8},(_,i)=>9732+1009*i);
 const result={nodes:N,radiusM:R,moonRadiusM:rm,common,seeds,cases:{}};
 const series=['t_s,node,hops,age_s,valid,truth_arc_residual_m,simultaneous_arc_residual_m,stale_arc_residual_m,estimated_arc_residual_m,truth_x_m,truth_z_m,estimate_x_m,estimate_z_m'];
 const rows=['case,hops,valid,possible,coverage,mean_age_s,sync_rmse_m,stale_rmse_m,estimated_rmse_m,sync_p95_m,stale_p95_m,estimated_p95_m'];
 const fmt=x=>x===null?'':+x.toFixed(8);
 for(const [name,opt] of Object.entries(cases)){
  const all=stats(),byHop=Array.from({length:H},()=>stats());
  let clearance=Infinity;
  for(const seed of seeds){
   const r=run({...opt,seed},v=>{
    all.add(v);byHop[v.h-1].add(v);
    if(name==='nominal'&&seed===seeds[0]){
     const xyz=position(v.i,v.real),est=v.ok?position(v.i,v.estimated):[null,null];
     series.push([v.t,v.i,v.h,v.age,+v.ok,v.real,v.sync,v.stale,v.estimated,...xyz,...est].map(fmt).join(','));
    }
   });
   clearance=Math.min(clearance,r.clearance);
  }
  const scores=all.finish();
  result.cases[name]={opt,clearanceM:clearance,...scores};
  for(const [i,g] of [scores,...byHop.map(b=>b.finish())].entries()){
   const keys=['sync','stale','estimated'];
   rows.push([name,i||'all',g.valid,g.possible,g.coverage,g.meanAgeS,
     ...keys.map(k=>g[k].rmseM),...keys.map(k=>g[k].p95M)].join(','));
  }
 }
 fs.mkdirSync(out,{recursive:true});
 for(const [name,data] of [['summary.json',JSON.stringify(result,null,2)],['hops.csv',rows.join('\n')],['series.csv',series.join('\n')]]){
  const dst=path.join(out,name);
  if(fs.existsSync(dst)){
   if(fs.readFileSync(dst,'utf8')!==data+'\n')throw Error('Refusing to replace an existing different experiment: '+dst);
  }else fs.writeFileSync(dst,data+'\n',{flag:'wx'});
 }
 console.log(out);
 console.table(Object.entries(result.cases).map(([name,v])=>({name,valid:v.valid,coverage:v.coverage,
  syncRMSE:v.sync.rmseM,staleRMSE:v.stale.rmseM,estimatedRMSE:v.estimated.rmseM,p95:v.estimated.p95M})));
}
module.exports={R,N,common,cases,truth,geometry,infer,advance,origin,position,error,run,stats};
if(require.main===module)study();