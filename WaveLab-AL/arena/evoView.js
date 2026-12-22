/* Evolution Lab. Positions are the solver's facet vertices, converted to mm.
   Grid lines, receptor traces, glints and rails are display marks only.
   The arrows show projected directions, not force or power on a common scale. */
function evoView(canvas){
 'use strict';
 const V=(...a)=>new T.Vector3(...a), TAU=Math.PI*2, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:false});
 const scene=new T.Scene(), camera=new T.OrthographicCamera(-1,1,1,-1,.05,2000);
 camera.up.set(0,0,1);
 const add=(o,parent=scene)=>{parent.add(o);return o};
 const attr=(x,k=3)=>new T.Float32BufferAttribute(x,k);
 const U={ray:{value:V(0,0,1)},sun:{value:1},heat:{value:0},state:{value:0},pixel:{value:1}};
 const sky=add(new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms:U,depthTest:false,depthWrite:false,
  vertexShader:`varying vec2 p;
   void main(){p=position.xy; p.x*=projectionMatrix[1][1]/projectionMatrix[0][0];gl_Position=vec4(position.xy,0.,1.);}`,
  fragmentShader:`varying vec2 p;uniform vec3 ray;uniform float sun;
   void main(){
    vec2 s=-(viewMatrix*vec4(ray,0.)).xy;
    vec2 d=p-s*1.38;
    float a=exp(-1.05*dot(p,p));
    vec3 c=vec3(.007,.022,.055)+a*vec3(.029,.097,.171);
    c+=vec3(.18,.078,.018)*sun*exp(-dot(d,d)*1.17);
    gl_FragColor=vec4(c,1.);
   }`
 })));
 sky.frustumCulled=false;sky.renderOrder=-100;
 let seed=26455;
 const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
 const skyStars=[],weights=[];
 for(let i=0;i<2250;i++){
  skyStars.push(2*rand()-1,2*rand()-1,2*rand()-1);weights.push(rand(),rand());
 }
 const cloud=new T.BufferGeometry();
 cloud.setAttribute('position',attr(skyStars));cloud.setAttribute('light',attr(weights,2));
 const stars=add(new T.Points(cloud,new T.ShaderMaterial({
  transparent:true,blending:T.AdditiveBlending,depthWrite:false,depthTest:false,uniforms:U,
  vertexShader:`attribute vec2 light;varying vec2 tone;uniform float pixel;
   void main(){
    vec3 q=mat3(viewMatrix)*position;float aspect=projectionMatrix[0][0]/projectionMatrix[1][1];
    gl_Position=vec4(q.xy*vec2(aspect,1.)*2.3,.99,1.);
    gl_PointSize=pixel*(1.8+5.*pow(light.x,26.));tone=light;
   }`,
  fragmentShader:`varying vec2 tone;
   void main(){
    vec2 q=gl_PointCoord-.5;float r=dot(q,q);
    vec3 c=mix(vec3(.44,.67,1.),vec3(1.,.88,.72),tone.y);
    gl_FragColor=vec4(c,(.18+.66*tone.x*tone.x)*(exp(-r*44.)+.14*exp(-r*10.)));
   }`
 })));
 stars.frustumCulled=false;stars.renderOrder=-90;
 // A fixed XY reference around the body's enclosing sphere.
 const rings=add(new T.Group());
 function segments(list,color,opacity,parent){
  return add(new T.LineSegments(new T.BufferGeometry().setFromPoints(list),
   new T.LineBasicMaterial({color,opacity,depthWrite:false,transparent:true})),parent);
 }
 const dial=(i,r)=>V(r*Math.cos(i*TAU/192),r*Math.sin(i*TAU/192),0);
 const outer=[],ticks=[];
 for(let i=0;i<192;i++){
  for(const r of [1,1.25,1.31,1.9])outer.push(dial(i,r),dial(i+1,r));
  ticks.push(dial(i,1.25),dial(i,1.25-(i%16===0?.102:i%4===0?.055:.02)));
  if(i%16===0)outer.push(dial(i,1),dial(i,2.05));
 }
 segments(outer,0x5c9ed7,.17,rings);segments(ticks,0x93cef1,.40,rings);
 // A small bundle of rays parallel to the incident photons. Stops at the
 // enclosing sphere, so no shadow or internal wave solution is implied.
 const shaft=add(new T.Group()),trace=[],alpha=[];
 for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
  if(Math.hypot(i,j)>4.01)continue;
  const x=i*.15,y=j*.15;
  trace.push(x,y,-4,x,y,-1);alpha.push(.003,.12+.11*rand());
 }
 const lines=new T.BufferGeometry();
 lines.setAttribute('position',attr(trace));lines.setAttribute('weight',attr(alpha,1));
 add(new T.LineSegments(lines,new T.ShaderMaterial({
  uniforms:U,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  vertexShader:`attribute float weight;varying float a;
   void main(){a=weight;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`varying float a;uniform float sun;void main(){gl_FragColor=vec4(1.,.71,.34,a*sun);}`
 })),shaft);
 // Facet colour encodes the same reflectivity as the solver. Bright traces
 // denote the single memory state, not measured local temperatures.
 const film=new T.ShaderMaterial({
  uniforms:U,side:T.DoubleSide,polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:1,
  vertexShader:`attribute vec2 coat;
   varying vec3 N;varying vec2 st;varying vec2 control;
   void main(){
    N=mat3(modelMatrix)*normal;st=uv;control=coat;
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`varying vec3 N;varying vec2 st;varying vec2 control;
   uniform vec3 ray;uniform float heat,sun,state;
   float aa(float x,float edge){float s=max(.0001,.55*fwidth(x));return smoothstep(edge-s,edge+s,x);}
   void main(){
    float rho=clamp(control.x+control.y*state,0.,1.);
    vec3 n=normalize(N);
    vec3 view=vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]);
    float grazing=1.-abs(dot(n,view));
    float mu=abs(dot(n,ray));
    float glint=pow(max(0.,dot(reflect(ray,n),view)),19.);
    vec2 tile=fract(st)-.5, q=abs(tile);
    float rim=max(max(q.x,q.y),.5*(q.x+q.y+.085));
    float panel=1.-aa(rim,.465);
    float trim=aa(rim,.413)-aa(rim,.449);
    float stripe=1.-aa(abs(fract(st.y*8.)-.5),.08);
    float bridge=1.-aa(min(q.x,q.y),.014);
    float node=1.-aa(length(q),.072);
    float l=.5+.5*sin(dot(floor(st),vec2(3.76,9.19)));
    vec3 indigo=vec3(.108,.275,.57);
    vec3 cyan=vec3(.15,.80,.89);
    vec3 gold=vec3(1.,.804,.437);
    vec3 coating=mix(indigo,cyan,smoothstep(.0,.32,rho));
    coating=mix(coating,gold,smoothstep(.31,.70,rho));
    float fres=.23+.32*abs(dot(n,normalize(vec3(-.3,.95,.7))))+.22*grazing;
    vec3 optical=coating*(.87+.12*l-.16*stripe+.20*tile.x)*(.61+.39*mu);
    vec3 face=mix(vec3(.022,.087,.13),optical,panel);
    face+=.38*coating*trim+.027*bridge+vec3(.20,.31,.49)*pow(grazing,2.);
    face*=.48*fres+sun*(.36+.45*mu);
    face+=sun*vec3(1.,.93,.7)*glint*(.09+.16*rho)*panel;
    vec3 memory=mix(vec3(.22,.61,1.),vec3(1.,.38,.09),heat);
    face+=memory*(.34+.86*heat)*(.22*bridge+.95*node+.48*exp(-35.*dot(q,q)));
    face-=vec3(.72)*max(face-vec3(.88),vec3(0.));
    gl_FragColor=vec4(face,1.);
   }`
 });
 const hull=add(new T.Mesh(new T.BufferGeometry(),film));
 const edges=add(new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({color:0xbff9ff,transparent:true})));
 let extent=1,bodyReady=false,snapshot=null,width=0,height=0,yaw=.56,pitch=.60,zoom=1,closed=false,signature='';
 function update(body){
  const positions=[],normals=[],coords=[],values=[];
  let r=0,z=0;
  for(const face of body.faces){
   const n=V(...face.n);
   const tangent=V(Math.abs(n.y)<.95?0:1,Math.abs(n.y)<.95?1:0,0).cross(n).normalize();
   const bitangent=V().crossVectors(n,tangent);
   const R=a=>EvoFaces.reflectivity(body,face,a);
   const mid=R(0),range=(R(1)-R(-1))*.5;
   for(const a of [face.a,face.b,face.c]){
    const p=V(...a).multiplyScalar(1000);
    positions.push(...p.toArray());normals.push(...face.n);
    coords.push(p.dot(tangent)/5.12,p.dot(bitangent)/5.12);values.push(mid,range);
    r=Math.max(r,p.length());z=Math.min(z,p.z);
   }
  }
  extent=Math.max(.01,r);
  const g=new T.BufferGeometry();
  g.setAttribute('position',attr(positions));g.setAttribute('normal',attr(normals));
  g.setAttribute('uv',attr(coords,2));g.setAttribute('coat',attr(values,2));
  hull.geometry.dispose();hull.geometry=g;
  edges.geometry.dispose();edges.geometry=new T.EdgesGeometry(g,.3);
  rings.position.z=z-.17*r;rings.scale.setScalar(r);shaft.scale.setScalar(r);
  bodyReady=!!positions.length;signature='';
 }
 // This second scene is in CSS pixels. Keeping arrows at a readable width and
 // projecting the actual vectors avoids changing any solver coordinates.
 const hud=new T.Scene(),eye=new T.OrthographicCamera(-1,1,1,-1,.1,100);
 eye.position.set(0,0,20);
 renderer.autoClear=false;
 function label(s,color){
  const cv=document.createElement('canvas'),d=cv.getContext('2d');
  const w=s.length*13+14,h=22;
  cv.width=w*3;cv.height=h*3;d.scale(3,3);d.fillStyle='rgba(5,16,31,.88)';
  d.beginPath();d.roundRect(0,0,w,h,6);d.fill();
  d.fillStyle=color;d.textAlign='center';d.font='600 12px "Yu Gothic UI","Hiragino Sans",sans-serif';
  d.fillText(s,w*.5,15);
  const tex=new T.CanvasTexture(cv);tex.colorSpace=T.SRGBColorSpace;
  const l=add(new T.Sprite(new T.SpriteMaterial({map:tex,depthTest:false,depthWrite:false})),hud);
  l.scale.set(w,h,1);l.renderOrder=9;return l;
 }
 function vector(caption,tint,inbound){
  const group=add(new T.Group(),hud),tag=label(caption,tint);
  const paint=new T.MeshBasicMaterial({color:tint,depthTest:false,depthWrite:false,transparent:true});
  const shade=new T.MeshBasicMaterial({color:0x040c16,opacity:.75,depthTest:false,depthWrite:false,transparent:true});
  function segment(layer,order){
   const shape=new T.Shape();shape.moveTo(0,.5);shape.lineTo(-1,-.5);shape.lineTo(1,-.5);shape.closePath();
   const shaft=add(new T.Mesh(new T.PlaneGeometry(1,1),layer),group),head=add(new T.Mesh(new T.ShapeGeometry(shape),layer),group);
   shaft.renderOrder=head.renderOrder=order;
   return [shaft,head];
  }
  const shadow=segment(shade,1),arrow=segment(paint,2);
  const dot=add(new T.Mesh(new T.CircleGeometry(3.7,24),paint),group);
  dot.renderOrder=3;
  const ring=add(new T.Mesh(new T.RingGeometry(4.7,5.6,24),shade),group);
  return (p,visible)=>{
   group.visible=tag.visible=visible;
   if(!visible)return;
   const q=p.clone().normalize().applyQuaternion(camera.quaternion.clone().invert());
   const d=Math.hypot(q.x,q.y);
   const x=(inbound?-1:1)*(d>1e-5?q.x/d:0),y=(inbound?-1:1)*(d>1e-5?q.y/d:1);
   const max=Math.min((width*.5-tag.scale.x*.5-5)/(Math.abs(x)||.0001),(height*.5-27)/(Math.abs(y)||.0001));
   const end=Math.min(max,Math.max(53,Math.min(width,height)*.43));
   const margin=inbound?Math.min(19,.28*end):0;
   const top=end-15-9*Math.abs(x);
   group.rotation.z=Math.atan2(y,x)-Math.PI/2;
   group.position.set(x*margin,y*margin,0);
   tag.position.set(x*end,y*end,0);
   dot.visible=ring.visible=!inbound;
   for(const [line,cone] of [shadow,arrow]){
    const extra=line===shadow[0]?2:0;
    const length=Math.max(13,top-margin);
    line.scale.set(2.7+extra,length-8,1);
    line.position.y=(inbound?4:-4)+length/2;
    cone.scale.set(6+extra,13+extra,1);cone.rotation.z=inbound?Math.PI:0;
    cone.position.y=inbound?6.4:length-6.4;
    line.visible=cone.visible=d>.045;
   }
   if(d<=.045)tag.visible=false; // Vector seen end-on.
  };
 }
 const input=vector('太陽光','#ffbd58',true),net=vector('合力','#61ffce',false);
 const shadeTag=label('日陰','#a4bce6');
 function draw(sample=snapshot){
  if(closed||!bodyReady||!sample)return;
  snapshot=sample;
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const key=[w,h,zoom,pitch,yaw,sample.flux,sample.shade,sample.heat,sample.action,sample.angle,...(sample.q||[]),...sample.dir,...sample.force].join('/');
  if(signature===key)return;
  signature=key;
  if(width!==w||height!==h){
   width=w;height=h;U.pixel.value=clamp(window.devicePixelRatio||1,w<=440?1.5:1,2);
   renderer.setPixelRatio(U.pixel.value);renderer.setSize(w,h,false);
   eye.left=-(eye.right=w/2);eye.bottom=-(eye.top=h/2);eye.updateProjectionMatrix();
  }
  const hScale=1.24*extent/(zoom*Math.min(w,h));
  camera.left=-(camera.right=w*hScale);camera.bottom=-(camera.top=h*hScale);
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)).multiplyScalar(360);
  camera.lookAt(0,0,0);camera.updateProjectionMatrix();
  const dark=sample.shade||sample.flux<=0;
  // EV05 supplies body → world as [w, x, y, z]. In orbital playback the
  // equivalent frame is the local tangent / normal / outward triad.
  const pose=hull.quaternion;
  if(sample.q){
   const [w,x,y,z]=sample.q;
   pose.set(x,y,z,w).normalize();
  }else pose.setFromAxisAngle(V(0,1,0),(sample.angle||0)*Math.PI/180);
  edges.quaternion.copy(pose);
  U.ray.value.set(...sample.dir).normalize().applyQuaternion(pose);
  U.sun.value=dark?0:Math.sqrt(clamp(sample.flux/1361,0,1.2));
  U.heat.value=clamp(sample.heat*2.4,0,1);
  U.state.value=sample.action;
  edges.material.opacity=dark?.24:.78;
  shaft.quaternion.setFromUnitVectors(V(0,0,1),U.ray.value);
  shaft.visible=!dark;
  const force=V(...sample.force).applyQuaternion(pose);
  input(U.ray.value,!dark);net(force,!dark&&force.length()>1e-8);
  shadeTag.visible=dark;shadeTag.position.set(0,28-height/2,0);
  renderer.clear();renderer.render(scene,camera);renderer.clearDepth();renderer.render(hud,eye);
 }
 const pointers=new Map(),controller=new AbortController();
 const on=(name,fn)=>canvas.addEventListener(name,fn,{signal:controller.signal,passive:false});
 function distance(){
  const [a,b]=pointers.values();return Math.hypot(b[0]-a[0],b[1]-a[1])||1;
 }
 function home(){yaw=.56;pitch=.60;zoom=1;draw()}
 function scale(k){zoom=clamp(zoom*k,.48,4)}
 on('pointerdown',e=>{canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY])});
 on('pointermove',e=>{
  const old=pointers.get(e.pointerId);if(!old)return;
  const d=pointers.size===2?distance():0;
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  if(d)scale(distance()/d);
  else{yaw-=.008*(e.clientX-old[0]);pitch=clamp(pitch+.007*(e.clientY-old[1]),-1.55,1.55)}
  draw();
 });
 for(const k of ['pointerup','pointercancel','lostpointercapture'])on(k,e=>pointers.delete(e.pointerId));
 on('wheel',e=>{e.preventDefault();scale(Math.exp(-e.deltaY*.0018));draw()});
 const observer=new ResizeObserver(()=>draw());observer.observe(canvas);
 function dispose(){
  if(closed)return;
  closed=true;observer.disconnect();controller.abort();
  const resources=new Set();
  for(const root of [scene,hud])root.traverse(o=>{
   if(o.geometry)resources.add(o.geometry);
   if(o.material){resources.add(o.material);if(o.material.map)resources.add(o.material.map)}
  });
  resources.forEach(r=>r.dispose());renderer.dispose();renderer.forceContextLoss();
 }
 return {update,draw,home,dispose};
}
