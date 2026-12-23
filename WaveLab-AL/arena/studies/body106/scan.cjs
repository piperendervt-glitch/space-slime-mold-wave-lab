'use strict';
const {pool,csv,save}=require('./pool.cjs');
async function main(){
 const options=[];
 for(const L_mm of [0,2,4,6,8,10,20,22,24,26,28]){
  for(const rail of [0,.006,.012,.02,.035,.055,.08,.12]){
   for(const railTau of rail?[350,1100]:[350]){
    options.push({L_mm,rail,railTau,tilt:[0,0,1],step:3});
   }
  }
 }
 const x=await pool(options);csv('scan',x);
 function best(rows){
  return rows.sort((a,b)=>Math.max(a.tailAxis,a.tailRate*1000)-Math.max(b.tailAxis,b.tailRate*1000))[0]
 }
 for(const L of new Set(options.map(v=>v.L_mm))){
   const r=best(x.filter(r=>r.L_mm===L));
   console.log(L,r.rail,r.railTau,r.tailAxis,r.tailRate,'deg',r.maxAxis,'orbit',r.peakM,r.peakV);
 }
 save('scan',x);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
