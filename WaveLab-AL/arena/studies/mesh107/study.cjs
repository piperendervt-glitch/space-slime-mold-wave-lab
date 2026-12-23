'use strict';
// The dimensions in network.cjs are frozen for all nominal and paired trials.
// Same 24-mm body, same central sail, same orbital-error channel as Phase 106.
const old=require('../body106/study.cjs'),{pool,save,csv}=require('./pool.cjs');
const {trial}=require('./trial.cjs'),{prepare}=require('./network.cjs');
const strip=({rail,railTau,caseId,name,...z})=>z;
const std=strip(old.cases().find(x=>x.caseId==='spinKick_24_2000'));
const conditions=seed=>old.validate(seed,32).filter(x=>x.name==='hold_active'&&x.L_mm===24).map(strip);
const baselines=[3506118,1071223];
function cases(){
 const list=[];
 const add=(name,mesh={},p={})=>list.push({...std,...p,mesh,name,measure:true,caseId:name});
 add('nominal');add('blocked',{blocked:true});add('flat',{flat:true});add('reversed',{sign:-1});
 add('noCoupling',{pair:0,grid:0});add('localOnly',{grid:0});add('noOrbitMemory',{}, {mode:'sham'});
 add('offCentreHeating',{crossHeat:.01});add('foilLeak5pct',{crossHeat:.05});add('thinFast',{capMJ:.005},{step:1});
 add('highConduction',{link:1});add('doubleRadiation',{ea:.18});
 add('fresnelProxy',{contrast:1.00225011,trans:.99862599});
 for(const v of [.1,.25,.5,1,2,5])add('slit'+v,{alignment:[v,-v,0,0]});
 for(const v of [.01,.05,.10])add('bend'+v,{gainErr:[v,-v,0,0]});
 for(const v of [.01,.1,.5,1,2])add('shadow'+v,{extraArea:v});
 for(const cfg of old.cases().filter(x=>x.L_mm===24&&['design','oppTilt','pitch','fiveDeg','roll','long','lateKick','massLoss','ballError','asBuilt','spinKick','flip'].includes(x.name))){
  if(cfg.name==='spinKick'&&cfg.offset>0)continue;
  add(cfg.caseId,{},{kickSpin:null,...strip(cfg)});
 }
 return list;
}
function paired(){
 const out=[];
 for(const seed of baselines){
   const rand=(()=>{let z=seed+107;return ()=>2*((z=(Math.imul(1664525,z)+1013904223)>>>0)/4294967296)-1})();
   conditions(seed).forEach((cfg,id)=>{
    const u=Array.from({length:4},rand),v=Array.from({length:4},rand);
    const variants={active:{},blocked:{blocked:true},isolated:{grid:0,pair:0},
     tolerance1:{alignment:u,gainErr:v.map(x=>x*.05)},tolerance025:{alignment:u.map(x=>x*.25),gainErr:v.map(x=>x*.05)}};
    for(const [name,mesh] of Object.entries(variants))out.push({...cfg,mesh,name,seed,id,measure:true,caseId:[name,seed,id].join('_')});
   });
 }
 return out;
}
function grid(){
 const list=[];
 for(const capMJ of [.25,.5,.75,1,1.25,1.5,2])for(const beam of [1,1.125,1.25,1.375,1.5,1.625,1.75,1.875,2]){
   list.push({...std,step:2,mesh:{beam,capMJ},beam,capMJ,measure:true,caseId:[beam,capMJ].join('_')});
 }
 return list;
}
function summary(rows){
 const count=f=>rows.filter(f).length, mx=k=>Math.max(...rows.map(r=>Math.abs(r[k])));
 return {n:rows.length,axis:count(r=>r.aligned),orbit:count(r=>r.orbit),both:count(r=>r.both),valid:count(r=>r.inField),
  validBoth:count(r=>r.inField&&r.both),target:count(r=>r.shiftMax>=.1&&r.shiftMax<=.3),
  targetBoth:count(r=>r.shiftMax>=.1&&r.shiftMax<=.3&&r.both&&r.inField),
  minShift:Math.min(...rows.map(r=>r.shiftMax)),maxShift:mx('shiftMax'),peakM:mx('peakM'),peakV:mx('peakV'),axisMax:mx('tailAxis'),
  thermalJ:mx('thermalResidual'),opticalJ:mx('opticalResidual')};
}
async function main(){
 const trials=cases(),bench=await pool(trials);csv('flights',bench);save('flights',bench);
 console.table(bench.slice(0,27).map(r=>[r.name,+r.tailAxis.toFixed(5),+r.peakV.toFixed(2),+r.shiftMax.toFixed(4),r.both,r.inField]));
 const scan=await pool(grid());csv('scan',scan);save('scan',scan);console.log('scan',summary(scan));
 const stress=await pool(paired());csv('stress',stress);
 const groups={};
 for(const seed of baselines)for(const name of new Set(stress.map(r=>r.name))){
   const rows=stress.filter(r=>r.name===name&&r.seed===seed);groups[name+'_'+seed]=summary(rows);
 }
 console.table(Object.entries(groups).map(([k,r])=>[k,r.axis,r.orbit,r.validBoth,r.targetBoth]));
 const check=trials.filter(r=>['nominal','blocked','fresnelProxy','lateKick_24_2000','spinKick_24_-2000','slit1'].includes(r.name))
  .concat(paired().filter(x=>x.seed===1071223&&x.name==='active'));
 const fine=await pool(check.map(r=>({...r,step:1})));csv('fine',fine);
 const delta=fine.map((r,i)=>{
  const b=[...bench,...stress].find(t=>t.caseId===r.caseId);
  return {caseId:r.caseId,same:r.aligned===b.aligned&&r.orbit===b.orbit,dA:Math.abs(r.tailAxis-b.tailAxis),dM:Math.abs(r.peakM-b.peakM),dV:Math.abs(r.peakV-b.peakV),dShift:Math.abs(r.shiftMax-b.shiftMax)};
 });
 csv('convergence',delta);
 const result={std,k:prepare(),groups,scan:summary(scan),all:summary([...bench,...scan,...stress,...fine]),delta};
 save('summary',result);console.log(result.all,'convergence',delta.length,delta.filter(x=>!x.same));
}
module.exports={std,baselines,cases,paired,grid,conditions,summary};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
