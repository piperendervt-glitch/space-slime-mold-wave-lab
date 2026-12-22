// The field here is for a free-space plane wave, not the side-fed waveguide.
// All geometry uses millimetres, with the aperture in XY and +Z upward.
const BeamView=(()=>{
 'use strict';
 const TAU=2*Math.PI,clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
 const vertexShader=`varying vec3 p,n;
 void main(){
   n=normal;
   p=(modelMatrix*vec4(position,1.)).xyz;
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
 }`;
 const grid=`
 void main(){
   vec2 g=p.xy/6.4;
   vec2 d=abs(fract(g-.5)-.5)/max(vec2(.0001),fwidth(g));
   float line=1.-smoothstep(.0,.85,min(d.x,d.y));
   float point=1.-smoothstep(.0,1.5,length(d));
   float f=exp(-dot(p.xy,p.xy)*.00035);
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
 uniform float height,dz,lastGap,depth,intervals,tailSteps,tail,amplitude;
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
   float s=dot(incoming(vec3(p.xy,0.)),clockPhase);
   vec3 c=mix(vec3(.075,.12,.16),vec3(.22,.34,.4),val);
   c+=lit*color(s)*abs(s)*(.045+.22*val);
   if(abs(n.z)<.5)c*=.45;
   gl_FragColor=vec4(c,1.);
 }`;
 const paint=`
 void main(){
   float val=texture2D(plate,p.xy/51.2+.5).r;
   float s=dot(incoming(vec3(p.xy,0.)),clockPhase);
   gl_FragColor=vec4(.6*val*abs(s)*color(s),1.);
 }`;
 // Volume shading emphasizes a thin vertical section for clarity when
 // viewed obliquely. Sample spacing is independent of the animation clock.
 function cloud(above){return wave+`
 void main(){
   vec3 a=vec3(-25.6,-25.6,${above?'0.':'-24.'});
   vec3 b=vec3(25.6,25.6,${above?'height':'-1.14'});
   vec3 dir=mix(ray,vec3(.00001),lessThan(abs(ray),vec3(.00001)));
   vec3 d=max((a-p)/dir,(b-p)/dir);
   float len=max(0.,min(d.x,min(d.y,d.z)));
   float stepLen=len/48.;
   vec4 c=vec4(0.);
   for(int i=0;i<48;i++){
     vec3 pos=p+ray*((float(i)+.5)*stepLen);
     vec2 e=${above?'transmitted':'incoming'}(pos);
     float s=dot(e,clockPhase);
     float v=abs(s);
     float focus=exp(-.24*pow(abs(dot(pos.xy,normalize(ray.xy))),2.));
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
  const maskMap=texture();
  const u={};
  for(const [key,value] of Object.entries({
   plate:maskMap,clockPhase:new T.Vector2(1,0),ray:V(),k:V(),
   height:1,dz:1,lastGap:0,depth:1,intervals:1,tailSteps:1,tail:1,lit:0,
   volume:null,amplitude:1
  }))u[key]={value};
  function shader(code,opts={}){
   return new T.ShaderMaterial({vertexShader,fragmentShader:'varying vec3 p,n;\n'+code,uniforms:u,...opts})
  }
  function insert(obj,order,z=0){
   obj.position.z=z;obj.renderOrder=order;scene.add(obj);return obj
  }
  const mesh=(g,m,...args)=>insert(new T.Mesh(g,m),...args);
  const lines=(g,col,opacity,ord,z=0)=>insert(new T.LineSegments(g,
   new T.LineBasicMaterial({color:col,transparent:true,depthWrite:false,opacity})),ord,z);
  mesh(new T.PlaneGeometry(800,800),shader(grid),-4,-27);
  const support=mesh(new T.BoxGeometry(51.2,51.2,1.12),shader(wave+base),0,-.56);
  lines(new T.EdgesGeometry(support.geometry),0x90bdce,.76,2,-.56);
  const relief=mesh(new T.BufferGeometry(),shader(alloy,{polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1}),1);
  const rim=lines(new T.BufferGeometry(),0xe6f7ff,.8,3);
  const gleam=mesh(new T.PlaneGeometry(51.2,51.2),shader(wave+paint,{
   transparent:true,blending:T.AdditiveBlending,depthWrite:false}),4,1.28);
  const plates=Array.from({length:3},(_,i)=>{
   const t=texture(),g=new T.PlaneGeometry(51.2,51.2);
   const layer=mesh(g,new T.MeshBasicMaterial({map:t,side:T.DoubleSide,transparent:true,depthWrite:false}),5+i);
   const outline=lines(new T.EdgesGeometry(g),0xabb9ff,.57,9+i);
   return {layer,outline,t}
  });
  const gas={transparent:true,depthWrite:false,premultipliedAlpha:true};
  const input=mesh(new T.BoxGeometry(51.2,51.2,22.86),shader(cloud(false),gas),-1,-12.57);
  const output=mesh(new T.BoxGeometry(51.2,51.2,1),shader(cloud(true),gas),8);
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
   plates.forEach(({layer,outline,t},j)=>{
    const phase=model.phases[j];layer.visible=outline.visible=!!phase;
    if(!phase)return;
    layer.position.z=outline.position.z=(j+1)*model.gap;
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
  function frame(show){
   const c=Math.cos(el),s=Math.sin(el),a=Math.cos(az),b=Math.sin(az);
   const span=51.2*(Math.abs(a)+Math.abs(b));
   const top=show?u.height.value:model.gap*model.phases.length+1.3;
   const bottom=show?-24:-1.1;
   const aspect=w/h;
   const extent=Math.max((top-bottom)*c+s*span,50);
   const frustum=Math.max((show?1.02:1.22)*extent,(show?1.24:1.1)*span/aspect)/zoom;
   camera.top=frustum/2;camera.bottom=-frustum/2;camera.right=frustum*aspect/2;camera.left=-camera.right;
   const center=V(0,0,(top+bottom)*.5),dir=V(b*c,-a*c,s);
   camera.position.copy(center).addScaledVector(dir,250);
   camera.lookAt(center);camera.updateProjectionMatrix();camera.updateMatrixWorld();
   u.ray.value.copy(dir).negate()
  }
  function arrows(show){
   ctx.clearRect(0,0,w,h);
   if(!show)return;
   const sx=Math.min(w*.325,h*.49),len=clamp(Math.min(w,h)*.205,24,84);
   const y0=h*.245,y1=h*.76;
   function arrow(vec,x,y,label,col,pulse){
    const size=Math.hypot(...vec);
    if(size<1e-12)return;
    const dir=V(...vec).normalize().applyQuaternion(camera.quaternion.clone().invert());
    const dx=dir.x*len/2,dy=-dir.y*len/2,d=Math.hypot(dx,dy);
    const angle=Math.atan2(dy,dx),r=Math.min(9,d*.45);
    ctx.save();ctx.translate(x,y);
    ctx.lineCap='round';ctx.lineJoin='round';
    ctx.strokeStyle=col;ctx.fillStyle=col;
    ctx.shadowBlur=3;ctx.shadowColor='#040a12';
    if(d>5){
     ctx.rotate(angle);ctx.beginPath();ctx.moveTo(-d,0);ctx.lineTo(d-r,0);
     ctx.strokeStyle='#020816d0';ctx.lineWidth=4.6;ctx.stroke();
     ctx.strokeStyle=col;ctx.lineWidth=2.3;ctx.stroke();
     ctx.beginPath();ctx.moveTo(d,0);ctx.lineTo(d-r*1.45,-r*.62);
     ctx.lineTo(d-1.11*r,0);ctx.lineTo(d-r*1.45,r*.62);ctx.closePath();ctx.fill();
     if(pulse){
      ctx.beginPath();ctx.arc(-d+(2*d-r*1.2)*((clock/TAU)%1),0,2.2,0,TAU);
      ctx.fillStyle='#fff';ctx.fill()
     }
    }else{
     ctx.lineWidth=1.7;ctx.beginPath();ctx.arc(0,0,7,0,TAU);ctx.stroke();ctx.beginPath();
     if(dir.z>0){ctx.arc(0,0,2,0,TAU);ctx.fill()}
     else{ctx.moveTo(-3,-3);ctx.lineTo(3,3);ctx.moveTo(3,-3);ctx.lineTo(-3,3);ctx.stroke()}
    }
    ctx.restore();ctx.save();
    ctx.textAlign='center';ctx.textBaseline='middle';
    ctx.font='bold '+clamp(h*.04,10,13)+'px "Yu Gothic UI", sans-serif';
    const lx=clamp(x+(x<w/2?-1:1)*(Math.abs(dx)+21),16,w-16);
    ctx.strokeStyle='#05111e';ctx.lineJoin='round';ctx.lineWidth=3.7;
    ctx.strokeText(label,lx,y);ctx.fillStyle=col;ctx.fillText(label,lx,y);ctx.restore()
   }
   arrow(data.incident,w/2-sx,y1,'入射','#97d8ff',true);
   arrow(data.outgoing,w/2-sx,y0,'出射','#7cffe0',true);
   arrow(data.force,w/2+sx,h*.36,'力','#ffac69',false)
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
    needGeometry=false;pendingMask=null
   }
   const show=enabled&&!previewing&&watts>0;
   if(show&&!haveField)field();
   if(playing&&show&&previous)clock+=TAU*Math.min(.14,(time-previous)*.00077);
   previous=playing&&show?time:0;
   u.clockPhase.value.set(Math.cos(clock),Math.sin(clock));
   u.lit.value=+show;input.visible=gleam.visible=show;output.visible=show&&data.res.emitted>0;
   for(const {layer} of plates)layer.material.opacity=show?.25:.45;
   frame(enabled&&watts>0);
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
  const magnify=f=>{zoom=clamp(zoom*f,.46,4.5);schedule()};
  canvas.onwheel=e=>{e.preventDefault();magnify(Math.exp(-.0011*e.deltaY))};
  canvas.onpointerdown=e=>{
   canvas.setPointerCapture(e.pointerId);canvas.style.cursor='grabbing';
   points.set(e.pointerId,[e.clientX,e.clientY])
  };
  canvas.onpointermove=e=>{
   const p=points.get(e.pointerId);if(!p)return;
   const x=e.clientX,y=e.clientY;
   if(points.size>1){
    const a=Array.from(points.values()).find(q=>q!==p);
    magnify(Math.hypot(x-a[0],y-a[1])/Math.max(1,Math.hypot(p[0]-a[0],p[1]-a[1])))
   }else{
    az-=(x-p[0])*.009;el=clamp(el+(y-p[1])*.008,.028,Math.PI/2-.001);schedule()
   }
   points.set(e.pointerId,[x,y])
  };
  canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>{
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
    model=m;data=item;watts=power;needGeometry=true;pendingMask=null;previewing=false;
    u.k.value.set(...data.incident).multiplyScalar(model.k);schedule()
   },
   preview(mask){if(model){pendingMask=mask;previewing=needGeometry=true;schedule()}},
   waves(on){enabled=!!on;schedule()},
   play(on){playing=!!on;previous=0;schedule()},
   home(){az=1.05;el=.385;zoom=1;schedule()},destroy
  }
 }
 return {create}
})();
