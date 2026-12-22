'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const {spawnSync}=require('node:child_process');
const {spawn,challenge,assess,jobs}=require('./night097.cjs');
const shapes=require('./sunShapes.js');
const folder=fs.mkdtempSync(path.join(os.tmpdir(),'test-097-'));
const call=(time,more=[])=>spawnSync(process.execPath,[path.join(__dirname,'night097.cjs'),
 '--out='+folder,'--workers=1','--size=8','--until='+new Date(Date.now()+time).toISOString(),...more],{timeout:12000});
const file=name=>path.join(folder,name);
try{
 const s={size:48,generation:17,seed:603,hall:[]},draw=challenge(s.generation,s.seed);
 const candidates=Array.from({length:48},(_,i)=>spawn(s,i));
 assert.deepEqual(candidates,Array.from({length:48},(_,i)=>spawn(s,i)));
 assert.equal(new Set(candidates.map(e=>e.g.kind)).size,8);
 const a=candidates[0];
 for(const e of candidates)shapes.build(e.g);
 for(let stage=0;stage<5;stage++){
  const j=jobs(a,stage,draw);
  for(const k of j){
   shapes.build(k.g);
   a.runs.push({...k,first:null,cut:false,max:4000,maxOff:10});
  }
  assert.equal(assess(a,stage),stage<4);
 }
 assert.equal(a.stage,4);
 a.runs.find(r=>r.key==='tilt').maxOff=30;
 assess(a,4);assert.equal(a.stage,3);
 a.runs.find(r=>r.key==='fine').cut=true;
 assert.equal(assess(a,2),false);
 assert.equal(call(-1000).status,1);
 const result=call(1600);
 assert.equal(result.status,0,result.stderr?.toString());
 const state=JSON.parse(fs.readFileSync(file('status.json')));
 assert.equal(state.status,'finished');
 assert(!fs.existsSync(file('night.lock')));
 assert.equal(call(800).status,1);
 fs.writeFileSync(file('night.lock'),'test');
 assert.equal(call(800,['--resume']).status,1);
 assert.equal(fs.readFileSync(file('night.lock'),'utf8'),'test');
 fs.unlinkSync(file('night.lock'));
 assert.equal(call(1400,['--resume']).status,0);
 assert.equal(call(500,['--stop']).status,0);
 assert.equal(call(1500,['--resume']).status,1);
 console.log('PASS deadline, checkpoint, stale guard, manual stop, selection, mutation');
}finally{
 for(const name of ['status.json','progress.html','partial.json','night.lock','STOP']){
  if(fs.existsSync(file(name)))fs.unlinkSync(file(name));
 }
 fs.rmdirSync(file('generations'));fs.rmdirSync(folder);
}
