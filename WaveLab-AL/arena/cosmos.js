/* Visualize Orbital.run() samples. Textures, terrain and glyph sizes are
   illustrative only. No camera or display parameter enters the integration. */
function cosmos(canvas){
 'use strict';
 const TAU=Math.PI*2, V=(...xyz)=>new T.Vector3(...xyz), clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 const camera=new T.PerspectiveCamera(36,1,.02,50000);
 camera.up.set(0,0,1);
 const scene=new T.Scene(),system=new T.Group(),local=new T.Group();
 scene.add(system,local);scene.background=new T.Color(0x020611);
 const ratio={value:1},clock={value:0},sunward={value:V(1,0,0)},solar={value:false};
 const ACTUAL=0x57ffda,REF=0x86b5fc,BASE=0xffbd6d,LINK=0xd0a5ff;
 function add(group,obj){group.add(obj);return obj}
 function attr(a,n=3){return new T.Float32BufferAttribute(a,n)}
 let state=60401;
 function rand(){state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
 // Four repeatable fields with fractional gradients. No network asset is needed.
 function noiseMap(){
  const N=512,buf=new Uint8Array(N*N*4);
  for(let i=0;i<buf.length;i++)buf[i]=rand()*256;
  const t=new T.DataTexture(buf,N,N);
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipMapLinearFilter;
  t.generateMipmaps=true;t.wrapS=t.wrapT=T.RepeatWrapping;t.needsUpdate=true;
  return t;
 }
 // Hand-drawn low-resolution land mask in longitude and latitude. Deliberately
 // approximate coastlines; this backdrop is never used as a geographical map.
 function landMap(){
  const cv=document.createElement('canvas');cv.width=1024;cv.height=512;
  const ctx=cv.getContext('2d');ctx.fillStyle='black';ctx.fillRect(0,0,1024,512);
  ctx.setTransform(1024/360,0,0,-512/180,512,256);ctx.fillStyle='white';
  const polygon=points=>{
   ctx.beginPath();for(let i=0;i<points.length;i+=2)ctx.lineTo(points[i],points[i+1]);ctx.closePath();ctx.fill();
  };
  polygon([-17,15,-13,26,-5,36,9,37,15,33,23,32,32,31,42,12,51,12,43,0,39,-6,40,-16,32,-25,27,-34,18,-35,11,-17,13,-5,9,1,8,5,-2,5,-11,8]);
  polygon([-10,36,-9,44,-1,44,-5,49,6,51,8,55,14,54,20,53,25,59,35,59,33,66,45,67,59,69,65,66,66,73,78,71,99,77,113,73,124,72,138,72,153,70,163,67,180,68,180,63,168,62,158,53,156,51,157,61,147,59,138,54,141,47,132,43,129,40,126,35,123,40,119,39,122,31,118,24,109,22,106,21,109,12,105,10,101,14,101,6,105,1,99,5,96,15,92,22,86,21,80,15,77,7,73,13,69,23,61,25,56,26,52,28,56,22,50,16,44,13,40,21,35,29,34,36,27,37,23,36,17,43,12,44,17,39,15,37,10,44,4,43,0,41,-3,36]);
  polygon([5,58,12,64,18,70,28,71,30,68,25,60,20,63,16,56,12,56,9,59]);
  polygon([-6,50,2,52,-3,55,-2,58,-6,59,-5,54]);polygon([-11,52,-6,51,-6,55,-10,55]);
  polygon([113,-22,122,-18,130,-12,136,-13,139,-17,143,-11,148,-19,154,-27,151,-34,143,-39,136,-35,130,-32,123,-34,115,-35]);
  polygon([135,-2,142,-1,151,-6,148,-10,141,-8,134,-5]);
  polygon([95,6,107,-6,114,-8,106,-8,99,-3]);polygon([109,2,117,7,119,1,116,-5,110,-3]);
  polygon([130,31,135,34,140,36,141,41,139,40,138,36,132,34]);polygon([140,42,142,46,146,44,144,42]);
  polygon([166,-46,174,-40,179,-37,175,-42,169,-47]);polygon([43,-24,44,-17,50,-13,48,-23]);
  polygon([-168,66,-157,71,-140,70,-129,68,-115,69,-107,73,-96,74,-92,67,-80,73,-63,65,-71,61,-78,63,-82,55,-90,56,-96,60,-92,53,-81,51,-76,53,-65,58,-58,52,-65,46,-72,42,-76,38,-81,32,-80,25,-85,30,-94,29,-97,24,-93,18,-87,21,-87,16,-79,9,-83,8,-91,15,-104,20,-113,29,-109,22,-116,29,-124,41,-125,49,-132,54,-140,59,-151,60,-161,55,-158,60,-165,61]);
  polygon([-80,8,-73,12,-64,10,-54,5,-51,1,-45,-2,-35,-6,-39,-17,-42,-23,-51,-26,-55,-34,-64,-41,-66,-51,-69,-56,-75,-52,-71,-31,-70,-19,-78,-8,-81,-3]);
  polygon([-62,81,-45,84,-20,82,-14,76,-24,68,-42,60,-50,64,-54,72]);
  polygon([-180,-73,-132,-71,-105,-74,-66,-65,-48,-75,0,-70,60,-66,128,-69,180,-72,180,-90,-180,-90]);
  const tex=new T.CanvasTexture(cv);tex.wrapS=T.RepeatWrapping;return tex;
 }
 const uniforms={atlas:{value:noiseMap()},land:{value:landMap()},solar,clock,sunward};
 const fbm=`
 uniform sampler2D atlas;
 float field(vec2 q){
  vec2 p=q/512.;
  return .49*texture2D(atlas,p).x+.26*texture2D(atlas,p*2.1).y
      +.15*texture2D(atlas,p*4.3).z+.07*texture2D(atlas,p*8.7).a
      +.03*texture2D(atlas,p*18.).x;
 }
 `;
 const sky=add(scene,new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  uniforms,depthWrite:false,depthTest:false,
  vertexShader:`varying vec3 path;
  void main(){
   path=vec3((position.xy+vec2(projectionMatrix[2][0],projectionMatrix[2][1]))/
     vec2(projectionMatrix[0][0],projectionMatrix[1][1]),-1.)*mat3(viewMatrix);
   gl_Position=vec4(position.xy,1.,1.);
  }`,
  fragmentShader:fbm+`varying vec3 path;
  void main(){
   vec3 r=normalize(path);
   vec2 uv=vec2(r.x-.54*r.z,r.y+.58*r.z);
   float a=field(uv*8.),b=field(uv*36.+1.5*a);
   float veil=exp(-abs(dot(r,vec3(-.41,.35,.83))+.23*(a-.5))*9.);
   vec3 cold=vec3(.034,.095,.18),warm=vec3(.108,.072,.164);
   vec3 dust=mix(cold,warm,smoothstep(.34,.78,b));
   gl_FragColor=vec4(vec3(.008,.021,.049)+dust*(.65*a+veil*(a+b)*1.35),1.);
  }`
 })));
 sky.frustumCulled=false;sky.renderOrder=-99;
 function stars(){
  const positions=[],light=[];
  for(let i=0;i<35500;i++){
   const z=rand()*2-1,az=rand()*TAU,r=Math.sqrt(1-z*z);
   positions.push(r*Math.sin(az),r*Math.cos(az),z);light.push(rand()**5,rand());
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',attr(positions));g.setAttribute('light',attr(light,2));
  const obj=add(scene,new T.Points(g,new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{ratio},
   vertexShader:`attribute vec2 light;varying vec2 c;uniform float ratio;
   void main(){
    vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    gl_Position=vec4(p.xy,p.w,p.w);
    gl_PointSize=(1.65+2.*light.x+10.*pow(light.x,16.))*ratio;
    c=light;
   }`,
   fragmentShader:`varying vec2 c;
   void main(){
    vec2 p=(gl_PointCoord-.5)*2.;float d=dot(p,p),s=pow(c.x,16.);
    vec3 tone=mix(vec3(.47,.75,1.),vec3(1.,.89,.68),c.y);
    gl_FragColor=vec4(tone,(.32+.65*c.x)*(exp(-d*(4.+46.*s))+.23*s*exp(-d*4.)));
   }`
  })));
  obj.frustumCulled=false;obj.renderOrder=-95;
 }
 stars();
 // The globe's geometry is deliberately scaled separately from the orbit.
 // The Sun-to-Earth propagation vector is +X, so the day side faces −X.
 sunward.value.set(-1,0,0);
 const planet=add(system,new T.Mesh(new T.SphereGeometry(1,96,64),new T.ShaderMaterial({
  uniforms,
  vertexShader:`varying vec3 n;
  void main(){n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:fbm+`
  varying vec3 n;uniform vec3 sunward;uniform float clock;
  uniform sampler2D land;uniform bool solar;
  void main(){
   vec3 N=normalize(n);
   float limb=clamp(1.-dot(N,normalize(cameraPosition)),0.,1.);
   vec2 p=vec2(atan(N.y,N.x)/6.2831853+.5,asin(N.z)/3.14159265+.5);
   vec2 uv=vec2(p.x*2.,p.y);
   if(solar){
    vec2 cells=vec2(uv*29.+clock*vec2(.49,-.73));
    float a=field(cells),b=field(cells*2.8+3.*a);
    float c=field(cells*6.+2.*b);
    float heat=clamp(.55*a+.6*b+.66*c-.39,0.,1.);
    vec3 fire=mix(vec3(.89,.24,.038),vec3(1.,.82,.25),smoothstep(.22,.77,heat));
    fire+=.24*smoothstep(.56,.85,c)*vec3(1.,.94,.64)+vec3(.15,.13,.05)*pow(limb,3.);
    gl_FragColor=vec4(fire,1.);
    return;
   }
   p.x-=.255+clock*.067;
   uv.x-=clock*.134;
   float a=field(uv*17.),b=field(uv*90.),c=field(uv*256.);
   float m=texture2D(land,p+vec2(a+b-1.,c-.5)*.019).r;
   vec3 terrain=mix(vec3(.08,.245,.19),vec3(.57,.52,.34),smoothstep(.36,.85,a));
   terrain*=.70+.54*b;
   vec3 ocean=mix(vec3(.019,.093,.21),vec3(.035,.33,.58),a*b+.15);
   vec3 color=mix(ocean,terrain,m);
   float cloud=field(uv*74.+a*5.);
   float cover=smoothstep(.47,.71,cloud*.64+.23*b+.13*c)*(.38+.64*c);
   color=mix(color,vec3(.93,.96,1.),max(cover,smoothstep(.932,.994,abs(N.z)+.06*(a-.5))));
   float mu=dot(N,sunward),day=smoothstep(-.12,.72,mu);
   vec3 night=vec3(.009,.026,.065)+.061*color;
   night+=m*smoothstep(.70,.83,c)*smoothstep(.31,.7,b)*vec3(.94,.51,.12);
   float oceanGlint=pow(max(0.,dot(N,normalize(sunward+normalize(cameraPosition)))),46.)*(1.-m);
   color=mix(night,color*(.64+.36*day)+oceanGlint*vec3(.26,.42,.48),day);
   color+=vec3(.06,.26,.63)*pow(limb,1.6)*(.33+day);
   color+=vec3(.34,.83,1.)*pow(limb,6.)*(.26+.74*day);
   gl_FragColor=vec4(color,1.);
  }`
 })));
 const corona=add(system,new T.Mesh(new T.PlaneGeometry(6,6),new T.ShaderMaterial({
  uniforms,depthWrite:false,transparent:true,blending:T.AdditiveBlending,
  vertexShader:`varying vec2 q;
   void main(){q=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:fbm+`
   uniform bool solar;varying vec2 q;
   void main(){
    float r=length(q),x=max(r-1.,0.);
    if(r>3.)discard;
    vec3 c=vec3(.12,.55,1.)*(.55*exp(-35.*x)+.20*exp(-8.*x)+.071*exp(-2.*x));
    if(solar){
     float a=field(normalize(q)*22.);
     float b=field(normalize(q)*74.+q*3.);
     c=vec3(1.,.47,.11)*(.65*exp(-x*15.)+.62*exp(-x*2.7)*(.38+.84*a*a+b*b));
    }
    gl_FragColor=vec4(c,1.-smoothstep(2.5,3.,r));
   }`
 })));
 corona.renderOrder=-90;
 // Reusable buffers avoid reallocating line meshes on playback or scrub.
 function segments(parent,color,opacity=1,glow=false){
  const line=add(parent,new T.LineSegments(new T.BufferGeometry(),new T.LineBasicMaterial({
   color,opacity,transparent:true,depthWrite:false,blending:glow?T.AdditiveBlending:T.NormalBlending
  })));
  line.frustumCulled=false;line.visible=false;
  line.set=arr=>{
   line.visible=!!arr.length;if(!line.visible)return;
   let p=line.geometry.getAttribute('position');
   if(!p||p.array.length<arr.length){
    line.geometry.dispose();line.geometry=new T.BufferGeometry();
    p=new T.BufferAttribute(new Float32Array(Math.max(96,arr.length*2)),3);
    line.geometry.setAttribute('position',p);
   }
   p.array.set(arr);p.needsUpdate=true;line.geometry.setDrawRange(0,arr.length/3);
  };
  return line;
 }
 const reference=segments(system,REF,.84),ticks=segments(system,REF,.39),refPts=[],tickPts=[];
 const polar=(p,r)=>[Math.cos(p)*r,Math.sin(p)*r,0];
 for(let k=0;k<360;k++){
  const p=TAU*k/360;
  if(!(k%2))refPts.push(...polar(p,100),...polar(p+TAU/420,100));
  if(!(k%5))tickPts.push(...polar(p,103),...polar(p,k%30?104:106));
  if(!(k%90))tickPts.push(...polar(p,48),...polar(p,96));
 }
 reference.set(refPts);ticks.set(tickPts);
 const mark=segments(system,REF,.96),orbitLine=segments(system,ACTUAL,1,true),baseLine=segments(system,BASE,.93);
 const pastLine=segments(system,ACTUAL,.36),pastBase=segments(system,BASE,.32);
 let past=null,fromScale=1,toScale=1;
 const trace=segments(local,ACTUAL,.94,true),baseTrace=segments(local,BASE,.93);
 const contacts=segments(local,LINK,.92,true),arrows=segments(local,0xffac49,.99),axes=segments(local,REF,.46);
 const plane=segments(local,REF,.13),ground=[];
 for(let i=-20;i<=20;i++)ground.push(-200,i*10,0,200,i*10,0,i*10,-200,0,i*10,200,0);
 plane.set(ground);
 // Halos preserve the visibility of subpixel separations in both modes.
 function dots(parent,color,size,hollow=false){
  const g=new T.BufferGeometry();
  const coords=new T.BufferAttribute(new Float32Array(128*3),3);g.setAttribute('position',coords);
  const dots=add(parent,new T.Points(g,new T.ShaderMaterial({
   transparent:true,depthWrite:false,depthTest:!hollow,blending:hollow?T.NormalBlending:T.AdditiveBlending,
   uniforms:{ratio,size:{value:size},color:{value:new T.Color(color)},hollow:{value:hollow}},
   vertexShader:`uniform float ratio,size;
   void main(){
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    gl_PointSize=ratio*size;
   }`,
   fragmentShader:`uniform bool hollow;uniform vec3 color;
   void main(){
    float d=length(gl_PointCoord-.5)*2.;
    float r=abs(d-.56);
    float a=hollow?1.-smoothstep(.07,.15,r):.56*exp(-d*d*8.)+1.-smoothstep(.14,.24,d);
    vec3 ring=mix(vec3(.017,.059,.08),mix(color,vec3(1.),.69),1.-smoothstep(.03,.085,r));
    gl_FragColor=vec4(hollow?ring:color+vec3(.25,.21,.25),a);
   }`
  })));
  dots.frustumCulled=false;dots.visible=false;dots.renderOrder=9;
  return points=>{
   dots.visible=!!points.length;g.setDrawRange(0,points.length);
   for(let i=0;i<points.length;i++)coords.setXYZ(i,...points[i].toArray());
   coords.needsUpdate=true;
  };
 }
 const others=dots(system,ACTUAL,22),center=dots(system,ACTUAL,36),halo=dots(scene,ACTUAL,40,true);
 const goal=dots(system,REF,21),baseline=dots(scene,BASE,19),receivers=dots(local,LINK,17);
 // Common orbital frame. In each slot +X is prograde, +Y orbit normal
 // and +Z radial out. Convert before comparing positions or drawing links.
 let data,factor=1,localScale=1,mode='orbit',index=0,activeId=null;
 let radiusMM=1,positions=[],entries=[],ids=new Map(),cache=null;
 function orbitalPoint(row,u,which){
  const d=row.phase+u.origin[0]/radiusMM,c=Math.cos(d),s=Math.sin(d);
  const [x,y,z]=which?u[which]:[0,0,0],k=100*factor/radiusMM;
  return V(c*(100+z*k)-s*x*k,s*(100+z*k)+c*x*k,y*k);
 }
 function localPoint(u,key='p'){
  const d=u.origin[0]/radiusMM,c=Math.cos(d),s=Math.sin(d),[x,y,z]=u[key];
  return V(radiusMM*s+x*c+z*s,y,-2*radiusMM*Math.sin(d/2)**2+z*c-x*s);
 }
 function update(input,prior=null){
  past=prior;
  data=input;radiusMM=input.radius*1000;cache=null;
  solar.value=data.world==='sun';
  const radius=solar.value?22:37;
  planet.scale.setScalar(radius);corona.scale.setScalar(radius);localScale=1;
  ids=new Map(data.rows[0].units.map((u,i)=>[u.id,i]));
  // The same magnification is used for both tracks, including the prior arc.
  function fit(run){
   let max=0;
   for(const s of run.cumulative||run.summary)max=Math.max(max,s.max,s.baseMax);
   return max>0?.26*radiusMM/max:1;
  }
  toScale=fit(input);fromScale=prior?fit(prior):toScale;factor=fromScale;
  positions=[];entries=[];
 }
 function path(p,q){return [...p.toArray(),...q.toArray()]}
 // Retain one rolling period of visible history. Reproject both arcs when the scale changes.
 function orbit(row,j){
  const scale=fromScale+(toScale-fromScale)*Math.min(1,index/64);
  if(scale!==factor){factor=scale;cache=null}
  if(cache?.j!==j){
   const tail=[],fixedTail=[];
   if(past){
    let p,q;
    for(const [i,r] of past.rows.entries()){
     const a=orbitalPoint(r,r.units[j],'p'),b=orbitalPoint(r,r.units[j],'base');
     if(i)tail.push(...path(p,a));
     if(i%7<4&&i)fixedTail.push(...path(q,b));
     p=a;q=b;
    }
   }
   pastLine.set(tail);pastBase.set(fixedTail);
   const actual=[],base=[];
   let p,q;
   for(const [i,r] of data.rows.entries()){
    const a=orbitalPoint(r,r.units[j],'p'),b=orbitalPoint(r,r.units[j],'base');
    if(i)actual.push(...path(p,a));
    if(i%7<4&&i)base.push(...path(q,b)); // dashed no-control line
    p=a;q=b;
   }
   // Prefix counts also handle the final partially drawn dash.
   const count=[0];
   for(let n=1;n<data.rows.length;n++)count.push(count[n-1]+(n%7<4?2:0));
   orbitLine.set(actual);baseLine.set(base);cache={j,count};
  }
  if(past){
   pastLine.geometry.setDrawRange(2*index,2*(past.rows.length-1-index));
   pastBase.geometry.setDrawRange(cache.count[index],cache.count.at(-1)-cache.count[index]);
  }
  orbitLine.geometry.setDrawRange(0,2*index);
  baseLine.geometry.setDrawRange(0,cache.count[index]);
  positions=row.units.map(u=>orbitalPoint(row,u,'p'));
  const u=row.units[j],ideal=orbitalPoint(row,u,null),p=positions[j],off=orbitalPoint(row,u,'base');
  goal([ideal]);baseline([off]);others(positions.filter((_,k)=>k!==j));center([p]);halo([p]);
  const a=path(ideal,p),tangent=V(-ideal.y,ideal.x,0).normalize();
  a.push(...path(ideal.clone().addScaledVector(tangent,-2),ideal.clone().addScaledVector(tangent,2)));
  mark.set(a);return V();
 }
 // Small 2-layer glyphs encode attitude and role, not the manufacturing relief.
 const plates=add(local,new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshBasicMaterial({color:0xffffff}),12*17));
 plates.frustumCulled=false;
 const addGlyph=(()=>{
  const m=new T.Matrix4(),rotation=new T.Matrix4(),p=V(),color=new T.Color();
  return (k,ctr,angle,size,scout,shade)=>{
   rotation.makeRotationY(angle);
   for(let slot=0;slot<17;slot++){
    if(slot===0){
     p.set(0,0,-.083*size);
     m.makeScale(size,size,.085*size);color.setHex(0x3497ba);
    }else{
     const a=slot-1;
     p.set(((a%4)-1.5)*.245*size,((a>>2)-1.5)*.245*size,.063*size);
     m.makeScale(.224*size,.224*size,.084*size);
     color.setHex(scout?0xffc260:0x64f9ea).multiplyScalar((shade?.63:1)*(.75+.24*Math.cos(a*2.46)));
    }
    p.applyMatrix4(rotation).add(ctr);
    m.premultiply(rotation).setPosition(p);
    plates.setMatrixAt(k*17+slot,m);plates.setColorAt(k*17+slot,color);
   }
  };
 })();
 const arrowHeads=add(local,new T.InstancedMesh(new T.ConeGeometry(1,1,9),new T.MeshBasicMaterial({
  color:0xffac49,transparent:true,opacity:1,depthTest:false,depthWrite:false
 }),12));
 arrowHeads.frustumCulled=false;arrowHeads.renderOrder=8;
 arrows.material.depthTest=false;arrows.renderOrder=7;
 const yAxis=V(0,1,0),rotation=new T.Quaternion(),matrix=new T.Matrix4();
 function closeup(row,j){
  const bodies=row.units.map(u=>localPoint(u));
  const min=bodies[0].clone(),max=min.clone();
  for(const p of bodies){min.min(p);max.max(p)}
  const span=Math.max(max.distanceTo(min),data.pitch*1.24);
  const mid=min.clone().lerp(max,.5);
  const k=188/(span+data.pitch*.7);localScale=10/k;
  const transform=p=>p.sub(mid).multiplyScalar(k);
  positions=bodies.map(transform);
  const size=clamp(data.pitch*k*.51,8,32),link=[],ar=[],packets=[];
  const phase=(.22+index*.048)%1;
  plates.count=positions.length*17;arrowHeads.count=0;
  for(const [i,u] of row.units.entries()){
   const p=positions[i],d=u.origin[0]/radiusMM;
   addGlyph(i,p,u.angle*TAU/360+d,size,u.scout,u.shade);
   if(u.received&&ids.has(u.received.id)){
    const sender=positions[ids.get(u.received.id)];
    link.push(...path(sender,p));
    packets.push(sender.clone().lerp(p,phase));
   }
   const F=V(...u.force).applyAxisAngle(yAxis,d),n=F.length();
   if(n>1e-12){
    const direction=F.normalize();
    const scale=size*clamp(.91+.22*Math.sqrt(n),.94,1.66);
    const r=clamp(size*.076,.87,1.58);
    const end=p.clone().addScaledVector(direction,scale-1.6*r);
    ar.push(...path(p,end));
    rotation.setFromUnitVectors(yAxis,direction);
    matrix.compose(end,rotation,V(r,r*3.2,r));
    arrowHeads.setMatrixAt(arrowHeads.count++,matrix);
   }
  }
  plates.instanceMatrix.needsUpdate=true;plates.instanceColor.needsUpdate=true;
  arrowHeads.instanceMatrix.needsUpdate=true;
  contacts.set(link);receivers(packets);arrows.set(ar);halo([positions[j]]);
  const pathA=[],pathB=[],ticks=[];
  const floor=-33;
  plane.position.z=floor;
  for(let i=0;i<positions.length;i++){
   const p=positions[i];
   ticks.push(p.x,p.y,p.z,p.x,p.y,floor);
   ticks.push(p.x-1.8,p.y,floor,p.x+1.8,p.y,floor,p.x,p.y-1.8,floor,p.x,p.y+1.8,floor);
  }
  axes.set(ticks);
  // Render both tracks in the current comoving frame. The framing is based
  // on actual members only; a large baseline miss may leave this close-up.
  let a,b;
  for(let k=0;k<=index;k++){
   const u=data.rows[k].units[j];
   const x=transform(localPoint(u)),y=transform(localPoint(u,'base'));
   if(k)pathA.push(...path(a,x));
   if(k&&k%7<4)pathB.push(...path(b,y));
   a=x;b=y;
  }
  trace.set(pathA);baseTrace.set(pathB);baseline([b]);
  return V();
 }
 let yaw=-.56,elevation=.626,zoom=1,width=0,height=0;
 let disposed=false;
 function home(){yaw=mode==='orbit'?-.56:.32;elevation=mode==='orbit'?.626:.55;zoom=1}
 function pose(){
  const W=canvas.clientWidth||1,H=canvas.clientHeight||1;
  const dpi=Math.min(devicePixelRatio||1,2,Math.sqrt(2700000/(W*H)));
  if(W!==width||H!==height||dpi!==ratio.value){
   width=W;height=H;ratio.value=dpi;
   renderer.setPixelRatio(dpi);renderer.setSize(W,H,false);
   // Reserve a little room for the floating instrument panel.
   camera.setViewOffset(W,H,W>=950?125:0,H>540?10:0,W,H);
   camera.updateProjectionMatrix();
  }
  const side=W>=950?334:34;
  const available=Math.max(145,H-Math.min(235,H*.32));
  const diameter=Math.min(Math.max(180,W-side),available/.78)*(mode==='swarm'?1.13:1);
  const distance=H*125/(Math.tan(camera.fov*TAU/720)*diameter*zoom);
  const c=Math.cos(elevation);
  camera.position.set(c*Math.sin(yaw),-c*Math.cos(yaw),Math.sin(elevation)).multiplyScalar(distance);
  camera.lookAt(0,0,0);camera.updateMatrixWorld();
  corona.quaternion.copy(camera.quaternion);
 }
 function project(p){
  const q=p.clone().project(camera);
  if(q.z>1||q.z< -1)return {x:null,y:null};
  const rect=canvas.getBoundingClientRect();
  return {x:rect.left+(1+q.x)*width/2,y:rect.top+(1-q.y)*height/2};
 }
 function frame(i,id,choice='orbit'){
  if(disposed||!data)return;
  index=clamp(Math.round(i),0,data.rows.length-1);
  const row=data.rows[index];
  if(mode!==choice){mode=choice;home()}
  system.visible=mode==='orbit';local.visible=!system.visible;
  const j=ids.get(id)??0;
  activeId=row.units[j].id;
  clock.value=row.t/data.duration;
  pose();
  if(system.visible)orbit(row,j);else closeup(row,j);
  entries=positions.map((p,k)=>({id:row.units[k].id,...project(p),depth:p.distanceTo(camera.position)}));
  renderer.render(scene,camera);
  return {factor,point:entries[j],localScale};
 }
 function pick(x,y){
  let best=mode==='orbit'?22:31,hit=null;
  for(const a of entries){
   if(a.x===null)continue;
   const d=Math.hypot(a.x-x,a.y-y);
   if(d<best||d===best&&a.id===activeId){best=d;hit=a.id}
  }
  return hit;
 }
 const pointers=new Map(),listeners=[];
 canvas.style.touchAction='none';
 function on(event,fn,options){
  canvas.addEventListener(event,fn,options);
  listeners.push(()=>canvas.removeEventListener(event,fn,options));
 }
 on('pointerdown',e=>{
  if(e.button!==0)return;
  pointers.set(e.pointerId,[e.clientX,e.clientY]);
  canvas.setPointerCapture(e.pointerId);
 });
 on('pointermove',e=>{
  const last=pointers.get(e.pointerId);
  if(!last)return;
  const x=e.clientX,y=e.clientY;
  if(pointers.size>1){
   const other=[...pointers.values()].find(p=>p!==last);
   const a=Math.hypot(last[0]-other[0],last[1]-other[1]),b=Math.hypot(x-other[0],y-other[1]);
   if(a>6&&b>6)zoom=clamp(zoom*b/a,.5,3);
  }else{
   yaw-=(x-last[0])*.006;elevation=clamp(elevation+(y-last[1])*.006,-1.52,1.52);
  }
  last[0]=x;last[1]=y;
 });
 for(const k of ['pointerup','pointercancel','lostpointercapture'])on(k,e=>pointers.delete(e.pointerId));
 on('wheel',e=>{
  e.preventDefault();zoom=clamp(zoom*Math.exp(-.0014*clamp(e.deltaY*(e.deltaMode?16:1),-220,220)),.5,3);
 },{passive:false});
 function dispose(){
  if(disposed)return;
  disposed=true;listeners.forEach(f=>f());pointers.clear();
  scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();if(o.isInstancedMesh)o.dispose()});
  uniforms.land.value.dispose();uniforms.atlas.value.dispose();
  renderer.dispose();
  // The app replaces its canvas when switching worlds. Give its old WebGL
  // context back promptly without invalidating a canvas still used elsewhere.
  queueMicrotask(()=>{if(!canvas.isConnected)renderer.forceContextLoss()});
  data=past=null;entries=[];positions=[];cache=null;
 }
 return {update,frame,pick,home,dispose,get factor(){return factor},get localScale(){return localScale}};
}
