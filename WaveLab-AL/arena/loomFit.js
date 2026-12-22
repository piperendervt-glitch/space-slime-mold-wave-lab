/* Online ridge regression for a single tether geometry. Predict a candidate's
   worst ratio on three flights. Only a physical result can replace the best. */
const LoomFit=(()=>{
'use strict';
const M=typeof LoomModel==='undefined'?require('./loomModel.js'):LoomModel;
const S=typeof LoomSearch==='undefined'?require('./loomSearch.js'):LoomSearch;
const copy=v=>JSON.parse(JSON.stringify(v));
const width=15,regularizer=.005;
const dot=(a,b)=>a.reduce((sum,x,k)=>sum+x*b[k],0);

// Features describe an oriented shape, not the rotation that produced it.
// Orbit axes are X (prograde), Y (normal), Z (outward). A large Z component
// can cause elongation, but the solver alone determines the real response.
function features(d,info){
 let X=0,Y=0,Z=0,yy=0,zz=0,peak=0,edge=0,stretch=0,mean=0;
 const n=d.points.length;
 for(const p of d.points){
  const x=(p[0]-info.origin[0])/info.radius;
  const y=(p[1]-info.origin[1])/info.radius;
  const z=(p[2]-info.origin[2])/info.radius;
  X=Math.max(X,Math.abs(x));Y=Math.max(Y,Math.abs(y));Z=Math.max(Z,Math.abs(z));
  yy+=y*y/n;zz+=z*z/n;peak=Math.max(peak,Math.sqrt(y*y+9*z*z)/3);
 }
 for(let k=0;k<d.edges.length;k++){
  const [a,b]=d.edges[k],p=d.points[a],q=d.points[b],len=info.lengths[k];
  const v=(p[1]-q[1])/len,w=(p[2]-q[2])/len;
  edge=Math.max(edge,Math.abs(w));
  const stress=Math.max(0,w*w-v*v/3);
  stretch=Math.max(stretch,stress);mean+=stress/d.edges.length;
 }
 return [1,X,Y,Z,Y*Y,Z*Z,Y*Z,yy,zz,peak,edge,stretch,mean,stretch*stretch,peak*stretch];
}

// Sufficient statistics for X'X and X'y. Stored only once per learned
// version. Cholesky factors are reconstructed, including a small ridge.
function solve(model){
 const L=Array.from({length:width},()=>new Float64Array(width)),beta=[];
 let k=0;
 for(let i=0;i<width;i++){
  let z=model.rhs[i];
  for(let j=0;j<=i;j++){
   let x=model.gram[k++]+(i===j?(i?regularizer:1e-9):0);
   for(let t=0;t<j;t++)x-=L[i][t]*L[j][t];
   if(i!==j){L[i][j]=x/L[j][j];z-=L[i][j]*beta[j]}
   else L[i][i]=Math.sqrt(x);
  }
  beta.push(z/L[i][i]);
 }
 for(let i=width-1;i>=0;i--){
  for(let j=i+1;j<width;j++)beta[i]-=L[j][i]*beta[j];
  beta[i]/=L[i][i];
 }
 if(!beta.every(Number.isFinite))throw Error('予測モデルの係数を計算できません');
 return beta;
}
function update(model,v,y){
 let k=0;
 for(let i=0;i<width;i++){
  model.rhs[i]+=v[i]*y;
  for(let j=0;j<=i;j++)model.gram[k++]+=v[i]*v[j];
 }
 model.samples+=3;
 model.beta=solve(model);
}
function geometry(d){
 const c=M.centre(d.points);
 return d.points.map(p=>M.turn(p.map((v,i)=>v-c[i]),d.angles,true));
}
function match(model,d,stage){
 if(model?.version!==1||model.stage!==stage||model.scale!==d.scale||
    model.stiffness!==M.physical(d).stiffness||JSON.stringify(model.edges)!==JSON.stringify(d.edges)||
    model.local?.length!==d.points.length||
    !geometry(d).every((p,i)=>p.every((v,j)=>Math.abs(v-model.local[i][j])<1e-8)))
  throw Error('同じ形状・接続・実験条件の予測モデルを選んでください。');
}
function begin(d,stage,prior){
 if(prior==null)return {version:1,stage,scale:d.scale,stiffness:M.physical(d).stiffness,
  edges:copy(d.edges),local:geometry(d),samples:0,runs:0,gram:Array(width*(width+1)/2).fill(0),
  rhs:Array(width).fill(0),beta:Array(width).fill(0)};
 match(prior,d,stage);
 if(!Number.isSafeInteger(prior.runs)||prior.runs<1||!Number.isSafeInteger(prior.samples)||
    prior.samples<3||prior.samples%3||prior.gram?.length!==width*(width+1)/2||
    prior.rhs?.length!==width||![...prior.gram,...prior.rhs].every(Number.isFinite)||
    prior.gram[0]!==prior.samples/3)throw Error('予測モデルの学習記録が不正です。');
 const m=copy(prior);m.beta=solve(m);return m;
}
function predict(model,design){
 const d=S.prepare(design,model.stage);
 match(model,d,model.stage);
 return Math.max(0,dot(features(d,M.inspect(d)),model.beta));
}

function create({design,stage='basic',seed=603,trials=60,holdout=16,deform=false,prior}){
 const d=S.prepare(design,stage),info=M.inspect(d),lim=S.limits(stage);
 if(deform)throw Error('データ学習では形状を固定し、初期姿勢を探索します。');
 if(!d.edges.length||!Number.isSafeInteger(seed)||!Number.isSafeInteger(trials)||
    trials<3||trials%3||!Number.isSafeInteger(holdout)||holdout<1||holdout>10000)
  throw Error('紐の接続と試行数（3の倍数）、検証数を確認してください。');
 const model=begin(d,stage,prior),priorSamples=model.samples;
 // Continuation rotates the training stream even if the user keeps the seed.
 // Holdout perturbations depend only on the user seed, as in LoomSearch.
 const trainSeed=(seed^Math.imul(model.runs,0x9e3779b1))>>>0;
 model.runs++;
 const rng=S.random(trainSeed^0xf6173a95),train=S.random(trainSeed^0xa417be53),check=S.random(seed^0x9111f608);
 const launches=[{axis:[1,0,0],angle:0},S.launch(train,lim.angle),S.launch(train,lim.angle)];
 const radius=info.radius*d.scale,total=trials+2*holdout,count=trials/3;
 const trail=[],rows=[],seen=new Set(),before=[],after=[];
 let completed=0,best=null,active=null,trainBefore=null,updates=0,passed=0,guided=0,error=0;
 const key=v=>v.points.map(p=>p.map(x=>Math.round(x*1e7)).join(',')).join('/');
 const wrap=v=>((v%360)+360)%360;
 const rand=n=>Math.floor(n*rng());
 const estimate=f=>Math.max(0,dot(f,model.beta));
 // Start with diverse observations. Thereafter every fifth proposal still
 // explores at random. Others minimize predicted risk on a mixed pool.
 function proposal(i){
  if(!i)return {design:d,v:features(d,info),predicted:null,cases:[]};
  const guided=model.samples>=21&&i%5!==0;
  const pool=guided?40:1;
  let pick;
  for(let j=0;j<pool||(!pick&&j<80);j++){
   let a;
   if(guided&&j<8){
    // Rectilinear lattices are common in the interactive editor.
    a=[rand(4)*90,rand(4)*90,rand(4)*90];
   }else if(guided&&j>=20&&j<pool){
    const span=j<30?25:Math.max(2,Math.round(10*(1-i/count)));
    const axis=rand(3);
    a=best.design.angles.map((v,k)=>k===axis||rng()<.35?wrap(v+rand(2*span+1)-span):v);
   }else a=[rand(360),rand(360),rand(360)];
   const candidate={...d};M.orient(candidate,a);
   const v=features(candidate,info),predicted=guided?estimate(v):null;
   if(pick&&predicted>=pick.predicted)continue;
   if(seen.has(key(candidate)))continue;
   try{M.validate(candidate)}catch{continue}
   pick={design:candidate,v,predicted,cases:[]};
  }
  if(!pick)throw Error('有効な姿勢候補が見つかりません。座標範囲を確認してください。');
  return pick;
 }
 function finish(){
  const stats=S.aggregate(active.cases);
  const mean=stats.cases.reduce((sum,r)=>sum+r.ratio,0)/3;
  if(!trainBefore)trainBefore=stats;
  if(active.predicted!=null){guided++;error+=Math.abs(active.predicted-stats.worst)}
  update(model,active.v,stats.worst);
  const improved=!best||stats.worst<best.stats.worst;
  if(improved||stats.worst===best.stats.worst&&mean<best.mean){
   if(best&&improved)updates++;
   best={design:active.design,stats,mean};
  }
  trail.push({completed,best:best.stats.worst,ratio:stats.worst,improved,predicted:active.predicted});
  active=null;
 }
 function step(){
  if(completed<trials){
   const i=Math.floor(completed/3);
   if(!active){active=proposal(i);seen.add(key(active.design))}
   const test=S.trial(active.design,stage,launches[completed%3],radius);
   const [x,minusY,z]=active.design.angles,[axisX,axisY,axisZ]=test.axis;
   const {angle,ratio,maxError,maxStrain,bead,time}=test;
   rows.push({trial:completed+1,candidate:i+1,x,minusY,z,guided:+(active.predicted!=null),
     predicted:active.predicted,axisX,axisY,axisZ,angle,ratio,passed:+test.passed,
     maxError,maxStrain,bead:bead+1,time});
   active.cases.push(test);passed+=+test.passed;completed++;
   if(active.cases.length===3)finish();
  }else if(completed<total){
   // Neither the model nor the chosen design is altered during this phase.
   if((completed-trials)%2===0)before.push(S.trial(d,stage,S.launch(check,lim.angle),radius));
   else{
    const {axis,angle}=before[before.length-1];
    after.push(S.trial(best.design,stage,{axis,angle},radius));
   }
   completed++;
  }
  return {done:completed===total,completed,total,best:best?.stats.worst??Math.max(...active.cases.map(v=>v.ratio)),
    phase:completed<trials?'train':'holdout'};
 }
 function result(){
  if(completed!==total)throw Error('試験と検証が終わるまでお待ちください。');
  return {stage,seed,trials,holdout,radius,deform:false,total,limits:lim,updates,trail,extra:[],
    beforeDesign:copy(d),design:copy(best.design),before:S.aggregate(before),after:S.aggregate(after),
    trainBefore,trainAfter:best.stats,fit:{samples:trials,priorSamples,passed,candidates:count,
     guided,mae:guided?error/guided:null,model,trainSeed}};
 }
 return {step,result,total,rows:()=>rows.map(v=>({...v}))};
}
return {create,predict};
})();
if(typeof module!=='undefined')module.exports=LoomFit;
