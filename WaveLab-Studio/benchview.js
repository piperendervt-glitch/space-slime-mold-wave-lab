// Editing bench in body axes, millimetres. Exploding or isolating a plate only
// changes its display position. Loads and modal powers come from the solver.
function makeBenchView(holder,onPick){
 const gl=new T.WebGLRenderer({antialias:true,alpha:true}),canvas=gl.domElement,
       hud=document.createElement('canvas'),ctx=hud.getContext('2d'),
       scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,3000),
       picker=new T.Raycaster(),pointers=new Map(),motion=matchMedia('(prefers-reduced-motion: reduce)');
 camera.up.copy(Z);
 for(let item of [canvas,hud]){
  item.style.cssText='position:absolute;inset:0;width:100%;height:100%;display:block;touch-action:none';
  holder.append(item)
 }
 hud.style.pointerEvents='none';hud.setAttribute('aria-hidden','true');
 canvas.style.background='radial-gradient(ellipse at 52% 46%, #153047 0%, #091827 53%, #040c18 100%)';
 canvas.style.cursor='grab';canvas.setAttribute('aria-label','2層の起伏。ドラッグで回転、ピンチまたはホイールで拡大縮小、タップで編集中の層のセルを選択。');
 let model,W=0,H=0,ratio=1,az,el,zoom,sep,center,drag,raf,clock=null,dead=false;
 const lamp=(color,power,x,y,z)=>{
  const a=new T.DirectionalLight(color,power);a.position.set(x,y,z);scene.add(a)
 };
 const skyLight=new T.HemisphereLight(0xcce3ff,0x88abd4,1.35);skyLight.position.set(0,0,1);scene.add(skyLight);
 lamp(0xfff1dc,2.45,-.89,-.32,1);lamp(0x94d9ff,2.65,.2,1,.54);lamp(0xffd2ad,1.42,.7,-.7,-.52);

 // A soft, anti-aliased grid on a plane behind the workpiece.
 const plane=new T.PlaneGeometry(1,1);
 const floor=new T.Mesh(plane,new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  vertexShader:`varying vec2 p;void main(){p=position.xy*8.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 p;
  float grid(vec2 uv){
    vec2 d=max(fwidth(uv),vec2(.00001));
    vec2 l=(1.-smoothstep(vec2(.0),vec2(1.),abs(fract(uv+.5)-.5)/d))*(1.-smoothstep(.13,.7,d));
    return max(l.x,l.y);
  }
  void main(){
    float fade=1.-smoothstep(.6,2.1,length(p));
    float lines=.48*grid(p*16.)+.85*grid(p*4.);
    gl_FragColor=vec4(.20,.40,.53,fade*lines*.23);
  }`
 }));scene.add(floor);
 // A chamfer at the top of each pillar catches the directional lights.
 function reliefGeometry(){
  let pos=[],colors=[];
  const ring=(r,z)=>[[-r,-r,z],[r,-r,z],[r,r,z],[-r,r,z]];
  function face(a,b,c,d){
   for(const v of [a,b,c,a,c,d]){
    const q=v[2]===-.5?.13:v[2]===.5?1:.76;pos.push(...v);colors.push(q,q,q)
   }
  }
  let a=ring(.5,-.5),b=ring(.5,.43),d=ring(.451,.5);
  for(let i=0;i<4;i++){
   const j=(i+1)%4;
   face(a[i],a[j],b[j],b[i]);face(b[i],b[j],d[j],d[i])
  }
  face(...d);face(...a.reverse());
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();return g
 }
 const relief=reliefGeometry(),box=new T.BoxGeometry(1,1,1),item=new T.Object3D();
 function batch(g,n){
  const mesh=new T.InstancedMesh(g,new T.MeshStandardMaterial({metalness:.27,roughness:.38,vertexColors:g===relief}),n);
  function put(i,x,y,z,w,d,h,color){
   item.position.set(x,y,z);item.scale.set(w,d,h);item.updateMatrix();
   mesh.setMatrixAt(i,item.matrix);mesh.setColorAt(i,new T.Color(color))
  }
  function commit(n){
   mesh.count=n;mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere()
  }
  return {mesh,put,commit}
 }
 const decks=[0,1].map(k=>{
  let g=new T.Group(),cells=batch(relief,256),rim=batch(box,80);
  g.add(cells.mesh,rim.mesh);scene.add(g);return {g,cells,rim}
 });
 const low=[new T.Color(0x146074),new T.Color(0x805024)],high=[new T.Color(0x8bf3e8),new T.Color(0xffdf96)];
 function plates(){
  const {c,h,locks,layer,tile,cell,isolate,explode}=model,s=c.side,m=s/16;
  sep=isolate?0:c.gap/2+(explode?.215*s:0);
  center=c.depth*Math.max(...h)*.5;
  floor.scale.setScalar(s*8);
  for(let k=0;k<2;k++){
   const {g,cells,rim}=decks[k];g.visible=!isolate||k===layer;g.position.z=(2*k-1)*sep;
   if(!g.visible)continue;
   for(let i=0;i<256;i++){
    const x=i%16,y=i>>4,j=cellIndex(x,y,k),t=(j>>4)%16,selected=t===tile&&k===layer;
    const ht=Math.max(.002,h[j]*c.depth);
    const color=low[k].clone().lerp(high[k],h[j]*h[j]);
    if(selected)color.lerp(new T.Color(0xe6fff9),cell===j%16?.87:.32);
    if(locks[j])color.set(0xff7143);
    cells.put(i,(x-7.5)*m,(y-7.5)*m,ht/2,.965*m,.965*m,ht,color)
   }
   cells.commit(256);
   let n=0;
   rim.put(n++,0,0,-.2,s,s,.4,0x25354c);
   for(let a=0;a<2;a++){
    const edge=(x,y,z,w,d,b,col)=>a?rim.put(n++,y,x,z,d,w,b,col):rim.put(n++,x,y,z,w,d,b,col);
    for(let t=-1;t<=1;t++){
     edge(t*s/4,0,.024,.043*m,s,.044,0xc8dfed);
     edge(t*s/4,0,-.404,.03*m,s,.01,k?0xfac384:0x7ee6de)
    }
    for(let r of [-1,1]){
     edge(0,r*(s/2+.085*m),-.035*m,s+.33*m,.17*m,.322*m,0xb5c1cb);
     edge(0,r*(s/2+.181*m),-.035*m,s,.026*m,.207*m,0x152335);
     for(let i=-1;i<=1;i++)edge(i*s*.29,r*(s/2+.203*m),-.031*m,s*.084,.026*m,.114*m,k?0xffc765:0x65fff1);
     for(let i of [-1,1])edge(i*s*.461,r*(s/2+.12*m),-.027*m,s*.048,.24*m,.409*m,0xdd9954)
    }
   }
   rim.commit(n)
  }
 }
 // The ribbons show the direction and relative power of propagating modes.
 // No local field reconstruction or phase coherence between modes is assumed.
 const waves=[];
 const phaseUniform={value:0};
 for(let i=0;i<9;i++){
  const beam=new T.Mesh(plane,new T.ShaderMaterial({
   uniforms:{phase:phaseUniform,cycles:{value:1},gain:{value:1},solar:{value:0}},
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,side:T.DoubleSide,
   vertexShader:`varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
   fragmentShader:`varying vec2 p;uniform float phase,cycles,gain,solar;
   void main(){
    float x=abs(2.*p.x-1.),z=p.y;
    float a=(1.-smoothstep(.59,1.,z))*(1.-smoothstep(.69,.99,x))*smoothstep(0.,.075,z);
    float v=cos(6.2831853*cycles*z-phase);
    vec3 col=mix(vec3(.054,.31,1.),vec3(1.,.155,.12),smoothstep(-.24,.24,v));
    float stripes=.07+.82*pow(abs(v),3.4)+.25*pow(abs(v),30.);
    if(solar>.5){
     col=vec3(1.,.64,.17);
     stripes=.18+.33*pow(.5+.5*v,2.)+.39*pow(.5+.5*cos(39.*x),9.);
    }
    float edge=.20*(1.-smoothstep(.01,.045,abs(x-.78)));
    gl_FragColor=vec4(col,gain*a*(stripes*exp(-1.33*x*x)+edge));
   }`
  }));
  beam.renderOrder=8;scene.add(beam);waves.push(beam)
 }
 let forces=[],count=0;
 function optics(){
  const {c,showWave,row:v,rays,spot}=model,s=c.side;
  count=0;forces=[];for(const a of waves)a.visible=false;
  if(!showWave||!v)return;
  const inverse=Q().fromArray(v.q).invert(),body=u=>V(...u).applyQuaternion(inverse);
  const power=v.beam,solar=v.sun,com=V(c.comX,c.comY,c.comZ);
  function beam(origin,d,watts,width,sun=false,inward=false){
   if(watts<=1e-14||d.lengthSq()<.5)return;
   let m=waves[count++],u=m.material.uniforms,sign=inward?-1:1;
   let L=.725*s,dir=d.clone().normalize().multiplyScalar(sign);
   m.visible=true;m.userData.direction=dir;m.scale.set(width,L,1);
   m.position.copy(origin);m.position.z=dir.z>0?sep:-sep;
   m.position.addScaledVector(dir,L*.5);
   u.solar.value=+sun;u.cycles.value=sign*(sun?5:clamp(L*c.ghz/299.792458,.1,21));
   u.gain.value=(sun?.65:1.28)*Math.sqrt(watts/(watts+(sun?solar:power)+.12))
  }
  if(power>1e-14){
   const origin=V(...spot).multiplyScalar(1000).add(com);
   beam(origin,body(v.beamDir),power,clamp(c.sigma*1.55,s*.21,s*.82),false,true);
   const modes=rays.filter(a=>a.power>.012*power).sort((a,b)=>b.power-a.power).slice(0,5);
   for(const a of modes)beam(origin,V(...a.dir),a.power,s*(.135+.35*Math.sqrt(a.power/power)))
  }
  if(solar>1e-14){
   const d=body(v.sunDir).negate();
   beam(V(),d,solar,s*.54,true,true);
   beam(V(),d.clone().reflect(Z),solar*c.reflect,s*.31,true);
   beam(V(),d,solar*(1-c.reflect-c.sAbs),s*.32,true)
  }
  const rf=body(v.Fbeam),sun=body(v.Fsolar);
  for(const [f,color] of [[rf,'#65fff1'],[sun,'#ffcd61'],[rf.clone().add(sun),'#ff7758']]){
   if(f.length()<1e-18||(color==='#ff7758'&&(!rf.length()||!sun.length())))continue;
   let length=s*.60*Math.sqrt(f.length()/(f.length()+1.5e-9));
   forces.push({from:com,to:com.clone().addScaledVector(f.normalize(),length),color})
  }
 }
 function screen(v){
  let a=v.clone().project(camera);return [(a.x+1)*W/2,(1-a.y)*H/2]
 }
 function stroke(points,color,width){
  ctx.beginPath();points.forEach((p,i)=>i?ctx.lineTo(...p):ctx.moveTo(...p));
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
 }
 function dot(x,y,r,col){
  ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill()
 }
 function overlay(){
  const {c,h,layer,tile,cell}=model,m=c.side/16;
  ctx.setTransform(ratio,0,0,ratio,0,0);ctx.clearRect(0,0,W,H);
  ctx.lineCap=ctx.lineJoin='round';
  function outline(x,y,size,z,col,w){
   const corners=[[0,0],[1,0],[1,1],[0,1],[0,0]].map(([i,j])=>screen(V((x+i*size-8)*m,(y+j*size-8)*m,z)));
   stroke(corners,'#061a2fb8',w+2);stroke(corners,col,w)
  }
  const a=layer*256+tile*16,x=(tile%4)*4,y=(tile>>2)*4,z=decks[layer].g.position.z;
  let top=0;for(let i=0;i<16;i++)top=Math.max(top,h[a+i]*c.depth);
  const back=el<0;
  outline(x,y,4,z+(back?-.4:top),'#b4fff3',W>420?2.4:1.6);
  if(cell!=null&&cell>=0)outline(x+cell%4,y+(cell>>2),1,z+(back?-.4:h[a+cell]*c.depth),'white',1.6);
  const small=H<310||W<400;
  for(const {from,to,color} of forces){
   const start=screen(from),end=screen(to),[u,v]=end,theta=Math.atan2(v-start[1],u-start[0]);
   const length=Math.hypot(u-start[0],v-start[1]),l=Math.min(length*.49,small?8:12);
   const arrow=[-.48,.48].map(t=>[u-l*Math.cos(theta+t),v-l*Math.sin(theta+t)]);
   stroke([start,end],'#031323b0',small?4:5);
   stroke([start,end],color,small?1.8:2.8);
   stroke([arrow[0],end,arrow[1]],color,small?2:3);
   dot(...start,small?2.3:3.6,'#f8ffff')
  }
  const r=small?16:22,ox=r+16,oy=H-r-16,base=screen(V());
  ctx.font='bold '+(small?9:11)+'px monospace';ctx.textAlign='center';ctx.textBaseline='middle';
  for(let i=0;i<3;i++){
   const p=screen(V().setComponent(i,1)),dx=(p[0]-base[0])*(camera.top-camera.bottom)/H,dy=(p[1]-base[1])*(camera.top-camera.bottom)/H,
         col=['#ff8e73','#7ae7cb','#92c6ff'][i];
   stroke([[ox,oy],[ox+r*dx,oy+r*dy]],col,1.6);
   ctx.fillStyle=col;ctx.fillText('XYZ'[i],ox+(r+8)*dx,oy+(r+8)*dy)
  }
 }
 function draw(){
  if(dead||!model||!W||!H)return;
  const {c,layer}=model,axis=dir(az,el),s=c.side;
  // Preserve the default scale until a corner would clip. Projection stays orthographic.
  const height=(Math.abs(Math.cos(az))+Math.abs(Math.sin(az)))*Math.abs(axis.z)*s+
               (2*sep+center*2+.4)*Math.cos(el);
  const span=Math.max(1.57*s*H/W,(count?1.01:.92)*s+2*sep+center*2,height*1.10)/zoom;
  camera.top=span*.5;camera.bottom=-camera.top;camera.right=span*.5*W/H;camera.left=-camera.right;camera.updateProjectionMatrix();
  camera.position.copy(axis).multiplyScalar(1000);camera.position.z+=center;camera.lookAt(0,0,center);
  floor.position.z=axis.z<0?sep+c.depth+s*.19:-sep-s*.19;
  for(let k=0;k<2;k++){
   const occludes=k!==layer&&(k===1?axis.z>0:axis.z<0);
   const fade=occludes?clamp((Math.abs(axis.z)*.66-sep/s)/.16,0,1):0;
   for(let b of [decks[k].rim,decks[k].cells]){
    const material=b.mesh.material;
    if(material.transparent!==!!fade){material.transparent=!!fade;material.needsUpdate=true}
    material.opacity=1-.84*fade
   }
  }
  for(let i=0;i<count;i++){
   const m=waves[i],y=m.userData.direction,x=V().crossVectors(y,axis);
   if(x.lengthSq()<1e-8)x.crossVectors(y,Math.abs(y.z)>.9?Y:Z);
   x.normalize();m.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,V().crossVectors(x,y)))
  }
  phaseUniform.value=clock??(motion.matches?0:performance.now()*.0056%TAU);
  gl.render(scene,camera);overlay();
  if(count&&clock==null&&!motion.matches&&!raf)raf=requestAnimationFrame(()=>{raf=null;draw()})
 }
 function resize(){
  W=holder.clientWidth;H=holder.clientHeight;
  if(dead||!W||!H)return;
  ratio=Math.min(devicePixelRatio,2);gl.setPixelRatio(ratio);gl.setSize(W,H,false);
  hud.width=Math.round(W*ratio);hud.height=Math.round(H*ratio);draw()
 }
 function pick(e){
  if(!model)return;
  const r=canvas.getBoundingClientRect(),k=model.layer;
  picker.setFromCamera({x:2*(e.clientX-r.left)/r.width-1,y:1-2*(e.clientY-r.top)/r.height},camera);
  const hit=el>=0&&picker.intersectObject(decks[k].cells.mesh,false)[0];
  let x,y;
  if(hit){x=hit.instanceId%16;y=hit.instanceId>>4}
  else{
   const p=picker.ray.intersectPlane(new T.Plane(Z,-decks[k].g.position.z+(el<0?.4:0)),V());
   if(!p||Math.max(Math.abs(p.x),Math.abs(p.y))>=model.c.side/2)return;
   x=Math.floor((p.x/model.c.side+.5)*16);y=Math.floor((p.y/model.c.side+.5)*16)
  }
  const j=cellIndex(x,y,k);onPick((j>>4)%16,j%16)
 }
 function distance(){
  const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)
 }
 canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
  drag=pointers.size===1?{x:e.clientX,y:e.clientY}:null;canvas.style.cursor='grabbing'
 };
 canvas.onpointermove=e=>{
  let p=pointers.get(e.pointerId);if(!p)return;
  const d=pointers.size>1?distance():0,x=e.clientX,y=e.clientY;
  if(drag&&Math.hypot(x-drag.x,y-drag.y)<5)return;
  drag=null;pointers.set(e.pointerId,{x,y});
  if(pointers.size===1){az-=(x-p.x)*.009;el=clamp(el+(y-p.y)*.009,-1.568,1.568)}
  else if(d>0)zoom=clamp(zoom*distance()/d,.32,6);
  draw()
 };
 canvas.onlostpointercapture=canvas.onpointercancel=canvas.onpointerup=e=>{
  if(!pointers.delete(e.pointerId))return;
  if(!pointers.size)canvas.style.cursor='grab';
  if(drag&&e.type==='pointerup')pick(e);
  drag=null
 };
 canvas.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.0015),.32,6);draw()};
 function home(){az=-.57;el=.42;zoom=1;draw()}
 function dispose(){
  dead=true;observer.disconnect();cancelAnimationFrame(raf);
  scene.traverse(m=>{m.material?.dispose();if(m.isInstancedMesh)m.dispose()});
  for(let g of [plane,relief,box])g.dispose();
  gl.dispose();gl.forceContextLoss();canvas.remove();hud.remove()
 }
 const observer=new ResizeObserver(resize);observer.observe(holder);home();resize();
 return {update(state){model=state;plates();optics();draw()},home,dispose,phase(x){clock=x;draw()}}
}
