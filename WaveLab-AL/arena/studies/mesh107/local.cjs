'use strict';
const {prepare}=require('./network.cjs'), {response,metrics}=require('./bench.cjs');
const {std,cases,paired,baselines,summary}=require('./study.cjs'),{pool,save,csv}=require('./pool.cjs'),{trial}=require('./trial.cjs');
const candidate={beam:1.375,capMJ:.75,grid:0,pair:.05};
const common={...std,mesh:candidate,measure:true};
const localize=r=>({...r,mesh:{...candidate,...r.mesh}});
function localCases(){
 const list=cases().filter(r=>!['localOnly'].includes(r.name)).map(localize);
 function add(name,mesh={},p={}){list.push({...common,...p,mesh:{...candidate,...mesh},name,caseId:name})}
 add('spin160',{}, {laps:160});
 add('capped',{half:.135});add('gaperror',{h:1.22});add('frontLeak',{link:.20});add('decentered',{alignment:[1,0,0,0]});
 add('halfConduct',{pair:.025});add('doubleConduct',{pair:.1});
 add('slit0.75',{alignment:[.75,-.75,0,0]});
 // Separate angular and orbital impulses; diagonal attitude initialisation.
 add('tiltOnly',{}, {dv:0});add('diagonal',{}, {tilt:[0,Math.SQRT1_2,Math.SQRT1_2]});
 add('bothReversed',{}, {tilt:[0,0,-1],dv:-1,kickSpin:[0,0,-.00015]});
 return list;
}
function localPairs(){
 const one=paired().map(localize);
 for(const r of one.filter(x=>x.name==='tolerance1')){
  const mesh={...r.mesh,alignment:r.mesh.alignment.map(x=>x*.5)};
  one.push({...r,mesh,name:'tolerance05',caseId:'tolerance05_'+r.seed+'_'+r.id});
 }
 return one;
}
async function main(){
 const trials=localCases(), all=await pool(trials);csv('local',all);save('local',all);
 const nominal=trial({...common,trace:true}),blocked=trial({...common,mesh:{...candidate,blocked:true},trace:true});
 const names=['lap','error_m','speed_mm_s','axis_deg','rate_deg_s','roll_deg','route','foilA_K','foilB_K','alpha_rad','beta_rad','memory','mesh_K','ball_K','lit','qw','qx','qy','qz','centerNorm_mm','Y_mm','Z_mm','Tplus_K','Tminus_K','blade_mm','incidentY_deg'];
 csv('trace',nominal.trace.map(row=>Object.fromEntries(names.map((v,i)=>[v,row[i]]))));
 const profile=nominal.profile.map(([lap,axis,orbit,velocity],i)=>({lap,axis,orbit,velocity,lockedAxis:blocked.profile[i][1],lockedOrbit:blocked.profile[i][2]}));
 csv('orbits',profile);save('profile',profile);
 const stat=[-2,-1,-.5,-.25,0,.25,.5,1,2].map(a=>metrics(candidate,a));
 csv('angle',stat);csv('reversal',response({mesh:candidate,sequence:'reverse',sample:2}));
 const selected=all.find(r=>r.name==='nominal');console.log('nominal',selected);
 const data={k:prepare(candidate),geometry:nominal.geometry,stat,selected,groups:{}};
 const batch=localPairs(),stress=await pool(batch);csv('local-stress',stress);
 for(const seed of [...baselines,'all'])for(const name of new Set(stress.map(r=>r.name))){
   const rows=stress.filter(r=>r.name===name&&(r.seed===seed||seed==='all'));data.groups[name+'_'+seed]=summary(rows);
 }
 console.table(Object.entries(data.groups).map(([k,r])=>[k,r.axis,r.orbit,r.validBoth,r.targetBoth,r.minShift,r.maxShift]));
 const test=trials.filter(r=>['nominal','blocked','slit0.5','fresnelProxy','spinKick_24_-2000','spin160'].includes(r.name))
  .concat(batch.filter(x=>x.name==='active'));
 const fine=await pool(test.map(r=>({...r,step:1})));csv('local-fine',fine);
 const delta=fine.map(r=>{
  const b=[...all,...stress].find(t=>t.caseId===r.caseId);
  return {caseId:r.caseId,same:r.aligned===b.aligned&&r.orbit===b.orbit,dA:Math.abs(r.tailAxis-b.tailAxis),dM:Math.abs(r.peakM-b.peakM),dV:Math.abs(r.peakV-b.peakV),dShift:Math.abs(r.shiftMax-b.shiftMax)};
 });
 csv('local-convergence',delta);
 data.delta=delta;data.all=summary([...all,...stress,...fine]);
 save('report',data);console.log(data.all,'convergence',delta.length,delta.filter(x=>!x.same));
}
module.exports={candidate,localCases,localPairs};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
