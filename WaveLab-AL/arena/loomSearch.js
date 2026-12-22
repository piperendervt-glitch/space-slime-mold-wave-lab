/* Offline search for the editor. One step == one complete, synchronous
   LoomPhysics.run. This module needs no DOM or worker globals. */
const LoomSearch=(()=>{
'use strict';
const M=typeof LoomModel==='undefined'?require('./loomModel.js'):LoomModel;
const L=typeof LoomPhysics==='undefined'?require('./loomPhysics.js'):LoomPhysics;
const settings={
 basic:{position:.15,strain:.10,angle:.5},
 earth:{position:.10,strain:.05,angle:2},
 sun:{position:.05,strain:.01,angle:2}
};
function limits(stage){
 if(!Object.hasOwn(settings,stage))throw Error('実験段階を確認してください。');
 return {...settings[stage]};
}
function random(seed){
 let s=seed>>>0;
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
}
const copy=d=>({...d,points:d.points.map(p=>p.slice()),edges:d.edges.map(e=>e.slice()),angles:d.angles.slice()});
const dist=(a,b)=>Math.sqrt((a[0]-b[0])**2+(a[1]-b[1])**2+(a[2]-b[2])**2);
const stay={axis:[1,0,0],angle:0};
function launch(rnd,angle){
 const z=2*rnd()-1,t=rnd()*2*Math.PI,r=Math.sqrt(Math.max(0,1-z*z));
 return {axis:[r*Math.cos(t),r*Math.sin(t),z],angle:rnd()*angle};
}
// Rigid launch error about the centre. Targets are not rotated with it.
function perturb(points,{axis,angle}){
 const [a,b,c]=axis,t=angle*Math.PI/180,s=Math.sin(t),c0=Math.cos(t);
 const origin=M.centre(points);
 return points.map(p=>{
  const x=p[0]-origin[0],y=p[1]-origin[1],z=p[2]-origin[2];
  const k=(a*x+b*y+c*z)*(1-c0);
  return [x*c0+(b*z-c*y)*s+a*k+origin[0],
          y*c0+(c*x-a*z)*s+b*k+origin[1],
          z*c0+(a*y-b*x)*s+c*k+origin[2]];
 });
}
function score(run,points,stage,initialRadius=Infinity){
 const lim=limits(stage),c=M.centre(points);
 // An enlarged design must not buy a larger tolerance.
 const radius=Math.min(initialRadius,Math.max(...points.map(p=>dist(p,c))));
 if(!(radius>0)||points.length!==run.frames[0].points.length)throw Error('目標位置を確認してください。');
 const limit=lim.position*radius;
 let maxError=0,bead=0,time=0;
 for(const sample of run.frames)for(let i=0;i<points.length;i++){
  const error=dist(points[i],sample.points[i]);
  if(error>maxError){maxError=error;bead=i;time=sample.time}
 }
 const {maxStrain}=run,positionRatio=maxError/radius;
 const ratio=Math.max(maxError/limit,maxStrain/lim.strain);
 const valid=run.minAltitude>0&&run.extentRatio<=.01&&run.energyDrift<=1e-4&&!run.fastSpring;
 return {ratio,passed:valid&&ratio<=1,maxError,positionRatio,maxStrain,radius,limit,valid,bead,time};
}
function prepare(design,stage){
 M.validate(design);limits(stage);
 if(design.points.length<2)throw Error('探索には 2 体以上の個体が必要です。');
 const d=copy(design);
 d.world=stage==='sun'?'sun':'earth';
 if(stage==='sun')d.stiffness=1e-10;
 return d;
}
function trial(design,stage,launchCase,referenceRadius){
 const init=M.physical(design),planned=init.points;
 if(launchCase.angle)init.points=perturb(planned,launchCase);
 const test=score(L.run(init),planned,stage,referenceRadius);
 if(!test.valid)throw Error('近似範囲または数値精度を超えました。設計の大きさや接続を確認してください。');
 return {axis:launchCase.axis.slice(),angle:launchCase.angle,...test};
}
function aggregate(cases){
 const worstCase=cases.reduce((a,b)=>a.ratio>=b.ratio?a:b);
 return {passed:cases.filter(x=>x.passed).length,total:cases.length,
   worst:worstCase.ratio,worstCase,maxError:Math.max(...cases.map(x=>x.maxError)),
   maxStrain:Math.max(...cases.map(x=>x.maxStrain)),cases};
}
// A bounded nudge in the current frame. Restore the centroid and wire budget.
// Compare every pair with the input, not just with the immediate parent.
function morph(d,initial,info,rnd){
 if(!info.total)return false;
 const trial=d.points.map(p=>p.slice()),i=Math.floor(rnd()*trial.length);
 let nearest=Infinity;
 for(let j=0;j<trial.length;j++)if(j!==i)nearest=Math.min(nearest,dist(trial[i],trial[j]));
 const step=Math.min(info.radius*.025,nearest*.04)*(.2+.8*rnd()),axis=launch(rnd,0).axis;
 trial[i]=trial[i].map((x,k)=>x+axis[k]*step);
 const centre=M.centre(trial);
 const total=d.edges.reduce((s,[a,b])=>s+dist(trial[a],trial[b]),0);
 const scale=info.total/total*(1+1e-12);
 let r=0;
 for(let a=0;a<trial.length;a++){
  const p=trial[a].map((v,k)=>info.origin[k]+(v-centre[k])*scale);
  trial[a]=p;r=Math.max(r,dist(p,info.origin));
  if(r>info.radius*1.03)return false;
  for(let b=0;b<a;b++){
   const ratio=dist(p,trial[b])/dist(initial.points[a],initial.points[b]);
   if(ratio<.95||ratio>1.05)return false;
  }
 }
 if(r<.97*info.radius)return false;
 d.points=trial;d.name='custom';return true;
}
function create({design,stage='basic',seed=603,trials=60,holdout=16,deform=false}){
 const initial=prepare(design,stage),info=M.inspect(initial),lim=limits(stage);
 if(!Number.isSafeInteger(seed)||!Number.isSafeInteger(trials)||trials<1||
    !Number.isSafeInteger(holdout)||holdout<1||holdout>10000)
  throw Error('シード・試行数・検証数を確認してください。');
 const radius=info.radius*initial.scale;
 const rnd=random(seed^0x6a12c448),trainRnd=random(seed^0xa417be53),checkRnd=random(seed^0x9111f608);
 const train=[stay,launch(trainRnd,lim.angle),launch(trainRnd,lim.angle)].slice(0,trials);
 const checks=Array.from({length:holdout},()=>launch(checkRnd,lim.angle));
 const groups=Math.floor(trials/train.length),searchRuns=groups*train.length,total=trials+2*holdout;
 const elite=[],trail=[],originalCases=[],winnerCases=[],extra=[],axes=Object.keys(M.poses);
 let completed=0,active=null,originalTraining=null,best=Infinity,updates=0;
 const seen=new Set();
 // Preserve the user's topology and physical scale. Keep up to five parents
 // by the worst normalised score, then mean score as a tie breaker.
 function proposal(index){
  if(index===0)return copy(initial);
  for(let k=0;k<32;k++){
   let d;
   if(axes.length){
    d=copy(initial);M.align(d,axes.shift());
   }else{
    const parent=elite[rnd()<.65?0:Math.floor(rnd()*elite.length)].design;
    d=copy(parent);
    const global=rnd()<.18;
    const edited=deform&&rnd()<.7&&morph(d,initial,info,rnd);
    if(!edited||global||rnd()<.55){
     const span=Math.max(2,Math.round((rnd()<.25?60:22)*(1-index/groups)));
     const dim=Math.floor(rnd()*3);
     const next=d.angles.map((v,i)=>global?Math.floor(rnd()*360):
        i===dim||rnd()<.24?(v+360+Math.round((2*rnd()-1)*span))%360:v);
     M.orient(d,next);
    }
   }
   // Repeated candidates can arise from exact line/plane symmetries.
   const key=d.points.map(p=>p.map(v=>Math.round(v*1e7)).join(',')).join('/');
   if(!seen.has(key)){
    try{M.validate(d)}catch{continue}
    seen.add(key);return d;
   }
  }
  throw Error('異なる候補を作れません。設計の縮尺を確認してください。');
 }
 seen.add(initial.points.map(p=>p.map(v=>Math.round(v*1e7)).join(',')).join('/'));
 function finish(){
  const stats=aggregate(active.cases);
  const record={design:active.design,stats,mean:stats.cases.reduce((s,c)=>s+c.ratio,0)/stats.total};
  if(!elite.length)originalTraining=stats;
  elite.push(record);
  elite.sort((a,b)=>a.stats.worst-b.stats.worst||a.mean-b.mean);
  if(elite.length>5)elite.pop();
  const improved=best>elite[0].stats.worst;
  if(improved&&completed>train.length)updates++;
  best=elite[0].stats.worst;
  trail.push({completed,best,ratio:stats.worst,improved});
  active=null;
 }
 function step(){
  if(completed<searchRuns){
   if(!active)active={design:proposal(Math.floor(completed/train.length)),cases:[]};
   active.cases.push(trial(active.design,stage,train[completed%train.length],radius));
   completed++;
   if(active.cases.length===train.length)finish();
  }else if(completed<trials){
   // Exact budgeting for nonmultiples of three. An extra stress check on
   // the winner is never ranked against a different number of launches.
   extra.push(trial(elite[0].design,stage,launch(trainRnd,lim.angle),radius));
   completed++;
  }else if(completed<total){
   const q=completed-trials,after=q%2===1;
   const c=trial(after?elite[0].design:initial,stage,checks[q>>1],radius);
   (after?winnerCases:originalCases).push(c);completed++;
  }
  return {done:completed===total,completed,total,best:Number.isFinite(best)?best:
    Math.max(...active.cases.map(x=>x.ratio)),phase:completed<trials?'train':'holdout'};
 }
 function result(){
  if(completed!==total)throw Error('探索と再試験の終了後に結果を取得してください。');
  return {stage,seed,trials,holdout,radius,deform:!!deform,total,limits:lim,updates,trail,extra,
   beforeDesign:copy(initial),design:copy(elite[0].design),
   before:aggregate(originalCases),after:aggregate(winnerCases),
   trainBefore:originalTraining,trainAfter:elite[0].stats};
 }
 return {step,result,total};
}
return {limits,score,perturb,create,prepare,trial,aggregate,random,launch};
})();
if(typeof module!=='undefined')module.exports=LoomSearch;
