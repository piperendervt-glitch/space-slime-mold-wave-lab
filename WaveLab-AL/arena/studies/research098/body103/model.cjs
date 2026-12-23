'use strict';
// Phase 103–105. Only Phase 103 integrates heat and reflection. The next two
// stages are accounting screens, with their assumptions exposed in the output.
const M=require('../../scales097/model.js');
const O=require('../../scales097/orbit.js');
const base=Object.freeze({...M.defaults,web:0.5,route:92});
const dayFraction=1-Math.asin(1737400/O.radius)/Math.PI;
const cycleCount=8;
const bounds={
  // Hypothetical tolerances, not measured distributions or manufacturing capabilities.
  h:[5.4,6.6], alpha:[13.5,16.5], capacity:[18,22],
  lag:[7.2,8.8], rho:[83,89], web:[0.45,0.55]
};
function configurations(){
  const cfg=[{design:'nominal'}], names=Object.keys(bounds);
  for(const key of names){
    for(let i=0;i<2;i++) cfg.push({design:key+(i?'_high':'_low'),[key]:bounds[key][i]});
  }
  for(let mask=0;mask<2**names.length;mask++){
    const changes={design:'corner_'+String(mask).padStart(2,'0')};
    names.forEach((key,i)=>{changes[key]=bounds[key][(mask>>i)&1];});
    cfg.push(changes);
  }
  return cfg;
}
function cycles(config,step=2,count=cycleCount){
  if(!(step>0&&step<=2&&Number.isInteger(count)&&count>=1))throw RangeError('cycle settings');
  const k=M.prepare({...base,...config}),body=M.initial(k);
  const rows=[];
  for(let cycle=1;cycle<=count;cycle++){
    const sign=k.p.route===92?1:-1;
    let peak=0,maxK=0,residual=0,jy=0,fx=0,delivered=0,absorbed=0,litSec=0;
    const bank=()=>sign===1?body.a:body.b;
    const initial=bank(), samples=[];
    const energy0=k.C*(body.ta+body.tb)+M.Cbase*body.tc;
    let radiated=0;
    for(const lit of [1,0]){
      const span=O.period*(lit?dayFraction:1-dayFraction),n=Math.ceil(span/step),dt=span/n;
      for(let i=1;i<=n;i++){
        const q=M.advance(k,body,lit,dt);
        if(lit){
          peak=Math.max(peak,bank());
          samples.push(bank());
          maxK=Math.max(maxK,body.ta,body.tb);
          litSec+=dt;
          jy+=q.fy*dt; fx+=q.fx*dt;
          delivered+=(q.ha+q.hb)*dt;
        }
        absorbed+=q.absorbed*dt;
        residual=Math.max(residual,Math.abs(q.absorbed+q.reflected+q.passed-k.power*lit));
      }
    }
    // Net radiation inferred from the modeled heat balance. No fatigue law.
    radiated=absorbed-(k.C*(body.ta+body.tb)+M.Cbase*body.tc-energy0);
    const threshold=initial+.9*(peak-initial);
    const crossing=samples.findIndex(a=>a>=threshold);
    rows.push({cycle,route:k.p.route,peakDeg:peak/M.rad,darkEndDeg:bank()/M.rad,
      rise90_s:peak>initial&&crossing>=0?(crossing+1)*litSec/samples.length:null,
      maxTemp_K:maxK,meanX_nN:fx/O.period*1e9,meanY_nN:jy/O.period*1e9,
      hingeEnergy_J:delivered,absorbed_J:absorbed,inferredNetRadiation_J:radiated,
      maxOpticalResidual_W:residual});
  }
  return rows;
}
function bodyTrial(){
  const cases=[],history=[];
  for(const c of configurations())for(const route of [92,12]){
    const series=cycles({...c,route});
    if(c.design==='nominal')history.push(...series);
    const end=series.at(-1),before=series.at(-2),p={...base,...c};
    cases.push({design:c.design,...Object.fromEntries(Object.keys(bounds).map(x=>[x,p[x]])),...end,
      changeFromPrior_nN:end.meanY_nN-before.meanY_nN});
  }
  const nom=cases.filter(r=>r.design==='nominal'),controls=cases.filter(r=>r.design.startsWith('corner_'));
  for(const row of cases){
    const reference=nom.find(n=>n.route===row.route);
    row.change_pct=(row.meanY_nN/reference.meanY_nN-1)*100;
  }
  const weakest=controls.reduce((a,b)=>a.change_pct<b.change_pct?a:b);
  const strongest=controls.reduce((a,b)=>a.change_pct>b.change_pct?a:b);
  const ranking=Object.keys(bounds).map(key=>({name:key,maxDelta_pct:Math.max(...cases.filter(
    q=>q.design.startsWith(key+'_')).map(q=>Math.abs(q.change_pct)))})).sort((a,b)=>b.maxDelta_pct-a.maxDelta_pct);
  return {cases,history,summary:{cycles:cycleCount,configurations:cases.length/2,commands:[92,12],
    count:cases.length,cornerRuns:controls.length,bounds,nominal:nom,weakest,strongest,ranking,
    worstRise90_s:Math.max(...controls.map(r=>r.rise90_s)),opticalResidual_W:Math.max(...cases.map(r=>r.maxOpticalResidual_W)),
    directionChanges:controls.filter(r=>(r.route===92?1:-1)*r.meanY_nN<=0).length,
    inputs:'hypothetical; no measured material data; repeated thermal cycles without a fatigue law'}};
}

