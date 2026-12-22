// The field here is for a free-space plane wave, not the side-fed waveguide.
// All geometry uses millimetres, with the aperture in XY and +Z upward.
const BeamView=(()=>{
 'use strict';
 const TAU=2*Math.PI,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 const vertexShader=`varying vec3 p,n;
 uniform mat4 worldToBody;
 void main(){
   n=normal;
   vec4 world=modelMatrix*vec4(position,1.);
   #ifdef FIXED_GRID
    p=world.xyz;
   #else
    p=(worldToBody*world).xyz;
   #endif
   gl_Position=projectionMatrix*viewMatrix*world;
 }`;
 const grid=`
 void main(){
   vec2 g=p.xy/6.4;
   vec2 d=abs(fract(g-.5)-.5)/max(vec2(.0001),fwidth(g));
   float line=1.-smoothstep(.0,.85,min(d.x,d.y));
   float point=1.-smoothstep(.0,1.5,length(d));
   float f=.14+.86*exp(-dot(p.xy,p.xy)*.00035);
   vec3 c=vec3(.023,.037,.059)+f*(vec3(.013,.03,.05)
     +line*vec3(.042,.078,.105)+point*vec3(.1,.18,.22));
   gl_FragColor=vec4(c,1.);
 }`;
 const alloy=`
 uniform sampler2D plate;
 void main(){
   vec3 normalDir=normalize(n);
   float r=dot(p.xy,vec2(.061,.092));
   float f=.5+.5*cos(r+.55);
   float key=max(0.,dot(normalDir,normalize(vec3(.9,.17,.5))));
   float rim=max(0.,dot(normalDir,normalize(vec3(.6,-.9,.1))));
   vec3 color=mix(vec3(.24,.36,.46),vec3(.57,.78,.82),f);
   color=color*(.36+.57*abs(normalDir.z))+.16*key+.3*pow(rim,6.);
   color+=vec3(.15,.13,.08)*exp(-10.*abs(r-1.7));
   color*=.62+.38*texture2D(plate,p.xy/51.2+.5).r;
   gl_FragColor=vec4(color,1.);
 }`;
 const wave=`
 uniform vec2 clockPhase;
 uniform vec3 k,ray;
 uniform float height,dz,lastGap,depth,intervals,tailSteps,tail,amplitude,rear;
 uniform sampler2D plate;
 precision highp sampler3D;
 uniform sampler3D volume;
 vec3 color(float s){
   return mix(vec3(.17,.39,1.),vec3(1.,.117,.25),smoothstep(-.1,.1,s));
 }
 vec2 incoming(vec3 a){
   float v=dot(a,k);
   return vec2(cos(v),sin(v));
 }
 vec3 beamCoord(vec3 a){return vec3(a.xy,rear>.5?lastGap-a.z:a.z);}
 vec2 transmitted(vec3 a){
   // Each phase plate is a separate pair of slices. Never interpolate
   // across the deliberately discontinuous phase on opposite faces.
   float j=floor(max(0.,a.z)/dz);
   float z=a.z>=lastGap ? (lastGap/dz)*(intervals+1.)+(a.z-lastGap)/tail*tailSteps
     : j*(intervals+1.)+fract(max(0.,a.z)/dz)*intervals;
   vec3 uv=vec3(a.xy/51.2+.5,(z+.5)/depth);
   return (texture(volume,uv).rg*255.-128.)*(amplitude/127.);
 }`;
 const base=`
 uniform float lit;
 void main(){
   vec2 uv=p.xy/51.2+.5;
   float val=texture2D(plate,uv).r;
   vec2 e=rear>.5&&lit>0.?transmitted(vec3(p.xy,lastGap)):incoming(vec3(p.xy,0.));
   float s=dot(e,clockPhase);
   vec3 c=mix(vec3(.075,.12,.16),vec3(.22,.34,.4),val);
   c+=lit*color(s)*abs(s)*(.045+.22*val);
   if(abs(n.z)<.5)c*=.45;
   gl_FragColor=vec4(c,1.);
 }`;
 const paint=`
 void main(){
   float val=texture2D(plate,p.xy/51.2+.5).r;
   vec2 e=rear>.5?transmitted(vec3(p.xy,lastGap)):incoming(vec3(p.xy,0.));
   float s=dot(e,clockPhase);
   gl_FragColor=vec4(.6*val*abs(s)*color(s),1.);
 }`;
 // Sample the central section directly. The incoming solution and the
 // propagated field meet at the first surface seen by the beam.
 const sectionField=`
 uniform float lit;
 void main(){
   vec3 q=beamCoord(vec3(0.,p.yz));
   float amp=texture2D(plate,q.xy/51.2+.5).r;
   vec3 ink=vec3(.028,.062,.108);
   if(lit>0.){
     vec2 e=q.z<0.?incoming(q):transmitted(q);
     float s=dot(e,clockPhase);
     ink+=color(s)*(.1*length(e)+.89*min(abs(s),1.));
     ink+=.24*smoothstep(.9,2.,abs(s));
   }
   if(p.z<0.&&p.z>-1.12)ink=mix(vec3(.067,.156,.233),vec3(.67,.94,1.),amp);
   float j=floor(p.z/dz+.5);
   if(j>=1.&&j*dz<=lastGap+.01){
     float width=max(.135,fwidth(p.z)*.47);
     float edge=smoothstep(width,2.*width,abs(p.z-j*dz));
     ink=mix(vec3(.76,.76,1.),ink,edge);
   }
   gl_FragColor=vec4(ink,1.);
 }`;
 // Draw the signed electric field at the output face of each plate.
 // Offset toward the outgoing side in propagation coordinates.
 const phaseExit=`
 void main(){
   vec2 e=transmitted(beamCoord(p)+vec3(0.,0.,.0001));
   float s=dot(e,clockPhase);
   float a=min(1.,.09*length(e)+.91*abs(s));
   gl_FragColor=vec4(color(s)*(.51+.55*a),.69*a);
 }`;
 // Volume shading emphasizes a thin vertical section for clarity when
 // viewed obliquely. Sample spacing is independent of the animation clock.
 function cloud(above){return wave+`
 void main(){
   vec3 a=vec3(-25.6,-25.6,${above?'0.':'-24.'});
   vec3 b=vec3(25.6,25.6,${above?'height':'-1.14'});
   vec3 dir=mix(ray,vec3(.00001),lessThan(abs(ray),vec3(.00001)));
   vec3 org=beamCoord(p);
   vec3 d=max((a-org)/dir,(b-org)/dir);
   float len=max(0.,min(d.x,min(d.y,d.z)));
   float stepLen=len/48.;
   vec4 c=vec4(0.);
   for(int i=0;i<48;i++){
     vec3 pos=org+ray*((float(i)+.5)*stepLen);
     vec2 e=${above?'transmitted':'incoming'}(pos);
     float s=dot(e,clockPhase);
     float v=abs(s);
     float focus=exp(-.24*pow(abs(dot(pos.xy,ray.xy/max(.0001,length(ray.xy)))),2.));
     float edge=1.-smoothstep(19.,25.6,max(abs(pos.x),abs(pos.y)));
     float fade=${above?'smoothstep(.5,2.,pos.z)*(1.-smoothstep(height-4.,height,pos.z))':'smoothstep(-24.,-17.,pos.z)'};
     float alpha=1.-exp(-(${above?'.013+.44*focus':'.004+.23*focus'})*
       edge*fade*stepLen*(v*.87+.13*length(e))*smoothstep(.06,.65,v));
     vec3 light=color(s)*(.73+.54*smoothstep(.12,.93,v))+.27*smoothstep(1.1,2.1,v);
     c.rgb+=(1.-c.a)*alpha*light;
     c.a+=(1.-c.a)*alpha;
     if(c.a>.985)break;
   }
   gl_FragColor=vec4(c.rgb,c.a*.94);
 }`}

 function create(host){
  const scene=new T.Scene(),camera=new T.OrthographicCamera(-50,50,50,-50,.1,700);
  camera.up.set(0,0,1);
  const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:true});
  renderer.setClearColor(0x060a0f);
  const canvas=renderer.domElement,overlay=document.createElement('canvas'),ctx=overlay.getContext('2d');
  for(const el of [canvas,overlay]){
   el.style.cssText='position:absolute;inset:0;display:block;width:100%;height:100%;touch-action:none';
   host.appendChild(el)
  }
  canvas.style.cursor='grab';overlay.style.pointerEvents='none';
  canvas.setAttribute('aria-label','外部照射と回折層の3D表示。ドラッグで回転、ホイールまたはピンチで拡大');
  overlay.setAttribute('aria-hidden','true');
  function texture(){
   const t=new T.DataTexture(new Uint8Array(64*64*4),64,64,T.RGBAFormat);
   t.magFilter=t.minFilter=T.LinearFilter;t.needsUpdate=true;return t
  }
  const maskMap=texture(),body=new T.Group();
  scene.add(body);
  const u={};
  for(const [key,value] of Object.entries({
   plate:maskMap,clockPhase:new T.Vector2(1,0),ray:V(),k:V(),
   height:1,dz:1,rear:0,lastGap:0,depth:1,intervals:1,tailSteps:1,tail:1,lit:0,
   volume:null,amplitude:1,worldToBody:new T.Matrix4()
  }))u[key]={value};
  function shader(code,opts={}){
   return new T.ShaderMaterial({vertexShader,fragmentShader:'varying vec3 p,n;\n'+code,uniforms:u,...opts})
  }
  function insert(obj,order,z=0){
   obj.position.z=z;obj.renderOrder=order;body.add(obj);return obj
  }
  const mesh=(g,m,...args)=>insert(new T.Mesh(g,m),...args);
  const lines=(g,col,opacity,ord,z=0)=>insert(new T.LineSegments(g,
   new T.LineBasicMaterial({color:col,transparent:true,depthWrite:false,opacity})),ord,z);
  // Keep the lab grid fixed in inertial space; all other meshes move
  // together. It must never occlude a plate tilted through that plane.
  const floor=new T.Mesh(new T.PlaneGeometry(40000,40000),
    shader(grid,{defines:{FIXED_GRID:1},side:T.DoubleSide,depthWrite:false}));
  floor.position.z=-27;floor.renderOrder=-4;scene.add(floor);
  const support=mesh(new T.BoxGeometry(51.2,51.2,1.12),shader(wave+base),0,-.56);
  const lowerEdge=lines(new T.EdgesGeometry(support.geometry),0x90bdce,.76,2,-.56);
  const relief=mesh(new T.BufferGeometry(),shader(alloy,{polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}),1);
  const rim=lines(new T.BufferGeometry(),0xe6f7ff,.8,3);
  const gleam=mesh(new T.PlaneGeometry(51.2,51.2),shader(wave+paint,{
   transparent:true,blending:T.AdditiveBlending,depthWrite:false}),4,1.28);
  const plates=Array.from({length:3},(_,i)=>{
   const t=texture(),g=new T.PlaneGeometry(51.2,51.2);
   const layer=mesh(g,new T.MeshBasicMaterial({map:t,side:T.DoubleSide,transparent:true,depthWrite:false}),5+i);
   const outline=lines(new T.EdgesGeometry(g),0xabb9ff,.57,9+i);
   const exit=mesh(new T.PlaneGeometry(51.2,51.2),shader(wave+phaseExit,{
    side:T.DoubleSide,transparent:true,depthWrite:false}),12+i);
   return {layer,outline,t,exit}
  });
  const gas={transparent:true,depthWrite:false,premultipliedAlpha:true};
  const input=mesh(new T.BoxGeometry(51.2,51.2,22.86),shader(cloud(false),gas),-1,-12.57);
  const output=mesh(new T.BoxGeometry(51.2,51.2,1),shader(cloud(true),gas),8);
  const cross=mesh(new T.PlaneGeometry(51.2,1).rotateX(Math.PI/2).rotateZ(Math.PI/2),
   shader(wave+sectionField,{side:T.DoubleSide}),1);
  const crossEdges=lines(new T.EdgesGeometry(cross.geometry),0x82a4c3,.54,2);
  let lastMask,lastPhases;
  // Learning can modify a mask or phase array in place. Rebuild only
  // after an actual edit; a rigid pose or new incidence reuses the mesh.
  const changed=(a,b)=>a.length!==b?.length||a.some((x,i)=>x!==b[i]);
  let motion=null,mode='full',com=0,route=[],lastCamera=null,preset='iso';
  const pan=V(),axes=[];
  let model,data,watts=0,pendingMask=null,haveField=false,enabled=true,playing=true,alive=true;
  let az=1.05,el=.385,zoom=1,clock=0,previous=0,raf=0,w=0,h=0;
  function geometry(mask){
   const a=maskMap.image.data;
   for(let i=0;i<mask.length;i++){
    a[i*4]=Math.round(mask[i]*255);a[i*4+3]=255
   }
   maskMap.needsUpdate=true;
   const {geometry,edges}=WaveMesh.build(mask,64,51.2,1.24,.5);
   relief.geometry.dispose();rim.geometry.dispose();
   relief.geometry=geometry;rim.geometry=edges;
   relief.visible=!!geometry.index.count;rim.visible=!!edges.attributes.position.count
  }
  function phasePlates(){
   plates.forEach(({layer,outline,t,exit},j)=>{
    const phase=model.phases[j];layer.visible=outline.visible=!!phase;
    if(!phase)return;
    layer.position.z=outline.position.z=exit.position.z=(j+1)*model.gap;
    const a=t.image.data;
    for(let i=0;i<phase.length;i++){
     a[i*4]=78+55*Math.cos(phase[i]);a[i*4+1]=140+82*Math.cos(phase[i]+1.7);
     a[i*4+2]=197+55*Math.cos(phase[i]+3);a[i*4+3]=255
    }
    t.needsUpdate=true
   })
  }
  function field(){
   const last=model.phases.length*model.gap,tail=Math.min(model.distance,last?17:26);
   const height=last+tail,step=Math.min(1.2,model.lambda/4.15);
   const intervals=Math.ceil(model.gap/step),tailSteps=Math.ceil(tail/step);
   const depth=model.phases.length*(intervals+1)+tailSteps+1;
   const samples=[],buf=new Uint8Array(2*4096*depth);
   let peak=0,energy=0;
   for(let j=0;j<=model.phases.length;j++){
    const n=j===model.phases.length?tailSteps:intervals;
    const span=j===model.phases.length?tail:model.gap;
    for(let i=0;i<=n;i++){
     const z=j*model.gap+span*i/n-(j!==model.phases.length&&i===n?1e-5:0);
     const f=model.slice(data.res,z);samples.push(f);
     for(let x=0;x<4096;x++){
      const e=f.re[x]**2+f.im[x]**2;
      energy+=e;peak=Math.max(peak,e)
     }
    }
   }
   peak=Math.sqrt(peak)||1;
   for(let j=0;j<depth;j++){
    const f=samples[j];for(let i=0;i<4096;i++){
     const k=2*(4096*j+i);
     buf[k]=Math.round(128+127*f.re[i]/peak);
     buf[k+1]=Math.round(128+127*f.im[i]/peak)
    }
   }
   const t=new T.Data3DTexture(buf,64,64,depth);
   t.format=T.RGFormat;t.unpackAlignment=1;t.minFilter=t.magFilter=T.LinearFilter;t.needsUpdate=true;
   u.volume.value?.dispose();u.volume.value=t;
   u.amplitude.value=peak/Math.max(.002,.17*peak+.95*Math.sqrt(energy/(4096*depth)));
   u.height.value=height;u.lastGap.value=last;u.dz.value=model.gap;u.depth.value=depth;
   u.tail.value=tail;u.intervals.value=intervals;u.tailSteps.value=tailSteps;
   output.scale.z=height;output.position.z=height/2;
   haveField=true
  }
  const rad=Math.PI/180;
  function projection(vec){
   const q=vec.clone().project(camera);return [(1+q.x)*w/2,(1-q.y)*h/2]
  }
  function look(view){
   const angles={top:[0,Math.PI/2],bottom:[0,-Math.PI/2],front:[0,0],back:[Math.PI,0],
    right:[Math.PI/2,0],left:[-Math.PI/2,0],iso:[1.05,.385]};
   [az,el]=angles[view]||angles.iso;
   pan.set(0,0,0);zoom=1;preset=view;
   host.dispatchEvent(new CustomEvent('beamview',{bubbles:true,detail:view}));schedule()
  }
  function section(next){
   if(next===mode)return;
   if(next==='slice'){
    lastCamera={az,el,zoom,preset,pan:pan.clone()};look('right')
   }else if(mode==='slice'&&lastCamera){
    ({az,el,zoom,preset}=lastCamera);pan.copy(lastCamera.pan);lastCamera=null;
    host.dispatchEvent(new CustomEvent('beamview',{bubbles:true,detail:preset}))
   }
   mode=next;schedule()
  }
  function frame(show){
   const c=Math.cos(el),s=Math.sin(el),a=Math.cos(az),b=Math.sin(az);
   const dir=V(b*c,-a*c,s),right=V(a,b,0),up=V(-s*b,s*a,c);
   camera.up.copy(up);
   const back=!!data.back,last=model.gap*model.phases.length;
   // Leave room for both illumination directions when rotating through
   // grazing incidence or switching sources. The camera must not jump.
   const tail=u.height.value-last,reach=Math.max(tail,24);
   const top=show&&mode!=='layers'?last+(motion?reach:back?24:tail):last+1.3;
   const bottom=show&&mode!=='layers'?-(motion?reach:back?tail:24):-1.12;
   const aspect=w/h,mid=(top+bottom)*.5,half=(top-bottom)*.5;
   const center=V(0,0,mid),pivot=V(0,0,com);
   const rot=(motion?.theta||0)*rad;
   body.rotation.x=rot;
   body.position.copy(pivot).sub(pivot.clone().applyQuaternion(body.quaternion));
   if(motion)body.position.add(V(...motion.p));
   body.updateMatrixWorld(true);
   u.worldToBody.value.copy(body.matrixWorld).invert();
   u.ray.value.copy(dir).negate().applyQuaternion(body.quaternion.clone().invert());
   u.rear.value=+back;
   if(back)u.ray.value.z*=-1;
   if(motion&&Number.isFinite(motion.relative)){
    const incidence=motion.relative*rad;
    u.k.value.set(0,Math.sin(incidence),Math.abs(Math.cos(incidence))).multiplyScalar(model.k)
   }else u.k.value.set(data.incident[0],data.incident[1],Math.abs(data.incident[2])).multiplyScalar(model.k);
   // Project the complete run once per camera pose for a steady frame.
   // For exceptional runs longer than several body lengths, follow the
   // specimen at a bounded scale rather than reducing it to a single pixel.
   let frustum;
   if(!motion&&mode==='full'&&!back){
    const span=51.2*(Math.abs(a)+Math.abs(b));
    const extent=Math.max((top-bottom)*Math.abs(c)+Math.abs(s)*span,50);
    frustum=Math.max((show?1.02:1.22)*extent,(show?1.24:1.1)*span/aspect)
   }else{
    function bounds(axis){
     let min=Infinity,max=-Infinity;
     for(const row of (route.length?route:[motion])){
      const t=(row?.theta||0)*rad,k=Math.cos(t),l=Math.sin(t);
      const z=-axis.y*l+axis.z*k,y=axis.y*k+axis.z*l;
      const p=row?.p||[0,0,0];
      const d=p[0]*axis.x+p[1]*axis.y+(p[2]+com)*axis.z+(mid-com)*z;
      const radius=25.6*((mode==='slice'?0:Math.abs(axis.x))+Math.abs(y))+half*Math.abs(z);
      min=Math.min(min,d-radius);max=Math.max(max,d+radius)
     }
     return {span:max-min,mid:(max+min)*.5}
    }
    const bx=bounds(right),by=bounds(up);
    frustum=Math.max(53,by.span*1.15,bx.span*(mode==='slice'?1.55:1.22)/aspect);
    const far=3*Math.max(76,2*half,65/aspect);
    const chase=Math.max(0,1-far/frustum);
    center.applyMatrix4(body.matrixWorld);
    const focusX=center.dot(right),focusY=center.dot(up);
    center.addScaledVector(right,(bx.mid-focusX)*(1-chase)).addScaledVector(up,(by.mid-focusY)*(1-chase));
    frustum=Math.min(far,frustum)
   }
   frustum/=zoom;center.add(pan);
   camera.top=frustum/2;camera.bottom=-frustum/2;camera.right=frustum*aspect/2;camera.left=-camera.right;
   camera.position.copy(center).addScaledVector(dir,250);
   camera.lookAt(center);camera.updateProjectionMatrix();camera.updateMatrixWorld()
  }
  function label(x,y,text,color,align='center',size=11){
   ctx.save();ctx.font='600 '+size+'px "Yu Gothic UI",sans-serif';ctx.textBaseline='middle';ctx.textAlign=align;
   ctx.strokeStyle='#03101f';ctx.lineWidth=3;ctx.lineJoin='round';ctx.strokeText(text,x,y);
   ctx.fillStyle=color;ctx.fillText(text,x,y);ctx.restore()
  }
  function line(x,y,u,v,col,width=1){
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);ctx.lineWidth=width;ctx.strokeStyle=col;ctx.stroke()
  }
  function dot(x,y,r,col){
   ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill()
  }
  // Small, clickable world compass. Farther ends are drawn first when
  // looking along one axis. A drag anywhere else remains an orbit gesture.
  function compass(){
   const small=h<270||w<420,r=small?18:25;
   const x=w-(small?33:47),y=h-(small?51:65);
   const q=camera.quaternion.clone().invert();
   const pairs=[['X','#ff8585','right','left'],['Y','#80efb6','back','front'],['Z','#77bcff','top','bottom']];
   axes.length=0;
   for(let i=0;i<3;i++){
    const [key,color,front,back]=pairs[i];
    for(const sign of [-1,1]){
     const v=V().setComponent(i,sign).applyQuaternion(q);
     axes.push({x:x+v.x*r,y:y-v.y*r,z:v.z,key,color,view:sign>0?front:back,sign})
    }
   }
   axes.sort((a,b)=>a.z-b.z);
   dot(x,y,r+9,'#06101980');
   for(const p of axes){
    if(p.z<-.97)continue;
    line(x,y,p.x,p.y,p.color+(p.sign>0?'de':'6d'),1.4);
    dot(p.x,p.y,p.sign>0?7:4,p.sign>0?p.color:'#0b1c28');
    if(p.sign>0){
     ctx.save();ctx.fillStyle='#03111e';ctx.font='bold 10px sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';
     ctx.fillText(p.key,p.x,p.y+.5);ctx.restore()
    }else{
     ctx.strokeStyle=p.color;ctx.lineWidth=1.3;ctx.stroke()
    }
   }
  }
  function structureLabels(){
   if(mode==='full')return;
   let prev=null;
   for(let i=0;i<=model.phases.length;i++){
    const [x,y]=projection(V(mode==='slice'?0:25.6,25.6,i*model.gap).applyMatrix4(body.matrixWorld));
    const dx=x>w/2?1:-1,tx=clamp(x+dx*17,36,w-36);
    let ty=y;
    if(prev!=null&&Math.abs(y-prev)<13)ty=prev-13;
    if(ty<9||ty>h-8)continue;
    const color=i?'#bebdff':'#9beedf';
    line(x,y,tx,ty,color+'c0');dot(x,y,2,color);
    label(tx+dx*3,ty,i?'NN '+i:'格子',color,dx>0?'left':'right',10);
    prev=ty
   }
  }
  function trail(){
   if(!motion)return;
   const path=[];
   for(const r of route){
    if(r.t>motion.t)break;
    path.push(projection(V(...r.p).add(V(0,0,com))))
   }
   const [x,y]=projection(V(...motion.p).add(V(0,0,com)));
   const [a,b]=projection(V(0,0,com));
   if(Math.hypot(x-a,y-b)>12){
    ctx.save();ctx.beginPath();ctx.moveTo(a,b);
    for(const p of path)ctx.lineTo(...p);
    ctx.lineTo(x,y);ctx.lineWidth=4;ctx.strokeStyle='#00121dcc';ctx.stroke();
    ctx.lineWidth=1.65;ctx.strokeStyle='#64f5dc';ctx.stroke();
    dot(a,b,4,'#87ffe2');dot(a,b,2,'#05232b');label(a-9,b,'始点','#aaffeb','right',10);
    for(let i=0;i<path.length;i+=Math.max(1,Math.round(route.length/12))){
     dot(...path[i],1.8,'#c4fff5')
    }
    ctx.restore()
   }
   return [x,y]
  }
  function arrows(show){
   ctx.clearRect(0,0,w,h);
   structureLabels();
   const point=trail();
   const sx=Math.min(w*.325,h*.49),len=clamp(Math.min(w,h)*.205,24,84);
   const y0=h*.245,y1=h*.76;
   function arrow(vec,x,y,title,col,pulse,anchor=0){
    const size=Math.hypot(...vec);
    if(size<1e-12)return;
    const d3=V(...vec).normalize();
    if(!anchor)d3.applyQuaternion(body.quaternion);
    const dir=d3.applyQuaternion(camera.quaternion.clone().invert());
    const dx=dir.x*len/2,dy=-dir.y*len/2,d=Math.hypot(dx,dy);
    const angle=Math.atan2(dy,dx),r=Math.min(8,d*.5);
    const end=anchor?d*anchor:d,start=anchor?0:-d;
    ctx.save();ctx.translate(x,y);
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.shadowBlur=3;ctx.shadowColor='#040a12';
    if(d>4){
     ctx.rotate(angle);
     line(start,0,end-r*.65,0,'#020816e0',4.6);line(start,0,end-r*.65,0,col,2.3);
     ctx.beginPath();ctx.moveTo(end,0);ctx.lineTo(end-r*1.45,-r*.62);
     ctx.lineTo(end-1.11*r,0);ctx.lineTo(end-r*1.45,r*.62);ctx.closePath();ctx.fillStyle=col;ctx.fill();
     if(pulse)dot(start+(end-start-r)*((clock/TAU)%1),0,2.2,'#fff')
    }else{
     const radius=anchor>2?11:7;
     ctx.lineWidth=1.7;ctx.beginPath();ctx.arc(0,0,radius,0,TAU);ctx.strokeStyle=col;ctx.stroke();
     if(dir.z>0)dot(0,0,2.3,col);
     else{line(-3,-3,3,3,col,1.8);line(-3,3,3,-3,col,1.8)}
    }
    ctx.restore();
    const off=anchor>2?-1:1;
    const lx=anchor?x+anchor*dx+off*17:x+(x<w/2?-1:1)*(Math.abs(dx)+21);
    const ly=anchor?y+anchor*dy+off*4:y;
    label(clamp(lx,16,w-16),clamp(ly,10,h-10),title,col,'center',clamp(h*.04,10,13))
   }
   const inc=Number.isFinite(motion?.relative)?[0,Math.sin(motion.relative*rad),Math.cos(motion.relative*rad)]:data.incident;
   const fromTop=!!data.back!==(V(0,0,1).applyQuaternion(body.quaternion).dot(camera.up)<-1e-8);
   if(show||(!watts&&enabled))arrow(inc,w/2-sx,fromTop?y0:y1,'入射',show?'#97d8ff':'#8093a3',show);
   if(show)arrow(data.outgoing,w/2-sx,fromTop?y1:y0,'出射','#7cffe0',true);
   if(motion){
    arrow(motion.v,...point,'速度','#72beff',false,2.45);
    arrow(motion.f,...point,'力','#ffac69',false,1.48);
    dot(...point,3,'#e0f8ff')
   }else if(show&&mode!=='full'){
    const center=projection(V(0,0,model.gap*model.phases.length*.5));
    arrow(data.force,...center,'力','#ffac69',false,1.48)
   }else if(show)arrow(data.force,w/2+sx,h*.36,'力','#ffac69',false);
   compass()
  }
  function schedule(){
   if(alive&&w&&h&&!raf)raf=requestAnimationFrame(render)
  }
  let previewing=false,needGeometry=false;
  function render(time){
   raf=0;
   if(!model||!alive||!w||!h||!host.clientWidth||!host.clientHeight)return;
   if(needGeometry){
    geometry(pendingMask||model.mask);phasePlates();
    lastMask=model.mask.slice();lastPhases=model.phases.map(p=>p.slice());
    needGeometry=false;pendingMask=null
   }
   const show=enabled&&!previewing&&watts>0;
   if(show&&!haveField)field();
   if(playing&&show&&previous)clock+=TAU*Math.min(.14,(time-previous)*.00077);
   previous=playing&&show?time:0;
   u.clockPhase.value.set(Math.cos(clock),Math.sin(clock));
   const slice=mode==='slice',stack=mode==='layers',last=model.phases.length*model.gap;
   const height=last+Math.min(model.distance,last?17:26);
   u.lit.value=+show;u.lastGap.value=last;u.dz.value=model.gap;u.height.value=height;
   support.visible=lowerEdge.visible=!slice;
   relief.visible=!slice&&!!relief.geometry.index?.count;rim.visible=!slice&&!!rim.geometry.attributes.position?.count;
   gleam.visible=show&&!slice;input.visible=show&&!slice&&!stack;
   output.visible=input.visible&&data.res.emitted>0;
   input.position.z=data.back?last+12.57:-12.57;
   output.position.z=data.back?last-height/2:height/2;
   cross.visible=crossEdges.visible=slice;
   cross.scale.z=crossEdges.scale.z=height+24;
   cross.position.z=crossEdges.position.z=data.back?last-(height-24)/2:(height-24)/2;
   frame(slice||enabled);
   const fromBelow=u.ray.value.z*(data.back?-1:1)>0;
   plates.forEach(({layer,outline,exit},j)=>{
    layer.visible=outline.visible=!slice&&j<model.phases.length;
    layer.material.opacity=stack?.68:show?.25:.45;
    exit.visible=show&&stack&&layer.visible;
    const order=5+3*(fromBelow?2-j:j);
    layer.renderOrder=stack?order:5+j;
    exit.renderOrder=order+1;outline.renderOrder=stack?order+2:9+j
   });
   renderer.render(scene,camera);
   arrows(show);if(playing&&show)schedule()
  }
  function resize(){
   w=host.clientWidth;h=host.clientHeight;
   if(!w||!h){previous=0;return}
   const ratio=Math.min(2,window.devicePixelRatio||1);
   renderer.setPixelRatio(Math.min(ratio,Math.sqrt(1.3e6/(w*h))));
   renderer.setSize(w,h,false);
   overlay.width=Math.round(w*ratio);overlay.height=Math.round(h*ratio);
   ctx.setTransform(ratio,0,0,ratio,0,0);schedule()
  }
  const ro=new ResizeObserver(resize);ro.observe(host);resize();
  const points=new Map();
  const magnify=f=>{zoom=clamp(zoom*f,.35,7);schedule()};
  function move(dx,dy){
   const k=(camera.top-camera.bottom)/h;
   pan.addScaledVector(V(1,0,0).applyQuaternion(camera.quaternion),-dx*k);
   pan.addScaledVector(camera.up,dy*k);schedule()
  }
  const pick=e=>{
   const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top;
   return axes.filter(a=>a.z>=-.97&&Math.hypot(x-a.x,y-a.y)<9).at(-1)
  };
  canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-.0011*e.deltaY))};
  canvas.onpointerdown=e=>{
   if(e.button>1)return;
   e.preventDefault();canvas.setPointerCapture(e.pointerId);
   const axis=e.button===0&&!e.shiftKey&&pick(e);
   canvas.style.cursor=axis?'pointer':'grabbing';
   points.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.shiftKey||e.button===1,axis});
   if(points.size>1)for(const p of points.values())p.axis=null
  };
  canvas.onpointermove=e=>{
   const p=points.get(e.pointerId);
   if(!p){canvas.style.cursor=pick(e)?'pointer':'grab';return}
   const x=e.clientX,y=e.clientY,dx=x-p.x,dy=y-p.y;
   if(points.size>1){
    const a=Array.from(points.values()).find(q=>q!==p);
    magnify(Math.hypot(x-a.x,y-a.y)/Math.max(1,Math.hypot(p.x-a.x,p.y-a.y)));
    move(dx*.5,dy*.5)
   }else if(p.pan||e.shiftKey)move(dx,dy);
   else if(!p.axis||Math.hypot(dx,dy)>3){
    p.axis=null;az-=dx*.009;el+=dy*.008;schedule()
   }
   p.x=x;p.y=y
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
   const p=points.get(e.pointerId);
   if(e.type==='pointerup'&&p?.axis&&pick(e)?.view===p.axis.view)look(p.axis.view);
   points.delete(e.pointerId);if(!points.size)canvas.style.cursor='grab'
  };
  function destroy(){
   if(!alive)return;
   alive=false;ro.disconnect();cancelAnimationFrame(raf);points.clear();
   scene.traverse(o=>{o.geometry?.dispose();o.material?.map?.dispose();o.material?.dispose()});
   maskMap.dispose();u.volume.value?.dispose();renderer.dispose();renderer.forceContextLoss();
   canvas.remove();overlay.remove()
  }
  return {
   update(m,item,power){
    if(!alive)return;
    if(item.res!==data?.res||m!==model)haveField=false;
    if(previewing||m!==model||changed(m.mask,lastMask)||m.phases.length!==lastPhases?.length||
     m.phases.some((v,i)=>changed(v,lastPhases[i])))needGeometry=true;
    model=m;data=item;watts=power;pendingMask=null;previewing=false;
    schedule()
   },
   preview(mask){if(model){pendingMask=mask;previewing=needGeometry=true;schedule()}},
   waves(on){enabled=!!on;schedule()},
   play(on){playing=!!on;previous=0;schedule()},
   pose(row,comZ,path){
    motion=row||null;com=motion?comZ??model.gap*model.phases.length/2:0;route=motion?path||[motion]:[];schedule()
   },
   section,view:look,home(){look(mode==='slice'?'right':'iso')},destroy
  }
 }
 return {create}
})();
