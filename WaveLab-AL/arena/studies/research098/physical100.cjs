'use strict';
// A reduced two-channel analog response model downstream of the timestamp estimator.
const {flight,base,T}=require('./flight.cjs');
const {train,test,compare,fixed,evolve,spec,save,csv,both}=require('./study.cjs');
const clip=(x,l,h)=>+Math.max(l,Math.min(h,x)).toFixed(8);
function mutate(g,r,i){
 let p=g.physical;
 const a=i<3?1:.48;
 return {...g,web:clip(g.web+r()*.045*a,.245,.58),bias:clip(g.bias+r()*.47*a,49,55),span:clip(g.span+r()*6*a,24,44),
   physical:{...p,width:clip(p.width*(1+.37*r()*a),60,520),slope:clip(p.slope*(1+.42*r()*a),8,82),
    mix:clip(p.mix+.091*r()*a,.1,.55),nonlinear:clip(p.nonlinear+.96*r()*a,1.8,6),keep:clip(p.keep+.109*r()*a,.005,.35)}};
}
async function main(){
 const pop=[];
 for(const web of [.29,.34,.385,.43,.48,.52])for(const bias of [51.25,52,52.75])for(const slope of [23,35]){
   pop.push({web,bias,span:41,physical:{width:203,slope,mix:.30,nonlinear:3.6,keep:.046,loss:.02}});
 }
 const top=await evolve('phase100',pop,mutate,train,7);
 save('genes100',top);
 // Deliberately reserve this second panel until all choices of body and network are fixed.
 let seed=712894;
 const rand=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
 const blind=Array.from({length:24},(_,j)=>{
   const t=12+rand()*34,a=rand()*2*Math.PI,v=.15+.85*rand();
   return spec('new'+j,(j%2?-1:1)*Math.round(1050+rand()*1420),[[t,v*Math.cos(a),v*Math.sin(a)]]);
 });
 const structure={...base,web:top.web,bias:top.bias};
 const {summary,all}=await compare('100',{original:fixed(base),bodyOnly:fixed(structure),twoChannel:fixed(top)},{
   training:train,earlierPanel:test.filter(s=>s.laps===80&&!s.id.startsWith('large')),
   large:test.filter(s=>s.id.startsWith('large')),extended:test.filter(s=>s.laps===240),blind
 });
 const trials=[...train,...blind];
 const fine=await compare('100-step1',{twoChannel:fixed(top)},{fine:trials},1);
 const corrections=fine.all.map(row=>{
   const a=all.find(v=>v.controller===row.controller&&v.scenario===row.scenario);
   return {id:row.scenario,same:a.passed===row.passed,dd:Math.abs(row.peak_m-a.peak_m),dv:Math.abs(row.peak_mm_s-a.peak_mm_s)}
 });
 const stability={n:corrections.length,changed:corrections.filter(x=>!x.same),maxDiffM:Math.max(...corrections.map(x=>x.dd)),maxDiffMMs:Math.max(...corrections.map(x=>x.dv))};
 const examples={},controls=[];
 for(const off of [2000,-2000]){
   const replay=flight({offset:off},top,true).events.map(e=>e.route);
   for(const [mode,params] of [['live',{}],['replay',{replay}],['frozen',{replay:replay.map((u,i)=>i<40?u:replay[39])}]]){
     const r=flight({offset:off,kicks:[[40,1,0]],...params},top,true);
     examples[off+'_'+mode]=r.shots;
     controls.push({offset:off,mode,peak:r.peak,speed:r.speed,pass:r.pass,heatJ:r.energy,webJ:r.power,maxTempK:r.temp});
   }
 }
 const noisy=both(o=>[112,812,8917,133,18273].map(seed=>spec('noise'+seed,o,[],80,{ppm:.1,jitter:.001,seed}))).flat();
 const robustness=await compare('100-clock',{unassisted:fixed(top),modelClock:s=>({s:{...s,predict:24},genes:top})},{noisy,plus:noisy.map(s=>({...s,kicks:[[40,1,0]]}))});
 const report={top,tau_s:-T/Math.log(top.physical.keep),summary,controls,stability,clock:robustness.summary};
 save('traces100',examples);save('summary100',report);
 console.log(JSON.stringify(report));
}
main().catch(e=>{console.error(e);process.exitCode=1});
