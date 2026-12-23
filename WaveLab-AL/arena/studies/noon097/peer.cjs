'use strict';
const {build:geometry}=require('./layouts.cjs');
const {refresh}=require('./body.cjs');
function shape(id,spacingM,lineMg){
 const m=/^(u?)train(8|16|32)(r|x)$/.exec(id);
 if(!m)return geometry(id,spacingM,lineMg);
 const n=+m[2],linked=!m[1],points=[],edges=[];
 for(let i=0;i<n;i++){
  const d=(i-(n-1)/2)*spacingM;
  points.push({x:m[3]==='x'?d:0,z:m[3]==='r'?d:0,extraMass:linked?spacingM*lineMg*1e-6*((i===0||i===n-1)?.5:1):0});
  if(linked&&i)edges.push([i-1,i,spacingM]);
 }
 return {points,edges};
}
function newSensor(ps,cfg,setting){
 // Only measured lengths and range rates influence the local material bias.
 // We assume an assigned ordering, the same preset spacing and bidirectional packets.
 const pairs=shape(cfg.layout.replace(/^u/,''),cfg.spacingM,0).edges;
 const {gain=0,damping=0,delay=1,sigmaM=0,sigmaV=0,loss=0,seed=971223}=setting;
 const n=ps.length,base=ps.map(p=>p.bias),buffer=[],diff=new Float64Array(n),deg=new Int32Array(n);
 let s=seed>>>0,calls=0,missing=0,hops=0,totalError=0,maxError=0,last=0;
 function random(){s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296}
 function gaussian(){return Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random())}
 function tick(){
  diff.fill(0);deg.fill(0);let sum=0;
  for(const [i,j,L] of pairs){
   const a=ps[i],b=ps[j],dx=b.x-a.x,dz=b.z-a.z,d=Math.hypot(dx,dz);
   const e=d-L;sum+=e*e;maxError=Math.max(maxError,Math.abs(e));hops++;
   if(random()<loss){missing++;continue}
   const range=d+(sigmaM?sigmaM*gaussian():0);
   const rate=((b.vx-a.vx)*dx+(b.vz-a.vz)*dz)/Math.max(d,.1)+(sigmaV?sigmaV*gaussian():0);
   // A signed initial port assignment, no access to a global bearing or position.
   const drive=Math.tanh(gain*(range-L)/L+damping*rate*86400/L);
   diff[i]+=drive;diff[j]-=drive;deg[i]++;deg[j]++;
  }
  totalError+=sum;last=Math.sqrt(sum/pairs.length);calls++;
  if(!gain&&!damping)return;
  buffer.push(Array.from(diff,(x,i)=>x/Math.max(1,deg[i])));
  if(buffer.length>delay){
   const current=buffer.shift();
   for(let i=0;i<n;i++){ps[i].bias=base[i]+current[i];refresh(ps[i])}
  }
 }
 function metrics(){return {rmseGapM:Math.sqrt(totalError/(calls*pairs.length)),maxGapErrorM:maxError,endGapRmsM:last,missing,hops}}
 return {tick,metrics};
}
module.exports={shape,newSensor};