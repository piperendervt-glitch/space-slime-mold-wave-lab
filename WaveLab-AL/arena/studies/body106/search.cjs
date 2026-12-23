'use strict';
const {pool,csv,save}=require('./pool.cjs');
const round=x=>+x.toFixed(7);
const clip=(x,a,b)=>round(Math.min(b,Math.max(a,x)));
const layouts=[{L_mm:4,rail:.02,railTau:1100},{L_mm:24,rail:.12,railTau:1100}];
const starts=[2000,-2000];
async function tune(){
 let pop=[];
 for(const heatGain of [.76,.87,.95,1,1.04,1.13])for(const bias of [49,50,51,52,52.64,53,54,55,56])pop.push({bias,heatGain,span:44,cover:42});
 let seed=106412;
 const rand=()=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return seed/2147483648-1};
 const history=[];
 for(let gen=0;gen<6;gen++){
   const goals=gen<3?[{offset:2000,dv:1},{offset:-2000,dv:1}]:starts.flatMap(offset=>[1,0].map(dv=>({offset,dv})));
   const trials=await pool(pop.flatMap((v,idx)=>goals.map(q=>({...layouts[0],...v,...q,idx,tilt:[0,0,1],step:gen===5?2:4}))));
   const rank=pop.map((v,idx)=>{
    const rs=trials.filter(q=>q.idx===idx),worst=Math.max(...rs.map(q=>q.peakV)),mean=rs.reduce((s,q)=>s+q.peakV,0)/goals.length;
    return {gen,...v,worst,mean,score:.84*worst+.16*mean,pass:rs.filter(q=>q.both).length,n:goals.length};
   }).sort((a,b)=>a.score-b.score);
   history.push(...rank);console.log(gen,JSON.stringify(rank[0]));
   if(gen===5)break;
   const select=rank.slice(0,8).map(({bias,heatGain,span,cover})=>({bias,heatGain,span,cover}));
   pop=select.slice();const delta=[1,.6,.42,.27,.1][gen];
   if(gen<4)while(pop.length<40){
    const v=select[Math.floor((rand()+1)*4)];
    pop.push({bias:clip(v.bias+.65*rand()*delta,46,56),heatGain:clip(v.heatGain+.10*rand()*delta,.66,1.35),
      span:clip(v.span+rand()*5*delta,28,44),cover:clip(v.cover+rand()*6*delta,25,45)});
   }
 }
 const {bias,heatGain,span,cover}=history.find(x=>x.gen===5);
 csv('search',history);save('selected',{bias,heatGain,span,cover});
}
module.exports={layouts,starts};
if(require.main===module)tune().catch(e=>{console.error(e);process.exitCode=1});
