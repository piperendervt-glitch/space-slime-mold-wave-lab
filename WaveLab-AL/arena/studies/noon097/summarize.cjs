'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'../../../../verify-sun097/noon-20261223'),p=k=>path.join(root,k);
const json=k=>JSON.parse(fs.readFileSync(p(k),'utf8'));
const other=(folder,base='results')=>json('../noon-'+folder+'-20261223/'+base+'.json');
const {layouts}=require('./layouts.cjs');
const read=i=>json('sets/'+String(i).padStart(6,'0')+'.json');
const write=(name,contents)=>{fs.writeFileSync(p(name+'.tmp'),contents);fs.renameSync(p(name+'.tmp'),p(name))};
function csv(file,rows){
 if(!rows.length)return;
 const cols=Object.keys(rows[0]);
 const quote=x=>x==null?'':typeof x==='number'?String(+x.toPrecision(10)):'"'+String(x).replaceAll('"','""')+'"';
 write(file,[cols.join(','),...rows.map(r=>cols.map(k=>quote(r[k])).join(','))].join('\r\n')+'\r\n');
}
const sum=(q,f)=>q.reduce((a,b)=>a+Number(f(b)),0),rms=(q,k)=>Math.sqrt(sum(q,r=>r[k]**2)/q.length);
const fold=(groups,key,r)=>{
 const b=groups[key]??={attempted:0,complete:0,entry:0,held:0,slow30:0,recovered:0,spread:0,near:0,spin:0};
 b.attempted++;
 if(r.cut){if(r.cut==='close')b.near++;if(r.cut==='spin')b.spin++;return}
 b.complete++;b.entry+=+(r.entry!==null);b.held+=+r.held;b.slow30+=+(r.maxSlowD>=30);
 b.recovered+=+r.settled;b.spread+=+r.wide;
};
const s=json('status.json'),byLabel={},byLayout={},pair={},core=[],study=[],index=[],cuts={},counts={},idsets=new Map();
let total=0,ind=0,groupsAll=0,groupsValid=0,centers=0,bestSlow=null,ok=0;
for(let i=1;i<=s.completedSets;i++){
 const t=read(i),{key,label,cfg,results,score}=t;
 assert.equal(key,i);assert.equal(t.items.length,results.length);
 counts[label]=(counts[label]||0)+1;
 const first=results[0],l=cfg.layout;
 index.push({key,label,layout:l,source:cfg.source||null,ancestor:cfg.parent||null,origin:cfg.names.join('+'),spacingM:cfg.spacingM,lineMgPerM:cfg.lineMg,ballast:cfg.ballast,
  dt:first.dt,days:first.days,trials:results.length,complete:results.filter(r=>!r.cut).length,valid:score.valid,score:score.score,entry:score.entry,hold:score.hold,settled:score.slow,wide:score.wide});
 if(score.valid){groupsValid++;if(score.slow===score.count)groupsAll++}
 if(cfg.source){
  if(!idsets.has(cfg.source))idsets.set(cfg.source,{});
  idsets.get(cfg.source)[label]=key;
 }
 for(const r of results){
  total++;ind+=r.n;
  if(r.cut)cuts[r.cut]=(cuts[r.cut]||0)+1;
  else {ok++;assert.equal(r.days,r.elapsed)}
  if(r.dir==='center'){centers++;continue}
  fold(byLabel,label,r);fold(byLayout,l,r);
  if(!r.cut&&(!bestSlow||r.maxSlowD>bestSlow.maxSlowD))bestSlow={key,label,layout:l,...r};
  if(!['evolve','verify','repeat','diagonal','fixedOptics','independent'].includes(label)){
   const {dir,dv,entry,held,settled,cut,wide,spread,minKm,endKm,closestM,peakN,errM,longestD,maxSlowD,tailD,endMps,spanKm}=r;
   const mini={key,label,layout:l,spacingM:cfg.spacingM,lineMg:cfg.lineMg,dir,dv,cut,entry,minKm,endKm,endMps,held,longestD,tailD,maxSlowD,settled,wide,spread,spanKm,closestM,peakN,errM};
   study.push(mini);
   if(['core','long','ballast','legacy'].includes(label))core.push(mini);
   if(['pairr','pairx','chain3','chain5'].includes(l.replace(/^u/,''))){
    if(['core','long','ballast'].includes(label))fold(pair,label+(layouts[l].linked?'-link':'-free'),r);
    if(label==='density')fold(pair,'density-'+cfg.lineMg,r);
   }
  }
 }
}
assert.equal(total,s.flights);assert.equal(ind,s.individualFlights);assert.deepEqual(cuts,s.cuts);assert.deepEqual(counts,s.labels);
assert.equal(s.qualified,groupsAll);
const compare={both:0,cut:0,agreement:0,passBoth:0};
for(const v of idsets.values())if(v.verify&&v.repeat){
 const a=read(v.verify).results,b=read(v.repeat).results;
 for(let i=0;i<a.length;i++){
  const x=a[i],y=b[i];assert.equal(x.dir,y.dir);assert.equal(x.dv,y.dv);
  if(x.dir==='center')continue;
  if(x.cut||y.cut){compare.cut++;continue}
  compare.both++;
  if((x.entry===null)===(y.entry===null)&&x.held===y.held&&x.settled===y.settled)compare.agreement++;
  if(x.settled&&y.settled)compare.passBoth++;
 }
}
const moon=[];
for(const sub of ['loop','lunar-validation','transmission','tide','flood']){
 const rows=other(sub);
 for(const key of new Set(rows.map(r=>r.name||r.tag)))for(const mode of new Set(rows.filter(r=>(r.name||r.tag)===key).map(r=>r.mode))){
  const same=rows.filter(r=>(r.name||r.tag)===key&&r.mode===mode);
  for(const e of new Set(same.map(r=>r.earthStrength??0))){
   const q=same.filter(r=>(r.earthStrength??0)===e);
   const allSteps=q[0].stableEndDays!==undefined;
   const duration=q[0].laps*7067.459813349092/86400;
   const broad=q[0].terminalUnderKmLaps!=null;
   const w={sub,key,mode,earth:e,count:q.length,duration,
    rms:rms(q,'targetRmsM'),common:rms(q,'commonRmsM'),gap:rms(q,'gapRmsM'),radial:rms(q,'radialRmsM'),
    peak:allSteps?Math.max(...q.map(r=>r.final30worst)):null,peakSpeed:allSteps?1000*Math.max(...q.map(r=>r.final30speed)):null,
    frame:broad?(allSteps?'all':'64/lap'):'none',
    pos:broad?sum(q,x=>(allSteps?x.inEndDays:x.terminalUnderKmLaps*7067.459813349092/86400)>=30):null,
    stable:broad?sum(q,x=>(x.stableEndDays??x.stableTailD)>=30):null,
    coverage:sub==='flood'?sum(q,x=>x.coverage)/q.length:null};
   assert(Number.isFinite(w.rms));moon.push(w);
  }
 }
}
const peer=[];
for(const [folder,tags] of [['peer',['calibration','check','fine','scale']],['chain',['solver','smaller','opposite']]]){
 for(const tag of tags){
  const rows=other(folder,tag);
  for(const layout of new Set(rows.map(r=>r.layout)))for(const label of new Set(rows.map(r=>r.label))){
   const q=rows.filter(r=>r.layout===layout&&r.label===label),a=q.filter(r=>!r.cut);
   if(q.length)peer.push({folder,tag,layout,label,n:q.length,valid:a.length,
    projection:sum(q,r=>r.cut==='projection'),spin:sum(q,r=>r.cut==='spin'),close:sum(q,r=>r.cut==='close'),
    spanKm:a.length?Math.max(...a.map(r=>r.spanKm)):null,held:sum(a,r=>r.held),stable:sum(a,r=>r.settled),
    gapM:a.length?rms(a,'rmseGapM'):null});
  }
 }
}
const traces=other('tide','traces').filter(a=>['noControl','twoBody','tide','cloudy','radius'].includes(a.name)).map(({name,common,trace})=>({name,common,data:trace.map(r=>[r.days,r.rmsM,r.commonM,r.gapM,r.radialM].map(n=>+n.toFixed(3)))}));
const summary={s,total,ok,centers,groupsAll,groupsValid,byLabel,byLayout,pair,bestSlow,compare,peer,moon};
write('summary.json',JSON.stringify(summary,null,2));
csv('solar-cases.csv',study);csv('candidate-index.csv',index);csv('lunar-cases.csv',moon);csv('peer-cases.csv',peer);
if(fs.existsSync(path.join(__dirname,'view.in'))){
 const html=fs.readFileSync(path.join(__dirname,'view.in'),'utf8').replace('/*STUDYDATA*/',()=>JSON.stringify({...summary,layouts,core,traces}).replaceAll('<','\\u003c'));
 write('report.html',html);
}
console.log({status:s.status,sets:s.completedSets,total,ok,centers,groupsValid,groupsAll,byLabel,compare,strictBest:bestSlow.maxSlowD,partial:fs.existsSync(p('partial.json'))});