// Phase 104: parallel independent A/B subpanels. Failure isolates the pair but
// leaves dead mass. Replacements occupy lost active area. Excess expands the net.
const panelAssumptions=Object.freeze({initialPairs:32,pair_g:.1,frame_g:6.8,repair_J:30,grow_J:60,
  replacementBudget_J:300,maxExtraPairs:4});
function panels(force_nN,failed,stock,policy) {
  if(!(Number.isFinite(force_nN)&&Number.isInteger(failed)&&failed>=0&&failed<=32&&
     Number.isInteger(stock)&&stock>=0&&['none','repair','expand'].includes(policy)))throw RangeError('panel case');
  const p=panelAssumptions;
  const repaired=policy==='none'?0:Math.min(stock,failed,Math.floor(p.replacementBudget_J/p.repair_J));
  const grown=policy==='expand'?Math.min(stock-repaired,p.maxExtraPairs,
    Math.floor((p.replacementBudget_J-repaired*p.repair_J)/p.grow_J)):0;
  const active=p.initialPairs-failed+repaired+grown;
  const dormant=stock-repaired-grown;
  const totalMass=p.frame_g+(p.initialPairs+stock)*p.pair_g;
  const force=force_nN*active/p.initialPairs;
  return {failed,stock,policy,repaired,grown,active,dormant,dead:failed,
    activeArea_cm2:M.area*1e4*active/p.initialPairs,mass_g:totalMass,
    energy_J:repaired*p.repair_J+grown*p.grow_J,meanY_nN:force,
    accel_um_s2:force/totalMass,accelPctOfOriginal:100*active/p.initialPairs*(M.mass*1000)/totalMass};
}
function repairTrial(nominal){
  const rows=[];
  for(const failed of [0,4,8,16,32])for(const stock of [0,4,8,12,16]){
    for(const policy of ['none','repair','expand'])rows.push(panels(nominal.meanY_nN,failed,stock,policy));
  }
  return {rows,summary:{assumptions:panelAssumptions,cases:rows.length,damaged8:rows.filter(
    r=>r.failed===8&&((r.stock===0&&r.policy==='none')||(r.stock===8&&r.policy==='repair')||
    (r.stock===12&&r.policy==='expand'))),inputs:'pair swaps and extra area from carried stock; deployment energy supplied by a separate assumed store'}};
}

// Phase 105: produce a body equivalent to a Phase 104 frame with 8 spare
// pairs. Assumed pre-sorted feed. Electrical output only in a special rest
// mode, diverting the web power away from its normal heating duty.
const resourceAssumptions=Object.freeze({sparePairs:8,usableYield:.8,conversion:.2,
  support_W:.0005,days:365,webPct:base.web,litFraction:dayFraction});
function budget(feed_g,cost_kJ_g,conversion=resourceAssumptions.conversion,spares=resourceAssumptions.sparePairs){
  if(!(Number.isFinite(feed_g)&&feed_g>=0&&Number.isFinite(cost_kJ_g)&&cost_kJ_g>0&&
     Number.isFinite(conversion)&&conversion>=0&&conversion<=1&&Number.isInteger(spares)&&spares>=0))throw RangeError('budget');
  const a=resourceAssumptions,p=panelAssumptions;
  const output_g=p.frame_g+(p.initialPairs+spares)*p.pair_g;
  const required_g=output_g/a.usableYield;
  const available_g=feed_g*a.usableYield;
  const meanWeb_W=M.area*base.sun*a.webPct/100*dayFraction;
  const supply_W=meanWeb_W*conversion;
  const available_W=Math.max(0,supply_W-a.support_W);
  const available_J=available_W*a.days*86400;
  // Cost per gram of raw input, including all processing losses.
  const required_J=required_g*cost_kJ_g*1000;
  const feedOK=available_g+1e-12>=output_g,energyOK=available_J>=required_J;
  return {feed_g,cost_kJ_g,conversion,spares,output_g,required_g,processWaste_g:required_g-output_g,
    meanWeb_W,supply_W,available_W,available_J,required_J,
    idealEnergyDays:available_W>0?required_J/available_W/86400:null,feedOK,energyOK,necessaryConditions:feedOK&&energyOK};
}
function copyTrial(){
  const rows=[];
  for(const mass of [0,10,13.5,20])for(const cost of [1,5,10,50])for(const efficiency of [.02,.2,.4])
    rows.push(budget(mass,cost,efficiency));
  const reference=budget(13.5,5);
  return {rows,summary:{assumptions:resourceAssumptions,cases:rows.length,
    withinBoth:rows.filter(r=>r.necessaryConditions).length,reference,
    ceiling_kJ_per_g:reference.available_J/(reference.required_g*1000),
    inputs:'external feed and external fabrication hardware assumed; necessary resource conditions only; no replication observed'}};
}
module.exports={base,bounds,dayFraction,cycles,bodyTrial,panels,repairTrial,budget,copyTrial};
