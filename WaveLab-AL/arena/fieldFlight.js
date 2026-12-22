/* Single-body, constrained attitude, free translation. SI optical loads in nN;
   the state below is mm, mm/s and seconds. No orbital guidance is used. */
const FieldFlight=(()=>{
 'use strict';
 const bank=typeof FieldBank==='undefined'?require('./fieldBank.json'):FieldBank;
 const steps=120,dt=15,limit=5,goal=50,impulse=.02,accel=1e-4; // 10 g
 const labels={fixed:'平坦固定',best:'最良固定',sense:'場のみ',aid:'場＋測位',oracle:'既知の力＋測位'};
 const scenarios={vary:'角度と強さが変化',shock:'途中で横から衝撃',delay:'読取が15秒遅れる',outer:'学習範囲の外'};
 const total=s=>s.reduce((a,x)=>a+x,0);
 const feature=s=>{const sum=total(s);return s.map(x=>x/sum)};
 const sq=(a,b)=>a.reduce((r,x,i)=>r+(x-b[i])**2,0);
 const closest=costs=>costs.reduce((i,c,j)=>c<costs[i]?j:i,0);
 const design=id=>{const v=bank.designs.find(d=>d.id===id);if(!v)throw Error('未知の形態');return v};
 const shape=(id,action)=>design(id).h.slice(0,256).concat(bank.actions[action].h);
 function random(seed){
  let x=seed>>>0;
  return ()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296};
 }
 // Radial basis functions of normalized detector readings. Width is local
 // inter-sample spacing, learned with no access to flight angles.
 function basis(centers,s){
  const p=feature(s),ll=centers.map(c=>-.5*sq(p,c.p)/c.width2);
  const m=Math.max(...ll),w=ll.map(x=>Math.exp(x-m)),sum=total(w);
  return w.map(x=>x/sum);
 }
 // Ridge solution via Cholesky, multiple outputs: angle (for inspection),
 // signal sum, and lateral force for every available second-layer state.
 function fit(x,y){
  const n=x[0].length,r=y[0].length;
  const L=x[0].map(()=>Array(n).fill(0)),w=x[0].map(()=>Array(r).fill(0));
  for(let i=0;i<n;i++){
   for(let j=0;j<=i;j++){
    let z=i===j?.002:0;
    for(const row of x)z+=row[i]*row[j];
    for(let k=0;k<j;k++)z-=L[i][k]*L[j][k];
    L[i][j]=i===j?Math.sqrt(z):z/L[j][j];
   }
   for(let j=0;j<r;j++){
    let z=0;
    for(let k=0;k<x.length;k++)z+=x[k][i]*y[k][j];
    for(let k=0;k<i;k++)z-=L[i][k]*w[k][j];
    w[i][j]=z/L[i][i];
   }
  }
  for(let i=n-1;i>=0;i--)for(let j=0;j<r;j++){
   for(let k=i+1;k<n;k++)w[i][j]-=L[k][i]*w[k][j];
   w[i][j]/=L[i][i];
  }
  return w;
 }
 function train(id){
  const rows=design(id).samples.filter(r=>bank.train.includes(r.angle));
  const centers=rows.map(s=>({p:feature(s.s)}));
  for(const a of centers)a.width2=.52*Math.min(...centers.filter(b=>a!==b).map(b=>sq(a.p,b.p)));
  const weights=fit(rows.map(r=>basis(centers,r.s)),rows.map(r=>[r.angle,total(r.s),...r.force.map(f=>f[0])]));
  const best=closest(bank.actions.map((_,a)=>total(rows.map(r=>r.force[a][0]**2))));
  return {id,centers,weights,best};
 }
 function read(model,s){
  if(total(s)<1e-9)return {angle:null,fx:bank.actions.map(()=>0)};
  const phi=basis(model.centers,s);
  const [angle,strength,...fx]=model.weights[0].map((_,j)=>total(phi.map((x,i)=>x*model.weights[i][j])));
  return {angle,fx:fx.map(x=>x*total(s)/Math.max(.01,strength))};
 }
 function stimulus(scenario,seed){
  const rng=random(seed),pick=a=>a[Math.floor(a.length*rng())];
  const pool=scenario==='outer'?bank.outer:bank.test;
  return Array.from({length:12},()=>({angle:pick(pool),watts:pick([1.2,1.6,2.4,2.8])}));
 }
 function propagate(p,v,f){
  for(let i=0;i<3;i++){
   const dv=f[i]*accel*dt;
   p[i]+=(v[i]+dv*.5)*dt;v[i]+=dv;
  }
 }
 function fly({id,scenario='vary',policy='sense',model=policy==='fixed'?null:train(id),seed=603,kick=1,noise=.01,record=true}){
  if(!Object.hasOwn(labels,policy)||!Object.hasOwn(scenarios,scenario)||(policy!=='fixed'&&model?.id!==id)||![1,-1].includes(kick)
    ||!Number.isSafeInteger(seed)||!Number.isFinite(noise)||noise<0||noise>1)throw Error('試験条件を確認してください');
  const schedule=stimulus(scenario,seed),source=design(id);
  const parts=schedule.map(s=>source.samples.find(r=>r.angle===s.angle));
  const p=[0,0,0],v=[0,0,0],memory=[0,0,0],speed=[0,0,0],rows=[];
  const rng=random(seed^0x510a4d27);
  let max=0,sse=0,mae=0,switches=0,action=0,prior=null,absorbed=0,firstExit=null;
  for(let k=0;k<steps;k++){
   if(k===steps/2&&scenario==='shock')v[0]+=kick*impulse;
   const j=Math.floor(k/10),sample=parts[j],{angle,watts}=schedule[j],g=watts/2;
   const sensors=sample.s.map(x=>x*g*(1+noise*(rng()*2-1)));
   const infer=policy==='sense'||policy==='aid';
   const blank={angle:null,fx:bank.actions.map(()=>0)};
   const raw=infer?read(model,sensors):blank;
   const seen=scenario==='delay'?(prior||blank):raw;
   prior=raw;
   if(infer)mae+=Math.abs(raw.angle-angle);
   const measured=policy==='aid'||policy==='oracle';
   // Only the privileged reference has access to the true candidate forces.
   const fx=policy==='oracle'?sample.force.map(f=>f[0]*g):seen.fx;
   const x=measured?p[0]:memory[0],vx=measured?v[0]:speed[0],tau=90;
   const request=-(2*vx/tau+x/(tau*tau))/accel;
   const next=policy==='fixed'?0:policy==='best'?model.best:
    closest(fx.map(z=>Math.abs(z-request)));
   if(k&&next!==action)switches++;
   action=next;
   const f=sample.force[action].map(t=>t*g);
   const row=record?{k,t:k*dt,p:p.slice(),v:v.slice(),angle,watts,sensors,action,f,estimate:seen.angle,
    request,predicted:fx[action],xHat:x,hit:sample.hit*g,abs:sample.abs*g}:null;
   if(record)rows.push(row);
   absorbed+=sample.abs*g*dt;
   // An in-between turning point can exceed both samples.
   const at=f[0]?-v[0]/(accel*f[0]):-1;
   if(at>0&&at<dt)max=Math.max(max,Math.abs(p[0]+v[0]*at/2));
   propagate(p,v,f);propagate(memory,speed,[fx[action],0,0]);
   sse+=p[0]**2;max=Math.max(max,Math.abs(p[0]));
   if(max>limit&&firstExit===null)firstExit=(k+1)*dt;
   if(record&&k===steps-1)rows.push({...row,k:steps,t:steps*dt,p:p.slice(),v:v.slice(),xHat:measured?p[0]:memory[0]});
  }
  return {id,scenario,seed,policy,kick,rows,max,rms:Math.sqrt(sse/steps),firstExit,p,v,mae:policy==='sense'||policy==='aid'?mae/steps:null,switches,absorbed,
   passed:max<=limit&&p[2]>=goal};
 }
 return {train,fly,read,shape,design,steps,dt,scenarios,labels,limit,goal,impulse,accel,bank};
})();
if(typeof module!=='undefined')module.exports=FieldFlight;
