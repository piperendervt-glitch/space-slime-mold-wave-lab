'use strict';
const {conditions}=require('./stress.cjs');
const {pool,csv,save}=require('./pool.cjs');
async function main(){
 const cases=conditions().filter(q=>q.L_mm===24&&['baseline','locked','silent'].includes(q.name));
 const out=await pool(cases.flatMap(q=>[2,1].map(step=>({...q,step}))));
 csv('stressFine',out);
 const rows=[];
 for(let i=0;i<out.length;i+=2){
  const a=out[i],b=out[i+1],same=a.orbit===b.orbit&&a.aligned===b.aligned;
  rows.push({id:a.caseId,same,...Object.fromEntries(['peakM','peakV','tailAxis','tailRate','shiftMax','shiftAfter'].map(k=>[k,Math.abs(a[k]-b[k])]))});
 }
 const result={n:rows.length,changed:rows.filter(r=>!r.same).map(r=>r.id),maxDiff:Object.fromEntries(Object.keys(rows[0]).slice(2).map(k=>[k,Math.max(...rows.map(r=>r[k]))]))};
 save('refine',result);console.log(result);
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
