/* Design coordinates use the orbit frame, in grid units. R is relative to the
   original XZ design plane. The camera is never part of a saved design. */
const LoomModel=(()=>{
 'use strict';
 const nodeLimit=256,edgeLimit=512,rad=Math.PI/180;
 const clean=v=>Math.abs(v)<1e-10?0:v;
 const point=(x,y,z)=>[x,y,z].map(clean);
 const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
 const centre=points=>[0,1,2].map(i=>points.reduce((n,p)=>n+p[i],0)/(points.length||1));
 const presets={line:'直線',triangle:'三角形',square:'四角形',ring:'円形',cube:'立方体',blank:'白紙'};
 const poses={flat:[0,0,0],upright:[90,0,0],face:[0,0,90],radial:[0,90,0]};
 function shape(name='cube',world='earth'){
  const points=[],edges=[];
  function loop(verts){
   const n=points.length;
   verts.forEach((v,i)=>{points.push(v);edges.push([n+i,n+(i+1)%verts.length])});
  }
  const square=y=>[[-2,y,-2],[2,y,-2],[2,y,2],[-2,y,2]];
  if(name==='line'){
   for(let i=-3;i<=3;i++){points.push([i,0,0]);if(i<3)edges.push([i+3,i+4])}
  }else if(name==='square')loop(square(0));
  else if(name==='triangle'||name==='ring'){
   const n=name==='ring'?24:3;
   loop(Array.from({length:n},(_,i)=>point(3*Math.sin(2*Math.PI*i/n),0,3*Math.cos(2*Math.PI*i/n))));
  }else if(name==='cube'){
   loop(square(-2));loop(square(2));
   for(let i=0;i<4;i++)edges.push([i,i+4]);
  }else if(name!=='blank')throw Error('形状を確認してください');
  return {version:1,name,points,edges,world,angles:[0,0,0],scale:world==='sun'?100000:1000,stiffness:0};
 }
 function turn([x,y,z],[a,b,c],inverse=false){
  const spin=(u,v,angle)=>[u*Math.cos(angle*rad)-v*Math.sin(angle*rad),u*Math.sin(angle*rad)+v*Math.cos(angle*rad)];
  if(inverse){[x,y]=spin(x,y,-c);[x,z]=spin(x,z,-b);[y,z]=spin(y,z,-a)}
  else{[y,z]=spin(y,z,a);[x,z]=spin(x,z,b);[x,y]=spin(x,y,c)}
  return point(x,y,z);
 }
 function orient(d,angles){
  const origin=centre(d.points);
  d.points=d.points.map(p=>{
   const local=turn(p.map((v,i)=>v-origin[i]),d.angles,true);
   return turn(local,angles).map((v,i)=>clean(v+origin[i]));
  });
  d.angles=angles.slice();
 }
 // Determine an actual line or plane before applying a world-frame preset.
 // A volumetric design has no unique face. Its original XZ reference is used.
 const dot=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2];
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const norm=p=>Math.hypot(...p),unit=p=>p.map(x=>x/norm(p));
 function geometry(d){
  const origin=centre(d.points),offsets=d.points.map(p=>p.map((v,i)=>v-origin[i]));
  const longest=a=>a.reduce((best,x)=>norm(x)>norm(best)?x:best,[0,0,0]);
  const a=longest(offsets),r=norm(a);
  if(r<1e-10)return {kind:'empty'};
  const b=longest(offsets.map(p=>cross(a,p)));
  if(norm(b)<1e-8*r*r)return {kind:'line',axis:unit(a)};
  const axis=unit(b);
  if(offsets.every(p=>Math.abs(dot(p,axis))<1e-8*r))return {kind:'plane',axis};
  return {kind:'volume',axis:turn([0,1,0],d.angles)};
 }
 function align(d,key){
  const g=geometry(d);
  if(g.kind==='empty'||g.kind==='volume'){orient(d,poses[key]);return}
  const origin=centre(d.points),target=g.kind==='line'?[1,0,0]:[0,1,0];
  const normal=turn(g.axis,d.angles,true);
  if(dot(normal,target)<0)for(let i=0;i<3;i++)normal[i]*=-1;
  const w=cross(normal,target),c=dot(normal,target);
  const angles=g.kind==='line'&&key==='upright'?poses.face:poses[key];
  d.points=d.points.map(p=>{
   const q=turn(p.map((x,i)=>x-origin[i]),d.angles,true),v=cross(w,q),u=cross(w,v);
   const flat=q.map((x,i)=>x+v[i]+u[i]/(1+c));
   return turn(flat,angles).map((x,i)=>clean(x+origin[i]));
  });
  d.angles=angles.slice();
 }
 function inspect(d){
  const {points,edges}=d,origin=centre(points);
  const radii=points.map(p=>distance(p,origin));
  const lengths=edges.map(([a,b])=>distance(points[a],points[b]));
  const adjacency=points.map(()=>[]);
  for(const [a,b] of edges){adjacency[a].push(b);adjacency[b].push(a)}
  const seen=new Set();
  function visit(i){if(!seen.has(i)){seen.add(i);adjacency[i].forEach(visit)}}
  let parts=0;
  points.forEach((_,i)=>{if(!seen.has(i)){parts++;visit(i)}});
  return {origin,radius:Math.max(0,...radii),parts,lengths,total:lengths.reduce((a,b)=>a+b,0),isolated:adjacency.filter(e=>!e.length).length};
 }
 function validate(d){
  const err=t=>{throw Error(t)};
  if(!d||d.version!==1||!Array.isArray(d.points)||!Array.isArray(d.edges)||!Array.isArray(d.angles)||
     !['earth','sun'].includes(d.world)||!Number.isFinite(d.scale)||d.scale<=0||d.scale>1000000||
     ![0,1e-10,1e-8,1e-6].includes(d.stiffness)||d.angles.length!==3||
     !d.angles.every(x=>Number.isFinite(x)&&x>=0&&x<=360))err('紐の設計データを確認してください');
  if(d.points.length>nodeLimit||d.edges.length>edgeLimit)err('上限は '+nodeLimit+' 体・'+edgeLimit+' 区間です');
  if(d.points.some(p=>!Array.isArray(p)||p.length!==3||!p.every(v=>Number.isFinite(v)&&Math.abs(v)<=10000)))err('座標が範囲外です');
  for(let i=0;i<d.points.length;i++)for(let j=0;j<i;j++)if(distance(d.points[i],d.points[j])<1e-5)err('同じ位置に個体があります');
  const pairs=new Set();
  for(const e of d.edges){
   if(!Array.isArray(e)||e.length!==2||!e.every(i=>Number.isInteger(i)&&i>=0&&i<d.points.length)||e[0]===e[1])err('接続先を確認してください');
   const key=Math.min(...e)+'/'+Math.max(...e);
   if(pairs.has(key))err('すでに接続されています');pairs.add(key);
  }
  return d;
 }
 function remove(d,i){
  d.points.splice(i,1);
  d.edges=d.edges.filter(e=>!e.includes(i)).map(e=>e.map(j=>j>i?j-1:j));
 }
 function split(d,which=-1){
  const next=[];
  d.edges.forEach(([a,b],i)=>{
   if(which!==-1&&i!==which){next.push([a,b]);return}
   const mid=d.points[a].map((v,j)=>(v+d.points[b][j])/2);
   let n=d.points.findIndex(p=>distance(p,mid)<1e-5);
   if(n<0)n=d.points.push(mid)-1;
   next.push([a,n],[n,b]);
  });
  d.edges=next;
 }
 function physical(d){
  const c=centre(d.points);
  return {world:d.world,points:d.points.map(p=>p.map((x,i)=>(x-c[i])*d.scale)),edges:d.edges.map(e=>e.slice()),
          stiffness:d.stiffness||(d.world==='earth'?1e-6:1e-10)};
 }
 return {presets,poses,nodeLimit,edgeLimit,shape,turn,orient,align,geometry,inspect,centre,distance,validate,remove,split,physical};
})();
if(typeof module!=='undefined')module.exports=LoomModel;
