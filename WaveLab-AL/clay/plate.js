/* Two phase screens in Studio tile order. Height changes alter phase, not the
   inertial model. Force is the instantaneous fixed-attitude optical load. */
const ClayPlate=(()=>{
'use strict';
const P=typeof FlightPhysics!=='undefined'?FlightPhysics:require('../../WaveLab-Studio/physics.js');
const N=16, FACE=20, PITCH=FACE/N, SCALE=FACE/51.2, DEPTH=3.2*SCALE, GAP=5.6*SCALE;
const ZERO=[0,0,0],Q=[0,0,0,1],GOAL=.15;
const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const idx=(x,y,l)=>256*l+16*((x>>2)+4*(y>>2))+(x&3)+4*(y&3);
const slot=(v)=>Math.floor(clamp(v/PITCH+8,0,15.999999));
const cell=(i)=>(i-7.5)*PITCH, bottom=l=>(l-.5)*GAP-.42;

// A 4×4 tile has no sample to distinguish the +2 and −2 spatial harmonics.
// The legacy FFT calls the shared bin −2. Split it symmetrically before
// angular cutoffs, including the corner where both components are ambiguous.
// Four direction tables use exactly the same complex screen transfer.
function simulate({h,angle=0,watts=2,target=1}){
 if(h?.length!==512||!Array.from(h).every(x=>Number.isFinite(x)&&x>=0&&x<=1)||
    !Number.isFinite(angle)||Math.abs(angle)>60||!Number.isFinite(watts)||watts<0||watts>5||
    ![-1,1].includes(target))throw Error('位相板の形状または照射条件を確認してください。');
 const c={...P.defaults,solar:false,gravity:false,gg:false,free:false,beam:true,beamAz:0,
          roll:0,pitch:0,yaw:0,tilt:angle,watts,comX:0,comY:0,comZ:0};
 const e=P.env(c,h),o=e.opt,force=[0,0,0],torque=[0,0,0],modes=new Map();
 let scatter=0,hit,abs,spot;
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const dx=o.dx.map((x,i)=>(i&3)===2?Math.abs(x)*sx:x);
  const dy=o.dy.map((y,i)=>(i>>2)===2?Math.abs(y)*sy:y);
  const r=P.loads({...e,opt:{...o,dx,dy}},0,ZERO,ZERO,Q,ZERO,true);
  for(let i=0;i<3;i++){force[i]+=r.force[i]*.25e9;torque[i]+=r.tor[i]*.25e12}
  hit=r.B;abs=r.abs;spot=r.spot;scatter+=r.scattered*.25;
  for(const beam of r.rays){
   if(beam.power<=0)continue;
   const key=beam.dir.join(',');
   if(!modes.has(key))modes.set(key,{...beam,power:0});
   modes.get(key).power+=beam.power*.25;
  }
 }
 const [fx,fy,fz]=force,rays=[...modes.values()].sort((a,b)=>b.power-a.power);
 const reflect=rays.find(r=>r.k===16)?.power||0;
 const out=rays.reduce((s,r)=>s+(r.k!==16?r.power:0),0);
 const passed=target*fx>=GOAL;
 const reason=passed?'横推力が目標に到達':!hit?'照射なし':target*fx<-1e-9?'目標と逆向き':'横推力が不足';
 const hint=!hit?'照射電力を上げてください。':passed?'角度や電力を変えて、同じ形で維持できる範囲を比べます。':
   (target>0?'−X':'＋X')+' 側を高くした段差を 4 セルごとに繰り返すと出射が偏ります。';
 return {passed,reason,hint,fx,fy,fz,force,torque,goal:GOAL,hit,out,reflect,abs,scatter,
         incident:e.beam,spot,rays};
}

function seed(id='blaze',randomSeed=603){
 const h=P.make('flat'),TAU=2*Math.PI;
 if(id==='random')return {h:P.make('random',randomSeed,33),angle:0,watts:2,target:1};
 for(let l=0;l<2;l++)for(let y=0;y<N;y++)for(let x=0;x<N;x++){
  const X=x-7.5,Y=y-7.5,r=Math.hypot(X,Y);
  const f=id==='blaze'?(3-x%4)/3*(l ? .56 : 1):
          id==='lens'?clamp(1-r*r/68)**1.3*(l ? .55 : 1):
          id==='wave'?clamp((x%4)/3+.2*Math.sin(.58*y+l))*(l ? .65 : 1):
          id==='ring' ? .5+.5*Math.cos(TAU*r/4.8+l*1.1):0;
  h[idx(x,y,l)]=f;
 }
 return {h,angle:0,watts:2,target:1};
}

// In repeat mode use the destination cell's own tile for every lookup,
// including bilinear interpolation at a seam. Keep each tile's original relief.
function coord(i,anchor){
 return anchor===undefined?clamp(i,0,15):(anchor&12)+(i&3);
}
function sample(h,x,y,l,ax,ay){
 const xi=Math.floor(x),yi=Math.floor(y);
 const i=coord(xi,ax),j=coord(yi,ay),p=coord(xi+1,ax),q=coord(yi+1,ay);
 x-=xi;y-=yi;
 return (1-y)*((1-x)*h[idx(i,j,l)]+x*h[idx(p,j,l)])+
         y*((1-x)*h[idx(i,q,l)]+x*h[idx(p,q,l)]);
}

function weight(x,y,u,v,radius,repeat=false){
 let dx=x-u,dy=y-v;
 if(repeat){dx-=Math.round(dx/4)*4;dy-=Math.round(dy/4)*4}
 const d2=(dx**2+dy**2)/((radius+.4)**2);
 return d2<1?(1-d2)**2:0;
}

// All cells under a dab read the same snapshot. Reflections use the closer
// of two footprints, so the centre seam never receives two full-strength dabs.
function brush({h},{layer=0,tool='raise',radius=2,strength=.5,mirror=false,repeat=false},point,previous){
 if(!point||!strength)return false;
 if(!['raise','lower','smooth','flatten','drag'].includes(tool))return false;
 const p=previous||point,dx=(point.x-p.x)/PITCH,dy=(point.y-p.y)/PITCH,d=Math.hypot(dx,dy);
 if(tool==='drag'&&d<1e-7)return false;
 const steps=Math.max(1,Math.ceil(d/.48)),r=clamp(radius,1,6),s=clamp(strength);
 // Integrate along arc length instead of accumulating input events. Always
 // give the first tap a full imprint, even if the pointer never moves.
 const flow=previous&&d>1.e-6?Math.min(1,d/(steps*.48)):1;
 let changed=false;
 for(let k=1;k<=steps;k++){
  const u=p.x/PITCH+7.5+dx*k/steps,v=p.y/PITCH+7.5+dy*k/steps;
  const old=h.slice();
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const flip=!repeat&&mirror&&Math.abs(x-(15-u))<Math.abs(x-u);
   const center=flip?15-u:u;
   const a=weight(x,y,center,v,r,repeat);
   if(!a)continue;
   const i=idx(x,y,layer),base=old[i],ax=repeat?x:undefined,ay=repeat?y:undefined;
   let val;
   if(tool==='raise'||tool==='lower')val=base+(tool==='raise'?1:-1)*s*a*flow*.48;
   if(tool==='flatten')val=base+(sample(old,center,v,layer,ax,ay)-base)*s*a*flow;
   if(tool==='smooth'){
    let mean=0;
    for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++)
     mean+=old[idx(coord(x+b,ax),coord(y+c,ay),layer)]/9;
    val=base+(mean-base)*s*a*flow;
   }
   if(tool==='drag'){
    const f=s*a/steps;
    val=sample(old,x-(flip?-dx:dx)*f,y-dy*f,layer,ax,ay);
   }
   h[i]=clamp(val);
   if(h[i]!==base)changed=true;
  }
 }
 return changed;
}

