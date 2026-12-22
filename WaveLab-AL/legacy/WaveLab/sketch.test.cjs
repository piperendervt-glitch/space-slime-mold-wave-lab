// Reproducible checks for the freehand and geometry tools, no browser required.
'use strict';
const assert=require('node:assert/strict');
const S=require('./sketch.js'),W=require('./physics.js');
const blank=S.preset('blank'),open=S.preset('open');
const at=(mask,x,y)=>mask[y*64+x];
function valid(mask) {
  assert(mask instanceof Float64Array&&mask.length===4096);
  assert(mask.every(v=>v>=0&&v<=1&&Number.isFinite(v)));
}
assert.equal(blank.some(Boolean),false);
assert(open.every(v=>v===1));
const mark=blank.slice();mark[3*64+7]=.6;
assert.equal(at(S.transform(mark,'cw'),3,56),.6);
assert.equal(at(S.transform(mark,'flipX'),56,3),.6);
assert.equal(at(S.transform(mark,'flipY'),7,60),.6);
assert.equal(at(S.transform(mark,'move',1,-2),8,1),.6);
assert.deepEqual(S.transform(mark,'move',-8,0),blank);
assert.deepEqual([0,1,2,3].reduce(v=>S.transform(v,'cw'),mark),mark);
assert.throws(()=>S.preset('constructor'),RangeError);
assert.throws(()=>S.stroke(open,{tool:'unknown'},[0,0]),RangeError);
assert.throws(()=>S.stroke([1],{},[0,0]),RangeError);

const masks=[];
for(const [key] of S.motifs){
  const a=S.preset(key);
  valid(a);
  assert.deepEqual(a,S.preset(key));
  for(const b of masks)assert.notDeepEqual(a,b);
  masks.push(a);
  const m=new W({mask:a,layers:2});
  assert.deepEqual(m.mask,a);
  assert(Number.isFinite(m.forward().total));
}
for(const key of ['cross','ring','branch','discs','organic']){
  const a=S.preset(key);
  for(let y=0;y<32;y++)for(let x=0;x<64;x++)
    assert.equal(at(a,x,y),at(a,x,63-y));
}
function runs(mask,x){
  let n=0;
  for(let y=0;y<64;y++)if(at(mask,x,y)>.5&&(!y||at(mask,x,y-1)<=.5))n++;
  return n;
}
assert.equal(runs(S.preset('branch'),0),1);
assert.equal(runs(S.preset('branch'),63),3);
assert.equal(runs(S.preset('ring'),31),4);
assert.equal(runs(S.preset('discs'),32),5);
assert.equal(runs(S.preset('discs'),37),0);

const p=[8.5,30.5],q=[56.5,30.5];
for(const [tool] of S.tools){
  const src=tool==='erase'?open:blank;
  const snapshot=src.slice(), draw=S.stroke(src,{tool,width:4},p);
  const a=draw(p);
  valid(a);
  const b=draw(q);
  valid(b);
  assert.notDeepEqual(b,src);
  assert.deepEqual(src,snapshot);
  if(!['erase','brush'].includes(tool)){
    assert.deepEqual(draw(p),a,'A geometric drag should replace the preceding preview');
    assert.deepEqual(draw(q),b);
  }
  valid(draw([64,64]));valid(draw([0,0]));
}
const draw=(tool,opts={})=>S.stroke(blank,{tool,width:3,...opts},p)(q);
const line=draw('line');
assert.deepEqual(line,draw('curve',{bend:0}));
assert.deepEqual(line,draw('grating',{bend:0,count:1}));
assert.equal(at(line,28,30),1);
assert.equal(at(line,28,28),0);
for(const bend of [-8,8]){
  const curve=draw('curve',{bend});
  assert.equal(at(curve,32,30+bend),1);
  assert.equal(at(curve,32,30),0);
}
const broad=draw('taper',{width:11});
assert(at(broad,52,34)>at(broad,11,34));
const grating=draw('grating',{count:6,bend:0,pitch:8});
assert.equal(runs(grating,32),6);
assert.equal(at(grating,32,10),1);
assert.equal(at(grating,32,14),0);
for(const tool of ['ring','disc']){
  const a=S.stroke(blank,{tool,width:3},[32.5,32.5])([40.5,32.5]);
  assert.equal(at(a,32,32),tool==='disc'?1:0);
  assert.equal(at(a,32,39),1);
  assert.equal(at(a,32,44),0);
}

const brush=S.stroke(blank,{tool:'brush',value:.45},p);
const half=brush(q);
assert.deepEqual(half,brush(q));
assert.equal(at(half,14,30),.45);
const bent=brush([56.5,10.5]);
assert.equal(at(bent,56,14),.45);
assert.equal(at(bent,14,30),.45);
assert.equal(at(bent,32,20),0);
assert.deepEqual(S.stroke(open,{tool:'erase',width:3},p)(q),
  S.stroke(open,{tool:'line',value:0,width:3},p)(q));
console.log('PASS',S.motifs.length,'aperture presets,',S.tools.length,'tools, drag previews, fixed coordinates and mask bounds');
