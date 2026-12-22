/* Two-sided thin sheets. SI geometry, nN and nN mm output.
   Integrate unscattered rays through projected face intersections. Reflected
   rays leave after one bounce. See evoFaces.md for the validity limits. */
const EvoFaces=(()=>{
 'use strict';
 const names={flat:'平板',fold:'V字',ridge:'台形翼',fan:'蛇腹',pyramid:'四角錐',box:'箱型',cross:'十字'};
 const kinds=Object.keys(names),defaults={kind:'fold',fold:35,aspect:1,twist:0,absorb:.42,reflect:.28,contrast:1};
 const A=.0512**2,M=.01,rad=Math.PI/180,K=1e9/299792458;
 const sum=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
 const minus=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
 const scale=(a,w)=>[a[0]*w,a[1]*w,a[2]*w];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const vec=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite);
 const range=(x,a,b)=>Number.isFinite(x)&&x>=a&&x<=b;
 function shape(g){
  const w=Math.sqrt(g.aspect),h=1/w,t=g.fold*rad,s=Math.sin(t),c=Math.cos(t),faces=[];
  function quad(a,b,c,d,side){faces.push({a,b,c,side},{a,b:c,c:d,side})}
  function strip(x,z,u,v,side){
   quad([x,-h/2,z],[u,-h/2,v],[u,h/2,v],[x,h/2,z],side);
  }
  if(g.kind==='pyramid'){
   const a=[-w/2,-h/2,0],b=[w/2,-h/2,0],d=[-w/2,h/2,0],e=[w/2,h/2,0];
   const apex=[0,0,.5*Math.min(w,h)*Math.tan(t)];
   for(const [p,q,side] of [[a,b,0],[b,e,1],[e,d,0],[d,a,-1]])faces.push({a:p,b:q,c:apex,side});
  }else if(g.kind==='box'){
   const z=Math.min(w,h)*(.06+.45*g.fold/80);
   const a=[-w/2,-h/2,-z],b=[w/2,-h/2,-z],d=[-w/2,h/2,-z],e=[w/2,h/2,-z];
   const a1=[a[0],a[1],z],b1=[b[0],b[1],z],d1=[d[0],d[1],z],e1=[e[0],e[1],z];
   quad(a,b,b1,a1,0);quad(d,d1,e1,e,0);
   strip(-w/2,-z,-w/2,z,-1);strip(w/2,z,w/2,-z,1);
   for(const x of [-1,1]){
    strip(x*w/2,-z,0,-z,x);
    strip(0,z,x*w/2,z,x);
   }
  }else for(const x of [-1,1]){
   if(g.kind==='flat')strip(0,0,x*w/2,0,x);
   if(g.kind==='fold')strip(0,0,x*w*c/2,w*s/2,x);
   if(g.kind==='ridge'){
    strip(0,0,x*w/4,0,x);
    strip(x*w/4,0,x*w*(1+c)/4,-w*s/4,x);
   }
   if(g.kind==='fan'){
    for(let i=0;i<3;i++)strip(x*i*w*c/6,(i%2)*w*s/6,x*(i+1)*w*c/6,(1-i%2)*w*s/6,x);
   }
   if(g.kind==='cross'){
    const p=(25+g.fold/2)*rad;
    for(const z of [-1,1])strip(0,0,x*w*Math.cos(p)/4,z*w*Math.sin(p)/4,x);
   }
  }
  return faces;
 }
 function build(genome={}){
  const g={...defaults,...genome},custom=g.kind==='mesh';
  if((!custom&&!kinds.includes(g.kind))||!range(g.fold,0,80)||!range(g.aspect,.25,4)||
     !range(g.twist,-90,90)||!range(g.absorb,0,1)||!range(g.reflect,0,1-g.absorb+1e-14)||
     !range(g.contrast,0,1))throw Error('形状または光学係数を確認してください');
  if(custom&&(!Array.isArray(g.faces)||g.faces.length<1||g.faces.length>256))throw Error('1〜256枚の三角形を指定してください');
  const cs=Math.cos(g.twist*rad),sn=Math.sin(g.twist*rad);
  const spin=([x,y,z])=>[cs*x+sn*z,y,-sn*x+cs*z];
  let area=0,origin=[0,0,0];
  const faces=(custom?g.faces:shape(g)).map(({a,b,c,side=0})=>{
   if(!vec(a)||!vec(b)||!vec(c)||!range(side,-1,1))throw Error('三角形の頂点と面の応答を確認してください');
   const normal=cross(minus(b,a),minus(c,a)),mag=Math.hypot(...normal);
   if(!Number.isFinite(mag)||mag<1e-16)throw Error('面積ゼロの三角形は計算できません');
   const center=scale(sum(sum(a,b),c),1/3);
   area+=mag/2;origin=sum(origin,scale(center,mag/2));
   return {a,b,c,side,center,area:mag/2,n:spin(scale(normal,1/mag))};
  });
  origin=scale(origin,1/area);
  const k=custom?1:Math.sqrt(A/area);
  const point=p=>spin(scale(minus(p,origin),k));
  const I=Array.from({length:3},()=>[0,0,0]);
  for(const f of faces){
   f.a=point(f.a);f.b=point(f.b);f.c=point(f.c);f.center=point(f.center);f.area*=k*k;
   // Exact area integral of r_i r_j via barycentric moments.
   const m=f.area*M/(12*A);
   for(const p of [f.a,f.b,f.c,scale(f.center,3)]){
    const d=dot(p,p);
    for(let i=0;i<3;i++)for(let j=0;j<3;j++)I[i][j]+=m*((i===j?d:0)-p[i]*p[j]);
   }
  }
  return {kind:g.kind,faces,area:custom?area:A,mass:custom?area*M/A:M,inertia:I,com:[0,0,0],origin:scale(origin,k),
   absorb:g.absorb,reflect:Math.min(1-g.absorb,g.reflect),contrast:g.contrast};
 }
 function reflectivity(body,face,action){
  return body.reflect+face.side*action*body.contrast*Math.min(body.reflect,1-body.absorb-body.reflect);
 }
 // Project parallel to d. Split at vertices and projected edge crossings.
 // Within each resulting trapezoid the ordered list of thin sheets is
 // constant for non-intersecting triangle interiors. Centroid quadrature
 // integrates the linear moment arm exactly there.
 const cache=new WeakMap();
 function project(body,d){
  const old=cache.get(body);
  if(old&&d[0]===old.d[0]&&d[1]===old.d[1]&&d[2]===old.d[2])return old.cells;
  const l=Math.hypot(d[0],d[2]),u=l>1e-10?[d[2]/l,0,-d[0]/l]:[1,0,0];
  const v=cross(d,u),edges=[],cuts=[],cells=[];
  function side(p,q,f){
   if(q[0]<p[0])[p,q]=[q,p];
   const dx=q[0]-p[0];
   if(dx>1e-14)edges.push({x:p[0],y:p[1],end:q[0],m:(q[1]-p[1])/dx,f,mid:0});
  }
  function uv(p){
   const x=dot(u,p);cuts.push(x);return [x,dot(v,p)];
  }
  for(const face of body.faces){
   const n=face.n,h=dot(d,n);
   if(Math.abs(h)<1e-12)continue;
   const f={face,h,offset:dot(face.a,n)/h,a:-dot(u,n)/h,b:-dot(v,n)/h};
   const p=uv(face.a),q=uv(face.b),r=uv(face.c);
   side(p,q,f);side(q,r,f);side(r,p,f);
  }
  for(let i=0;i<edges.length;i++){
   const a=edges[i];
   for(let j=0;j<i;j++){
    const b=edges[j];
    if(a.m===b.m||a.end<=b.x||b.end<=a.x)continue;
    const x=a.x+(b.y-a.y+b.m*(a.x-b.x))/(a.m-b.m);
    if(x>a.x&&x<b.end&&x>b.x&&x<a.end)cuts.push(x);
   }
  }
  cuts.sort((a,b)=>a-b);
  const lines=[],stack=new Set();
  for(let i=1;i<cuts.length;i++){
   const width=cuts[i]-cuts[i-1];
   if(width<1e-14)continue;
   const mid=(cuts[i]+cuts[i-1])/2;
   lines.length=0;stack.clear();
   for(const e of edges)if(e.x<mid&&mid<e.end){
    e.mid=e.y+e.m*(mid-e.x);lines.push(e);
   }
   lines.sort((a,b)=>a.mid-b.mid);
   for(let j=1;j<lines.length;j++){
    const a=lines[j-1],b=lines[j],height=b.mid-a.mid;
    if(!stack.delete(a.f))stack.add(a.f);
    if(!stack.size||height<1e-14)continue;
    const du=width*width*(b.m-a.m)/(12*height),x=mid+du,y=(a.mid+b.mid+du*(a.m+b.m))/2;
    const path=[];
    for(const f of stack){
     const z=f.offset+f.a*x+f.b*y;
     path.push({face:f.face,h:f.h,z,
      x:x*u[0]+y*v[0]+z*d[0],y:x*u[1]+y*v[1]+z*d[1],p:x*u[2]+y*v[2]+z*d[2]});
    }
    if(path.length>1)path.sort((a,b)=>a.z-b.z);
    cells.push({area:width*height,path});
   }
  }
  cache.set(body,{d,cells});
  return cells;
 }
 function load(body,dir,flux,action=0){
  if(!vec(dir)||Math.abs(Math.hypot(...dir)-1)>1e-7||!range(flux,0,1e14)||!range(action,-1,1))
   throw Error('伝搬の単位方向、光量、応答を確認してください');
  const d=scale(dir,1/Math.hypot(...dir)),force=[0,0,0],torque=[0,0,0];
  let hit=0,abs=0,reflect=0,transmit=0;
  if(flux>0)for(const cell of project(body,d)){
   let power=cell.area*flux;
   hit+=power;
   for(const t of cell.path){
    const r=reflectivity(body,t.face,action),n=t.face.n;
    const absorbed=body.absorb*power,reflected=r*power;
    abs+=absorbed;reflect+=reflected;
    const a=K*absorbed,b=K*2*t.h*reflected;
    const fx=a*d[0]+b*n[0],fy=a*d[1]+b*n[1],fz=a*d[2]+b*n[2];
    force[0]+=fx;force[1]+=fy;force[2]+=fz;
    torque[0]+=1000*(t.y*fz-t.p*fy);
    torque[1]+=1000*(t.p*fx-t.x*fz);
    torque[2]+=1000*(t.x*fy-t.y*fx);
    power*=Math.max(0,1-body.absorb-r);
    if(power===0)break;
   }
   transmit+=power;
  }
  return {force,torque,hit,abs,reflect,transmit};
 }
 return {build,load,reflectivity,kinds,names,defaults};
})();
if(typeof module!=='undefined')module.exports=EvoFaces;
