/* Recompute from shapes. No CSV is read by the simulator. */
'use strict';
const fs=require('node:fs');
const path=require('node:path');
const A=require('./model.js');
const Plate=require('../clay/plate.js');
const seeds=Array.from({length:32},(_,i)=>i+1);
const steps=40;
const columns=[
 'mission','angle_deg','beam_W','target_x_mm','target_y_mm','target_z_mm','radius_mm','duration_s',
 'source','kind','seed','train_mission','proposals','accepted','mass_g',
 'hit_W','transmit_W','reflected_W','absorbed_W','scatter_W','Fx_nN','Fy_nN','Fz_nN',
 'gate_time_s','evaluated_x_mm','evaluated_y_mm','evaluated_z_mm','miss_mm','reached','passed'
];
const lines=[columns.join(',')],reports={};
function log(run,source,seed='',training=null,kind=0){
 const {mission:m,load:r,cross,error,reached,passed,time}=run;
 const row=[m.id,m.angle,m.watts,...m.target,m.radius,m.duration,source,seed===''?'':kind,seed,
  training?.before.mission.id??'',training?steps:0,training?.nAccepted??0,A.MASS_G,
  r.hit,r.out,r.reflect,r.abs,r.scatter,...r.force,reached?time:'',...cross,error,+reached,+passed];
 lines.push(row.map(x=>typeof x==='number'?+x.toFixed(9):x).join(','));
 const group=reports[m.id+' '+source+(source.startsWith('batch')?' '+kind:'')]??={n:0,pass:0,miss:[]};
 group.n++;group.pass+=+passed;group.miss.push(error);
}
for(const m of A.missions){
 const flat=Plate.seed('flat').h;
 log(A.solve(flat,m),'flat');
 log(A.solve(flat,{...m,watts:0}),'off');
}
for(const number of seeds){
 const h=A.seed(number);
 const runs=A.missions.map(m=>A.train(h,m,number,steps));
 for(const fit of runs){
  log(fit.before,'initial',number);
  log(fit.after,'optimized',number,fit);
 }
 // Generalisation probe. Reuse the learned structure, without further updates.
 for(const m of A.missions.slice(1))
  log(A.solve(runs[0].h,m),'transfer',number,runs[0]);
 // Game-compatible control, without sharing. Ten batches of four proposals.
 for(const m of A.missions)for(const kind of [0,1,2]){
  let current=A.seed(number,kind);
  const before=A.solve(current,m);
  let nAccepted=0,after=before;
  if(kind)log(before,'batch_initial',number,null,kind);
  for(let g=0;g<10;g++){
   const fit=A.train(current,m,number+10007*g,4,4*g);
   nAccepted+=fit.nAccepted;
   after=fit.after;current=fit.h;
  }
  log(after,'batch_optimized',number,{nAccepted,before},kind);
 }
}
const csv=lines.join('\n')+'\n';
const file=path.join(__dirname,'experiments.csv');
if(process.argv.includes('--check')){
 if(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==csv)
  throw Error('実験記録が一致しません。バージョンと条件を確認してください。');
}else fs.writeFileSync(file,csv);
for(const [key,{n,pass,miss}] of Object.entries(reports)){
 const sorted=miss.sort((a,b)=>a-b);
 const median=(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2;
 console.log(key,pass+'/'+n,'median miss',median.toFixed(3),'mm');
}
