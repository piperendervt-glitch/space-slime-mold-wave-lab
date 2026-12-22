'use strict';
const assert=require('node:assert/strict');
const S=require('./sketch.js'),E=require('./external.js'),P=require('./bench-presets.js');
const close=(x,y)=>assert.ok(Math.abs(x-y)<1e-7,String(x)+' != '+String(y));
function matches(actual,saved){
 for(const [k,v] of Object.entries(actual)){
  if(typeof v==='number')close(v,saved[k]);
  else assert.equal(v,saved[k]);
 }
}
const ids=new Set(),masks=[];
for(const item of P.list){
 const {id}=item;
 assert.ok(!ids.has(id));ids.add(id);
 assert.ok(item.name&&item.hint);
 const mask=P.mask(id),copy=P.mask(id);
 copy.fill(0);assert.deepEqual(P.mask(id),mask);
 assert.ok(mask.length===4096&&mask.every(v=>v>=0&&v<=1));
 for(const other of masks)assert.notDeepEqual(mask,other);
 for(const [key] of S.motifs)assert.notDeepEqual(mask,S.preset(key));
 masks.push(mask);
 const initial=P.load(id,false),{model,cfg}=P.load(id);
 assert.deepEqual(cfg,item.cfg);assert.notEqual(cfg,item.cfg);
 assert.deepEqual(mask,initial.model.mask);assert.deepEqual(mask,model.mask);
 assert.equal(initial.model.iteration,0);assert.equal(model.phases.length,item.layers);
 assert.ok(model.iteration<=item.steps);
 const pre=E.run(initial.model,cfg).grade,post=E.run(model,cfg).grade;
 matches(pre,item.before);matches(post,item.grade);
 assert.ok(post.ok);
 if(item.steps){
  assert.ok(!pre.ok&&post.errorB<pre.errorB);
  assert.notDeepEqual(initial.model.phases,model.phases);
 }else{
  assert.equal(id,'guideRing');assert.ok(pre.ok);
  assert.ok(model.phases[0].every(v=>v===0));
  for(let i=0;i<4096;i++)assert.equal(mask[i],mask[4095-i]);
 }
 if(cfg.switched)assert.equal(Math.sign(post.angleB),Math.sign(cfg.targetB));
 else assert.equal(post.turn,0);
 const exact=P.nearest(model,cfg);
 assert.equal(exact.item.id,id);close(exact.similarity,1);
 assert.ok(P.nearest(model,{...cfg,angleA:cfg.angleA+3}).similarity<exact.similarity);
 const extra=P.initial(id,item.layers===3?2:3);
 assert.ok(P.nearest(extra,cfg).similarity<exact.similarity);
 model.mask=S.stroke(mask,{tool:'disc',width:4},[2,2])([6,2]);
 const nearby=P.nearest(model,cfg);
 assert.equal(nearby.item.id,id);
 assert.ok(nearby.similarity>.85&&nearby.similarity<=1);
 model.mask.fill(0);
 assert.equal(P.nearest(model,cfg).similarity,0);
}
assert.deepEqual([...new Set(P.list.map(v=>v.layers))].sort(),[1,2,3]);
assert.ok(P.list.some(item=>item.cfg.switched&&item.cfg.targetB<0));
assert.ok(P.list.some(item=>item.cfg.switched&&item.cfg.targetB>0));
const sample=P.initial('guideRing',2);
for(const [key,id] of [['ring','guideRing'],['discs','honey']]){
 sample.mask=S.preset(key);
 assert.equal(P.nearest(sample,P.turn(1)).item.id,id)
}
assert.throws(()=>P.load('unknown'));assert.throws(()=>P.mask('toString'));
console.log('PASS',P.list.length,'independent editor recipes, fixed-attitude replay and similarity');
