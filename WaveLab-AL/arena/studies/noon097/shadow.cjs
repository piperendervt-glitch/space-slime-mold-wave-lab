'use strict';
// One measured pair per node. This numerical idealization neither sends a
// message nor assumes a radio link budget or a practical clock/sensor.
const fs=require('node:fs'),path=require('node:path');
const output=path.resolve(__dirname,'../../../../verify-sun097/noon-shadow-20261223');
const cfg={moonM:1737400,altitudeM:100000,mu:4.9028e12,count:32,seed:971223,
  trials:5000,localAmplitudeM:300,displacementsM:[-2000,2000],betaDeg:[0,60,80],
  independentSigmaS:[0,.1,1,10],sharedTimestampBiasS:[0,1]};
const R=cfg.moonM+cfg.altitudeM, speed=Math.sqrt(cfg.mu/R), omega=speed/R;
const tau=2*Math.PI, period=tau/omega, N=cfg.count;
const criticalDeg=180/Math.PI*Math.asin(cfg.moonM/R);
const local=Array.from({length:N},(_,i)=>cfg.localAmplitudeM*Math.cos(tau*i/N));
// phi=0 on the anti-Sun projection; increasing phi follows orbital motion.
function geometry(betaDeg){
  if(!Number.isFinite(betaDeg)||Math.abs(betaDeg)>90)throw Error('Invalid solar elevation');
  const b=betaDeg*Math.PI/180, c=Math.cos(b), h=Math.sqrt(1-(cfg.moonM/R)**2);
  if(c<=h+1e-14)return {betaDeg,eclipse:false,halfRad:null,durationS:0};
  const halfRad=Math.acos(h/c);
  return {betaDeg,eclipse:true,halfRad,durationS:2*halfRad/omega};
}
function inShadow(betaDeg,phi){
  const along=R*Math.cos(betaDeg*Math.PI/180)*Math.cos(phi);
  return along>0 && R*R-along*along<cfg.moonM**2;
}
// phi_i(t)=2pi*i/N+offset/R+omega*t. Use the crossing around unwrapped 2pi.
// Each node knows its predicted crossing epoch without knowing its true offset.
function predicted(i){return (tau-tau*i/N)/omega}
function times(g,i,offsetM){
  if(!g.eclipse)return null;
  const phase=tau-tau*i/N-offsetM/R;
  return {entry:(phase-g.halfRad)/omega, exit:(phase+g.halfRad)/omega};
}
function estimate(i,pair){
  if(!pair||!Number.isFinite(pair.entry+pair.exit)||pair.exit<=pair.entry)return null;
  return speed*(predicted(i)-.5*(pair.entry+pair.exit));
}
// Verify forwarding by source ID: counts a record once despite repeated paths.
// Tables depend on the graph only. Timestamp errors vary between trials.
function relay(count,rounds){
  let sets=Array.from({length:count},(_,i)=>new Set([i]));
  for(let r=0;r<rounds;r++){
    sets=sets.map((s,i)=>new Set([...s,...sets[(i+count-1)%count],...sets[(i+1)%count]]));
  }
  return sets.map(s=>Array.from(s).sort((a,b)=>a-b));
}
const rounds=Math.floor(N/2),received=relay(N,rounds);
if(received.some(ids=>ids.length!==N))throw Error('Incomplete relay graph');
// All receiving nodes see the same IDs. Sorting by ID makes the sums identical.
function consensus(values,ids){
  if(ids.length!==N)return null;
  let total=0;
  for(const i of ids){if(!Number.isFinite(values[i]))return null;total+=values[i]}
  return total/N;
}
function rng(seed){
  let s=seed>>>0;
  return ()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return ((s>>>0)+.5)/4294967296};
}
function simulate(betaDeg,commonM,sigmaS,biasS,replicates=cfg.trials){
  const g=geometry(betaDeg),meta={betaDeg,commonM,sigmaS,biasS};
  if(!g.eclipse)return {...meta,status:'no_eclipse',trials:0,
    localRmseM:null,meanEstimateM:null,biasM:null,sdM:null,rmseM:null,p95AbsoluteErrorM:null,correctSign:null};
  // Reuse each error draw across offset, beta, noise scale and bias comparisons.
  const u=rng(cfg.seed);
  const events=local.map((d,i)=>times(g,i,commonM+d));
  const vals=Array(N),abs=[];
  let sum=0,sum2=0,local2=0,correct=0;
  for(let j=0;j<replicates;j++){
    for(let i=0;i<N;i++){
      const radius=sigmaS*Math.sqrt(-2*Math.log(u())),angle=tau*u();
      const entry=events[i].entry+biasS+radius*Math.cos(angle);
      const exit=events[i].exit+biasS+radius*Math.sin(angle);
      vals[i]=estimate(i,{entry,exit});
      if(vals[i]===null)throw Error('Unpaired events');
      local2+=(vals[i]-(commonM+local[i]))**2;
    }
    const fused=consensus(vals,received[j%N]);
    if(fused===null)throw Error('Unobservable');
    const e=fused-commonM;
    sum+=e;sum2+=e*e;abs.push(Math.abs(e));
    if(Math.sign(fused)===Math.sign(commonM))correct++;
  }
  abs.sort((a,b)=>a-b);
  const biasM=sum/replicates;
  return {...meta,status:'ok',trials:replicates,localRmseM:Math.sqrt(local2/(N*replicates)),
    meanEstimateM:commonM+biasM,biasM,sdM:Math.sqrt(Math.max(0,sum2/replicates-biasM**2)),
    rmseM:Math.sqrt(sum2/replicates),p95AbsoluteErrorM:abs[Math.ceil(.95*replicates)-1],
    correctSign:correct/replicates};
}
function run(){
  const results=[];
  for(const beta of cfg.betaDeg)for(const common of cfg.displacementsM)
    for(const sigma of cfg.independentSigmaS)for(const bias of cfg.sharedTimestampBiasS)
      results.push(simulate(beta,common,sigma,bias));
  return {settings:cfg,radiusM:R,speedMps:speed,periodS:period,criticalDeg,rounds,localOffsetsM:local,
    sight:cfg.betaDeg.map(geometry),results};
}
function save(data){
  fs.mkdirSync(output,{recursive:true});
  const write=(file,body)=>fs.writeFileSync(path.join(output,file),body,{flag:'wx'});
  write('shadow.json',JSON.stringify(data,null,2)+'\n');
  const cols=Object.keys(data.results[0]);
  write('shadow.csv',[cols,...data.results.map(row=>cols.map(k=>row[k]??''))].map(a=>a.join(',')).join('\r\n')+'\r\n');
}
if(require.main===module){
  const data=run();
  if(process.argv.includes('--save'))save(data);
  console.table(data.sight);
  console.table(data.results.filter(r=>r.betaDeg===0 && r.commonM===2000));
}
module.exports={cfg,R,speed,omega,criticalDeg,period,local,geometry,inShadow,predicted,times,estimate,relay,consensus,simulate,run};

