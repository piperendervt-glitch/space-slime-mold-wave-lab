/* 60 GHz layer probe. All three views use the same complex field samples.
   Spatially stretch only the volume and the two phase-screen outlines.
   Direction arrows and the coordinate triad keep their physical angles. */
function fieldVolume(canvas){
 'use strict';
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-1,1,1,-1,.1,100);
 const vec=(...v)=>new T.Vector3(...v),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const pixels=new Uint16Array(64*64*33*4),texture=new T.Data3DTexture(pixels,64,64,33);
 texture.type=T.HalfFloatType;texture.format=T.RGBAFormat;
 texture.minFilter=texture.magFilter=T.LinearFilter;
 texture.generateMipmaps=false;texture.unpackAlignment=1;
 const ray=vec(),phasor=new T.Vector2(),means=new Float32Array(16);
 let kind='intensity',yaw,tilt,zoom,lastPhase=-1,width=0,height=0,dpr=0,dirty=true,disposed=false;
 const add=(o,order)=>{scene.add(o);o.renderOrder=order;return o};
 const mesh=(g,m,order)=>add(new T.Mesh(g,m),order);
 const bg=mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  depthWrite:false,depthTest:false,
  vertexShader:`varying vec2 q;void main(){q=position.xy;gl_Position=vec4(q,0.,1.);}`,
  fragmentShader:`varying vec2 q;
   void main(){
    float a=exp(-2.6*dot(q,q));
    gl_FragColor=vec4(vec3(.012,.029,.061)+vec3(.027,.065,.110)*a,1.);
   }`
 }),-10);
 bg.frustumCulled=false;
 const palette=`
  vec3 intensity(float I){
   vec3 c=mix(vec3(16,24,65),vec3(53,92,255),smoothstep(0.,.2,I));
   c=mix(c,vec3(0,222,240),smoothstep(.2,.4,I));
   c=mix(c,vec3(87,245,153),smoothstep(.4,.7,I));
   c=mix(c,vec3(255,233,91),smoothstep(.7,1.,I));
   c=mix(c,vec3(255,68,124),smoothstep(1.,1.5,I));
   return mix(c,vec3(255,242,255),smoothstep(1.5,2.,I))/255.;
  }`;
 const uniforms={field:{value:texture},viewRay:{value:ray},phase:{value:phasor},signedWave:{value:false}};
 const cube=mesh(new T.BoxGeometry(2,2,2),new T.ShaderMaterial({
  uniforms,transparent:true,depthWrite:false,premultipliedAlpha:true,
  vertexShader:`varying vec3 entry;
   void main(){entry=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec3 entry;
   uniform highp sampler3D field;
   uniform vec3 viewRay;
   uniform vec2 phase;
   uniform bool signedWave;
   ${palette}
   void main(){
    // Rays start on the near surface of the orthographic box.
    vec3 exitFace=mix(vec3(-1.),vec3(1.),step(vec3(0.),viewRay));
    vec3 endDist=(exitFace-entry)*exitFace/max(abs(viewRay),vec3(1e-6));
    float len=max(0.,min(endDist.x,min(endDist.y,endDist.z)));
    const int samples=64;
    float ds=len/float(samples);
    // XY values are at cell centres. Z includes both boundary planes.
    vec3 stepUV=viewRay*vec3(.5,.5,16./33.)*ds;
    vec3 uv=.5+entry*vec3(.5,.5,16./33.)+.5*stepUV;
    vec4 accum=vec4(0.);
    for(int i=0;i<samples;i++){
     vec3 sampleField=texture(field,uv).rgb;
     float density;
     vec3 tint;
     if(signedWave){
      float v=dot(sampleField.xy,phase);
      float mag=abs(v);
      density=mag*mag*(1.5+mag*mag*6.8);
      tint=mix(v>0.?vec3(1.,.196,.306):vec3(.22,.42,1.),vec3(1.),smoothstep(1.,1.7,mag)*.75);
     }else{
      // Integrate measured intensity directly, including both quadratures.
      float I=sampleField.z;
      density=I*(.67+1.25*I);
      tint=intensity(I);
     }
     float weight=(1.-accum.a)*(1.-exp(-ds*density));
     accum+=vec4(tint,1.)*weight;
     uv+=stepUV;
     if(accum.a>.994)break;
    }
    gl_FragColor=accum;
   }`
 }),1);
 const sensors=mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,
  uniforms:{means:{value:means}},
  vertexShader:`varying vec2 pos;
   void main(){pos=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying vec2 pos;
   uniform float means[16];
   ${palette}
   void main(){
    vec2 tile=min(pos*4.,vec2(3.99999));
    float value=means[int(tile.x)+4*int(tile.y)];
    vec2 edge=min(fract(tile),1.-fract(tile));
    float d=min(edge.x,edge.y);
    float fade=smoothstep(.005,.032,d);
    vec3 tint=mix(vec3(.06,.13,.19),intensity(value),fade);
    gl_FragColor=vec4(tint,.96);
   }`
 }),2);
 sensors.material.forceSinglePass=true;sensors.visible=false;
 function lines(data,color,opacity,order){
  const g=new T.BufferGeometry().setAttribute('position',new T.Float32BufferAttribute(data,3));
  return add(new T.LineSegments(g,new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false})),order);
 }
 const frame=[],ticks=[];
 for(let i=0;i<3;i++){
  for(const a of [-1,1])for(const b of [-1,1]){
   const p=vec().setComponent((i+1)%3,a).setComponent((i+2)%3,b);
   frame.push(...p.setComponent(i,-1).toArray(),...p.setComponent(i,1).toArray());
   for(let j=1;j<8;j++){
    const v=p.clone().setComponent(i,j/4-1),end=v.clone().setComponent((i+1)%3,a*(j%2?.976:.955));
    ticks.push(...v.toArray(),...end.toArray());
   }
  }
 }
 lines(frame,0x89c2e0,.34,3);lines(ticks,0x91c3ed,.30,3);
 const plates=[0,1].map(layer=>{
  const z=layer-.5,body=[],tile=[];
  for(let i=0;i<=4;i++){
   const a=i*.5-1;
   (i===0||i===4?body:tile).push(a,-1,z,a,1,z,-1,a,z,1,a,z);
  }
  const color=layer?0xffde95:0x8be5ff;
  const border=lines(body,color,.85,4),grid=lines(tile,color,.28,4);
  // Outline individual phase elements lightly, without displacing the field.
  const relief=lines(new Float32Array(16*16*24),color,.16,4);
  function update(h){
   const attr=relief.geometry.attributes.position,a=attr.array;
   for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    const i=ClayPlate.idx(x,y,layer),v=h[i],x0=x/8-1,x1=x0+.125,y0=y/8-1,y1=y0+.125;
    const z1=z+.033*v;
    a.set([x0,y0,z1,x1,y0,z1,x0,y0,z1,x0,y1,z1,x0,y0,z,x0,y0,z1,
           x1,y1,z,x1,y1,z1],24*(x+16*y));
   }
   attr.needsUpdate=true;
  }
  function fade(hidden){
   border.material.opacity=hidden?.40:.85;grid.visible=relief.visible=!hidden;
  }
  return {update,fade};
 });
 // Unit-length arrows encode direction only. Each has a thin dark keyline
 // for readability over the brightest samples.
 function arrow(color){
  const axis=vec(0,1,0),g=add(new T.Group(),5);
  const shaft=new T.CylinderGeometry(1,1,1,16),tip=new T.ConeGeometry(1,1,20);
  for(const halo of [true,false]){
   const m=new T.MeshBasicMaterial({color:halo?0x05182a:color,depthWrite:false,depthTest:false,
    transparent:true,opacity:halo?.72:1});
   const stem=new T.Mesh(shaft,m),head=new T.Mesh(tip,m);
   const r=halo?.019:.0105;
   stem.scale.set(r,1.08,r);stem.position.y=.54;
   head.scale.setScalar(halo?.059:.047);head.scale.y=halo?.159:.14;head.position.y=1.144;
   head.renderOrder=stem.renderOrder=halo?5:6;
   g.add(stem,head);
  }
  return (direction,incoming)=>{
   g.visible=direction.length()>1e-10;
   if(!g.visible)return;
   direction.normalize();
   g.quaternion.setFromUnitVectors(axis,direction);
   g.position.copy(direction).multiplyScalar(incoming?-1.22:0);
  };
 }
 const incidence=arrow(0x72d7ff),net=arrow(0xffad57);
 const overlay=new T.Scene(),screen=new T.OrthographicCamera(0,1,1,0,0,5);
 const label=document.createElement('canvas'),ctx=label.getContext('2d');
 label.width=label.height=160;
 const axes=new T.CanvasTexture(label);axes.colorSpace=T.SRGBColorSpace;
 const icon=new T.Mesh(new T.PlaneGeometry(80,80),new T.MeshBasicMaterial({map:axes,transparent:true,depthTest:false}));
 icon.position.set(46,46,-1);overlay.add(icon);
 function triad(){
  const inverse=camera.quaternion.clone().invert();
  ctx.setTransform(2,0,0,2,80,80);ctx.clearRect(-40,-40,80,80);
  ctx.font='bold 10px system-ui';ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=1.4;
  for(const [i,color] of ['#ff9382','#69f5c1','#90cfff'].entries()){
   const {x,y}=vec().setComponent(i,1).applyQuaternion(inverse);
   ctx.strokeStyle=ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(0,0);ctx.lineTo(22*x,-22*y);ctx.stroke();
   if(x*x+y*y>.025)ctx.fillText('XYZ'[i],30*x,-30*y);
  }
  axes.needsUpdate=true;
 }
 function set({h,angle,watts,force}){
  const {amp,side}=WaveProbe.field({h,angle,watts});
  const half=T.DataUtils.toHalfFloat;
  means.fill(0);
  const sums=new Float64Array(16);
  for(let i=0;i<amp.length/2;i++){
   const re=amp[i*2],im=amp[i*2+1],I=re*re+im*im;
   pixels[i*4]=half(re);pixels[i*4+1]=half(im);pixels[i*4+2]=half(I);
   if((i>>12)===16)sums[((i>>4)&3)+4*((i>>10)&3)]+=I/256;
  }
  means.set(sums);texture.needsUpdate=true;
  const a=angle*Math.PI/180;
  incidence(watts&&side?vec(Math.sin(a),0,Math.cos(a)):vec(),true);
  net(vec(...force),false);
  for(const layer of plates)layer.update(h);
  dirty=true;
 }
 function mode(next){
  if(!['intensity','wave','sensors'].includes(next))throw Error('電場の表示方法を確認してください。');
  if((next==='sensors')!==(kind==='sensors'))tilt=next==='sensors'?.92:.29;
  kind=next;sensors.visible=kind==='sensors';cube.visible=!sensors.visible;
  for(const p of plates)p.fade(sensors.visible);
  uniforms.signedWave.value=kind==='wave';dirty=true;
 }
 function home(){yaw=.49;tilt=kind==='sensors'?.92:.29;zoom=1;dirty=true}
 home();
 function draw(phase){
  if(disposed)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,pixelRatio=Math.min(devicePixelRatio||1,1.75);
  if(!w||!h)return;
  if(w!==width||h!==height||dpr!==pixelRatio){
   width=w;height=h;dpr=pixelRatio;
   renderer.setPixelRatio(dpr);renderer.setSize(w,h,false);
   screen.right=w;screen.top=h;screen.updateProjectionMatrix();
   const size=w<420?.76:1;
   icon.position.set(42*size,42*size,-1);icon.scale.setScalar(size);dirty=true;
  }
  if(!dirty&&(kind!=='wave'||phase===lastPhase))return;
  if(dirty){
   const diagonal=Math.abs(Math.cos(yaw))+Math.abs(Math.sin(yaw));
   const extent=Math.cos(tilt)+Math.abs(Math.sin(tilt))*diagonal;
   const k=Math.max(3.12,2*extent+.18)/Math.min(w,h)/zoom;
   camera.left=-(camera.right=w*k*.5);camera.bottom=-(camera.top=h*k*.5);
   camera.position.set(Math.sin(yaw)*Math.cos(tilt),-Math.cos(yaw)*Math.cos(tilt),Math.sin(tilt)).multiplyScalar(12);
   camera.up.set(0,0,1);camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.getWorldDirection(ray);
   triad();
  }
  phasor.set(Math.cos(phase*2*Math.PI),Math.sin(phase*2*Math.PI));
  renderer.render(scene,camera);renderer.autoClear=false;renderer.render(overlay,screen);renderer.autoClear=true;
  dirty=false;lastPhase=phase;
 }
 const controller=new AbortController(),events={signal:controller.signal},fingers=new Map();
 const oldAction=canvas.style.touchAction,oldTab=canvas.getAttribute('tabindex');
 if(oldTab===null)canvas.tabIndex=0;
 canvas.style.touchAction='none';
 function move(dx,dy,scale){
  yaw-=.008*dx;tilt=clamp(tilt+.008*dy,-1.55,1.55);zoom=clamp(zoom*scale,.52,3.2);dirty=true;
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.button!==0)return;
  fingers.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture(e.pointerId);
 },events);
 canvas.addEventListener('pointermove',e=>{
  const prev=fingers.get(e.pointerId);if(!prev)return;
  const x=e.clientX,y=e.clientY;
  if(fingers.size===1)move(x-prev[0],y-prev[1],1);
  else{
   const [a,b]=[...fingers.values()].find(p=>p!==prev);
   move(0,0,Math.max(1,Math.hypot(a-x,b-y))/Math.max(1,Math.hypot(a-prev[0],b-prev[1])));
  }
  fingers.set(e.pointerId,[x,y]);
 },events);
 for(const key of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(key,e=>fingers.delete(e.pointerId),events);
 canvas.addEventListener('wheel',e=>{e.preventDefault();move(0,0,Math.exp(-.0014*e.deltaY))},{...events,passive:false});
 canvas.addEventListener('keydown',e=>{
  const key={ArrowLeft:[-10,0,1],ArrowRight:[10,0,1],ArrowUp:[0,10,1],ArrowDown:[0,-10,1],'+':[0,0,1.1],'-':[0,0,.9]}[e.key];
  if(key){e.preventDefault();move(...key)}
 },events);
 function dispose(){
  if(disposed)return;
  disposed=true;controller.abort();canvas.style.touchAction=oldAction;
  if(oldTab===null)canvas.removeAttribute('tabindex');
  const resources=new Set([texture,axes]);
  for(const s of [scene,overlay])s.traverse(o=>{
   if(o.geometry)resources.add(o.geometry);
   if(o.material)resources.add(o.material);
  });
  resources.forEach(r=>r.dispose());renderer.dispose();renderer.forceContextLoss();
 }
 return {set,mode,home,draw,dispose};
}
