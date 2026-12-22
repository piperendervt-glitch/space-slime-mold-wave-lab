/* Optical navigation playback. All geometry is a view of solver samples. */
function navView(canvas,stage,run,key){
 'use strict';
 const array=stage==='array',rows=run.rows,TAU=Math.PI*2;
 if(run.world){
  const globe=cosmos(canvas),n=720;
  let lap=-1;
  const mm=p=>p.map(x=>x*1000);
  function chunk(i){
   return {world:run.world,radius:run.radius,duration:run.period,
    summary:[{max:1000*run.max.x,baseMax:1000*run.max.dead}],
    rows:rows.slice(n*i,n*(i+1)+1).map((r,k)=>({t:r.t,phase:(run.world==='earth'?Math.PI:0)+TAU*k/n,
     units:[{id:1,origin:[0,0,0],p:mm(r.p),base:mm(r.deadP)}]}))};
  }
  return {home:globe.home,dispose:globe.dispose,draw(i){
   const j=Math.min(run.laps-1,Math.floor(i/n));
   if(j!==lap){lap=j;globe.update(chunk(j),j?chunk(j-1):null)}
   return globe.frame(i-j*n,1).factor;
  }};
 }
 const V=(...a)=>new T.Vector3(...a),scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,800);
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
 const teal=0x68f5d8,amber=0xffbb6d,blue=0x74bcff,purple=0xc49aff;
 const make=(o,parent=scene)=>{parent.add(o);return o};
 function line(points,color,opacity=1,parent=scene){
  const g=new T.BufferGeometry().setFromPoints(points.map(p=>V(...p)));
  return make(new T.Line(g,new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false})),parent);
 }
 function mesh(g,color,parent=scene,opacity=1){
  const mat=new T.MeshStandardMaterial({color,roughness:.5,metalness:.25,opacity,transparent:opacity<1,depthWrite:opacity===1});
  return make(new T.Mesh(g,mat),parent);
 }
 function ball(color,r){
  const a=make(new T.Mesh(new T.SphereGeometry(r,20,12),new T.MeshBasicMaterial({color})));
  const halo=make(new T.Mesh(new T.SphereGeometry(r*2.1,20,12),new T.MeshBasicMaterial({color,opacity:.16,transparent:true,depthWrite:false,blending:T.AdditiveBlending})),a);
  return a;
 }
 function box(s,c,parent){
  const e=new T.EdgesGeometry(new T.BoxGeometry(...s));
  return make(new T.LineSegments(e,new T.LineBasicMaterial({color:c,transparent:true,opacity:.84})),parent);
 }
 const cloud=[];
 let seed=723;
 const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 for(let i=0;i<2800;i++)cloud.push(V(rand()-.5,rand()-.5,rand()-.5).normalize().multiplyScalar(345));
 make(new T.Points(new T.BufferGeometry().setFromPoints(cloud),new T.PointsMaterial({size:1.2,opacity:.45,color:0x88bfe1,transparent:true})));
 make(new T.HemisphereLight(0xddedff,0x7999c0,1.8));
 make(new T.DirectionalLight(0xdafcff,2)).position.set(6,3,-5);
 const main=make(new T.Group()),focus=make(new T.Group()),markers=[];
 let redraw,up,center,extent;
 const unit=V(0,0,1);
 function link(c,alpha){
  const l=line([[0,0,0],[0,0,1]],c,alpha);
  return (a,b)=>{
   const d=b.clone().sub(a);
   l.position.copy(a);l.scale.z=d.length();l.quaternion.setFromUnitVectors(unit,d.normalize());
  };
 }
 if(!array){
  // The beam is parallel to +Z. Lateral displacement is magnified, while
  // the 4x4 receiver glyph and the marked aperture keep a fixed display size.
  up=V(0,1,0);
  const length=Math.max(100,run.summary[key].z,run.summary.fixed.z),zscale=141/length;
  center=V(0,0,70);extent=168;
  const point=(p,x=p[0])=>[x*2.65,p[1]*2.65,p[2]*zscale];
  const beam=make(new T.Group());
  const fieldPlane=new T.ShaderMaterial({
   transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
   uniforms:{flatField:{value:run.scenario==='uniform'},power:{value:1}},
   vertexShader:'varying vec2 p; void main(){p=uv-0.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
   fragmentShader:'varying vec2 p; uniform bool flatField; uniform float power; void main(){float r=length(p)*2.;float g=flatField?0.6:exp(-3.4*r*r);vec3 c=mix(vec3(.07,.26,.97),vec3(.06,.91,.95),g);gl_FragColor=vec4(c,.033*g*power*(1.-smoothstep(.93,1.,r)));}'
  });
  const cross=new T.PlaneGeometry(129,129);
  for(let i=0;i<=24;i++)make(new T.Mesh(cross,fieldPlane),beam).position.z=i*6;
  for(let x=-84;x<=84;x+=12)line([[x,-24,-16],[x,-24,163]],0x4d90b8,.22);
  for(let z=-12;z<=161;z+=12)line([[-90,-24,z],[90,-24,z]],0x4d90b8,.22);
  for(let i=0;i<=5;i++){
   const z=i*28.2;
   line(Array.from({length:65},(_,k)=>[13.25*Math.sin(TAU*k/64),13.25*Math.cos(TAU*k/64),z]),teal,.26);
   line(Array.from({length:65},(_,k)=>[33*Math.sin(TAU*k/64),33*Math.cos(TAU*k/64),z]),blue,.14,beam);
  }
  for(const x of [-13.25,13.25])line([[x,0,0],[x,0,141]],teal,.45);
  line([[0,0,-6],[0,0,157]],blue,.6);
  const actual=line(rows.map(r=>point(r[key].p)),teal),off=line(rows.map(r=>point(r.fixed.p)),amber,.9);
  line(rows.map(r=>point(r[key].p)),teal,.19);line(rows.map(r=>point(r.fixed.p)),amber,.18);
  const control=ball(amber,1.15),estimate=ball(purple,1.12),crosshair=link(purple,.85);
  estimate.visible=run.scenario!=='uniform';
  box([20.2,20.2,2.6],teal,main);
  const cells=[];
  for(let j=0;j<16;j++){
   const x=(j%4-1.5)*4.93,y=((j>>2)-1.5)*4.93;
   const cell=mesh(new T.BoxGeometry(4.58,4.58,.82),teal,main);
   cell.position.set(x,y,-.68);cells.push(cell);
   const back=mesh(new T.BoxGeometry(4.6,4.6,.6),0xc3a46b,main);
   back.position.set(x,y,.88);
  }
  for(const x of [-1,1])for(const y of [-1,1])mesh(new T.BoxGeometry(.48,.48,2.9),0xafd9fa,main).position.set(x*10,y*10,0);
  const arrow=make(new T.ArrowHelper(unit,V(),19,0xffae55,3,1.8));
  redraw=i=>{
   const r=rows[i],v=r[key],max=Math.max(...v.readings,.00001);
   beam.position.x=2.65*r.offset;fieldPlane.uniforms.power.value=r.watts/2;
   for(let j=0;j<16;j++){
    const g=v.readings[j]/max;
    cells[j].material.color.setHSL(.64-.53*g,.9,.28+.35*g);
   }
   main.position.set(...point(v.p));control.position.set(...point(r.fixed.p));
   estimate.position.set(...point(v.p,v.estimate));estimate.position.y+=.8;estimate.position.z-=2;
   crosshair(main.position,estimate.visible?estimate.position:main.position);
   actual.geometry.setDrawRange(0,i+1);off.geometry.setDrawRange(0,i+1);
   const force=V(...v.f);
   arrow.position.copy(main.position);arrow.setDirection(force.normalize());arrow.setLength(20,3,1.8);
  };
 }else{
  up=V(0,0,1);extent=6.3;center=V(0,0,1.27);
  for(let j=-6;j<=6;j++){
   line([[j/2,-3,-.76],[j/2,3,-.76]],blue,.22);
   line([[-3,j/2,-.76],[3,j/2,-.76]],blue,.22);
  }
  const loc=p=>V(...p);
  const sources=run.sources.map(p=>{const o=ball(amber,.077);o.position.copy(loc(p));return [o,link(amber,.52),link(amber,.52)]});
  const actual=line(rows.map(r=>r.truth),teal);
  line(rows.map(r=>r.truth),teal,.24);
  const cubes=[main,focus];
  for(const obj of cubes){
   box([.22,.22,.22],teal,obj);
   mesh(new T.BoxGeometry(.208,.208,.208),0x228ca9,obj);
   for(const s of [-1,1])for(let j=0;j<3;j++){
    const dims=[.17,.17,.17];dims[j]=.009;
    const face=mesh(new T.BoxGeometry(...dims),j===2?0xffbf70:0x8cd8db,obj);
    face.position.setComponent(j,s*.11);
   }
  }
  const rope=link(teal,1),err=link(purple,.96);
  const guess=ball(purple,.053),truth=ball(teal,.038);
  redraw=i=>{
   const r=rows[i],pos=r[key];
   cubes[1].visible=key==='pair';cubes[0].scale.z=key==='one'?.14:1;
   main.position.copy(loc(key==='pair'?r.ends[0]:r.truth));focus.position.copy(loc(key==='pair'?r.ends[1]:r.truth));
   rope(main.position,focus.position);truth.position.copy(loc(r.truth));
   for(const [source,left,right] of sources){left(source.position,main.position);right(source.position,focus.position)}
   guess.visible=!!pos;guess.position.copy(loc(pos||r.truth));err(truth.position,guess.position);
   actual.geometry.setDrawRange(0,i+1);
  };
 }
 const pointers=new Map(),abort=new AbortController();
 let yaw,pitch,zoom,last=-1,W=0,H=0,dirty=true;
 function home(){yaw=array?.44:-2.28;pitch=array?.43:.58;zoom=1;dirty=true}
 home();
 function draw(i){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  if(w!==W||h!==H){
   W=w;H=h;renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));renderer.setSize(w,h,false);dirty=true;
  }
  if(last===i&&!dirty)return;
  last=i;dirty=false;redraw(i);
  const half=extent/(2*zoom*Math.min(w,h*1.18));
  camera.left=-(camera.right=w*half);camera.bottom=-(camera.top=h*half);camera.updateProjectionMatrix();
  camera.up.copy(up);
  const a=Math.cos(pitch),x=Math.sin(yaw)*a,y=Math.cos(yaw)*a,z=Math.sin(pitch);
  camera.position.copy(array?V(x,-y,z):V(x,z,y)).multiplyScalar(242).add(center);
  camera.lookAt(center);renderer.render(scene,camera);
 }
 const on=(name,fn)=>canvas.addEventListener(name,fn,{signal:abort.signal,passive:false});
 const distance=()=>{const [a,b]=pointers.values();return Math.hypot(a[0]-b[0],a[1]-b[1])||1};
 function scale(k){zoom=Math.max(.45,Math.min(4,zoom*k));dirty=true}
 on('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY])});
 on('pointermove',e=>{
  const old=pointers.get(e.pointerId);if(!old)return;
  const d=pointers.size===2?distance():0;
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  if(d)scale(distance()/d);
  else{yaw-=.008*(e.clientX-old[0]);pitch=Math.max(-1.5,Math.min(1.5,pitch+.007*(e.clientY-old[1])));dirty=true}
 });
 for(const k of ['pointerup','pointercancel','lostpointercapture'])on(k,e=>pointers.delete(e.pointerId));
 on('wheel',e=>{e.preventDefault();scale(Math.exp(-e.deltaY*.0018))});
 function dispose(){
  abort.abort();const resources=new Set();
  scene.traverse(o=>{if(o.geometry)resources.add(o.geometry);if(o.material)resources.add(o.material)});
  resources.forEach(r=>r.dispose());renderer.dispose();renderer.forceContextLoss();
 }
 return {draw,home,dispose};
}
