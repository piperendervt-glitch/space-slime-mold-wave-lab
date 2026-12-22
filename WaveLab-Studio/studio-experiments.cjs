'use strict';
const P=require('./physics.js'),S=require('./studio-core.js'),fs=require('node:fs'),assert=require('node:assert/strict');
const trials=[],summary=['mission,shape,seed,locked,nChanged,baselineTail_mm,trainedTail_mm,trainedFinal_mm,settled_s,nextExit_s,ok,recheck025_mm,watts85pct_mm,rollPlus2_mm,beamOff_mm,trainedWorstAxis,trainedWorstTime_s'];
const path=['mission,shape,seed,source,t_s,dx_mm,dy_mm,dz_mm,error_mm,inside,shadow,beam_W,sun_W,fx_N,fy_N,fz_N'];
function design(pair){
 const h=P.make('default'),locks=Array(512).fill(false),roles=Array(32).fill('neural');
 if(pair)for(let i=0;i<16;i++){
  const lower=(i%4+(i>>2))%2===0,dir=i%4<2?0:180;
  for(let layer=0;layer<=1;layer++){
   const kind=+!lower===layer?(lower?'input':'output'):'neural',offset=256*layer+16*i;
   roles[offset/16]=kind;
   const block=S.pattern(kind,{dir,period:4,depth:.875,levels:9,seed:603+i});
   locks.fill(kind!=='neural',offset,offset+16);
   h.splice(offset,16,...block)
  }
 }
 return {h,locks,roles}
}
for(const m of S.missions)for(const pair of [false,true])for(const seed of m.id==='limit'&&!pair?[603,42]:[603]){
 const {h,locks,roles}=design(pair),c={...P.defaults,...m.params,seed};
 const run=(h,extra={})=>{const z={...c,...extra},r=P.simulate(z,h);return {...r,j:S.judge(m,r,z)}};
 const train=P.trainer(c,h,locks),raw=run(h),loss=[];let r;
 for(let i=0;i<c.iterations;i++){r=train();if(!i)loss.push(r.start);loss.push(r.loss)}
 const best=r.best,res=run(best),shape=pair?'hybrid':'base';
 const changed=best.filter((v,i)=>h[i]!==v).length;
 assert.ok(locks.every((x,i)=>!x||best[i]===h[i]));
 const late=P.simulate(c,best,{state:res.rows.at(-1),end:c.duration+900}).rows.slice(1),exit=late.find(x=>!x.valid)?.t??null;
 const w=res.rows.filter(v=>v.t>=c.duration-m.hold).reduce((a,b)=>a.dist>b.dist?a:b);
 const axis=w.d.map(Math.abs).indexOf(Math.max(...w.d.map(Math.abs)));
 const row=[m.id,shape,seed,locks.filter(Boolean).length,changed,raw.j.tailMax,res.j.tailMax,res.j.final,res.j.settle,exit,+res.j.ok,
  ...[{dt:.25},{watts:c.watts*.85},{roll:c.roll+2},{beam:false}].map(opt=>run(best,opt).j.tailMax),'XYZ'[axis],w.t];
 console.log(row.join(','));summary.push(row.join(','));
 for(const [source,rows] of [['initial',raw.rows],['trained',res.rows.concat(late)]])for(const v of rows)path.push([m.id,shape,seed,source,v.t,...v.d.map(x=>x*1000),v.dist,+v.valid,v.shadowBy,v.beam,v.sun,...v.F].join(','));
 trials.push({label:m.name+(pair?' 格子＋NN':' 初期2層')+(seed===42?' 42':''),shape,id:m.id,c,h,locks,roles,best,loss,raw:raw.j,after:res.j});
}
fs.writeFileSync('checks/studio-trials.json',JSON.stringify(trials));fs.writeFileSync('checks/studio-benchmark.csv',summary.join('\n')+'\n');fs.writeFileSync('checks/studio-trace.csv',path.join('\n')+'\n');console.log('PASS trials',trials.length)

