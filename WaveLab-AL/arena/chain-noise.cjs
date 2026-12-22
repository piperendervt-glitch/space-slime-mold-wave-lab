/* Phase-only readout of the radial chain in tether.js. SI internally.
   No true displacement or noise realization enters either estimator.
   Run node chain-noise.cjs --write once, --check for regression tests. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const Tether=require('./tether.js');
const samples=10000,seed=602212,frequency=60e9;
const wrap=x=>x-Math.round(x); // cycles in [−0.5,0.5)
const layouts=[];
for(const world of ['earth','sun']){
 for(const [length,count] of [[10000,11],[10000,101],[100000,11],[100000,101]]){
  layouts.push({world,length,count,phase:world==='earth'?10:1000000,radial:0});
 }
}

function gaussian(start){
 let state=start>>>0,spare=null;
 const draw=()=>{state=(1664525*state+1013904223)>>>0;return (state+.5)/4294967296};
 return ()=>{
  if(spare!==null){const next=spare;spare=null;return next}
  const radius=Math.sqrt(-2*Math.log(draw())),angle=2*Math.PI*draw();
  spare=radius*Math.sin(angle);return radius*Math.cos(angle);
 };
}

// Only wrapped node phases are observed. The adjacent pair in tether.js
// shares receiver #0 with the endpoints. The all-pairs variant unwraps
// successive neighbours, so all interior errors telescope on a clean branch.
function recover(phases){
 const n=phases.length-1;
 const end=wrap(phases[n]-phases[0]),short=wrap(phases[1]-phases[0]);
 let sum=short;
 for(let i=2;i<=n;i++)sum+=wrap(phases[i]-phases[i-1]);
 return [end+Math.round(n*short-end),end+Math.round(sum-end)];
}
function infer(cycles,R,length,wavelength){
 const v=cycles*wavelength/length;
 assert.ok(Math.abs(v)<=1,'candidate outside directional domain');
 return R*Math.asin(v);
}

function experiment(layout,phaseDeg,pointingUrad,clockPs){
 const {reference:R,length,wavelength,count,phase,adjacentLimit,gap}=layout;
 const bias=pointingUrad*1e-6,angle=phase/R+bias;
 const apparentArc=phase+R*bias;
 const trueCycles=length*Math.sin(angle)/wavelength;
 const sigmaP=phaseDeg/360,sigmaT=clockPs*1e-12*frequency;
 const idealSD=R*wavelength/length*Math.SQRT2*Math.hypot(sigmaP,sigmaT)/Math.cos(angle);
 const stats=['one_pair','all_steps'].map(method=>({method,wrong:0,sum:0,err:[],cleanSq:0}));
 // Reset the seed per configuration for controlled paired comparisons.
 const rng=gaussian(seed),p=new Float64Array(count);
 for(let t=0;t<samples;t++){
  let first,last;
  for(let i=0;i<count;i++){
   const e=sigmaP*rng()+sigmaT*rng();
   if(i===0)first=e;
   if(i===count-1)last=e;
   // Arbitrary shared carrier phase cancels in differences.
   p[i]=wrap(.317+(i/(count-1)-.5)*trueCycles+e);
  }
  const measured=recover(p);
  for(let k=0;k<stats.length;k++){
   const r=stats[k],cycle=measured[k];
   const arc=infer(cycle,R,length,wavelength),error=arc-phase;
   // Ground truth is used only for scoring, after the reconstruction.
   const turns=cycle-(trueCycles+last-first);
   if(Math.abs(turns)>.5)r.wrong++;else r.cleanSq+=(arc-apparentArc)**2;
   r.sum+=error;r.err.push(Math.abs(error));
  }
 }
 return stats.map(r=>{
  r.err.sort((a,b)=>a-b);
  const clean=samples-r.wrong;
  return {
   world:layout.world,arc_m:phase,length_m:length,nodes:count,gap_m:gap,
   nominal_limit_m:adjacentLimit,method:r.method,phase_sd_deg:phaseDeg,
   pointing_bias_urad:pointingUrad,clock_sd_ps:clockPs,seed,trials:samples,
   slips:r.wrong,slip_pct:r.wrong*100/samples,
   bias_m:r.sum/samples,median_abs_m:(r.err[samples/2-1]+r.err[samples/2])*.5,
   p95_abs_m:r.err[Math.ceil(samples*.95)-1],apparent_shift_m:R*bias,
   ideal_branch_sd_m:idealSD,clean_rms_m:clean?Math.sqrt(r.cleanSq/clean):null
  };
 });
}

function run(){
 const rows=[];
 for(const cfg of layouts){
  const layout={...cfg,...Tether.sample(cfg)};
  assert.ok(Math.abs(layout.wavelength*frequency-299792458)<1e-6);
  assert.ok(Math.abs(layout.gap*(cfg.count-1)-cfg.length)<1e-9);
  for(const clock of [0,1])for(const bias of [0,1])for(const sd of [0,.1,1]){
   const pair=experiment(layout,sd,bias,clock);
   if(clock===0&&sd===0){
    const bad=Math.abs(cfg.phase+layout.reference*bias*1e-6)>layout.adjacentLimit;
    for(const row of pair)assert.equal(row.slips,bad?samples:0);
    if(bias===0)assert.ok(Math.abs(pair[0].bias_m+cfg.phase-layout.recovered)<1e-5);
    if(!bad)for(const row of pair)assert.ok(Math.abs(row.bias_m-row.apparent_shift_m)<1e-5);
   }
   // Equal integer lifts give the same long-baseline precision, not an
   // independent noise reduction for every adjacent difference.
   if(!pair[0].slips&&!pair[1].slips){
    assert.equal(pair[0].p95_abs_m,pair[1].p95_abs_m);
    if(sd>0)assert.ok(Math.abs(pair[0].clean_rms_m/pair[0].ideal_branch_sd_m-1)<.05);
   }
   rows.push(...pair);
  }
 }
 return rows;
}
function csv(rows){
 const keys=Object.keys(rows[0]);
 const fmt=x=>x===null?'':typeof x==='number'?String(Math.abs(x)<1e-8?0:+x.toPrecision(11)):x;
 return [keys.join(','),...rows.map(r=>keys.map(k=>fmt(r[k])).join(','))].join('\n')+'\n';
}
if(require.main===module){
 const flag=process.argv[2];
 const out=path.join(__dirname,'chain-noise.csv');
 const results=run(),table=csv(results);
 if(flag==='--write')fs.writeFileSync(out,table);
 else if(flag==='--check')assert.equal(fs.readFileSync(out,'utf8').replaceAll('\r\n','\n'),table,'chain-noise.csv out of date');
 else if(flag)throw Error('Use --write or --check');
 else process.stdout.write(table);
 if(flag)console.log('PASS',results.length,'rows,',samples,'draws per condition, seed',seed);
}
module.exports={recover,experiment,run,csv};
