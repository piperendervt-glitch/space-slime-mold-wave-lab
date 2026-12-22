/* Quality-diversity search. One immutable record per entry, deterministic
   per birth. Checkpoints contain the generation, actual genomes and ancestry. */
const EvoSearch=(()=>{
 'use strict';
 const E=typeof EvoOrbit==='undefined'?require('./evoOrbit.js'):EvoOrbit;
 const F=typeof EvoFaces==='undefined'?require('./evoFaces.js'):EvoFaces;
 const round=x=>+x.toFixed(6);
 const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
 function create({world='earth',seed=603,pop=14,laps=5,steps=180,mode='live',mutation=1}={}){
  if(!['earth','sun'].includes(world)||!Number.isSafeInteger(seed)||!Number.isInteger(pop)||pop<7||pop>128||
    !Number.isInteger(laps)||laps<1||laps>100||![90,180,360,720].includes(steps)||
    !['material','live'].includes(mode)||!(mutation>=.1&&mutation<=3))throw Error('探索条件が範囲外です');
  return {version:1,world,seed,pop,laps,steps,mode,mutation,entries:[],archive:{},winners:[]};
 }
 function born(state){
  const {entries,archive,seed,pop,mutation}=state,n=entries.length,gen=1+Math.floor(n/pop);
  let x=(seed+Math.imul(n+1,0x9e3779b1))>>>0;
  function random(){x+=0x6d2b79f5;let y=x;y=Math.imul(y^y>>>15,y|1);y^=y+Math.imul(y^y>>>7,y|61);return ((y^y>>>14)>>>0)/4294967296}
  const pick=a=>a[Math.floor(a.length*random())],uniform=(a,b)=>a+(b-a)*random();
  let g,parents=[];
  const pool=Object.values(archive).sort((a,b)=>entries[b].score-entries[a].score);
  if(gen===1||random()<.13){
   const absorb=uniform(.09,.55);
   g={kind:gen===1?F.kinds[n%7]:pick(F.kinds),fold:uniform(4,77),aspect:2**uniform(-1.6,1.6),
    twist:uniform(-45,45),absorb,reflect:uniform(.13,.91-absorb),contrast:uniform(.42,1),
    w:[uniform(-5,5),uniform(-4,4),uniform(-8,8),uniform(-1,1)],tau:10**uniform(1.5,5.5),horizon:uniform(.25,1.5)};
  }else{
   const pid=random()<.32?pool[0]:pick(pool),p=entries[pid].g;
   g={...p,w:p.w.slice()};parents=[pid];
   if(random()<.38&&pool.length>1){
    const q=pick(pool.filter(id=>id!==pid)),other=entries[q].g;
    parents.push(q);
    if(random()<.5){g.w=other.w.slice();g.tau=other.tau}
    else{g.absorb=other.absorb;g.reflect=other.reflect;g.contrast=other.contrast}
    if(random()<.5)g.horizon=other.horizon;
   }
   const jump=b=>mutation*b*(random()+random()-1);
   if(random()<.11)g.kind=pick(F.kinds);
   if(random()<.65)g.fold+=jump(26);
   if(random()<.5)g.aspect*=2**jump(.95);
   if(random()<.65)g.twist+=jump(18);
   if(random()<.6)g.reflect+=jump(.19);
   if(random()<.6)g.absorb+=jump(.18);
   if(random()<.45)g.contrast+=jump(.28);
   if(random()<.55)g.tau*=10**jump(1.1);
   if(random()<.7)g.horizon+=jump(.43);
   const k=pick([0,1,2,3]);
   g.w=g.w.map((v,i)=>clamp(v+(k===i||random()<.35?jump(2.6):0),-10,10));
  }
  g.fold=clamp(g.fold,2,78);g.aspect=clamp(g.aspect,.25,4);g.twist=clamp(g.twist,-80,80);
  g.absorb=clamp(g.absorb,.06,.68);g.reflect=clamp(g.reflect,.07,.95-g.absorb);g.contrast=clamp(g.contrast,.15,1);
  g.tau=clamp(g.tau,10,5e5);g.horizon=clamp(g.horizon,.18,1.6);
  for(const k in g)if(typeof g[k]==='number')g[k]=round(g[k]);
  g.w=g.w.map(round);
  return {g,parents,gen,id:n};
 }
 function evaluate(g,state){
  const {world,laps,mode,steps}=state,model=E.compile(g,180);
  const tests=[1,-1].map(sign=>E.run(g,{world,sign,model,laps,mode,steps,seed:603,record:false}));
  const d=tests.map(r=>r.survival),min=Math.min(...d),avg=(d[0]+d[1])/2;
  const quality=tests.reduce((a,r)=>a+.5/(1+r.rms/r.limit),0);
  // Score in equivalent orbits, credit for both directions. Small tie-breaker
  // for lower RMS even after exit. It is never used as actual survival.
  return {score:round(.55*min+.45*avg+.08*quality),life:d.map(round),
   peak:tests.map(r=>round(r.max)),ok:tests.filter(r=>r.passed).length};
 }
 function step(state){
  const child=born(state),g=child.g;
  const entry={...child,...evaluate(g,state),cell:g.kind+'-'+(g.tau<3600?'fast':'slow')};
  const {entries,archive,winners,pop}=state;
  entries.push(entry);
  // Synchronous generation. Parents only come from the previous archive.
  if(entries.length%pop===0){
   for(const r of entries.slice(-pop)){
    const p=archive[r.cell];if(p==null||entries[p].score<r.score)archive[r.cell]=r.id;
   }
   winners.push(Object.values(archive).reduce((best,id)=>entries[best].score>=entries[id].score?best:id));
  }
  return entry;
 }
 function check(state){
  create(state);
  if(state.version!==1||!Array.isArray(state.entries)||state.winners.length!==Math.floor(state.entries.length/state.pop))throw Error('探索記録に不整合');
  const ref=create(state);
  for(const e of state.entries){
   const next=born(ref);
   if(e.id!==next.id||e.gen!==next.gen||e.cell!==next.g.kind+'-'+(next.g.tau<3600?'fast':'slow')||
     !Array.isArray(e.life)||e.life.length!==2||!Array.isArray(e.peak)||e.peak.length!==2||!e.peak.every(Number.isFinite)||
     JSON.stringify(next.g)!==JSON.stringify(e.g)||JSON.stringify(next.parents)!==JSON.stringify(e.parents)||
     !Number.isFinite(e.score)||!e.life.every(Number.isFinite))throw Error('個体の系譜に不整合');
   ref.entries.push(e);
   if(ref.entries.length%ref.pop===0){
    for(const r of ref.entries.slice(-ref.pop)){
     const p=ref.archive[r.cell];if(p==null||ref.entries[p].score<r.score)ref.archive[r.cell]=r.id;
    }
    ref.winners.push(Object.values(ref.archive).reduce((b,id)=>ref.entries[b].score>=ref.entries[id].score?b:id));
   }
  }
  if(JSON.stringify(ref.winners)!==JSON.stringify(state.winners)||JSON.stringify(ref.archive)!==JSON.stringify(state.archive))throw Error('保存された優勝記録に不整合');
  return true;
 }
 return {create,born,evaluate,step,check};
})();
if(typeof module!=='undefined')module.exports=EvoSearch;
