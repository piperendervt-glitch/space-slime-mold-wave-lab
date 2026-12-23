'use strict';
// Single-epoch synthetic range geometry only. No radio link, clock or orbital dynamics model.
const fs = require('node:fs'), path = require('node:path');
const tau = 2*Math.PI, moonM = 1737400, R = moonM+100000;
const seed = 971223, trials = 2000, tolerance = 1e-9;
const output = path.resolve(__dirname,'../../../../verify-sun097/noon-ring-20261223');
function rng(s) {
  let x=s>>>0;
  return () => {
    x ^= x<<13; x ^= x>>>17; x ^= x<<5;
    return ((x>>>0)+.5)/4294967296;
  };
}
function normal(u) { return Math.sqrt(-2*Math.log(u()))*Math.cos(tau*u()); }
function geometry(n,k) {
  const half=k*Math.PI/n;
  const clearanceM=R*Math.cos(half)-moonM;
  return {n,k,rangeM:2*R*Math.sin(half),clearanceM,visible:clearanceM>0};
}
function edges(n,kmax,lost) {
  const list=[];
  for(let k=1;k<=kmax;k++){
    if(!geometry(n,k).visible)continue;
    for(let i=0;i<n;i++){
      // Lose only nearest-neighbor links, one at the seam and one opposite.
      if(k===1 && ((lost>=1&&i===n-1)||(lost>=2&&i===n/2-1)))continue;
      list.push([i,(i+k)%n]);
    }
  }
  return list;
}
function dot(a,b){let v=0;for(let j=0;j<a.length;j++)v+=a[j]*b[j];return v}
// Twice-reorthogonalized modified Gram-Schmidt. Rows have dimensionless scale.
function rank(rows){
  const basis=[];
  for(const row of rows){
    const v=row.slice();
    for(let pass=0;pass<2;pass++)for(const q of basis){
      const d=dot(v,q);
      for(let j=0;j<v.length;j++)v[j]-=d*q[j];
    }
    const norm=Math.sqrt(dot(v,v));
    if(norm>tolerance){for(let j=0;j<v.length;j++)v[j]/=norm;basis.push(v)}
  }
  return basis.length;
}
function xy(phases){return phases.map(t=>[R*Math.cos(t),R*Math.sin(t)])}
function matrices(n,links){
  const phi=Array.from({length:n},(_,i)=>tau*i/n), points=xy(phi), circular=[],plane=[];
  for(const [i,j] of links){
    const dx=points[i][0]-points[j][0],dy=points[i][1]-points[j][1];
    const d=Math.hypot(dx,dy);
    const q=Array(2*n).fill(0),c=Array(n).fill(0);
    q[2*i]=dx/d;q[2*i+1]=dy/d;q[2*j]=-dx/d;q[2*j+1]=-dy/d;
    // Restrict to tangent displacements ds_i = R*dtheta_i at known radius.
    for(const a of [i,j])c[a]=-Math.sin(phi[a])*q[2*a]+Math.cos(phi[a])*q[2*a+1];
    plane.push(q);circular.push(c);
  }
  return {plane,circular};
}
function observability(n,kmax,lost){
  const links=edges(n,kmax,lost), {plane,circular}=matrices(n,links);
  const circleRank=rank(circular), planeRank=rank(plane);
  const anchor=Array(n).fill(0);anchor[0]=1;
  const anchoredRank=rank([...circular,anchor]);
  return {n,kmax,lost,links:links.length,circleRank,circleNull:n-circleRank,
    anchoredCircleNull:n-anchoredRank,planeRank,planeNull:2*n-planeRank,planeFlex:2*n-planeRank-3};
}
function trueRanges(phi){
  const p=xy(phi);
  return p.map(([x,z],i)=>{const [u,v]=p[(i+1)%p.length];return Math.hypot(x-u,z-v)});
}
// First n-1 links available in this labeling. A single lost link is the seam.
// Increasing order and gaps in (0,pi) are assumed, not inferred from signs.
function estimate(d,lost){
  if(lost>=2)return null;
  const arc=d.slice(0,d.length-lost).map(r=>{
    if(!(r>0&&r<2*R))throw Error('Out of range');
    return 2*R*Math.asin(r/(2*R));
  });
  const closureM=lost===0?arc.reduce((a,b)=>a+b,0)-tau*R:null;
  const relM=[0];
  for(let i=0;i<d.length-1;i++)relM.push(relM[i]+arc[i]-(closureM??0)/d.length);
  return {relM,closureM};
}
function quantile(v,p){return v.sort((a,b)=>a-b)[Math.ceil(v.length*p)-1]}
function noise(n,lost,sigmaM){
  const u=rng(seed+1009*n);
  const rms=[],closure=[];
  let maxRotationErrorM=0;
  for(let k=0;k<trials;k++){
    const phi=Array.from({length:n},(_,i)=>tau*i/n+300*(2*u()-1)/R);
    const d=trueRanges(phi),rotated=trueRanges(phi.map(a=>a+.61));
    const noisy=d.map((x,i)=>{
      maxRotationErrorM=Math.max(maxRotationErrorM,Math.abs(x-rotated[i]));
      return x+sigmaM*normal(u);
    });
    const {relM,closureM}=estimate(noisy,lost);
    if(closureM!==null)closure.push(Math.abs(closureM));
    let sum=0;
    for(let i=1;i<n;i++)sum+=(relM[i]-R*(phi[i]-phi[0]))**2;
    rms.push(Math.sqrt(sum/(n-1)));
  }
  return {n,lost,sigmaM,trials,medianRmsM:quantile(rms,.5),p95RmsM:quantile(rms,.95),
    p95AbsClosureM:closure.length?quantile(closure,.95):null,maxRotationErrorM};
}
function run(){
  const sight=[],ranks=[],ranging=[];
  for(const n of [16,32,64]){
    for(const k of [1,2]){
      sight.push(geometry(n,k));
      for(const lost of [0,1,2])ranks.push(observability(n,k,lost));
    }
    for(const sigma of [0,1,10])for(const lost of [0,1])ranging.push(noise(n,lost,sigma));
  }
  return {settings:{moonM,altitudeM:R-moonM,R,seed,trials,tolerance,jitterM:300,rotationRad:.61},sight,ranks,ranging};
}
function save(data){
  fs.mkdirSync(output,{recursive:true});
  const write=(name,body)=>fs.writeFileSync(path.join(output,name),body,{flag:'wx'});
  write('ring.json',JSON.stringify(data,null,2)+'\n');
  for(const key of ['sight','ranks','ranging']){
    const v=data[key],headers=Object.keys(v[0]);
    write(key+'.csv',[headers,...v.map(r=>headers.map(k=>r[k]??''))].map(row=>row.join(',')).join('\r\n')+'\r\n');
  }
}
if(require.main===module){
  const result=run();
  if(process.argv.includes('--save'))save(result);
  console.table(result.sight);
  console.table(result.ranks);
  console.table(result.ranging.filter(r=>r.sigmaM===1));
}
module.exports={R,moonM,tau,geometry,edges,matrices,rank,observability,trueRanges,estimate,noise,run};

