/* node evoCore.test.cjs
   Exercises the ordinary search, not the long official training campaign.
   CLI tests only create checkpoints under a new OS temporary directory. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const F=require('./evoFaces.js'),E=require('./evoOrbit.js'),S=require('./evoSearch.js');
const norm=v=>Math.hypot(...v),diff=(a,b)=>norm(a.map((x,j)=>x-b[j]));
const close=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<=eps,`${a} vs ${b} (tolerance ${eps})`);
const dir=t=>[Math.sin(t),0,Math.cos(t)],K=1e9/299792458;

function passive(r){
 assert.ok(r.abs>=-1e-11&&r.hit+1e-11>=r.abs);
 close(norm(r.dir),1);
 // Any escaping rays share at most the remaining photon momentum budget.
 const incoming=r.dir.map(x=>x*K*r.hit);
 assert.ok(diff(incoming,r.force)<=K*(r.hit-r.abs)+1e-9);
 assert.ok(norm(r.force)<=2*K*r.hit+1e-9);
 if(!r.flux){
  close(r.hit,0,0);close(r.abs,0,0);close(norm(r.force),0,0);close(norm(r.torque),0,0);
 }
}

function opticalTables(){
 const signatures=new Set(),peaks=[];
 const grids=[[180,2],[720,2],[720,8],[1440,16]];
 for(const kind of F.kinds){
  const g={...E.defaults,kind,twist:14.3};
  const tables=grids.map(([n,l])=>E.compile(g,n,l)),coarse=tables[0];
  signatures.add(coarse.read(dir(.21),1361,.62).map(x=>x.toFixed(6)).join(','));
  const peak=grids.map(()=>0);
  for(const [ix,m] of tables.entries()){
   passive(m.read(dir(-.1),0,.25,true));
   // Nodes, signed angles, seam, reversed illumination and irradiance scaling.
   const levels=grids[ix][1];
   for(const j of [-1,0,1,31,m.res/2,m.res-1,m.res])for(let k=0;k<=levels;k++){
    const action=2*k/levels-1;
    const d=dir(2*Math.PI*j/m.res);
    const r=m.read(d,973,action,true),u=F.load(m.body,d,973,action);
    passive(r);
    close(r.hit,u.hit);close(r.abs,u.abs);
    close(diff(r.force,u.force),0);close(diff(r.torque,u.torque),0,1e-8);
   }
  }
  // Off-node errors include the approximation in coating response for
  // multiple sheets. The limits apply only to this reproducible sample.
  for(let i=0;i<97;i++)for(const a of [-1,-.62,0,.21,.75,1]){
   const d=dir((i+.27)*2*Math.PI/97),u=F.load(coarse.body,d,1361,a);
   for(const [ix,m] of tables.entries()){
    const r=m.read(d,1361,a,true);passive(r);
    peak[ix]=Math.max(peak[ix],diff(r.force,u.force));
    close(r.hit,u.hit,.025);close(r.abs,u.abs,.012);
    close(diff(r.torque,u.torque),0,1);
   }
  }
  assert.ok(peak.every(x=>x<.12),kind+' '+peak);
  peaks.push(peak);
 }
 assert.equal(signatures.size,F.kinds.length);
 const max=grids.map((grid,i)=>Math.max(...peaks.map(p=>p[i])));
 console.log('Optical lookup: sampled max force difference (nN), angle x action intervals',
  grids.map((grid,i)=>grid.join('x')+'='+max[i].toPrecision(5)).join(' '));
 assert.ok(max[2]<.02&&max[3]<.01);
}

function trajectories(){
 const g=E.defaults,model=E.compile(g),steps=180,laps=2;
 for(const opt of [{world:'moon'},{sign:0},{mode:'invalid'},{laps:0},{steps:0},
  {substeps:0},{recordEvery:0},{noise:-1},{delta:4}])assert.throws(()=>E.run(g,{model,...opt}));
 close(E.warm(g,1,0,g.tau),Math.exp(-1));
 close(E.warm(g,0,1361*.0512**2,g.tau),1-Math.exp(-1));
 assert.notEqual(E.response(g,dir(0),1361,.3),E.response(g,dir(0),1361,0));
 for(const world of ['earth','sun']){
  const run=(mode,sign=1,opt={})=>E.run(g,{model,mode,world,sign,laps,steps,...opt});
  const live=run('live'),other=run('live',-1),fixed=run('fixed'),film=run('material');
  const locked=run('locked'),blind=run('blind');
  for(const trial of [live,other,fixed,film,locked,blind]){
   const rows=trial.rows;
   assert.equal(rows.length,laps*steps+1);
   assert.equal(rows.at(-1).lap,laps);
   close(rows.at(-1).t,trial.period*laps,1e-7);
   close(trial.max,Math.max(...rows.map(r=>r.x)));
   close(trial.end,rows.at(-1).x);
   close(trial.inside,rows.filter(r=>r.x<=trial.limit).length/rows.length);
   const first=rows.find(r=>r.x>trial.limit)?.lap??null;
   assert.equal(trial.first,first);assert.equal(trial.passed,first===null);
   assert.equal(trial.survival,first??laps);
   for(const row of rows){
    passive(row);
    close(norm(row.p),row.x);
    assert.ok(row.heat>=0&&row.heat<=1&&Math.abs(row.action)<=1);
    assert.equal(row.shade,row.flux===0);
   }
  }
  // Initial tangential velocity is hidden. Until the first observation,
  // opposite trials must issue the same command, including the coating.
  const ix=live.rows.findIndex(r=>r.updates>0);
  assert.ok(ix>0);
  close(live.rows[0].v[0],-other.rows[0].v[0]);
  for(let i=0;i<ix;i++){
   const a=live.rows[i],b=other.rows[i];
   assert.equal(a.angle,b.angle);close(a.action,b.action);
   assert.equal(a.dvHat,0);assert.equal(b.dvHat,0);
  }
  assert.ok(live.rows.at(-1).dvHat>0&&other.rows.at(-1).dvHat<0);
  assert.ok(live.rows.some((r,i)=>r.angle!==other.rows[i].angle));
  assert.equal(live.updates,2*laps*(world==='earth'?1:steps));
  assert.equal(locked.updates,live.updates);
  assert.ok(blind.rows.every(r=>r.updates===0&&r.dvHat===0));
  for(const t of [fixed,film])assert.ok(t.rows.every(r=>r.angle===0&&r.updates===0&&r.estimate===null));
  for(const t of [fixed,locked])assert.ok(t.rows.every(r=>r.action===0));
  for(const t of [film,live])assert.ok(t.rows.some(r=>Math.abs(r.action)>.1));
  assert.ok(locked.rows.some(r=>r.angle!==0));
  assert.notEqual(fixed.max,film.max);assert.notEqual(film.max,live.max);
  assert.equal(live.rows.some(r=>r.shade),world==='earth');
  if(world==='earth'){
   const k=live.rows.findIndex(r=>r.shade);
   assert.ok(live.rows[k].heat>live.rows[k+1].heat);
  }
  assert.ok(fixed.first>0&&fixed.first<laps);
  const cut=run('fixed',1,{stop:true});
  assert.equal(cut.first,fixed.first);assert.equal(cut.rows.at(-1).lap,fixed.first);
  assert.deepEqual(cut.rows,fixed.rows.slice(0,cut.rows.length));
  // Recording density and random noise must have no effect on a fixed craft.
  const quiet=run('fixed',1,{seed:12,noise:2,record:false});
  assert.deepEqual(quiet,{...fixed,seed:12,rows:[]});
  // A transparent sheet at the initial circular speed gets no kick.
  const clear=E.run({...g,absorb:0,reflect:0},{world,mode:'fixed',delta:0,steps,laps});
  assert.equal(clear.max,0);assert.equal(clear.first,null);
 }
}

function search(){
 const settings={seed:719,pop:7,steps:90,laps:1,world:'earth',mode:'live'};
 function advance(s,n){
  while(s.entries.length<n)S.step(s);
  assert.ok(S.check(s));return s;
 }
 const a=advance(S.create(settings),settings.pop);
 assert.deepEqual(a.entries.map(e=>e.g.kind),F.kinds);
 const old=JSON.stringify(a.entries),winner=a.winners[0];
 const mid=JSON.parse(JSON.stringify(advance(a,10)));
 advance(a,21);advance(mid,21);
 assert.deepEqual(a,mid);
 assert.equal(a.winners[0],winner);
 assert.equal(JSON.stringify(a.entries.slice(0,settings.pop)),old);
 assert.ok(a.entries.some(e=>e.parents.length));
 for(const e of a.entries)for(const id of e.parents)assert.ok(a.entries[id].gen<e.gen);
 for(const [i,id] of a.winners.entries()){
  const best=Math.max(...a.entries.slice(0,(i+1)*a.pop).map(e=>e.score));
  assert.equal(a.entries[id].score,best);
 }
 const damaged=JSON.parse(JSON.stringify(mid));
 damaged.entries[0].g.w[2]+=1;
 assert.throws(()=>S.check(damaged));
 assert.throws(()=>S.check({...a,winners:[]}));
 assert.throws(()=>S.create({pop:6}));
 assert.notDeepEqual(S.born(S.create({...settings,seed:718})).g,a.entries[0].g);

 // Two separate node processes must match an uninterrupted in-memory run.
 const temp=fs.mkdtempSync(path.join(os.tmpdir(),'evo-core-'));
 const out=path.join(temp,'saved run.json'),lock=out+'.lock';
 const read=()=>JSON.parse(fs.readFileSync(out,'utf8'));
 function cli(count,options={},ok=true,interrupt=false){
  const args=[path.join(__dirname,'evolution.cjs'),'--out='+out,'--generations='+count,
   ...Object.entries(options).map(([k,v])=>'--'+k+'='+v)];
  const p=spawnSync(process.execPath,args,{cwd:temp,encoding:'utf8',timeout:interrupt?450:15000,windowsHide:true});
  if(interrupt){
   // Only this test owns the temporary directory and the timed-out child
   // has exited. Never clear a lock on one of the user's training files.
   assert.equal(p.error?.code,'ETIMEDOUT');
   fs.rmSync(lock,{force:true});fs.rmSync(out+'.'+p.pid+'.tmp',{force:true});
   return;
  }
  if(p.error)throw p.error;
  if(ok)assert.equal(p.status,0,p.stderr);
  else assert.notEqual(p.status,0);
 }
 try{
  cli(1,settings);
  assert.equal(JSON.stringify(read().entries),old);
  fs.writeFileSync(lock,'busy',{flag:'wx'});
  cli(1,{},false);assert.equal(fs.readFileSync(lock,'utf8'),'busy');
  fs.unlinkSync(lock);
  assert.equal(JSON.stringify(read().entries),old);
  cli(2);assert.deepEqual(read(),a);
  // A hard timeout may land in any generation. Its last durable checkpoint
  // must parse and continue exactly like the same number of steps in memory.
  cli(10000,{},true,true);
  const last=read();assert.ok(S.check(last));
  assert.ok(last.entries.length>=a.entries.length);
  assert.equal(last.entries.length%a.pop,0);
  cli(1);assert.deepEqual(read(),advance(a,last.entries.length+a.pop));
  assert.deepEqual(fs.readdirSync(temp),[path.basename(out)]);
 }finally{
  fs.rmSync(out,{force:true});fs.rmSync(lock,{force:true});fs.rmdirSync(temp);
 }
}
opticalTables();trajectories();search();
console.log('PASS optical tables, Earth and Sun controls, seeded evolution, timeout, checkpoint continuation and write lock');
