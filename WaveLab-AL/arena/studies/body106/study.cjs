'use strict';
const {pool,save,csv}=require('./pool.cjs');
const {layouts,starts}=require('./search.cjs');
const chosen=require('./selected.json');
function cases(){
 let list=[];
 for(const opt of layouts)for(const offset of starts){
  const L=opt.L_mm;const common={...opt,...chosen,offset,tilt:[0,0,1],dv:1,at:40};
  const add=(name,cfg={})=>list.push({...common,...cfg,name,caseId:name+'_'+L+'_'+offset});
  add('design');
  add('centred',{L_mm:0,rail:0});add('fixedWeb',{rail:0});
  add('noOrbitPush',{dv:0});add('oppTilt',{tilt:[0,0,-1]});add('pitch',{tilt:[0,1,0]});
  add('roll',{tilt:[1,0,0]});add('fiveDeg',{tilt:[0,0,5]});
  add('oldSettings',{...chosen,heatGain:1,bias:52.63868429,span:44,cover:42});
  add('untrimmed',{trim:false});add('noShade',{model:'noShade'});add('uniform',{uniform:true});
  add('strongContact',{supportK:10});add('sham',{mode:'sham'});add('off',{mode:'off'});add('digital',{mode:'digital'});
  add('noDelta',{mode:'noDelta'});add('bias10mK',{biasK:.01});add('bias100mK',{biasK:.1});
  add('tauShort',{tau:2000});add('tauLong',{tau:3000});
  add('armPlus',{arm_um:1});add('armMinus',{arm_um:-1});
  add('ballError',{err_um:10});add('massLoss',{wear:.0001});
  add('spinKick',{kickSpin:[0,0,.00015]});add('spinKickOff',{kickSpin:[0,0,.00015],rail:0});
  add('lateKick',{at:55.5,kickSpin:[0,0,.00015]});add('bigPulse',{dv:10});
  add('long',{laps:160});add('flip',{dv:-1});
  add('thermalOffRail',{rail:.000000001});
  add('asBuilt',{tilt:[.1,.1,.1],arm_um:1,err_um:1,spin:[0,0,1e-6]});
 }
 // Identical 40-orbit interventions to the previous film, no attitude disturbance.
 for(const offset of starts){
  const ref={L_mm:4,offset,mode:'digital',tilt:[0,0,0],dv:1};
  for(const model of ['ideal','noAbsorbers','noShade','full']){
    list.push({...ref,model,name:'audit_'+model,caseId:'audit_'+model+'_'+offset});
  }
 }
 return list;
}
function validate(seed=9083174,count=16){
 const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/4294967296};
 const u=()=>2*rand()-1;
 const all=[];
 for(let id=0;id<count;id++){
   const angle=rand()*2*Math.PI, direction=rand()*2*Math.PI,at=15+Math.floor(31*rand())+((id*7)%16+.5)/16;
   const cfg={offset:id%2?2000:-2000,at,dv:id%4<2?1:-1,normal:.15*u(),arm_um:u(),err_um:u(),
     tilt:[.1*u(),Math.cos(angle),Math.sin(angle)],spin:[u()*1e-6,u()*1e-6,u()*1e-6],
     kickSpin:[0,.00015*Math.cos(direction),.00015*Math.sin(direction)]};
   for(const opt of layouts){
     for(const name of ['active','fixed','sham'])all.push({...chosen,...opt,...cfg,name:'hold_'+name,
       ...(name==='fixed'?{rail:0}:name==='sham'?{mode:'sham'}:{}),caseId:'hold_'+id+'_'+opt.L_mm+'_'+name});
   }
 }
 return all;
}
async function main(){
 const tasks=[...cases(),...validate()];
 const all=await pool(tasks);csv('flights',all);
 const checked=tasks.filter(q=>['design','fixedWeb','spinKick','sham','asBuilt','hold_active'].includes(q.name));
 const fine=await pool(checked.map(q=>({...q,step:1})));csv('fine',fine);
 const checks=fine.map(row=>{
   const q=all.find(x=>x.caseId===row.caseId);
   return {id:q.caseId,same:q.orbit===row.orbit&&q.aligned===row.aligned,dM:Math.abs(row.peakM-q.peakM),dV:Math.abs(row.peakV-q.peakV),dA:Math.abs(row.tailAxis-q.tailAxis)}
 });
 const result={};
 for(const name of new Set(all.map(x=>x.name))){
   result[name]={};
   for(const L of [4,24]){
     const rows=all.filter(x=>x.name===name&&(x.L_mm===L||name==='centred'&&x.caseId.includes('_'+L+'_')));
     if(!rows.length)continue;
     const worst=k=>Math.max(...rows.map(x=>x[k]));
     result[name][L]={n:rows.length,orb:rows.filter(r=>r.orbit).length,axis:rows.filter(r=>r.aligned).length,
       both:rows.filter(r=>r.both).length,peakM:worst('peakM'),peakV:worst('peakV'),axisDeg:worst('tailAxis'),rate:worst('tailRate')};
   }
 }
 const report={chosen,n:all.length,checks,result,thermErr:Math.max(...all.map(r=>Math.abs(r.thermalResidual))),optErr:Math.max(...all.map(r=>Math.abs(r.opticalResidual)))};
 save('summary',report);
 console.log('n',report.n,'checks',checks.length,'changed',checks.filter(q=>!q.same).length);
 for(const [name,v] of Object.entries(result))console.log(name,...Object.values(v).map(r=>r.both+'/'+r.n+' ('+r.peakV.toFixed(1)+' mm/s, '+r.axisDeg.toFixed(4)+' deg)'));
}
module.exports={cases,validate};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
