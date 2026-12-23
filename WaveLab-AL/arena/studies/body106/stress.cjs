'use strict';
const {pool,csv,save}=require('./pool.cjs');
const {validate}=require('./study.cjs');
function conditions(){
 const tasks=[];
 let seed=516246;
 function draw(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2147483648-1}
 const contexts=validate(3506118,32).filter(t=>t.name==='hold_active');
 for(let j=0;j<contexts.length;j+=2){
   const u=draw(),v=draw();
   for(const o of contexts.slice(j,j+2)){
     for(const [name,f] of [['baseline',0],['spread5',.05],['spread15',.15],['locked',0],['silent',0]]){
       tasks.push({...o,name,caseId:o.caseId+'_'+name,measure:true,rail:o.rail*(1+f*u),railTau:o.railTau*(1+f*v),
          centerLock:name==='locked',mode:name==='silent'?'sham':'thermal'});
     }
   }
 }
 return tasks;
}
async function main(){
 const tasks=conditions(),out=await pool(tasks);csv('stress',out);
 const report={};
 for(const length of [4,24]){
   const g=report[length]={};
   const choice=name=>out.filter(x=>x.L_mm===length&&x.name===name);
   const ref=choice('baseline');
   for(const name of new Set(tasks.map(x=>x.name))){
     const rows=choice(name),count=k=>rows.filter(r=>r[k]).length,peak=k=>Math.max(...rows.map(r=>r[k]));
     g[name]={n:rows.length,both:count('both'),axis:count('aligned'),orbit:count('orbit'),changed:rows.filter((r,i)=>r.both!==ref[i].both).length,
       shift:peak('shiftMax'),after:peak('shiftAfter'),axisDeg:peak('tailAxis'),m:peak('peakM'),v:peak('peakV')};
     console.log(length,name,...Object.values(g[name]).map(v=>+v.toFixed(5)));
   }
 }
 save('stress',report);
}
module.exports={conditions};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
