// Reproduce experiments with the same engine and 64x64 masks as the UI.
'use strict';
const P=require('./physics.js'), fs=require('node:fs'), path=require('node:path');
const folder=path.join(__dirname,'examples');fs.mkdirSync(folder,{recursive:true});
let rows=[];
const norm=(r,k)=>r.rx.re[k]**2+r.rx.im[k]**2;
const sum=(arr)=>arr.reduce((a,b)=>a+b,0);
function metrics(s){
 const evaluation=s.evaluate();
 const vals=s.active.map(i=>{
  const r=evaluation.results[i],w=s.weights[i];
  let hit=0,avoid=0,amp=0,mass=0;
  for(let k=0;k<4096;k++){
   let p=norm(r,k);
   if(w[k]>0){hit+=p;amp+=Math.sqrt(p*w[k]);mass+=w[k]}else if(w[k]<0)avoid+=p;
  }
  return {hit,avoid,fidelity:hit*mass?amp**2/(hit*mass):0,total:r.total};
 });
 const avg=key=>sum(vals.map(x=>x[key]))/vals.length;
 return [evaluation.score,avg('hit'),avg('avoid'),avg('fidelity'),avg('total')];
}
function test(name,opt,init=()=>{}){
 const s=new P({...opt,seed:1});
 init(s);
 function add(phase,m){rows.push([name,m.config.freq,m.config.layers,phase,...metrics(m).map(x=>(100*x).toFixed(6)),sum(Array.from(s.locks,v=>1-v))])}
 add('initial',s);s.step(24);add('trained',s);
 const bin=new P(s.dump());bin.mask=bin.mask.map(x=>+(x>.5));add('binary',bin);
 const obj={format:'LUNA60-WaveLab-1',model:s.dump(),input:1,train:'both',iterations:24};
 fs.writeFileSync(path.join(folder,name+'.json'),JSON.stringify(obj));
}
test('01-focus',{});
test('02-split',{layers:1,task:'split'});
test('03-route',{layers:2,task:'route'});
for(const [pos,x] of [['near',15],['middle',32],['far',50]]){
 test('04-'+pos,{task:'limited'},s=>{
  for(let i=0;i<4096;i++)s.locks[i]=+(Math.hypot(i%64+.5-x,(i>>6)+.5-32)>13);
 })
}
for(const match of [false,true]){
 test('ring-'+(match?'shape':'power'),{task:'custom',match},s=>{
  for(let i=0;i<4096;i++){
   let r=.8*Math.hypot(i%64-31.5,(i>>6)-31.5);
   s.weights[1][i]=Math.abs(r-13)<=3?1:r<7?-.75:0;
  }
 })
}
test('40kHz-focus',{mode:'sound'});
fs.writeFileSync(path.join(folder,'metrics.csv'),['experiment,frequency,layers,stage,score_pct,hit_pct,avoid_pct,shape_overlap_in_target_pct,total_rx_pct,free_grating_cells',...rows.map(row=>row.join(','))].join('\n')+'\n');
console.log(rows.map(row=>row.join(',')).join('\n'));

