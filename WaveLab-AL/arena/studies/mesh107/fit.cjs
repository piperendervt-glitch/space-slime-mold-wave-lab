'use strict';
// Offline parameter fit for a passive pair. Targets are engineering choices,
// not measured data. Heated pixels are the two states of each recurrent pair.
const {candidate:B}=require('./local.cjs'),{response,metrics}=require('./bench.cjs');
const {std,conditions,summary}=require('./study.cjs'),{pool,csv,save}=require('./pool.cjs');
const gain=.25,tau=840;
function test(mesh,angle=1,sequence='reverse'){
 const sim=response({mesh,angle,sequence,sample:30});
 let sse=0,peak=0;
 const prev=gain*angle*(1-Math.exp(-5400/tau));
 for(const row of sim){
  const goal=row.deg*gain,after=row.s>=5400;
  const ref=goal+((after?prev:0)-goal)*Math.exp(-(row.s%5400+(row.s===10800?5400:0))/tau);
  const err=row.center_mm-ref;sse+=err*err;peak=Math.max(peak,Math.abs(err));
 }
 return {rmse_um:1000*Math.sqrt(sse/sim.length),peak_um:peak*1000};
}
function fit(){
 const rows=[];
 for(let j=0;j<=16;j++)for(let n=10;n<=22;n++){
  const pair=j/100,capMJ=n/20;
  rows.push({pair,capMJ,...test({...B,pair,capMJ})});
 }
 rows.sort((a,b)=>a.rmse_um-b.rmse_um);
 const {pair,capMJ}=rows[0];return {mesh:{...B,pair,capMJ},rows};
}
async function main(){
 const {rows,mesh:C}=fit();csv('fit',rows);
 const variants={B,uncoupled:{...B,pair:0},C},inputs=[['reverse',1],['release',-.5],['reverse',.7],['hold',1.1]];
 const predictions=Object.entries(variants).flatMap(([name,m])=>inputs.map(([sequence,angle])=>({name,sequence,angle,...test(m,angle,sequence)})));
 const stat=Object.entries(variants).map(([name,m])=>({name,...metrics(m)}));
 const seed=1078301;
 let z=seed+107;
 const u=()=>2*((z=(Math.imul(1664525,z)+1013904223)>>>0)/4294967296)-1;
 const tests=[];
 for(const [id,r] of conditions(seed).entries()){
  const alignment=Array.from({length:4},u),gainErr=Array.from({length:4},()=>.05*u());
  for(const [name,m] of Object.entries(variants)){
    for(const perturbed of [false,true]){
     tests.push({...r,name,mesh:perturbed?{...m,alignment,gainErr}:m,seed,id,perturbed,measure:true,caseId:[id,name,+perturbed].join('_')});
    }
  }
 }
 const fitResult={target:{tau,gain},variants,stat,predictions,seed};
 csv('prediction',predictions);console.log(C,stat,predictions);
 const results=await pool(tests,3);csv('validation',results);
 const groups={};
 for(const name of Object.keys(variants))for(const perturbed of [false,true]){
  groups[name+(perturbed?'_1um':'')]=summary(results.filter(r=>r.name===name&&r.perturbed===perturbed));
 }
 const detail=await pool(Object.entries(variants).map(([name,mesh])=>({...std,measure:true,name,mesh})),3);
 save('fit-result',{...fitResult,groups,detail});console.table(Object.entries(groups).map(([name,r])=>[name,r.axis,r.orbit,r.both,r.targetBoth]));
}
module.exports={test,fit};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