function create(T,group){
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),M=new T.Matrix4();
 const material=(color,roughness,metalness)=>new T.MeshStandardMaterial({color,roughness,metalness});
 const solid=(o,g,m)=>{const mesh=new T.Mesh(g,m);o.add(mesh);return mesh};
 const placement=(obj,x,y,z)=>{obj.position.set(x,y,z);return obj};
 const basic=(color,opacity=1,front=false)=>new T.MeshBasicMaterial({
  color,transparent:opacity<1||front,opacity,depthWrite:!front&&opacity===1,depthTest:!front});
 // No geometry rebuilds during a stroke. Gold and backing plates are decorated
 // representations of the samples. The two phase planes are spaced by 5.6 mm.
 function pillar(){
  const pos=[],colors=[];
  function tri(a,b,c,tint){pos.push(...a,...b,...c);for(let j=0;j<3;j++)colors.push(...tint)}
  function octagon(r,z){
   const q=r-.045;
   return [[-q,-r,z],[q,-r,z],[r,-q,z],[r,q,z],[q,r,z],[-q,r,z],[-r,q,z],[-r,-q,z]];
  }
  const base=octagon(.498,0),rim=octagon(.498,.92),cap=octagon(.455,1);
  function band(a,b,tint){
   for(let i=0;i<8;i++){
    const j=(i+1)%8;tri(a[i],a[j],b[j],tint);tri(a[i],b[j],b[i],tint);
   }
  }
  band(base,rim,[.64,.54,.38]);band(rim,cap,[1.16,1.16,1.23]);
  for(let k=1;k<7;k++)tri(cap[0],cap[k],cap[k+1],[1,1,1]);
  const geom=new T.BufferGeometry();
  geom.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  geom.computeVertexNormals();
  return geom;
 }
 const pillarGeom=pillar(),mat=material(0xffffff,.43,.19);
 mat.vertexColors=true;
 const holderMat=material(0x35455a,.39,.43),edgeMat=material(0xa6d1d2,.25,.6);
 const layers=[0,1].map(l=>{
  const body=new T.Group();group.add(body);
  const base=placement(solid(body,new T.BoxGeometry(20.25,20.25,.32),holderMat),0,0,bottom(l)-.16);
  placement(solid(body,new T.BoxGeometry(20.18,20.18,.05),edgeMat),0,0,bottom(l)-.345);
  const cells=new T.InstancedMesh(pillarGeom,mat,256);
  cells.instanceMatrix.setUsage(T.DynamicDrawUsage);
  cells.boundingSphere=new T.Sphere(V(),16);
  body.add(cells);
  const line=placement(new T.LineSegments(new T.EdgesGeometry(base.geometry),
   new T.LineBasicMaterial({color:l?0x8ccaff:0x68e9da,transparent:true,opacity:.63})),0,0,bottom(l)-.16);
  body.add(line);
  return {body,base,cells};
 });
 // Very thin registration marks on the edge of each 4×4 tile.
 for(const [l,{body}] of layers.entries()){
  const segs=[];
  for(let k=-2;k<=2;k++)for(const s of [-1,1]){
   const a=k*5,b=s*10.14,z=bottom(l);
   segs.push(V(a,b,z),V(a,b,z-.3),V(b,a,z),V(b,a,z-.3));
  }
  body.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(segs),
              new T.LineBasicMaterial({color:0x8ef6ea})));
 }
 const pointShape=new T.SphereGeometry(1,12,8);
 const lineShape=new T.CylinderGeometry(1,1,1,10),headShape=new T.ConeGeometry(1,1,16);
 const up=V(0,1,0);
 function beam(color,alpha,motion=false){
  const body=new T.Group();group.add(body);
  const shaft=solid(body,lineShape,basic(color,alpha*.86,true));
  const shine=solid(body,lineShape,basic(color,alpha*.13,true));
  const tip=solid(body,headShape,basic(color,alpha,true));
  const dots=motion?[0,1,2].map(()=>solid(body,pointShape,basic(0xe1fbff,alpha*.99,true))):[];
  for(const child of body.children)child.renderOrder=6;
  let span=0;
  function show(origin,dir,len,w){
   body.visible=true;
   body.position.copy(origin);
   body.quaternion.setFromUnitVectors(up,dir);
   const head=Math.min(.32*len,.38+5*w);
   span=len-head;
   tip.scale.set(w*3.1,head,w*3.1);tip.position.y=len-.5*head;
   shaft.scale.set(w,span,w);shaft.position.y=span*.5;
   shine.scale.set(w*2.5,span,w*2.5);shine.position.y=span*.5;
   for(const dot of dots)dot.scale.set(w*1.4,w*2.6,w*1.4);
  }
  function tick(time){
   if(!body.visible||!dots.length)return;
   for(const [i,dot] of dots.entries())dot.position.y=((time*.44+i/3)%1)*span;
  }
  return {body,show,tick};
 }
 const input=beam(0x67c9ff,1,true),load=beam(0xff9267,1);
 const transmitted=[1,.73,.52,.45].map(a=>beam(0x5effcf,a,true));
 const beams=[input,load,...transmitted];
 function vectors(result,visible){
  for(const a of beams)a.body.visible=false;
  if(!visible||!result?.hit)return;
  const vec=V(...result.incident);
  const p=V(...result.spot).multiplyScalar(1000*SCALE);
  // Offset the arrows for legibility. Their directions are exact. Each moving
  // pulse advances from the shaft tail toward the head, even at negative tilt.
  input.show(p.clone().addScaledVector(vec,-9.35),vec,9.35,.087);
  const F=V(...result.force),mag=F.length();
  if(mag>1e-12)load.show(p.clone().add(V(1.48,0,.14)),F.normalize(),Math.min(10,4.0+2.05*Math.sqrt(mag)),.117);
  const top=result.rays.filter(r=>r.k!==16&&r.power>result.hit*.024).slice(0,4);
  top.forEach((r,i)=>{
   const amp=Math.sqrt(r.power/result.hit);
   transmitted[i].show(p.clone().add(V(-.7,0,.12)),V(...r.dir),6+amp*4.7,.036+.075*amp);
  });
 }
 const tint=new T.Color(),low=new T.Color(0xa96537),high=new T.Color(0xffe6a2);
 const blueLow=new T.Color(0x1a546b),blueHigh=new T.Color(0x65bfd3);
 const height=h=>.106+DEPTH*h;
 function render(data,{layer=0,result=null,arrows=true}={}){
  const h=data.h;
  for(const [l,{body,cells}] of layers.entries()){
   // When sculpting the bottom layer, cut away the upper one so a stroke
   // always lands on a visible surface. Both still enter the solver.
   body.visible=l<=layer;
   if(!body.visible)continue;
   for(let y=0;y<N;y++)for(let x=0;x<N;x++){
    const k=idx(x,y,l),v=h[k],i=x+y*N;
    const s=PITCH*((x%4===0||x%4===3) ? .95 : .985);
    const t=PITCH*((y%4===0||y%4===3) ? .95 : .985);
    M.makeScale(s,t,height(v)).setPosition(cell(x),cell(y),bottom(l));
    cells.setMatrixAt(i,M);
    tint.copy(l===layer?low:blueLow).lerp(l===layer?high:blueHigh,.12+.88*v);
    const rim=Math.max(sample(h,x-1,y,l),sample(h,x+1,y,l),sample(h,x,y+1,l),sample(h,x,y-1,l));
    tint.multiplyScalar(1-.23*Math.max(0,rim-v));
    cells.setColorAt(i,tint);
   }
   cells.instanceMatrix.needsUpdate=true;cells.instanceColor.needsUpdate=true;
  }
  vectors(result,arrows);
 }
 function pick(raycaster,data,{layer=0}={}){
  group.updateWorldMatrix(true,true);
  const {cells,base}=layers[layer];
  const hit=raycaster.intersectObjects([cells,base],false)[0];
  if(!hit)return null;
  const p=group.worldToLocal(hit.point);
  p.x=clamp(p.x,-10,10);p.y=clamp(p.y,-10,10);
  return p;
 }
 const rings=[1,.58].map(alpha=>{
  const o=new T.Group();group.add(o);
  const ring=solid(o,new T.RingGeometry(.982,1.018,72),basic(0xb5fff5,alpha,true));
  ring.material.side=T.DoubleSide;ring.renderOrder=12;
  const dot=solid(o,pointShape,basic(0xe1fff8,alpha,true));
  dot.scale.setScalar(.102);dot.renderOrder=12;
  o.visible=false;
  return {o,ring};
 });
 const highlights=new T.InstancedMesh(new T.PlaneGeometry(PITCH*.86,PITCH*.86),
    new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.46,side:T.DoubleSide,
                            depthTest:false,depthWrite:false,blending:T.AdditiveBlending}),256);
 highlights.frustumCulled=false;highlights.renderOrder=11;
 highlights.visible=false;group.add(highlights);
 function hover(data,{layer=0,radius=2,mirror=false,repeat=false,tool='raise'},point){
  for(const {o} of rings)o.visible=false;
  highlights.visible=false;
  if(!point)return;
  const r=clamp(radius,1,6),u=point.x/PITCH+7.5,v=point.y/PITCH+7.5;
  const h=data.h;
  for(let i=0;i<(!repeat&&mirror&&Math.abs(point.x)>.005?2:1);i++){
   const {o,ring}=rings[i],x=i?-point.x:point.x;
   o.position.set(x,point.y,i?bottom(layer)+height(h[idx(slot(x),slot(point.y),layer)]):point.z);
   ring.scale.setScalar(PITCH*r);o.visible=true;
  }
  let count=0;
  for(let y=0;y<N;y++)for(let x=0;x<N;x++){
   const a=Math.max(weight(x,y,u,v,r,repeat),!repeat&&mirror?weight(x,y,15-u,v,r):0);
   if(a<.02)continue;
   const z=bottom(layer)+height(h[idx(x,y,layer)]);
   M.makeTranslation(cell(x),cell(y),z+.012);
   highlights.setMatrixAt(count,M);
   tint.setHex(tool==='lower'?0xff7454:0x58fff5).multiplyScalar(a);
   highlights.setColorAt(count++,tint);
  }
  highlights.count=count;highlights.visible=count>0;
  highlights.instanceMatrix.needsUpdate=true;
  if(count)highlights.instanceColor.needsUpdate=true;
 }
 return {render,pick,hover,brush,tick:t=>{for(const ray of beams)ray.tick(t)}};
}
return {seed,simulate,create,brush,idx,GOAL};
})();
if(typeof module!=='undefined')module.exports=ClayPlate;
