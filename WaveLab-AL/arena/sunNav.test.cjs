/* Natural-only orbital navigation. No arguments regenerates the CSV.
   --quick checks all four nominal trajectories. --check repeats all runs. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const S=require('./sunNav.js'),O=require('./orbital.js'),N=O.navigation.N;
const quick=process.argv.includes('--quick'),fine=process.argv.includes('--fine');
const file=path.join(__dirname,'sunNav.csv');
const lines=['world,sign,seed,noise,bias,laps,updates,limit_m,max_m,max_fixed_m,max_dead_m,max_aided_m,rmse_m,end_m,estimated_end_m,end_error_m,dv_inferred_mm_s,dv_sigma_mm_s,first_exit_s,pass,pass_fixed,pass_dead,pass_aided'];
const near=(x,y,tol)=>assert.ok(Math.abs(x-y)<tol,x+' vs '+y);
const target={earth:.001,sun:.4};
const f=(x,n=6)=>x.toFixed(n);
let trajectories=0,compat=0;
function checkOld(r){
 let resume;
 const {world,sign}=r;
 for(let j=0;j<r.laps;j++){
  const old=O.run({world,sign,units:[{id:1,h:Array(512).fill(0)}],radio:false,resume});
  resume=old.resume;
  for(const [k,row] of old.rows.entries()){
   const v=r.rows[j*N+k],u=row.units[0];
   near(v.base,u.baseError/1000,1e-5);near(v.aid,u.error/1000,1e-5);
   assert.equal(v.t,row.t);compat++;
  }
 }
 if(fine){
  const refined=S.run({world,sign,laps:10,substeps:8});
  near(refined.max.x,r.max.x,.05);
  assert.equal(refined.passed,r.passed);
  console.log('substeps 8 vs 2',world,sign,'peak change',f(refined.max.x-r.max.x),'m');
 }
}
function exercise(world,sign,seed,noise,bias){
 const r=S.run({world,sign,seed,noise,bias,laps:10});
 assert.equal(r.rows.length,10*N+1);
 assert.equal(r.rows[0].v[0],sign*target[world]);
 assert.equal(r.rows[0].dvHat,0);assert.equal(r.rows[0].updates,0);
 const keys=['x','base','dead','aid'],max={x:0,base:0,dead:0,aid:0};
 let first=null,sse=0,updates=0;
 for(const [k,v] of r.rows.entries()){
  assert.ok(Number.isFinite(v.x+v.estimate+v.base+v.dead+v.aid+v.error+v.dvHat+v.dvSigma));
  near(Math.hypot(...v.p),v.x,1e-6);near(Math.hypot(...v.estP),v.estimate,1e-6);
  near(Math.hypot(...v.estP.map((q,i)=>q-v.p[i])),v.error,1e-6);
  assert.ok(Math.hypot(...v.force)<11.8);
  for(const name of ['dead','aid','base'])near(Math.hypot(...v[name+'P']),v[name],1e-5);
  if(v.shade)assert.equal(Math.hypot(...v.force),0);
  if(k>0){
   if(world==='earth')updates+=Number(r.rows[k-1].shade!==v.shade);
   else updates+=2;
   assert.ok(v.dvSigma<=r.rows[k-1].dvSigma);
  }
  assert.equal(v.updates,updates);
  if(!v.updates){
   assert.equal(v.dvHat,0);assert.equal(v.x,v.dead);
  }
  for(const key of keys)max[key]=Math.max(max[key],v[key]);
  if(first===null&&v.x>r.limit)first=v.t;
  sse+=v.error**2;
  if(![N,N*5,N*10].includes(k))continue;
  assert.equal(updates,world==='earth'?2*k/N:2*k);
  lines.push([world,sign,seed,noise,bias,k/N,v.updates,r.limit,...keys.map(key=>f(max[key])),
    f(Math.sqrt(sse/(k+1))),f(v.x),f(v.estimate),f(v.error),f(1e3*v.dvHat,8),
    f(1e3*v.dvSigma,8),first===null?'':f(first,3),...keys.map(key=>+(max[key]<=r.limit))].join(','));
 }
 assert.equal(r.observations,updates);assert.equal(r.passed,first===null);
 assert.deepEqual(r.max,max);near(r.rmse,Math.sqrt(sse/r.rows.length),1e-6);
 if(!noise&&!bias)near(r.rows.at(-1).dvHat,sign*target[world],target[world]*1e-5);
 trajectories++;
 return r;
}
for(const world of Object.keys(target)){
 const a=exercise(world,1,603,1,0),b=exercise(world,-1,603,1,0);
 checkOld(a);checkOld(b);
 assert.deepEqual(a.rows[0].estP,b.rows[0].estP);
 for(let i=0;i<a.rows.length&&a.rows[i].updates===0&&b.rows[i].updates===0;i++){
  assert.deepEqual(a.rows[i].estP,b.rows[i].estP);
  assert.equal(a.rows[i].angle,b.rows[i].angle);
 }
}
if(!quick)for(const world of Object.keys(target))for(const sign of [1,-1]){
 for(const [noise,bias] of [[0,0],[10,0],[100,0],[1,1],[1,-1],[1,10],[1,-10]])exercise(world,sign,603,noise,bias);
 for(let seed=604;seed<=618;seed++)exercise(world,sign,seed,1,0);
}
for(const q of [{world:'mars'},{sign:0},{laps:0},{noise:-1},{bias:11},{seed:NaN},{substeps:0}])
 assert.throws(()=>S.run(q));
const csv=lines.join('\n')+'\n';
if(quick||process.argv.includes('--check')){
 const previous=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 assert.ok(quick?previous.startsWith(csv):previous===csv,'sunNav.csv must reproduce');
}else fs.writeFileSync(file,csv);
console.log('PASS',trajectories*10,'natural-light laps,',compat,'reference pairs');
