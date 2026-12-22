/* Orthographic workbench for the radial tether network. All public points
   and edits are in the caller's displayed X/Y/Z frame. Only the renderer
   normalizes length. Magnitudes are visualized relative to each frame. */
function loomView(canvas,callbacks){
 'use strict';
 callbacks=callbacks||{};
 const V=(...p)=>new T.Vector3(...p),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const X=V(1,0,0),Y=V(0,1,0),Z=V(0,0,1),axes=[X,Y,Z];
 const colors=['#5ae7e4','#c5a0ff','#ffbd64'];
 const rgb=s=>new T.Color(s);
 const planes={xz:[0,2,1],xy:[0,1,2],yz:[1,2,0]};
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.01,2000);
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
 renderer.autoClear=false;
 const savedStyle=[canvas.style.background,canvas.style.touchAction,canvas.style.cursor];
 canvas.style.touchAction='none';
 if(!canvas.style.background)canvas.style.background='radial-gradient(ellipse at 52% 45%,#123149 0%,#08172a 51%,#030912 100%)';
 let opts={points:[],edges:[],tool:'move',selected:-1,anchor:-1,plane:'xz',slice:0,grid:1,
  snap:true,span:7.8,playback:false,tensions:null,accels:null};
 let width=1,height=1,dpi=1,unit=1,px=.01,yaw=.53,elev=.53,zoom=1,disconnected=false,raf=0;
 const center=V(),out=V(),right=V(),up=V(),pointers=new Map();
 let gesture=null,pinch=false,hover=null,skipHint=false;
 const listeners=[];
 function listen(event,fn,options){
  canvas.addEventListener(event,fn,options);
  listeners.push(()=>canvas.removeEventListener(event,fn,options));
 }
 function add(o){scene.add(o);o.frustumCulled=false;return o}
 function buffer(values,d=3){return new T.Float32BufferAttribute(values,d)}
 // Distant reference stars are decorative. The editor's grid moves with
 // the chosen work plane and is independent of the sky and its colours.
 let seed=610;
 const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const bg=new T.BufferGeometry(),stars=[];
 for(let i=0;i<940;i++)stars.push(2*random()-1,2*random()-1,random());
 bg.setAttribute('position',buffer(stars));
 const dots=add(new T.Points(bg,new T.ShaderMaterial({
  transparent:true,depthWrite:false,depthTest:false,blending:T.AdditiveBlending,uniforms:{ratio:{value:1}},
  vertexShader:`uniform float ratio;varying float shine;
   void main(){shine=position.z*position.z;gl_Position=vec4(position.xy,1.,1.);gl_PointSize=(1.3+2.2*shine)*ratio;}`,
  fragmentShader:`varying float shine;
   void main(){vec2 q=gl_PointCoord-.5;gl_FragColor=vec4(.66,.84,1.,(.061+.42*shine)*exp(-dot(q,q)*14.));}`
 })));
 dots.renderOrder=-100;
 const lattice={stepSize:{value:1},hColor:{value:rgb(colors[0])},vColor:{value:rgb(colors[2])}};
 const grid=add(new T.Mesh(new T.PlaneGeometry(80,80),new T.ShaderMaterial({
  uniforms:lattice,transparent:true,side:T.DoubleSide,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`varying vec2 q;
   void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 q;uniform float stepSize;uniform vec3 hColor,vColor;
   void main(){
    vec2 p=q/stepSize,s=max(fwidth(p),vec2(.000001));
    vec2 d=abs(fract(p+.5)-.5)/s;
    float nearLine=min(d.x,d.y),crossing=max(d.x,d.y);
    float blur=1.-smoothstep(.11,.46,max(s.x,s.y));
    float a=.21*(1.-smoothstep(.1,1.,nearLine))+.27*(1.-smoothstep(.5,1.95,crossing));
    vec2 axis=abs(p)/s;
    vec3 c=.43*(hColor*exp(-axis.y*axis.y*.88)+vColor*exp(-axis.x*axis.x*.88));
    c+=vec3(.31,.62,.80)*a*blur;
    float opacity=max(max(c.r,c.g),c.b);
    gl_FragColor=vec4(c/max(opacity,.001),opacity*exp(-.25*dot(q,q)));
   }`
 })));
 grid.renderOrder=-80;
 // Independent of world scale: markers stay selectable at long baselines.
 function instanced(geometry,material){
  let mesh;
  return count=>{
   if(!mesh||count>mesh.instanceMatrix.count){
    if(mesh){scene.remove(mesh);mesh.dispose()}
    const capacity=Math.max(16,2**Math.ceil(Math.log2(Math.max(1,count))));
    mesh=add(new T.InstancedMesh(geometry,material,capacity));
   }
   mesh.visible=count>0;mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
   if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
   return mesh;
  };
 }
 const pearl=new T.ShaderMaterial({
  vertexShader:`
   varying vec3 n,c;
   void main(){
    n=normalize(normalMatrix*normal);c=instanceColor;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
   }`,
  fragmentShader:`
   varying vec3 n,c;
   void main(){
    vec3 u=normalize(n);
    float rim=pow(1.-max(u.z,0.),2.);
    float shade=clamp(dot(u,normalize(vec3(-.4,.64,.55))),0.,1.);
    float glint=pow(max(dot(u,normalize(vec3(-.34,.47,.83))),0.),22.);
    float edge=pow(max(dot(u,normalize(vec3(.5,-.85,.21))),0.),4.);
    vec3 tint=pow(c,vec3(.4545));
    vec3 rgb=tint*(.29+.62*shade+.25*edge)+glint*vec3(.93,1.,1.)+rim*vec3(.65,.87,1.);
    gl_FragColor=vec4(rgb,1.);
   }`
 });
 const beads=instanced(new T.SphereGeometry(1,22,14),pearl);
 const halo=instanced(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,
  vertexShader:`varying vec2 v;varying vec3 tint;
   void main(){
    v=position.xy;tint=instanceColor;
    vec4 center=modelViewMatrix*instanceMatrix[3];
    center.xy+=position.xy*instanceMatrix[0][0]*4.;
    gl_Position=projectionMatrix*center;
   }`,
  fragmentShader:`varying vec2 v;varying vec3 tint;
   void main(){
    float light=.38*exp(-dot(v,v)*7.);
    if(tint.b>tint.g*1.5){
     float d=abs(length(v)-.38);
     light+=.92*(1.-smoothstep(.007,.018+fwidth(d)*.65,d));
    }
    gl_FragColor=vec4(tint,light);
   }`
 }));
 const solid=()=>new T.MeshBasicMaterial({color:0xffffff});
 const wires=instanced(new T.CylinderGeometry(1,1,1,8),solid());
 const shafts=instanced(new T.CylinderGeometry(1,1,1,7),solid());
 const tips=instanced(new T.ConeGeometry(1,1,10),solid());
 const low=rgb('#76abcf'),high=rgb('#ffb657'),muted=rgb('#5988a7'),aqua=rgb('#71fff1');
 const first=rgb('#9386ff'),firstCable=rgb('#9188fb');
 const amber=rgb('#ffcc70'),red=rgb('#ff6960'),purple=rgb('#caa0ff'),pale=rgb('#cffcff');
 const matrix=new T.Matrix4(),q=new T.Quaternion();
 function stick(mesh,i,a,b,r,color){
  const d=b.clone().sub(a),length=d.length();
  q.setFromUnitVectors(Y,length?d.multiplyScalar(1/length):Y);
  matrix.compose(a.clone().lerp(b,.5),q,V(r,length,r));
  mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,color);
 }
 function segments(color,depthTest=true){
  const g=new T.BufferGeometry(),material=new T.LineBasicMaterial({color,transparent:true,opacity:.82,depthWrite:false,depthTest});
  const line=add(new T.LineSegments(g,material));line.renderOrder=8;
  const points=new T.BufferAttribute(new Float32Array(600),3);g.setAttribute('position',points);
  return coords=>{
   line.visible=coords.length>0;
   points.array.set(coords);points.needsUpdate=true;g.setDrawRange(0,coords.length/3);
  };
 }
 const preview=segments(0x7dfce8,false),plumb=segments(0x95aace);
 const markerGeo=new T.BufferGeometry();
 const markPoints=new T.BufferAttribute(new Float32Array(12),3);
 const markColors=new T.BufferAttribute(new Float32Array(12),3);
 markerGeo.setAttribute('position',markPoints);markerGeo.setAttribute('shade',markColors);
 const markers=add(new T.Points(markerGeo,new T.ShaderMaterial({
  transparent:true,depthTest:false,depthWrite:false,uniforms:{size:{value:43}},
  vertexShader:`attribute vec3 shade;uniform float size;varying vec3 c;
   void main(){c=shade;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_PointSize=size;}`,
  fragmentShader:`varying vec3 c;
   void main(){
    vec2 p=(gl_PointCoord-.5)*2.;
    float d=length(p),gap=abs(d-.57);
    float alpha=1.-smoothstep(.06,.14,gap);
    float tick=1.-smoothstep(.025,.08,min(abs(p.x),abs(p.y)));
    alpha+=tick*smoothstep(.62,.7,d)*(1.-smoothstep(.76,.88,d));
    vec3 base=pow(c,vec3(.4545));
    vec3 col=mix(vec3(.01,.07,.12),base,1.-smoothstep(.035,.09,gap));
    if(d>.67)col=base;
    gl_FragColor=vec4(col,alpha+.22*exp(-gap*7.));
   }`
 })));
 markers.renderOrder=20;
 // Axis key is drawn in the same canvas, so snapshots include the camera
 // orientation and no HTML element intercepts touch gestures over the scene.
 const key=document.createElement('canvas');key.width=354;key.height=198;
 const keyTex=new T.CanvasTexture(key);
 const keyMat=new T.ShaderMaterial({
  uniforms:{art:{value:keyTex},size:{value:new T.Vector2()},keyHeight:{value:66}},depthWrite:false,depthTest:false,transparent:true,
  vertexShader:`uniform vec2 size;uniform float keyHeight;varying vec2 q;
   void main(){q=vec2(uv.x,1.-(1.-uv.y)*keyHeight/66.);gl_Position=vec4(vec2(-1.)+2.*(uv*vec2(118.,keyHeight)+vec2(4.))/size,0.,1.);}`,
  fragmentShader:`uniform sampler2D art;varying vec2 q;
   void main(){gl_FragColor=texture2D(art,q);}`
 });
 const legend=add(new T.Mesh(new T.PlaneGeometry(2,2),keyMat));legend.renderOrder=40;
 let prevPose='';
 function orient(){
  const compact=height<290||width<410;
  const h=keyMat.uniforms.keyHeight.value=compact?42:66;
  const id=yaw+':'+elev+':'+h;
  if(id===prevPose)return;
  prevPose=id;
  const c=key.getContext('2d');c.setTransform(3,0,0,3,0,0);c.clearRect(0,0,118,66);
  c.fillStyle='rgba(3,13,24,.68)';c.beginPath();c.roundRect(0,0,118,h,9);c.fill();
  c.lineWidth=1.5;c.lineCap='round';c.lineJoin='round';
  const origin=[24,h/2];
  for(const i of [0,1,2].sort((a,b)=>axes[a].dot(out)-axes[b].dot(out))){
   const x=axes[i].dot(right)*18,y=-axes[i].dot(up)*18;
   c.save();c.translate(...origin);c.strokeStyle=colors[i];c.fillStyle=colors[i];
   c.beginPath();c.moveTo(-x*.56,-y*.56);c.lineTo(x,y);c.stroke();
   c.beginPath();c.arc(x,y,2.72,0,Math.PI*2);c.fill();c.restore();
  }
  c.font='600 10px "Segoe UI","Yu Gothic UI",sans-serif';c.textBaseline='middle';
  for(const [i,t] of ['X  進行','Y  軌道面の法線','Z  外側'].entries()){
   c.fillStyle=colors[i];c.fillText(t,46,h/2+(i-1)*(compact?12:18),70);
  }
  keyTex.needsUpdate=true;
 }
 function pose(){
  width=Math.max(1,canvas.clientWidth);height=Math.max(1,canvas.clientHeight);
  dpi=Math.max(.5,Math.min(2,window.devicePixelRatio||1,Math.sqrt(2500000/(width*height))));
  if(canvas.width!==Math.floor(width*dpi)||canvas.height!==Math.floor(height*dpi)){
   renderer.setPixelRatio(dpi);renderer.setSize(width,height,false);
  }
  dots.material.uniforms.ratio.value=dpi;
  bg.setDrawRange(0,clamp(Math.round(width*height/330),200,940));
  keyMat.uniforms.size.value.set(width,height);
  unit=gesture?.unit||2/Math.max(1e-12,opts.span||1);
  const size=Math.max(1,Math.min(width,height)-Math.min(48,Math.min(width,height)*.13));
  px=2/(size*zoom);
  const a=Math.cos(yaw),b=Math.sin(yaw),c=Math.cos(elev),s=Math.sin(elev);
  right.set(a,b,0);up.set(-b*s,a*s,c);out.set(c*b,-c*a,s);
  camera.up.copy(up);camera.position.copy(center).addScaledVector(out,500);
  camera.lookAt(center);camera.left=-width*px/2;camera.right=-camera.left;
  camera.top=height*px/2;camera.bottom=-camera.top;
  camera.updateProjectionMatrix();camera.updateMatrixWorld();
 }
 function screen(p){
  const delta=p.clone().sub(center);
  return [width*.5+delta.dot(right)/px,height*.5-delta.dot(up)/px];
 }
 function project(point){pose();return screen(V(...point).multiplyScalar(unit))}
 function onPlane(x,y,axis,value){
  const front=out.getComponent(axis);
  if(Math.abs(front)<.025)return null;
  const p=center.clone().addScaledVector(right,(x-width/2)*px).addScaledVector(up,(height/2-y)*px);
  return p.addScaledVector(out,(value*unit-p.getComponent(axis))/front).multiplyScalar(1/unit);
 }
 function place(x,y,drag){
  const [i,j,k]=planes[opts.plane];
  const depth=drag?drag.start[k]:opts.slice;
  const p=onPlane(x,y,k,depth);
  if(!p)return null;
  if(drag)p.add(drag.offset);
  p.setComponent(k,depth);
  if(opts.snap&&opts.grid>0)for(const a of [i,j]){
   const v=opts.grid*Math.round(p.getComponent(a)/opts.grid);
   p.setComponent(a,Number(v.toPrecision(13))||0);
  }
  return p.toArray();
 }
 function beadRadius(){
  return clamp(Math.min(width,height)*.0155,5.2,9.2)*clamp(1.36-Math.sqrt(opts.points.length)*.045,.59,1);
 }
 function hit(x,y,touch=false){
  const positions=opts.points.map(p=>V(...p).multiplyScalar(unit)),uv=positions.map(screen);
  let node=-1,edge=-1,near=Math.max(touch?19:11,beadRadius()+4),depth=-Infinity;
  for(let i=0;i<positions.length;i++){
   const d=Math.hypot(x-uv[i][0],y-uv[i][1]),z=out.dot(positions[i]);
   if(d<near-.05||Math.abs(d-near)<.05&&z>depth){node=i;near=d;depth=z}
  }
  if(node<0&&(opts.tool==='cut'||opts.tool==='move')){
   near=touch?13:7;
   for(const [i,[a,b]] of opts.edges.entries()){
    const [u,v]=uv[a],[m,n]=uv[b],dx=m-u,dy=n-v;
    const t=clamp(((x-u)*dx+(y-v)*dy)/(dx*dx+dy*dy||1),0,1);
    const d=Math.hypot(x-u-t*dx,y-v-t*dy);
    const z=out.dot(positions[a])*(1-t)+out.dot(positions[b])*t;
    if(d<near-.05||Math.abs(d-near)<.05&&z>depth){near=d;edge=i;depth=z}
   }
  }
  return {node,edge};
 }
 function draw(){
  if(disconnected)return;
  pose();orient();
  const {edges,points,tensions,accels,selected,anchor,slice,tool}=opts;
  const [i,j,k]=planes[opts.plane];
  grid.quaternion.setFromRotationMatrix(matrix.makeBasis(axes[i],axes[j],V().crossVectors(axes[i],axes[j])));
  grid.position.copy(axes[k]).multiplyScalar(slice*unit);
  lattice.stepSize.value=Math.max(1e-8,opts.grid*unit);
  lattice.hColor.value.set(colors[i]);lattice.vColor.value.set(colors[j]);
  const pts=points.map(p=>V(...p).multiplyScalar(unit));
  const radius=beadRadius(),r=radius*px;
  const nodes=beads(pts.length),links=wires(edges.length),glows=halo(pts.length);
  const loaded=tensions?.length===edges.length;
  let peak=0;
  if(loaded)for(const f of tensions)peak=Math.max(peak,Math.abs(f));
  const cursor=hover&&!opts.playback&&!gesture?hit(...hover):null;
  for(const [index,[a,b]] of edges.entries()){
   const amount=peak?Math.sqrt(Math.abs(tensions[index])/peak):0;
   const hot=cursor?.edge===index;
   const color=opts.highlight===index?red:hot?(tool==='cut'?red:pale):loaded?(tensions[index]<0?purple:muted.clone().lerp(high,amount)):
    index===0?firstCable:low;
   const half=(opts.highlight===index?2.6:hot?2.4:loaded ? .80+amount*.94 : index===0?1.5:1.12)*px;
   stick(links,index,pts[a],pts[b],half,color);
  }
  for(const [n,p] of pts.entries()){
   const focus=selected===n||anchor===n;
   const shade=cursor?.node===n&&tool==='cut'?red:focus?amber:cursor?.node===n?pale:n===0?first:aqua;
   matrix.makeScale(r,r,r).setPosition(p);nodes.setMatrixAt(n,matrix);nodes.setColorAt(n,shade);
   glows.setMatrixAt(n,matrix);glows.setColorAt(n,shade);
  }
  let maximum=0;
  if(accels)for(const f of accels)maximum=Math.max(maximum,Math.hypot(...f));
  const tone=opts.vectorColor?rgb(opts.vectorColor):amber;
  const size=opts.vectorColor?Math.min(132,Math.min(width,height)*.17):Math.min(62,height*.15);
  if(opts.vectorMax>0)maximum=opts.vectorMax;
  const stem=shafts(maximum?pts.length:0),cone=tips(maximum?pts.length:0);
  let arrows=0;
  if(maximum>0)for(const [n,f] of accels.entries()){
   const d=V(...f),mag=d.length();if(!mag||!pts[n])continue;
   d.normalize();
   const base=pts[n],length=mag/maximum*size*px;
   if(length<r+px*2)continue;
   const tip=Math.min(length*.3,px*(opts.vectorColor?11:7)),mid=base.clone().addScaledVector(d,length-tip);
   stick(stem,arrows,base,mid,px*(opts.vectorColor?(n===selected?2.3:1.6):.95),tone);
   stick(cone,arrows++,mid,base.clone().addScaledVector(d,length),tip*.42,tone);
  }
  cone.count=stem.count=arrows;
  let count=0;
  const ring=(p,color)=>{
   if(!p||count>=4)return;
   markPoints.setXYZ(count,p.x,p.y,p.z);markColors.setXYZ(count,color.r,color.g,color.b);count++;
  };
  const guide=[],drop=[];
  if(pts[anchor])ring(pts[anchor],amber);
  if(selected!==anchor)ring(pts[selected],pale);
  if(cursor&&cursor.node>=0)ring(pts[cursor.node],tool==='cut'?red:aqua);
  if(tool==='move'&&cursor?.edge>=0){
   const [a,b]=edges[cursor.edge];
   ring(pts[a].clone().lerp(pts[b],.5),aqua);
  }
  const curr=gesture?.moving?pts[gesture.node]:cursor?.node>=0?pts[cursor.node]:pts[selected];
  if(curr&&!opts.playback){
   const other=curr.clone().setComponent(k,slice*unit);
   if(curr.distanceTo(other)>r)for(let a=0;a<10;a++){
    drop.push(...curr.clone().lerp(other,a/10).toArray(),...curr.clone().lerp(other,a/10+.06).toArray());
   }
  }
  if(cursor&&(tool==='add'||tool==='link'&&pts[anchor])){
   const v=place(...hover);
   const end=cursor.node>=0?pts[cursor.node]:v?V(...v).multiplyScalar(unit):null;
   if(end){
    if(cursor.node<0)ring(end,aqua);
    if(pts[anchor])guide.push(...pts[anchor].toArray(),...end.toArray());
    if(tool==='add'&&cursor.node<0)for(const axis of [axes[i],axes[j]]){
     guide.push(...end.clone().addScaledVector(axis,-px*15).toArray(),...end.clone().addScaledVector(axis,px*15).toArray());
    }
   }
  }
  preview(guide);plumb(drop);
  markers.material.uniforms.size.value=dpi*(radius+6)*3.6;
  markers.visible=count>0;markerGeo.setDrawRange(0,count);markPoints.needsUpdate=markColors.needsUpdate=true;
  renderer.clear();renderer.render(scene,camera);
  callbacks.overlay?.({width,height,dpi,size,locations:pts.map(screen),
   point:p=>screen(V(...p).multiplyScalar(unit)),
   vector:v=>[V(...v).dot(right),-V(...v).dot(up)]});
 }
 function request(){
  if(!raf&&!disconnected)raf=requestAnimationFrame(()=>{raf=0;draw()});
 }
 function cursor(name){
  const v=name||(opts.playback||opts.tool==='orbit'?'grab':opts.tool==='move'?'default':'crosshair');
  if(canvas.style.cursor!==v)canvas.style.cursor=v;
 }
 function update(next){
  opts={...opts,...next};
  if(!gesture)cursor();
  request();
 }
 function view(name='iso'){
  if(name==='reset'||name==='iso'){yaw=.53;elev=.53}
  else if(name==='xz'){yaw=0;elev=0}
  else if(name==='xy'){yaw=0;elev=Math.PI/2}
  else if(name==='yz'){yaw=Math.PI/2;elev=0}
  center.set(0,0,0);zoom=1;hover=null;
  request();
 }
 function position(e){
  const box=canvas.getBoundingClientRect();return [e.clientX-box.left,e.clientY-box.top];
 }
 function warn(){
  if(!skipHint)callbacks.hint?.('編集面が横向きです。面と同じ向きのビューに切り替えてください。');
  skipHint=true;
 }
 function endMove(g,p,cancelled=false){
  if(g?.moving){
   const xyz=cancelled?g.start:place(...p,g);
   callbacks.move?.(g.node,xyz||g.start,true);
  }
 }
 function translate(dx,dy){center.addScaledVector(right,-dx*px).addScaledVector(up,dy*px)}
 function magnify(k,x,y){
  const prev=zoom;zoom=clamp(zoom*k,.11,18);
  const scale=1-prev/zoom;
  center.addScaledVector(right,(x-width/2)*px*scale).addScaledVector(up,(height/2-y)*px*scale);
 }
 listen('pointerdown',e=>{
  if(e.button<0||e.button>2)return;
  pose();const p=position(e),[x,y]=p;
  hover=null;skipHint=false;
  pointers.set(e.pointerId,p);
  if(e.buttons)canvas.setPointerCapture(e.pointerId);
  if(pointers.size>1){
   pinch=true;endMove(gesture,gesture?.last);gesture=null;cursor('grabbing');request();return;
  }
  const pan=e.shiftKey||e.button>0;
  const action=pan?'pan':opts.playback?'orbit':opts.tool;
  const {node,edge}=hit(x,y,e.pointerType==='touch');
  const g=gesture={id:e.pointerId,x,y,action,node,edge,last:p,unit};
  if(node>=0&&action==='move'){
   const k=planes[opts.plane][2];
   g.start=opts.points[node].slice();
   const where=onPlane(x,y,k,g.start[k]);
   if(where)g.offset=V(...g.start).sub(where);
  }
  request();
 });
 listen('pointermove',e=>{
  const p=position(e),[x,y]=p;
  if(!pointers.has(e.pointerId)){
   if(gesture||pinch||e.pointerType==='touch')return;
   if(opts.playback){if(callbacks.inspect)cursor(hit(x,y).node>=0?'pointer':null);return}
   hover=p;
   const h=hit(x,y);
   cursor(h.node>=0&&opts.tool==='move'?'grab':h.node>=0||h.edge>=0?'pointer':null);
   request();return;
  }
  const prev=pointers.get(e.pointerId);pointers.set(e.pointerId,p);
  if(pinch){
   if(pointers.size!==2)return;
   const other=[...pointers.values()].find(q=>q!==p);
   const a=Math.hypot(prev[0]-other[0],prev[1]-other[1]),b=Math.hypot(x-other[0],y-other[1]);
   translate((x-prev[0])*.5,(y-prev[1])*.5);
   if(a>7&&b>7)magnify(b/a,(x+other[0])*.5,(y+other[1])*.5);
   pose();request();return;
  }
  const g=gesture;if(!g||g.id!==e.pointerId)return;
  if(!g.dragging&&Math.hypot(x-g.x,y-g.y)<4)return;
  g.dragging=true;cursor('grabbing');
  const dx=x-g.last[0],dy=y-g.last[1];g.last=p;
  if(g.node>=0&&g.action==='move'){
   if(!g.offset){warn();return}
   g.moving=true;
   const xyz=place(x,y,g);
   if(xyz)callbacks.move?.(g.node,xyz,false);
  }else if(g.action==='pan')translate(dx,dy);
  else{
   yaw-=dx*.007;elev=clamp(elev+dy*.007,-Math.PI/2,Math.PI/2);
  }
  request();
 });
 function release(e){
  if(!pointers.has(e.pointerId))return;
  pointers.delete(e.pointerId);
  const g=gesture,p=position(e),cancelled=e.type!=='pointerup';
  gesture=null;cursor();request();
  if(pinch){pinch=pointers.size>0;return}
  if(!g)return;
  if(g.moving){endMove(g,p,cancelled);return}
  if(g.dragging||cancelled||g.action==='pan')return;
  if(opts.playback||g.action==='orbit'){
   if(g.node>=0)callbacks.inspect?.(g.node);
   return;
  }
  if(g.node>=0)callbacks.node?.(g.node);
  else if(g.edge>=0)callbacks.edge?.(g.edge);
  else if(g.action==='add'){
   const xyz=place(g.x,g.y);
   if(xyz)callbacks.add?.(xyz);else warn();
  }
 }
 for(const name of ['pointerup','pointercancel','lostpointercapture'])listen(name,release);
 listen('pointerleave',()=>{hover=null;request()});
 listen('contextmenu',e=>e.preventDefault());
 listen('wheel',e=>{
  e.preventDefault();if(gesture||pinch)return;
  pose();magnify(Math.exp(-clamp(e.deltaY*(e.deltaMode?16:1),-240,240)*.0014),...position(e));request();
 },{passive:false});
 const observer=new ResizeObserver(request);observer.observe(canvas);
 function dispose(){
  if(disconnected)return;
  disconnected=true;
  cancelAnimationFrame(raf);observer.disconnect();listeners.forEach(off=>off());pointers.clear();
  scene.traverse(obj=>{obj.geometry?.dispose();obj.material?.dispose();if(obj.isInstancedMesh)obj.dispose()});
  keyTex.dispose();renderer.dispose();
  [canvas.style.background,canvas.style.touchAction,canvas.style.cursor]=savedStyle;
  queueMicrotask(()=>{if(!canvas.isConnected)renderer.forceContextLoss()});
 }
 request();
 return {update,project,view,dispose};
}
