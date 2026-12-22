// Verified fixed-attitude aperture recipes. Coordinates in editor grid cells;
// (0,0) is bottom-left. Each call uses the same rasterizer as the pointer tool.
// Rebuild the selected design lazily, including the deterministic phase updates.
const BenchPresets=(()=>{
 'use strict';
 const W=typeof WavePhysics==='undefined'?require('./physics.js'):WavePhysics;
 const S=typeof LabSketch==='undefined'?require('./sketch.js'):LabSketch;
 const E=typeof ExternalLab==='undefined'?require('./external.js'):ExternalLab;
 const recipes={
  guideRing(draw){
   draw('ring',[32,32],[49,32],4);
   for(const y of [8,56])draw('line',[2,y],[62,y],4);
   for(const x of [9,55])draw('disc',[x,32],[x+3,32]);
  },
  twinRing(draw){
   draw('ring',[32,32],[57,32],6);
   draw('ring',[32,32],[47,32],6);
   draw('disc',[32,32],[38,32]);
  },
  ripple(draw){
   draw('grating',[5,28],[59,28],5,{bend:9,pitch:8,count:6});
  },
  honey(draw){
   for(let j=0;j<5;j++)for(let i=0;i<5-j%2;i++){
    const x=8+12*i+6*(j%2),y=10+11*j;
    draw('disc',[x,y],[x+5.25,y]);
   }
  },
  wings(draw){
   for(const sign of [-1,1]){
    draw('taper',[32,32],[32+sign*23,32],15);
    for(const y of [14,50]){
      draw('curve',[32,32],[32+sign*23,y],9,{bend:sign*(y-32)/3});
    }
   }
  },
  crossGrid(draw){
   draw('grating',[4,32],[60,32],3,{bend:0,pitch:10,count:6});
   draw('grating',[32,4],[32,60],3,{bend:0,pitch:10,count:6});
  },
  twinSlit(draw){
   for(const sign of [-1,1]){
    draw('curve',[7,32+sign*8],[57,32+sign*8],12,{bend:sign*10});
   }
   draw('line',[13,32],[51,32],5);
  },
  quadrant(draw){
   for(const x of [17,47])for(const y of [17,47]){
     draw('disc',[x,y],[x+13,y]);draw('ring',[x,y],[x+7,y],3,{value:0})
   }
  },
  iris(draw){
    draw('ring',[32,32],[57,32],8);
    for(const [x,y] of [[47,32],[32,47],[17,32],[32,17]])
      draw('taper',[32,32],[x,y],15)
  }
 };
 function makeMask(key){
  let mask=S.preset('blank');
  recipes[key]((tool,a,b,width=3,params={})=>{mask=S.stroke(mask,{tool,width,...params},a)(b)});
  return mask
 }
 function straight(angleA){
  return {switched:false,angleA,angleB:angleA,wattsA:2,wattsB:2,targetA:0,targetB:0,switchTime:300,mass:10}
 }
 function turn(sign){
  return {...straight(0),switched:true,angleB:40*sign,targetB:35*sign,wattsB:4}
 }
 // The first item is a control with zero initial phase, deliberately untrained.
 const cases=[
  ['guideRing','対称リング','上下の線を中央から等距離に。正面照射で回転を許し、リングをずらした場合と比べましょう。',1,straight(0)],
  ['twinRing','二重リング','線幅 4.8 mm の輪を同心に重ね、−12° 入射で位相層だけを学習します。',1,straight(-12)],
  ['ripple','波形格子','間隔 6.4 mm で曲線を6本に。3層と1層で横方向の力を比べましょう。',3,straight(8)],
  ['honey','千鳥配列','円板を半ピッチずつずらし、2層を通す前後の出射方向を見比べます。',2,straight(-12)],
  ['wings','扇形分岐','中央から両側へ同じ太さに広げ、＋Y と −Y の偏りを確認します。',2,straight(8)],
  ['crossGrid','交差格子','同じ間隔の格子を縦横に重ねます。300秒で照射を切り替え、速度と力を比べましょう。',2,turn(1)],
  ['twinSlit','対向する弧','上下の弧を外向きに反らせ、中央の線を残して、斜め入射の横力を抑えるよう学習します。',1,straight(-12)],
  ['quadrant','四つの輪','4つの輪の間隔をそろえ、後半は −40° から照射します。負の向きへの転向を確認しましょう。',1,turn(-1)],
  ['iris','十字と外周','外周の輪を残し、中央から四方へ広げます。入射を16°から23°に変え、限界を試しましょう。',1,straight(16)]
 ];
 const summary={
  guideRing:{"before":{"angleA":0,"angleB":0,"errorA":0,"errorB":0,"turn":0,"ok":true,"alongA":101.30400277,"alongB":101.30400277},"grade":{"angleA":0,"angleB":0,"errorA":0,"errorB":0,"turn":0,"ok":true,"alongA":101.30400277,"alongB":101.30400277}},
  twinRing:{"before":{"angleA":-12.30849973,"angleB":-12.30849973,"errorA":12.30873411,"errorB":12.30873411,"turn":0,"ok":false,"alongA":83.13956632,"alongB":83.13956632},"grade":{"angleA":-1.36936848,"angleB":-1.36936848,"errorA":1.36944949,"errorB":1.36944949,"turn":0,"ok":true,"alongA":100.37963085,"alongB":100.37963085}},
  ripple:{"before":{"angleA":9.19101036,"angleB":9.19101036,"errorA":9.19108995,"errorB":9.19108995,"turn":0,"ok":false,"alongA":90.80483749,"alongB":90.80483749},"grade":{"angleA":-0.02048273,"angleB":-0.02048273,"errorA":0.29571357,"errorB":0.29571357,"turn":0,"ok":true,"alongA":99.70609076,"alongB":99.70609076}},
  honey:{"before":{"angleA":-13.17203321,"angleB":-13.17203321,"errorA":13.17256297,"errorB":13.17256297,"turn":0,"ok":false,"alongA":81.49897125,"alongB":81.49897125},"grade":{"angleA":-0.66185752,"angleB":-0.66185752,"errorA":0.66185827,"errorB":0.66185827,"turn":0,"ok":true,"alongA":95.92882883,"alongB":95.92882883}},
  wings:{"before":{"angleA":8.14308649,"angleB":8.14308649,"errorA":8.14316085,"errorB":8.14316085,"turn":0,"ok":false,"alongA":82.6294115,"alongB":82.6294115},"grade":{"angleA":0.13536799,"angleB":0.13536799,"errorA":0.13562944,"errorB":0.13562944,"turn":0,"ok":true,"alongA":97.35128418,"alongB":97.35128418}},
  crossGrid:{"before":{"angleA":-0.16045042,"angleB":29.01983473,"errorA":0.27019909,"errorB":5.98046542,"turn":29.1806129,"ok":false,"alongA":23.1726956,"alongB":108.6031502},"grade":{"angleA":-0.11184111,"angleB":34.30162604,"errorA":0.12769564,"errorB":0.69850406,"turn":34.41349218,"ok":true,"alongA":25.16660699,"alongB":117.13671866}},
  twinSlit:{"before":{"angleA":-12.23130843,"angleB":-12.23130843,"errorA":12.23180272,"errorB":12.23180272,"turn":0,"ok":false,"alongA":76.26089387,"alongB":76.26089387},"grade":{"angleA":-0.0737128,"angleB":-0.0737128,"errorA":0.08244816,"errorB":0.08244816,"turn":0,"ok":true,"alongA":94.56374326,"alongB":94.56374326}},
  quadrant:{"before":{"angleA":0.26797835,"angleB":-28.78862406,"errorA":0.33867039,"errorB":6.21235634,"turn":29.05664512,"ok":false,"alongA":22.06775804,"alongB":101.70358959},"grade":{"angleA":-0.30677459,"angleB":-34.85859428,"errorA":0.33698201,"errorB":0.15336941,"turn":34.55185597,"ok":true,"alongA":24.2874478,"alongB":114.57047163}},
  iris:{"before":{"angleA":16.74255456,"angleB":16.74255456,"errorA":16.74255637,"errorB":16.74255637,"turn":0,"ok":false,"alongA":68.58390623,"alongB":68.58390623},"grade":{"angleA":1.62312307,"angleB":1.62312307,"errorA":1.62436344,"errorB":1.62436344,"turn":0,"ok":true,"alongA":86.98401048,"alongB":86.98401048}}
 };
 const list=cases.map(([id,name,hint,layers,cfg])=>({
  id,name,hint,layers,cfg,steps:id==='guideRing'?0:12,...summary[id]
 }));
 const masks=new Map();
 function raw(id){
  if(!Object.hasOwn(recipes,id))throw new RangeError('Unknown design');
  if(!masks.has(id))masks.set(id,makeMask(id));
  return masks.get(id)
 }
 function mask(id){return raw(id).slice()}
 function initial(id,layers){
  const m=new W({mask:mask(id),layers,seed:1,freq:60,gap:12});
  if(id==='guideRing')m.phases.forEach(v=>v.fill(0));
  return m
 }
 function load(id,trained=true){
  const item=list.find(x=>x.id===id);
  if(!item)throw new RangeError('Unknown design');
  const model=initial(id,item.layers),cfg={...item.cfg};
  if(trained&&item.steps)E.train(model,cfg,item.steps);
  return {model,cfg}
 }
 // Soft Dice overlap of the transmission amplitudes. Pooling in 8×8 blocks
 // keeps small shifts comparable, without treating empty space as a match.
 function pooled(v){
  const p=new Float64Array(64);
  for(let i=0;i<v.length;i++)p[(i>>9)*8+((i>>3)&7)]+=v[i];
  return p
 }
 function overlap(a,b){
  let dot=0,power=0;
  for(let i=0;i<a.length;i++){dot+=a[i]*b[i];power+=a[i]*a[i]+b[i]*b[i]}
  return power?2*dot/power:0
 }
 // A uniform plate overlaps all filled pixels, but has no spatial pattern.
 function contrast(a,b){
  let x=0,y=0,dot=0,power=0;
  for(let i=0;i<a.length;i++){
   x+=a[i];y+=b[i];dot+=a[i]*b[i];power+=a[i]**2+b[i]**2
  }
  return Math.max(0,2*(dot-x*y/a.length)/(power-(x*x+y*y)/a.length))
 }
 function nearest(m,cfg){
  let best=null;
  const v=m.mask,p=pooled(v),layers=m.phases.length;
  for(const item of list){
   const b=raw(item.id),q=item.cfg;
   const shape=.50*overlap(v,b)+.25*overlap(p,pooled(b))+.25*contrast(v,b);
   const alignment=(key,range)=>Number.isFinite(cfg[key])?Math.max(0,1-Math.abs(q[key]-cfg[key])/range):0;
   const bearing=k=>(alignment('angle'+k,60)+alignment('target'+k,90))/2;
   const incidence=q.switched&&cfg.switched?(bearing('A')+bearing('B'))/2:bearing('A');
   const fit=.72+.12*(1-Math.abs(item.layers-layers)/3)+.08*(q.switched===cfg.switched)+.08*incidence;
   const similarity=Math.min(1,shape*fit);
   if(!best||best.similarity<similarity)best={item,similarity}
  }
  return best
 }
 return {list,mask,load,nearest,initial,straight,turn}
})();
if(typeof module==='object'&&module.exports)module.exports=BenchPresets;
