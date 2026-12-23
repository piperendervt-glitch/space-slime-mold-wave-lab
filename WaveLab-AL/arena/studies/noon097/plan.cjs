'use strict';
const {layouts}=require('./layouts.cjs');
const entries=require('../../../../verify-sun097/20261223/best.json').entries;
const get=id=>entries.find(e=>e.id===id);
const ids=Object.keys(layouts);
const primary='N0012960',prior='N0009472',alt='N0012431';
const dirs=['ahead','behind','sunward','outward'];
const grid=(dvs=[0,-.4,.4],center=true)=>dvs.flatMap(dv=>(center?[...dirs,'center']:dirs).map(dir=>({dv,dir})));
const standard=grid();
const build=(layout,spacingM=10000,lineMg=.01,names=[primary],pitch=0,spin=0,ballast=false)=>({
 layout,spacingM:layout==='solo'?0:spacingM,lineMg:layouts[layout].linked||ballast?lineMg:0,
 names,genomes:names.map(x=>get(x).g),pitch,spin,ballast
});
const day=86400;
function testset(label,cfg,items=standard,options={}){
 return {label,cfg,items:items.map(s=>({days:365,dt:30,res:720,levels:4,mode:'free',...options,...s}))};
}
function fixed(){
 const sets=[],add=(...a)=>sets.push(testset(...a));
 for(const id of ids)add('core',build(id));
 for(const id of ids)add('legacy',build(id,10000,.01,[prior]));
 for(const step of [1000,100000])for(const id of ids.slice(1))add('spacing',build(id,step));
 for(const id of ids.filter(x=>layouts[x].linked)){
  add('ballast',build('u'+id,10000,.01,[primary],0,0,true));
  for(const rho of [0,.001,.1])add('density',build(id,10000,rho));
 }
 for(const id of ids)for(const mode of ['frozen','gravity','memoryOff'])add(mode,build(id),standard,{mode});
 for(const id of ids.slice(1))for(const name of [alt,prior,'N0010693'])add('mixed',build(id,10000,.01,[primary,name]));
 for(const id of ids.slice(1))add('opposed',build(id,10000,.01,[primary],3,.001));
 for(const id of ids)add('velocity',build(id),grid([-.05,.05,-.2,.2]));
 for(const id of ids)add('long',build(id),standard,{days:1096,dt:15,res:1440,levels:8});
 return sets;
}
function rng(seed){let a=seed>>>0;return ()=>{a=(a+0x6d2b79f5)>>>0;let b=Math.imul(a^(a>>>15),1|a);b^=b+Math.imul(b^(b>>>7),61|b);return ((b^(b>>>14))>>>0)/4294967296}}
function assess(results){
 const cases=results.filter(r=>r.dir!=='center'),ok=cases.filter(r=>!r.cut),count=ok.length;
 if(!count||count!==cases.length||results.some(r=>r.cut))return {score:-1,valid:false,count};
 const slow=ok.filter(r=>r.settled).length,hold=ok.filter(r=>r.held).length,entry=ok.filter(r=>r.entry!==null).length;
 const merit=ok.map(r=>0.2/(1+r.minKm/1000)+0.3/(1+r.endKm/1000)+0.2/(1+r.endMps/.05)+.15*Math.min(1,r.maxSlowD/30)+.15*Math.min(1,r.tailD/30));
 const wide=ok.filter(r=>r.wide).length;
 const score=5*slow/count+.5*hold/count+.6*Math.min(...merit)+.4*merit.reduce((s,x)=>s+x,0)/count-.5*wide/count;
 return {score,valid:true,count,slow,hold,entry,wide};
}
function variant(id,seq,pool){
 const r=rng(20261223+seq*5371),pick=a=>a[Math.floor(r()*a.length)],random=(a,b)=>a+(b-a)*r(),adjust=(x,s,l,h)=>Math.max(l,Math.min(h,x+random(-s,s)));
 const parent=pool.length&&r()<.74?pick(pool):null,dual=layouts[id].count>1;
 const names=dual&&r()<.6?[pick(entries).id,pick(entries).id]:[pick(entries).id];
 let cfg=parent?structuredClone(parent.cfg):build(id,pick([1000,10000,50000,100000]),pick([.001,.01,.1]),names);
 if(dual&&r()<.35)cfg.spacingM=pick([1000,10000,50000,100000]);
 if(layouts[id].linked&&r()<.4)cfg.lineMg=pick([.001,.01,.1]);
 cfg.pitch=adjust(cfg.pitch,8,-25,25);cfg.spin=adjust(cfg.spin,.003,-.01,.01);
 if(dual&&r()<.15){cfg.names=[cfg.names[0],pick(entries).id];cfg.genomes=[cfg.genomes[0],structuredClone(get(cfg.names[1]).g)]}
 for(const g of cfg.genomes){
  const scale=pick([.25,.5,1,2]);
  g.w=g.w.map(x=>adjust(x,scale,-10,10));
  g.tau=Math.max(600,Math.min(5e5,g.tau*2**random(-1,1)));
  g.reflect=adjust(g.reflect,.09,.05,.96-g.absorb);g.contrast=adjust(g.contrast,.15,.1,1);
  if(r()<.5)g.fold=adjust(g.fold,5,6,78);
  if(r()<.5)g.twist=adjust(g.twist,6,-76,76);
 }
 cfg.parent=parent?.key||null;cfg.seq=seq;
 return testset('evolve',cfg,grid([0,-.4,.4],false),{days:365,dt:45,res:480,levels:4});
}
function validation(key,cfg,index){
 const v=structuredClone(cfg);v.source=key;
 switch(index){
  case 0:return testset('verify',v,standard,{days:1096,dt:15,res:1440,levels:8});
  case 1:return testset('diagonal',v,[0,-.4,.4].flatMap(dv=>['aheadIn','behindIn','aheadOut','behindOut'].map(dir=>({dv,dir}))),{days:730,dt:30,res:720,levels:4});
  case 2:return testset('repeat',v,standard,{days:1096,dt:7.5,res:2880,levels:12});
  case 3:return testset('independent',v,[-.05,.05].flatMap(radial=>dirs.map(dir=>({dir,radial,shiftKm:3000,dv:0,light:radial>0?1.002:.998}))),{days:730,dt:15,res:1440,levels:8});
  case 4:return testset('fixedOptics',v,standard,{mode:'frozen',days:1096,dt:15,res:1440,levels:8});
 }
}
module.exports={build,testset,fixed,assess,ids,variant,validation,grid,primary,prior,dirs};