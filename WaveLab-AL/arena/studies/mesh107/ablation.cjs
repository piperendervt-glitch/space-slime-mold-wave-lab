'use strict';
// Separate the effect of thermal capacity from that of pair conductance.
const {localPairs}=require('./local.cjs'),{summary}=require('./study.cjs');
const {pool,csv,save}=require('./pool.cjs');
const {variants:{B,C}}=require('./fit-result.json');
async function main(){
 const tasks=[];
 const variants={base:B,uncoupledB:{...B,pair:0},uncoupledC:{...C,pair:0},capacityOnly:{...B,capMJ:C.capMJ},couplingOnly:{...B,pair:C.pair},adjusted:C};
 for(const cfg of localPairs().filter(t=>t.name==='tolerance1')){
  for(const [name,p] of Object.entries(variants))tasks.push({...cfg,name,mesh:{...cfg.mesh,...p},caseId:name+'_'+cfg.seed+'_'+cfg.id});
 }
 const rows=await pool(tasks);
 csv('ablation',rows);const data={};
 for(const name of Object.keys(variants))data[name]=summary(rows.filter(r=>r.name===name));
 save('ablation',{variants,data});
 console.table(Object.entries(data).map(([key,r])=>[key,r.axis,r.orbit,r.both,r.validBoth]));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
