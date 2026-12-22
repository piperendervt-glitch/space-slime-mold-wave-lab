// SW29. Orthogonal, opaque, two-sided squares. Geometry in units of 50 mm.
// Partition the incident beam into polygons with identical specular itineraries.
const Optics29=(()=>{
'use strict';
const axes=[0,1,2],side=.05,c=299792458,tiny=1e-11;
const V=(a,x=1)=>axes.map(i=>i===a?x:0), add=(a,b)=>a.map((x,i)=>x+b[i]);
const mul=(a,t)=>a.map(x=>x*t), sub=(a,b)=>add(a,mul(b,-1));
const norm=v=>Math.hypot(...v), unit=v=>mul(v,1/norm(v));
const cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a];
const catalog={
 plate:['単板','基準',[[2,0]]],
 edge2:['2枚・辺で結合','L 字',[[0,-.5],[2,-.5]]],
 cross2:['2枚・中央で交差','十字',[[0,0],[2,0]]],
 corner3:['3枚・辺で結合','三面角',[[0,-.5],[1,-.5],[2,-.5]]],
 cross3:['3枚・中央で交差','三軸交差',[[0,0],[1,0],[2,0]]],
 cube:['6枚・立方体','閉じた六面',axes.flatMap(i=>[[i,-.5],[i,.5]])]
};
const average=vs=>mul(vs.reduce(add,[0,0,0]),1/vs.length);
function geometry(id){
 const [label,short,faces]=catalog[id],com=average(faces.map(([i,z])=>V(i,z)));
 return {id,label,short,faces,com,grams:10*faces.length};
}
function clip(poly,fn){
 const out=[];
 if(!poly.length)return out;
 let a=poly.at(-1),fa=fn(a);
 for(const b of poly){
  const fb=fn(b);
  if((fa>0)!==(fb>0))out.push(add(a,mul(sub(b,a),fa/(fa-fb))));
  if(fb<=0)out.push(b);
  a=b;fa=fb
 }
 return out
}
function patch(poly,axis){
 const o=poly[0];let A=0,M=[0,0,0];
 for(let i=2;i<poly.length;i++){
  const a=poly[i-1],b=poly[i],area=.5*Math.abs(cross(sub(a,o),sub(b,o))[axis]);
  A+=area;M=add(M,mul(add(add(o,a),b),area/3))
 }
 return {area:A,center:A>tiny?mul(M,1/A):o};
}
function solve(id,direction,rho=.65,flux=1361,collect=false){
 if(!catalog[id]||!(rho>=0&&rho<=1&&flux>=0)||!Number.isFinite(flux)||direction.length!==3||
    !direction.every(Number.isFinite)||norm(direction)<tiny)throw Error('invalid beam');
 const body=geometry(id),{faces,com,grams}=body;
 const d=unit(direction.map(x=>Math.abs(x)<1e-13?0:x)),neg=mul(d,-1);
 const lookup=(axis,z)=>faces.findIndex(([i,s])=>i===axis&&s===z);
 const zero=()=>[0,0,0], detail=faces.map(()=>({direct:0,total:0,force:zero(),torque:zero(),area:0}));
 const rays=[],tiles=[];
 let power=0,heat=0,escaped=0,intercept=0,returned=0,projection=0,force=zero(),torque=zero(),outP=zero(),inL=zero(),outL=zero(),maxHits=0;
 const moment=(p,F)=>cross(mul(sub(p,com),50),F);
 // All mirrors in a model are either outer walls or central dividers. A
 // nonempty ray can hit each orientation at most once before escaping.
 function walk(poly,axis,k,weight,hits){
  if(poly.length<3)return;
  // Split on central dividers so the next candidate in any direction is
  // constant across each subpatch. Splitting edges have zero projected area.
  let parts=[poly];
  for(const j of axes)if(j!==axis&&lookup(j,0)>=0){
   parts=parts.flatMap(u=>[clip(u,v=>v[j]),clip(u,v=>-v[j])]).filter(u=>u.length>=3)
  }
  for(const part of parts){
   const m=patch(part,axis);if(m.area<tiny)continue;
   const candidates=[];
   for(const j of axes){
    if(!k[j])continue;
    const z=(lookup(j,0)>=0&&m.center[j]*Math.sign(k[j])< -tiny)?0:Math.sign(k[j])*.5;
    const time=p=>(z-p[j])/k[j];
    candidates.push({j,z,time})
   }
   for(const target of candidates){
    let u=part;
    for(const other of candidates)if(other!==target)u=clip(u,v=>target.time(v)-other.time(v));
    if(u.length<3)continue;
    const region=patch(u,axis);
    if(region.area<tiny)continue;
    const next=u.map(v=>add(v,mul(k,target.time(v))));
    const wall=lookup(target.j,target.z);
    const area=region.area*Math.abs(k[axis])*side**2;
    if(wall!==-1){
     hit(wall,next,k,area,weight,hits)
    }else if(hits>0){
     leave(area*weight,k,region.center)
    }
   }
  }
 }
 function leave(W,k,p){
  const v=mul(k,W*1e9/c);
  escaped+=W;outP=add(outP,v);outL=add(outL,moment(p,v));
  if(norm(add(k,d))<1e-9)returned+=W
 }
 function hit(i,poly,k,area,weight,hits){
  if(hits>=3)throw Error('invalid encounter sequence');
  const [axis,z]=faces[i], bounced=k.slice();bounced[axis]*=-1;
  const point=patch(poly,axis).center, W=area*weight, net=mul(sub(k,mul(bounced,rho)),W*1e9/c),tau=moment(point,net);
  if(!hits){
   power+=W;projection+=area;
   detail[i].direct+=W;detail[i].area+=area;
   inL=add(inL,moment(point,mul(k,W*1e9/c)));
  }
  detail[i].total+=W;
  detail[i].force=add(detail[i].force,net);detail[i].torque=add(detail[i].torque,tau);
  heat+=W*(1-rho);intercept+=W;force=add(force,net);torque=add(torque,tau);
  maxHits=Math.max(maxHits,hits+1);
  if(collect&&W>tiny)tiles.push({face:i,depth:hits,poly,point,W});
  if(!rho)return;
  if(z!==0&&Math.sign(bounced[axis])===Math.sign(z))leave(W*rho,bounced,point);
  else walk(poly,axis,bounced,weight*rho,hits+1)
 }
 for(const axis of axes){
  if(!d[axis])continue;
  const z=-Math.sign(d[axis])*.5,origin=V(axis,z),i=lookup(axis,z);
  const square=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([x,y])=>add(origin,add(V((axis+1)%3,x*.5),V((axis+2)%3,y*.5))));
  if(i>=0)hit(i,square,d,side**2*Math.abs(d[axis]),flux,0);
  else walk(square,axis,d,flux,0);
 }
 if(collect){
  // Representative rays travel through the centres of first-hit subpatches.
  for(const tile of tiles.filter(t=>!t.depth)){
   const path=[add(tile.point,mul(neg,1.15)),tile.point];
   let q=tile.point,k=d.slice(),i=tile.face;
   for(let n=0;n<3&&rho>0;n++){
    k[faces[i][0]]*=-1;
    let s=Infinity,next=-1;
    for(const [j,[a,z]] of faces.entries()){
     if(!k[a]||j===i)continue;
     const t=(z-q[a])/k[a];
     if(t>1.e-8&&t<s&&add(q,mul(k,t)).every(x=>Math.abs(x)<=.5+tiny)){s=t;next=j}
    }
    q=add(q,mul(k,next<0?1.1:s));path.push(q);if(next<0)break;i=next
   }
   rays.push({path,W:tile.W})
  }
 }
 const errP=norm(sub(sub(mul(d,power*1e9/c),outP),force)),errL=norm(sub(sub(inL,outL),torque));
 const acceleration=mul(force,1/grams);  // nN/g = µm/s²
 return {...body,d,rho,flux,detail,power,projection,force,torque,heat,escaped,returned,intercept,acceleration,
         maxHits,rays,tiles,errP,errL,errW:Math.abs(power-escaped-heat)}
}
return {catalog,geometry,solve,unit,norm,cross,add,sub,mul,V};
})();
if(typeof module!=='undefined')module.exports=Optics29;
