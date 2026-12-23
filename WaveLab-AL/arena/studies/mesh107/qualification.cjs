'use strict';
// Check C on exactly the B cases. The bench fit never reads orbital outcomes.
const {localCases,localPairs}=require('./local.cjs');
const {std,baselines,summary}=require('./study.cjs'),{pool,csv,save}=require('./pool.cjs');
const {response}=require('./bench.cjs'),{trial}=require('./trial.cjs'),{prepare}=require('./network.cjs');
const {variants:{C,B}}=require('./fit-result.json');
function convert(r){
 const mesh={...r.mesh};
 if(mesh.pair===B.pair)mesh.pair=C.pair;
 if(mesh.capMJ===B.capMJ)mesh.capMJ=C.capMJ;
 if(r.name==='halfConduct')mesh.pair=C.pair/2;
 if(r.name==='doubleConduct')mesh.pair=C.pair*2;
 return {...r,mesh};
}
async function main(){
 const group=localPairs().filter(r=>r.name!=='isolated').map(convert);
 group.push(...group.filter(r=>r.name==='active').map(r=>({...r,name:'isolated',mesh:{...C,pair:0},caseId:r.caseId.replace('active','isolated')})));
 const list=localCases().map(convert);
 for(const shadowY_mm of [.01,.05,.1,.25,.5,1,-.25])list.push({...std,measure:true,mesh:C,shadowY_mm,name:'shadowBias'+shadowY_mm,caseId:'shadowBias'+shadowY_mm});
 const rows=await pool(list);save('qualified',rows);csv('qualified',rows);
 const test=list[0],norm=trial({...test,trace:true}),locked=trial({...list[1],trace:true});
 const profile=norm.profile.map(([lap,axis,orbit,velocity],i)=>({lap,axis,orbit,velocity,lockedAxis:locked.profile[i][1],lockedOrbit:locked.profile[i][2]}));
 csv('orbits-C',profile);save('profile-C',profile);
 const columns=['lap','error_m','speed_mm_s','axis_deg','rate_deg_s','roll_deg','route','foilA_K','foilB_K','alpha_rad','beta_rad','memory','mesh_K','ball_K','lit','qw','qx','qy','qz','centerNorm_mm','Y_mm','Z_mm','Tplus_K','Tminus_K','blade_mm','incidentY_deg'];
 csv('trace-C',norm.trace.map(row=>Object.fromEntries(columns.map((v,i)=>[v,row[i]]))));
 csv('reversal-C',response({mesh:C,sequence:'reverse',sample:2}));
 const stress=await pool(group);csv('stress-C',stress);
 const groups={};
 for(const seed of [...baselines,'all'])for(const name of new Set(stress.map(r=>r.name))){
  const ss=stress.filter(r=>r.name===name&&(r.seed===seed||seed==='all'));groups[name+'_'+seed]=summary(ss);
 }
 const fine=await pool([...list.filter(r=>['nominal','blocked','spin160','slit1','fresnelProxy','shadowBias0.25'].includes(r.name)),...group.filter(r=>r.name==='active')].map(r=>({...r,step:1})));
 csv('fine-C',fine);
 const delta=fine.map(r=>{
  const b=[...rows,...stress].find(t=>t.caseId===r.caseId);
  return {caseId:r.caseId,same:r.aligned===b.aligned&&r.orbit===b.orbit,dA:Math.abs(r.tailAxis-b.tailAxis),dM:Math.abs(r.peakM-b.peakM),dV:Math.abs(r.peakV-b.peakV),dShift:Math.abs(r.shiftMax-b.shiftMax)};
 });
 csv('convergence-C',delta);
 save('report-C',{k:prepare(C),geometry:norm.geometry,selected:norm.q,groups,delta,all:summary([...rows,...stress,...fine])});
 console.log(groups.active_all,groups.tolerance1_all,delta.filter(x=>!x.same));
}
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
