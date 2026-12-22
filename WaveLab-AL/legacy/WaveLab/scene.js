/* LUNA 60 Wave Lab. Camera uses z-up millimetres throughout. */
// Re[(a+i b) exp(-i t)] = a cos(t) + b sin(t). A positive spatial
// phase e.g. exp(+i beta x) therefore travels toward increasing x.
function setWaveClock(out,t){out.set(Math.cos(t),Math.sin(t))}
function createScene(host){
 const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), vec=(...xs)=>new T.Vector2(...xs);
 const scene=new T.Scene(), camera=new T.OrthographicCamera(-60,60,45,-45,.1,600);
 camera.up.set(0,0,1);
 const renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance',preserveDrawingBuffer:true});
 renderer.setClearColor(0x070b12);renderer.setPixelRatio(Math.min(1.8,devicePixelRatio||1));
 host.appendChild(renderer.domElement);
 const add=(obj,p=scene,order=0,x=0,y=0,z=0)=>{obj.position.set(x,y,z);p.add(obj);obj.renderOrder=order;return obj};
 const mesh=(g,m,...a)=>add(new T.Mesh(g,m),...a);
 const root=add(new T.Group()), fx=add(new T.Group()), marker=add(new T.Group()), layers=add(new T.Group());
 let az=-.59,elev=.49,zoom=1,pan=V(),focus=V(),frustum=90,rx=28,mode='field',spin=false,model,detail,outline,layerN=-1,guide=[],labels=[],energy=0,shown=1,sliceY=0,dirty=true;
 function line(p,pts,color,opacity=1,order=3,loop=false){
  return add(new (loop?T.LineLoop:T.Line)(new T.BufferGeometry().setFromPoints(pts),new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false})),p,order);
 }
 function rect(p,w,h,z,col,alpha){return line(p,[V(-w,-h,z),V(w,-h,z),V(w,h,z),V(-w,h,z)],col,alpha,4,true)}
 function drop(p){p.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){if(o.material.map)o.material.map.dispose();o.material.dispose()}});p.clear()}
 const commonV='varying vec3 wp; void main(){wp=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);}';
 function shader(f,uniforms={},options={}){return new T.ShaderMaterial({uniforms,vertexShader:commonV,fragmentShader:'varying vec3 wp;\n'+f,...options})}
 const ground=mesh(new T.PlaneGeometry(850,850),shader(`
 void main(){
  vec2 p=wp.xy/6.4;
  vec2 q=abs(fract(p-.5)-.5)/max(fwidth(p),vec2(.0001));
  float g=1.-smoothstep(.0,.85,min(q.x,q.y));
  float d=1.-smoothstep(.0,1.7,length(q));
  float v=exp(-dot(wp.xy,wp.xy)*.00017);
  float sh=smoothstep(23.,41.,max(abs(wp.x-2.),abs(wp.y-2.)));
  vec3 c=vec3(.026,.040,.064)+v*(.4+.6*sh)*(vec3(.018,.022,.035)+vec3(.075,.096,.124)*g+vec3(.1,.135,.164)*d);
  gl_FragColor=vec4(c,1.);
 }`),scene,-2,0,0,-4.5);
 function tex(arr,n=64){
  const m=new T.DataTexture(arr,n,n,T.RGBAFormat);m.magFilter=T.LinearFilter;m.minFilter=T.LinearFilter;m.needsUpdate=true;return m
 }
 const map=tex(new Uint8Array(64*64*4)),target=tex(new Uint8Array(64*64*4));
 const uni={phase:{value:vec(1,0)},amp:{value:1},beta:{value:1.82},ray:{value:V()},source:{value:0},h:{value:28},depth:{value:1},field:{value:null},plate:{value:map},gain:{value:1},cut:{value:0},target:{value:target},visibleE:{value:1}};
 const base=mesh(new T.BoxGeometry(51.2,51.2,1.6),new T.MeshStandardMaterial({color:0x354250,metalness:.51,roughness:.34}),root,0,0,0,-.8);
 const edge=(obj,color,opacity=.6)=>add(new T.LineSegments(new T.EdgesGeometry(obj.geometry,20),new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false})),obj,2);
 edge(base,0xbccee2,.77);
 add(new T.HemisphereLight(0xeaf1ff,0x647088,1.9));
 add(new T.DirectionalLight(0xfdf6ee,2.5),scene,0,-35,-38,67);
 add(new T.DirectionalLight(0x9cceff,1.4),scene,0,43,36,20);
 const reliefMat=shader(`
 uniform sampler2D plate;varying vec3 norm;
 void main(){
 vec3 n=normalize(norm);
 vec2 uv=wp.xy/51.2+.5;
 float x=dot(uv,vec2(.64,.45));
 float light=.5+.5*sin(x*7.-1.);
 vec3 glossy=mix(vec3(.22,.27,.34),vec3(.47,.53,.58),.15+.85*light);
 float f=pow(max(0.,dot(n,normalize(vec3(-.5,-.7,.8)))),1.8);
 vec3 c=glossy*(.43+.55*abs(n.z))+.3*f;
 c=mix(c,vec3(1.,.66,.25),texture2D(plate,uv).g*.85);
 gl_FragColor=vec4(c,1.);
 }`,uni,{polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1});
 reliefMat.vertexShader='varying vec3 norm;'+commonV.replace('wp=','norm=normal;wp=');
 const rimMat=new T.LineBasicMaterial({color:0xe7f5ff,transparent:true,opacity:.66,depthWrite:false});
 const waveColors=`
 uniform vec2 phase;uniform float beta,source,visibleE;
 vec3 rgbWave(float v){return mix(vec3(.18,.34,1.),vec3(1.,.135,.235),smoothstep(-.075,.075,v));}
 `;
 const surface=mesh(new T.PlaneGeometry(51.2,51.2),shader(waveColors+`
 uniform sampler2D plate;
 void main(){
 vec2 uv=wp.xy/51.2+.5;vec4 info=texture2D(plate,uv);
 vec2 p=wp.xy-vec2(-29.6,source);float r=length(p);
 float v=dot(phase,vec2(cos(beta*r),sin(beta*r)));
 float a=(.25+.75*p.x/r)*sqrt(9./r);
 vec3 col=rgbWave(v)*abs(v)*a*(.29+.44*info.r)*visibleE;
 gl_FragColor=vec4(col+vec3(.95,.55,.06)*info.g*.43,1.);
 }`,uni,{transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}),root,5,0,0,.84);
 for(let u=0;u<3;u++){
  const cy=9.6*(u-1);
  const g=add(new T.Group(),root,0,0,cy,-.61);guide.push(g);
  const s=new T.Shape();
  s.moveTo(-58,-1.05);s.lineTo(-31,-1.05);s.lineTo(-25.55,-2.4);s.lineTo(-25.55,2.4);s.lineTo(-31,1.05);s.lineTo(-58,1.05);s.closePath();
  const wire=mesh(new T.ExtrudeGeometry(s,{depth:1.12,bevelEnabled:false}),new T.MeshStandardMaterial({color:0x536371,roughness:.32,metalness:.57,transparent:true}),g,1);
  edge(wire,0xd9ecfa,.8);
 }
 const port=mesh(new T.PlaneGeometry(32.4,7),shader(waveColors+`
 void main(){
  float y=(wp.y-source)/(1.+1.2*smoothstep(-31.,-25.,wp.x));
  float x=beta*(wp.x+29.6);
  float v=dot(phase,vec2(cos(x),sin(x)));
  float m=exp(-1.1*y*y);
  gl_FragColor=vec4(visibleE*m*(rgbWave(v)*abs(v)*1.6+.12),1.);
 }`,uni,{transparent:true,blending:T.AdditiveBlending,depthWrite:false,side:T.DoubleSide}),root,7,-41.8,0,.57);
 const volumeShader=waveColors+`
 precision highp sampler3D;
 uniform sampler3D field;uniform float amp,h,depth,gain,cut;uniform vec3 ray;
 vec2 fetchF(vec3 p){
  vec3 uv=vec3(p.xy/51.2+.5,(p.z/h*(depth-1.)+.5)/depth);
  return (texture(field,uv).rg*255.-128.)/127.*amp;
 }
 vec4 sampleF(vec3 p,float mul){
  vec2 E=fetchF(p);
  float a=length(E)*gain;
  float s=dot(E,phase)*gain;
  float fade=smoothstep(.0,1.6,p.z)*(1.-smoothstep(24.,25.6,max(abs(p.x),abs(p.y))));
  float t=abs(s);
  vec3 c=rgbWave(s)*(.52+.55*smoothstep(.0,.72,t))+vec3(.28,.32,.38)*smoothstep(.8,2.35,t);
  float k=smoothstep(.06,.73,a)*(.16*a+.84*t);
  return vec4(c,min(.95,fade*(1.-exp(-k*mul))));
 }`;
 const cloud=mesh(new T.BoxGeometry(51.2,51.2,1),shader(volumeShader+`
 void main(){
  vec3 v=mix(ray,vec3(.00001),lessThan(abs(ray),vec3(.00001)));
  vec3 dist=max((vec3(25.6,25.6,h)-wp)/v,(vec3(-25.6,-25.6,0.)-wp)/v);
  float len=max(0.,min(min(dist.x,dist.y),dist.z));
  vec4 outC=vec4(0.);
  float ds=len/70.;
  for(int i=0;i<70;i++){
    vec3 p=wp+ray*((float(i)+.5)*ds);
    float clarity=exp(-.105*pow(abs(p.y-source*.45),2.));
    vec4 vcol=sampleF(p,(.056+.39*clarity)*ds);
    outC.rgb+=(1.-outC.a)*vcol.a*vcol.rgb;
    outC.a+=(1.-outC.a)*vcol.a;
    if(outC.a>.99)break;
  }
  gl_FragColor=vec4(outC.rgb*1.29,outC.a*.88);
 }`,uni,{transparent:true,depthWrite:false,premultipliedAlpha:true}),fx,8);
 const section=mesh(new T.PlaneGeometry(51.2,1),shader(volumeShader+`
 void main(){
  vec4 v=sampleF(wp,2.);
  gl_FragColor=vec4(v.rgb*1.12,v.a);
 }`,uni,{transparent:true,depthWrite:false,side:T.DoubleSide}),fx,8);section.rotation.x=Math.PI/2;
 const goal=mesh(new T.PlaneGeometry(51.2,51.2),shader(`
 uniform sampler2D target;
 void main(){
  vec2 uv=wp.xy/51.2+.5;
  vec2 t=texture2D(target,uv).rg;
  float v=max(t.x,t.y);
  vec2 w=vec2(1./64.,0.);
  vec2 g=abs(texture2D(target,uv+w).rg-texture2D(target,uv-w).rg)+abs(texture2D(target,uv+w.yx).rg-texture2D(target,uv-w.yx).rg);
  float a=max(.04*v,.52*max(g.x,g.y));
  vec3 c=mix(vec3(.27,1.,.84),vec3(1.,.4,.22),float(t.y+g.y>t.x+g.x));
  gl_FragColor=vec4(c,a);
 }`,uni,{transparent:true,side:T.DoubleSide,depthWrite:false}),marker,10);
 const frame=rect(marker,25.6,25.6,0,0x84b6cf,.13);
 const corners=add(new T.Group(),marker);
 for(let x of [-1,1])for(let y of [-1,1])line(corners,[V(x*22,y*25.6),V(x*25.6,y*25.6),V(x*25.6,y*22)],0xb0d4eb,.59,10);
 function updateGoal(w){
  const a=target.image.data;
  for(let i=0;i<4096;i++){a[i*4]=255*Math.max(0,w[i]);a[i*4+1]=255*Math.max(0,-w[i]);a[i*4+3]=255}
  target.needsUpdate=true;dirty=true;
 }
 function updateMesh(sim){
  let a=map.image.data;
  for(let i=0;i<4096;i++){a[4*i]=sim.mask[i]*255;a[4*i+1]=sim.locks[i]*255;a[4*i+3]=255}
  map.needsUpdate=true;
  const {geometry,edges}=WaveMesh.build(sim.mask,64,51.2,.8,.5);
  if(!detail){detail=mesh(geometry,reliefMat,root,1);outline=add(new T.LineSegments(edges,rimMat),root,3)}
  else{detail.geometry.dispose();outline.geometry.dispose();detail.geometry=geometry;outline.geometry=edges}
  if(layerN!==sim.phases.length){
   drop(layers);layerN=sim.phases.length;labels=[];
   for(let j=0;j<layerN;j++){
    let t=tex(new Uint8Array(4*4096));t.magFilter=T.NearestFilter;
    let m=mesh(new T.PlaneGeometry(51.2,51.2),new T.MeshBasicMaterial({map:t,transparent:true,depthWrite:false,side:T.DoubleSide}),layers,6+j);
    let e=rect(layers,25.6,25.6,0,0x9facff,.63);
    labels.push({t,m,e});
   }
  }
  labels.forEach(({t,m,e},j)=>{
   m.position.z=e.position.z=(j+1)*sim.gap;m.material.opacity=mode==='solid'?.81:.31;
   const a=t.image.data,p=sim.phases[j];
   for(let i=0;i<4096;i++){
    let col=sim.phaseLocks?.[j][i]?[255,164,52]:[88+65*Math.cos(p[i]),136+90*Math.cos(p[i]+1.7),193+60*Math.cos(p[i]+3)];
    for(let k=0;k<3;k++)a[4*i+k]=col[k];a[4*i+3]=255;
   }t.needsUpdate=true;
  });
  dirty=true;
 }
 function updateField(sim,res){
  const d=Math.ceil(rx/1)+1, buf=new Uint8Array(2*4096*d), fields=[];
  let peak=0, rms=0;
  for(let z=0;z<d;z++){
   let f=sim.slice(res,z===0?.02:rx*z/(d-1));fields.push(f);
   for(let i=0;i<4096;i++){
    let mag=f.re[i]**2+f.im[i]**2;
    peak=Math.max(peak,mag);rms+=mag;
   }
  }
  peak=Math.sqrt(peak)||1;rms=Math.sqrt(rms/(d*4096));
  for(let j=0;j<d;j++){
   const f=fields[j];for(let i=0;i<4096;i++){
    buf[2*(4096*j+i)]=Math.round(128+127*f.re[i]/peak);
    buf[2*(4096*j+i)+1]=Math.round(128+127*f.im[i]/peak);
   }
  }
  const t=new T.Data3DTexture(buf,64,64,d);t.format=T.RGFormat;t.minFilter=t.magFilter=T.LinearFilter;t.unpackAlignment=1;t.needsUpdate=true;
  uni.field.value?.dispose();uni.field.value=t;uni.amp.value=peak;uni.depth.value=d;uni.gain.value=1/Math.max(.005,.16*peak+1.1*rms);
  uni.h.value=rx;cloud.scale.z=rx;cloud.position.z=rx/2;section.scale.y=rx;section.position.z=rx/2;
  dirty=true;
 }
 function update(sim,res,changeMesh=true){
  model=sim;shown=res.input;rx=sim.zRx;hasEmission=res.emitted>0;
  marker.position.z=rx+.05;uni.source.value=port.position.y=sim.sources[shown].y;uni.beta.value=sim.beta;
  guide.forEach((g,i)=>{let w=g.children[0];w.material.opacity=shown===i?1:.23;w.children[0].material.opacity=shown===i?.82:.17});
  updateGoal(sim.weights[shown]);if(changeMesh)updateMesh(sim);
  if(mode!=='solid')updateField(sim,res);dirty=true;
 }
 // Project the positive guide and propagation axes into screen space. These
 // indicate the sign convention, not local Poynting vectors in interference.
 const hints=document.createElementNS('http://www.w3.org/2000/svg','svg');
 hints.style.cssText='position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden';
 hints.setAttribute('aria-hidden','true');host.appendChild(hints);
 let wantDirection=true,hasEmission=false;
 function cue(color){
  const el=document.createElementNS(hints.namespaceURI,'g');hints.appendChild(el);
  el.innerHTML='<g><path stroke="#06101f" stroke-width="4" stroke-linecap="round"/><path stroke="'+color+'" stroke-width="1.6" stroke-linecap="round"/>'+
   '<path fill="'+color+'" stroke="#071927" stroke-width=".95"/><circle r="2.6" fill="#f8ffff" stroke="#1c636a"/></g>'+
   '<text text-anchor="middle" fill="'+color+'" stroke="#07121f" stroke-width="3" paint-order="stroke" style="font:600 11px Segoe UI, Yu Gothic UI, sans-serif"/>'
  const [axis,caption]=el.children,[base,shaft,head,pulse]=axis.children;
  return (a,b,label,x,y,t)=>{
   let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy);
   el.style.display=d>=22?'':'none';if(d<22)return;
   axis.setAttribute('transform','translate('+a.x+' '+a.y+') rotate('+Math.atan2(dy,dx)*180/Math.PI+')');
   for(let l of [base,shaft])l.setAttribute('d','M0 0H'+(d-5));
   head.setAttribute('d','M'+d+' 0l-11 -5 2 5 -2 5Z');
   // One traveling marker per phase cycle, without changing the field.
   const u=t/(2*Math.PI);pulse.setAttribute('cx',(d-10)*(u-Math.floor(u)));
   caption.setAttribute('x',x);caption.setAttribute('y',y);caption.textContent=label;
  }
 }
 const feedCue=cue('#a8ecff'),exitCue=cue('#7dfadb');
 function annotate(t){
  hints.style.display=wantDirection&&mode!=='solid'?'block':'none';
  if(!model||hints.style.display==='none')return;
  const w=host.clientWidth,h=host.clientHeight;
  const project=(x,y,z)=>{
   const q=V(x,y,z).project(camera);
   return vec((q.x+1)*w/2,(1-q.y)*h/2)
  };
  const y=model.sources[shown].y;
  const a=project(-54,y,.6),b=project(-30,y,.6);
  const offset=Math.max(11,1.7*h/frustum);
  a.y-=offset;b.y-=offset;
  feedCue(a,b,'入力 '+(shown+1),(a.x+b.x)/2,(a.y+b.y)/2-8,t);
  const x=Math.cos(az)*17,side=Math.sin(az)*17;
  const f=project(x,side,2),g=project(x,side,rx);
  // In plan view the +Z axis points at the viewer. Avoid drawing an
  // arbitrary in-plane arrow there or when no field leaves the aperture.
  if(!hasEmission)g.copy(f);
  exitCue(f,g,w>=375?'受信面へ':'+Z',f.x+(w>=375?29:16),(f.y+g.y)/2+3,t)
 }
 function frameCamera(){
  let aspect=host.clientWidth/Math.max(1,host.clientHeight);
  let height=mode==='solid'&&layerN===0?0:rx;
  const mobile=host.clientWidth<=710&&host.clientHeight<550;
  let cos=Math.cos(elev),sin=Math.sin(elev);
  let extent=sin*69+height*cos;
  frustum=Math.max((mobile?1.37:1.39)*Math.max(59,extent), 104/aspect)/zoom;
  camera.top=frustum*.5;camera.bottom=-camera.top;camera.right=camera.top*aspect;camera.left=-camera.right;
  let v=V(Math.sin(az)*cos,-Math.cos(az)*cos,sin);
  focus.set(-9,0,height*.43+(mobile?(host.clientHeight<300?-2.8:0):1)).add(pan);
  camera.position.copy(focus).addScaledVector(v,230);camera.lookAt(focus);camera.updateProjectionMatrix();
  uni.ray.value.copy(v).multiplyScalar(-1);
 }
 const resize=()=>{if(host.clientWidth&&host.clientHeight)renderer.setSize(host.clientWidth,host.clientHeight,false);dirty=true};
 new ResizeObserver(resize).observe(host);resize();
 function view(name){
  spin=false;zoom=1;pan.set(0,0,0);az=name==='home'?-.59:0;elev=name==='home'?.49:name==='top'?Math.PI/2-.0001:.045;dirty=true;
 }
 function rotate(dx,dy){az-=dx*.008;elev=Math.max(.012,Math.min(1.5706,elev+dy*.007));dirty=true}
 function magnify(f){zoom=Math.max(.42,Math.min(5.2,zoom*f));dirty=true}
 const el=renderer.domElement,points=new Map();
 el.oncontextmenu=e=>e.preventDefault();
 el.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0011))};
 el.onpointerdown=e=>{el.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY]);if(spin){spin=false;host.dispatchEvent(new Event('manual'))}};
 el.onpointermove=e=>{
  let p=points.get(e.pointerId);if(!p)return;
  let dx=e.clientX-p[0],dy=e.clientY-p[1];
  if(points.size>1||e.buttons===2||e.shiftKey){
   if(points.size>1){
    const a=Array.from(points.values()).find(v=>v!==p);
    magnify(Math.hypot(e.clientX-a[0],e.clientY-a[1])/Math.max(1,Math.hypot(p[0]-a[0],p[1]-a[1])));
    dx*=.5;dy*=.5;
   }
   const k=frustum/host.clientHeight;
   pan.addScaledVector(V(1,0,0).applyQuaternion(camera.quaternion),-dx*k).addScaledVector(V(0,1,0).applyQuaternion(camera.quaternion),dy*k);dirty=true
  }else rotate(dx,dy);
  points.set(e.pointerId,[e.clientX,e.clientY])
 };
 el.onlostpointercapture=el.onpointerup=el.onpointercancel=e=>points.delete(e.pointerId);
 function setMode(m){
  mode=m;fx.visible=marker.visible=m!=='solid';cloud.visible=m==='field';section.visible=m==='slice';
  uni.visibleE.value=+(m!=='solid');layers.children.forEach(o=>{if(o.isMesh)o.material.opacity=mode==='solid'?.81:.31});dirty=true
 }
 function render(t,dt,force=false){
  // Hidden while the angular or trajectory chart has the stage.
  if(!host.clientWidth||!host.clientHeight)return;
  if(spin){az+=.24*dt;dirty=true}
  if(t!==energy&&mode!=='solid'){energy=t;dirty=true}
  if(!dirty&&!force)return;
  setWaveClock(uni.phase.value,t);frameCamera();renderer.render(scene,camera);annotate(t);dirty=false;
 }
 setMode('field');
 return {update,updateGoal,updateMesh,view,mode:setMode,render,rotate,direction:on=>{wantDirection=!!on;dirty=true},zoom:magnify,spin:b=>spin=b,slice:y=>{section.position.y=y;dirty=true}};
}

