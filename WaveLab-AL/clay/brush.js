/* Mission setup, geometry edits and validation are deliberately separate from the two solvers. */
const Clay=(()=>{
'use strict';
const S=typeof ClaySwarm==='undefined'?require('./swarm.js'):ClaySwarm;
const P=typeof ClayPlate==='undefined'?require('./plate.js'):ClayPlate;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const copy=x=>JSON.parse(JSON.stringify(x));
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
const seeds={
 swarm:{cube:'立体',ring:'円環',plane:'平面',line:'一列',scatter:'散開',cloud:'27体'},
 plate:{flat:'平板',lens:'丸山',blaze:'階段',wave:'波形',ring:'同心円',random:'乱数'}
};
const tools={
 swarm:{drag:'つかむ',pinch:'寄せる',expand:'広げる',smooth:'ならす',add:'追加',erase:'外す',rotate:'視点'},
 plate:{raise:'盛る',lower:'削る',smooth:'ならす',flatten:'平らに',drag:'引きずる',rotate:'視点'}
};
const levels=[
 {mode:'swarm',name:'はぐれた仲間',seed:'cube',tip:'橙の1体を仲間の近くへ引いて、24時間つなごう。'},
 {mode:'swarm',name:'密集をほぐす',seed:'cube',tip:'半径を 1 m にして橙の2体を離そう。最短 2.5 m。'},
 {mode:'plate',name:'光で右へ',seed:'flat',tip:'「反復」で中央線すぐ右の列を右寄りに盛ろう。＋X に 0.15 nN。'},
 {mode:'swarm',name:'かすかな電波',seed:'plane',tip:'送信は 1/4。上面で半径を広げ、左右を寄せよう。'},
 {mode:'plate',name:'逆向きの力',seed:'flat',tip:'中央線すぐ左の列を左寄りに盛ろう。−X に 0.15 nN。'},
 {mode:'swarm',name:'27体の星団',seed:'cloud',tip:'全員を一つの群れに戻そう。視点を回して奥も確認。'},
 {mode:'plate',name:'三方向からの光',seed:'flat',tip:'入射 −10°、0°、＋10° の全てで ＋X に 0.15 nN。'}
];
function fresh(mode,seed){
 return mode==='swarm'?{...S.seed(seed),kind:'cross3',policy:'sw36',watts:.25,sun:1}:P.seed(seed);
}
function initial(id){
 const {mode,seed}=levels[id],d=fresh(mode,seed),p=d.p;
 if(id===0)p[7]=[16.5,8.5,3];
 if(id===1)p[7]=p[5].map((x,j)=>x+[.9,.55,.5][j]);
 if(id===3){d.watts=.0625;for(const q of p)q[0]+=Math.sign(q[0])*2}
 if(id===4)d.target=-1;
 if(id===6)d.watts=.8;
 if(id===5)p[26]=[19,13,8];
 return d;
}
function matches(id,d){
 if(!levels[id])return false;
 const a=initial(id);
 if(a.h)return !!d.h&&d.angle===a.angle&&d.watts===a.watts&&d.target===a.target;
 return !!d.p&&a.p.length===d.p.length&&JSON.stringify(a.v)===JSON.stringify(d.v)&&
  ['kind','policy','watts','sun'].every(k=>a[k]===d[k]);
}
function optics(d,id){
 const r=P.simulate(d);r.signed=d.target*r.fx;
 if(id===6){
  r.series=[-10,0,10].map(angle=>P.simulate({...d,angle}).fx);
  r.signed=Math.min(...r.series);r.passed=r.signed>=r.goal;
  r.reason=r.passed?'3方向で達成':'3方向のうち '+r.series.filter(x=>x>=r.goal).length+' / 3 達成';
  r.hint=r.passed?'どの角度でも右へ押せた。':'反復で左から1列目を高く、2列目を少し低く盛ろう。';
 }
 return r;
}
function valid(mode,d){
 const f=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
 if(mode==='swarm'){
  const rows=(p,a)=>Array.isArray(p)&&p.length>=2&&p.length<=64&&p.every(q=>Array.isArray(q)&&q.length===3&&q.every(x=>f(x,-a,a)));
  if(rows(d.p,500)&&rows(d.v,.1)&&d.p.length===d.v.length&&['cross3','cube'].includes(d.kind)&&
    ['sw36','sw43','off'].includes(d.policy)&&f(d.watts,0,2)&&f(d.sun,0,2)){
   const {p,v,kind,policy,watts,sun}=d;return copy({p,v,kind,policy,watts,sun});
  }
 }
 if(mode==='plate'&&Array.isArray(d.h)&&d.h.length===512&&d.h.every(x=>f(x,0,1))&&[-1,1].includes(d.target)&&f(d.angle,-60,60)&&f(d.watts,0,5)){
  const {h,target,angle,watts}=d;return copy({h,target,angle,watts});
 }
 throw Error('形状データか実験条件が範囲外です');
}
const falloff=(d,r)=>Math.max(0,1-d*d/(r*r))**2;
function stroke(d,base,o,center,delta,index,amount){
 // A grab is relative to the initial snapshot. Other tools apply a time-based dab.
 const src=base.p;
 for(let i=0;i<src.length;i++){
  const q=src[i],w=falloff(distance(q,center),o.radius);
  if(w===0&&index!==i)continue;
  for(let k=0;k<3;k++){
   let v=0;
   if(o.tool==='drag')v=delta[k]*(index===i?1:w*o.strength);
   if(o.tool==='pinch'||o.tool==='expand')v=(o.tool==='pinch'?-1:1)*(q[k]-center[k])*o.strength*w*amount;
   if(o.tool==='smooth'){
    let den=0,sum=0;
    for(const r of src){
     const t=falloff(distance(q,r),Math.max(8,o.radius));sum+=t*(r[k]-q[k]);den+=t;
    }
    v=sum/den*o.strength*w*amount;
   }
   d.p[i][k]=clamp(q[k]+v,-500,500);
  }
 }
}
function vary(d,seed){
 let s=seed>>>0;
 const rng=()=>((s=(Math.imul(s,1664525)+1013904223)>>>0)/4294967296)-.5;
 if(d.p){for(const q of d.p)for(let j=0;j<3;j++)q[j]=clamp(q[j]+rng()*2.25,-500,500)}
 else for(let i=0;i<512;i++)d.h[i]=clamp(d.h[i]+rng()*.45,0,1);
}
function move(d,index,p){
 if(index===-1){
  if(d.p.length>=64)throw Error('最大64体です');
  d.p.push(p.map(x=>clamp(x,-500,500)));d.v.push([0,0,0]);
 }else{
  if(d.p.length<=2)throw Error('最低2体を残します');
  d.p.splice(index,1);d.v.splice(index,1);
 }
}
return {copy,initial,valid,levels,fresh,tools,seeds,falloff,stroke,move,vary,distance,clamp,matches,optics};
})();
if(typeof module!=='undefined')module.exports=Clay;
