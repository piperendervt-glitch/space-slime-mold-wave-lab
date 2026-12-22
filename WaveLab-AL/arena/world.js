/* Zero-g optical range. Space is a procedural backdrop only; all experimental
   positions, impulses, traces and verdicts are supplied by the solver. */
function arenaWorld(canvas){
 'use strict';
 const vec=(...xyz)=>new T.Vector3(...xyz), PI=Math.PI, TAU=2*PI;
 const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
 const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
 const camera=new T.PerspectiveCamera(38,1,.05,100000);
 const scene=new T.Scene();
 camera.up.set(0,0,1);
 function group(parent=scene){
  const g=new T.Group();parent.add(g);return g;
 }
 function mesh(parent,geo,mat){
  const o=new T.Mesh(geo,mat);parent.add(o);return o;
 }
 const basic=(color,opacity=1,extra={})=>new T.MeshBasicMaterial({color,
  transparent:opacity<1,opacity,depthWrite:opacity===1,side:T.DoubleSide,...extra});
 const time={value:0},dpr={value:1};
 // Tileable noise atlas. Build once, then sample at multiple scales on the sky.
 let rng=60483;
 function rnd(){rng=(Math.imul(1664525,rng)+1013904223)>>>0;return rng/4294967296}
 function cloudTexture(){
  const n=512,size=n*n,rgba=new Uint8Array(size*4),a=new Float32Array(size);
  for(let s=4;s<n;s*=2){
   const u=Float32Array.from({length:s*s},rnd);
   const weight=Math.pow(4/s,.65);
   for(let y=0;y<n;y++){
    const iy=Math.floor(y*s/n),i=iy*s,j=((iy+1)%s)*s;
    let dy=y*s/n-iy;dy*=dy*(3-2*dy);
    for(let x=0;x<n;x++){
     const l=Math.floor(x*s/n),r=(l+1)%s;
     let dx=x*s/n-l;dx*=dx*(3-2*dx);
     const b=u[i+l]*(1-dx)+u[i+r]*dx,c=u[j+l]*(1-dx)+u[j+r]*dx;
     const k=y*n+x;
     a[k]+=weight*(b+(c-b)*dy-.5);
     if(s===16)rgba[4*k+1]=clamp(128+165*a[k],0,255);
     if(s===64)rgba[4*k+2]=clamp(128+218*(b+(c-b)*dy-.5),0,255);
    }
   }
  }
  for(let i=0;i<size;i++){
   rgba[4*i]=clamp(128+174*a[i],0,255);rgba[4*i+3]=Math.floor(256*rnd());
  }
  const tex=new T.DataTexture(rgba,n,n);
  tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.magFilter=T.LinearFilter;
  tex.generateMipmaps=true;tex.minFilter=T.LinearMipMapLinearFilter;tex.needsUpdate=true;
  return tex;
 }
 // Fixed celestial frame. Emissive colours below are already display-encoded.
 function cosmos(front,right,up){
  const axis=front.clone().addScaledVector(right,-.26).addScaledVector(up,-1.26).normalize();
  const sun=front.clone().addScaledVector(right,-.226).addScaledVector(up,-.128).normalize();
  const uniforms={atlas:{value:cloudTexture()},axis:{value:axis},sun:{value:sun},
      right:{value:right},topDir:{value:up},forward:{value:front},dpr};
  const sky=mesh(scene,new T.PlaneGeometry(2,2),new T.ShaderMaterial({
   uniforms,depthWrite:false,depthTest:false,
   vertexShader:`
   varying vec3 ray;
   void main(){
    ray=vec3(position.x/projectionMatrix[0][0],position.y/projectionMatrix[1][1],-1.)*mat3(viewMatrix);
    gl_Position=vec4(position.xy,1.,1.);
   }`,
   fragmentShader:`
   varying vec3 ray;
   uniform sampler2D atlas;
   uniform vec3 axis,sun,right,topDir,forward;
   void main(){
    vec3 p=normalize(ray);
    vec2 q=vec2(dot(p,right),dot(p,topDir));
    vec2 uv=q*.86+dot(p,forward)*vec2(.22,-.17);
    vec4 f=texture2D(atlas,uv*.64);
    vec4 g=texture2D(atlas,uv*1.9+.08*f.gr);
    float mist=clamp(.22+.57*f.r+.32*g.r,0.,1.);
    float lane=q.y-.41*q.x-.02+.16*(g.r+f.r-1.);
    float veil=exp(-abs(lane)*12.)*mist*mist*(.66+1.03*g.r);
    vec3 col=vec3(.009,.023,.048)+vec3(.018,.043,.094)*mist*mist;
    col+=veil*mix(vec3(.072,.19,.26),vec3(.22,.18,.29),smoothstep(.35,.85,f.g));
    float dist=dot(axis,p)-.75;
    float dawn=length(p-sun);
    float light=exp(-dawn*3.4);
    vec3 air=mix(vec3(.105,.47,.92),vec3(.54,.84,.99),light);
    col+=vec3(.12,.31,.48)*exp(-abs(dist)*24.)*(.37+.9*light);
    col+=air*exp(-abs(dist)*170.)*(.39+.65*light);
    if(dist>=0.){
     vec3 n=normalize(p*(dist+.75-sqrt(dist*(1.5+dist)))-axis);
     vec2 land=vec2(dot(n,right),dot(n,topDir)+.45*dot(n,forward));
     vec4 a=texture2D(atlas,land*1.62);
     vec4 b=texture2D(atlas,land*5.+.42*a.rg);
     float cloud=smoothstep(.31,.74,.49*a.r+.51*b.r)*(.6+.4*b.b);
     vec3 ocean=mix(vec3(.015,.046,.095),vec3(.20,.35,.49),cloud);
     float haze=exp(-dist*38.);
     col=ocean*(.48+.63*light+.34*haze)+haze*air*(.17+.17*light)
         +col*exp(-dist*248.);
    }
    col+=vec3(.32,.57,.85)*exp(-dawn*17.)+vec3(.23,.35,.54)*exp(-abs(dot(p-sun,topDir))*210.-dawn*12.);
    col+=vec3(.78,.87,1.)*exp(-dawn*180.);
    gl_FragColor=vec4(col,1.);
   }`}));
  sky.frustumCulled=false;sky.renderOrder=-100;
  const pos=[],stars=[];
  for(let i=0;i<32000;i++){
   const z=rnd()*2-1,r=Math.sqrt(1-z*z),u=TAU*rnd();
   const p=vec(r*Math.cos(u),r*Math.sin(u),z);
   if(p.dot(axis)>.748)continue;
   pos.push(...p.toArray());stars.push(Math.pow(rnd(),6),rnd());
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('spark',new T.Float32BufferAttribute(stars,2));
  const dots=new T.Points(geo,new T.ShaderMaterial({uniforms,transparent:true,depthWrite:false,
   blending:T.AdditiveBlending,
   vertexShader:`
   attribute vec2 spark;uniform float dpr;varying vec2 tone;
   void main(){
    vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    gl_Position=vec4(p.xy,p.w,p.w);gl_PointSize=(1.55+2.2*spark.x+15.*pow(spark.x,18.))*dpr;
    tone=spark;
   }`,
   fragmentShader:`
   varying vec2 tone;
   void main(){
    vec2 p=abs(gl_PointCoord-.5)*2.;float d=length(p);
    vec3 tint=mix(vec3(.47,.75,1.),vec3(1.,.91,.80),tone.y);
    float a=pow(tone.x,18.);
    float b=exp(-d*d*(4.+71.*a))+.21*a*exp(-4.*d*d);
    b+=.15*a*(exp(-42.*p.x)+exp(-42.*p.y))*(1.-d);
    gl_FragColor=vec4(tint,b*(.32+.65*tone.x));
   }`}));
  dots.frustumCulled=false;dots.renderOrder=-99;scene.add(dots);
 }
 // Identical rigid attitude for all members. One instanced draw for every
 // relief cell in the population; only one translation per member per frame.
 const SIDE=51.2, PITCH=SIDE/16, GAP=5.6;
 function population(capacity){
  const centres=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4,false,512);
  centres.setUsage(T.DynamicDrawUsage);
  const relief=new T.InstancedBufferAttribute(new Float32Array(capacity*512),1);
  const geo=new T.InstancedBufferGeometry().copy(new T.BoxGeometry(1,1,1));
  geo.setAttribute('centre',centres);geo.setAttribute('relief',relief);
  const material=new T.ShaderMaterial({
   uniforms:{pitch:{value:PITCH},gap:{value:GAP}},
   vertexShader:`
   attribute vec4 centre;attribute float relief;uniform float pitch,gap;
   varying vec3 n,eye,info,xyz;varying float kind;
   void main(){
    float k=mod(float(gl_InstanceID),512.);
    float l=floor(k/256.);
    vec2 cell=mod(vec2(k,floor(k/16.)),16.);
    vec3 p=vec3((cell-7.5)*pitch,(l-.5)*gap-1.60);
    vec2 pad=mod(cell,4.);
    p.xy+=position.xy*pitch*.966;
    p.xy+=.026*(1.5-pad);
    p.z+=(position.z+.5)*(.15+3.2*relief);
    vec3 world=centre.xyz+p;kind=centre.w;
    n=normal;xyz=position;eye=cameraPosition-world;
    info=vec3(l,relief,(cell.x+cell.y)/30.);
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
   }`,
   fragmentShader:`
   varying vec3 n,eye,info,xyz;varying float kind;
   void main(){
    float layer=info.x,h=info.y;
    vec3 v=normalize(eye);
    vec3 rim=smoothstep(vec3(.438),vec3(.501),abs(xyz))*(vec3(1.)-abs(n));
    vec3 N=normalize(n+sign(xyz)*rim*.56);
    float key=.18+.77*max(0.,dot(N,normalize(vec3(.37,-.33,.89))));
    float edge=max(max(rim.x,rim.y),rim.z);
    float spec=pow(max(0.,dot(N,normalize(v+vec3(-.61,.78,.63)))),21.);
    float fres=pow(1.-max(dot(v,N),0.),2.);
    vec3 gold=mix(vec3(.51,.245,.072),vec3(1.03,.89,.47),.27+.73*h);
    vec3 mint=mix(vec3(.075,.25,.33),vec3(.27,1.,.84),.26+.74*h);
    vec3 top=gold;
    if(kind>.5)top=mix(vec3(.03,.37,.44),vec3(.47,1.,1.),.15+.85*h);
    if(kind>1.5)top=mix(vec3(.35,.19,.63),vec3(.89,.79,1.),.18+.82*h);
    vec3 color=mix(mint,top,layer)*key;
    color+=vec3(.69,.91,1.)*(.055+.16*fres+.26*spec);
    color+=edge*(.11+.19*key)*mix(vec3(.11,.84,.94),top,layer);
    color+=mix(vec3(.04,.16,.15),vec3(.08,.06,.025),layer)*info.z;
    gl_FragColor=vec4(color,1.);
   }`});
  const tiles=mesh(scene,geo,material);tiles.frustumCulled=false;
  const substrate=new T.InstancedMesh(new T.BoxGeometry(SIDE,SIDE,.30),new T.MeshBasicMaterial({color:0x245269}),capacity*2);
  substrate.frustumCulled=false;scene.add(substrate);
  const M=new T.Matrix4(),cache=[];
  function update(items){
   let dirty=false;
   tiles.visible=substrate.visible=!!items.length;
   geo.instanceCount=items.length*512;substrate.count=items.length*2;
   for(let i=0;i<items.length;i++){
    const {p,h}=items[i];
    centres.setXYZW(i,...p,items[i].kind||0);
    for(let l=0;l<2;l++){
     M.makeTranslation(p[0],p[1],p[2]+GAP*(l-.5)-1.75);
     substrate.setMatrixAt(i*2+l,M);
    }
    if(cache[i]===h)continue;
    dirty=true;cache[i]=h;
    for(let l=0;l<2;l++)for(let y=0;y<16;y++)for(let x=0;x<16;x++){
     relief.setX(i*512+l*256+y*16+x,h[ClayPlate.idx(x,y,l)]);
    }
   }
   cache.length=items.length;centres.needsUpdate=substrate.instanceMatrix.needsUpdate=true;
   if(dirty)relief.needsUpdate=true;
  }
  return update;
 }
 // The launch lattice is a reference plane, with no collision or floor.
 const deck=mesh(scene,new T.PlaneGeometry(8000,8000),new T.ShaderMaterial({
  transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
  vertexShader:`varying vec2 plane;
    void main(){plane=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   varying vec2 plane;
   float grid(float unit){
    vec2 p=plane/unit;
    vec2 s=max(fwidth(p),vec2(.0001));
    vec2 d=abs(fract(p+.5)-.5)/s;
    return max(0.,1.-min(d.x,d.y))*(1.-smoothstep(.21,.63,max(s.x,s.y)));
   }
   void main(){
    float r=length(plane),fade=exp(-.0028*r);
    fade*=smoothstep(.18,.58,abs(normalize(cameraPosition-vec3(plane,0.)).z));
    vec2 d=abs(plane)/max(vec2(.0001),fwidth(plane));
    float axis=max(0.,1.3-min(d.x,d.y));
    float density=.11*grid(20.)+.16*grid(100.)+.112*axis;
    float glow=.085*exp(-r*.006);
    gl_FragColor=vec4(vec3(.23,.68,.81),density*fade+glow);
   }`
 }));
 deck.position.z=-5.4;deck.renderOrder=-90;
 function lines(parent,color,opacity=1,add=false){
  const mat=new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false,
   blending:add?T.AdditiveBlending:T.NormalBlending});
  const l=new T.LineSegments(new T.BufferGeometry(),mat);parent.add(l);l.frustumCulled=false;
  l.put=a=>{
   l.visible=!!a.length;
   if(!a.length)return;
   let p=l.geometry.getAttribute('position');
   if(!p||p.array.length<a.length){
    l.geometry.dispose();l.geometry=new T.BufferGeometry();
    p=new T.BufferAttribute(new Float32Array(Math.max(96,2*a.length)),3);
    l.geometry.setAttribute('position',p);
   }
   p.array.set(a);p.needsUpdate=true;l.geometry.setDrawRange(0,a.length/3);
  };l.visible=false;return l;
 }
 function arc(a,r,z=0,start=0,end=TAU){
  const N=Math.ceil((end-start)*18);
  for(let i=0;i<N;i++){
   const p=start+(end-start)*i/N,q=start+(end-start)*(i+1)/N;
   a.push(r*Math.cos(p),r*Math.sin(p),z,r*Math.cos(q),r*Math.sin(q),z);
  }
 }
 function disk(parent,r0,r1,color,alpha,z=0,from=0,len=TAU){
  const m=mesh(parent,new T.RingGeometry(r0,r1,120,1,from,len),basic(color,alpha,{depthWrite:false}));
  m.position.z=z;return m;
 }
 // Target and launch marks. Only the inner, continuous gate line is the
 // threshold. The external ticks stay large enough to see on precision trials.
 const teal=0x5effd6,blue=0x64caff,gold=0xffb95f,bad=0xff7c65;
 function marker(color,launch=false){
  const g=group(),r=launch?1:1.35;
  disk(g,.976,1.024,color,.98);
  const halo=mesh(g,new T.PlaneGeometry(4.5,4.5),
   new T.ShaderMaterial({depthWrite:false,transparent:true,side:T.DoubleSide,
    blending:T.AdditiveBlending,uniforms:{time,tint:{value:new T.Color(color)}},
    vertexShader:`
     varying vec2 p;
     void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
     varying vec2 p;uniform float time;uniform vec3 tint;
     void main(){
      float r=length(p),d=abs(1.-r);
      float glow=exp(-d*9.)*.34+exp(-d*32.)*.28;
      float sweep=exp(-length(p-vec2(cos(time),sin(time)))*6.);
      gl_FragColor=vec4(tint+vec3(.2,.3,.3),glow+.88*sweep);
     }`}));
  halo.position.z=.01;
  disk(g,0,.972,color,.092);
  disk(g,.90,1.18,color,.067);
  const a=[],b=[];
  arc(a,launch?.72:r);
  const n=launch?128:48;
  for(let i=0;i<n;i++){
   const x=Math.cos(i/n*TAU),y=Math.sin(i/n*TAU);
   const t=i%(n/4)===0?.22:i%(n/16)===0?.095:.032;
   const d=r+.042;
   (t>.04?b:a).push(d*x,d*y,0,(d+t)*x,(d+t)*y,0);
  }
  for(let i=0;i<4;i++){
   arc(a,r+.25,0,TAU*i/4+.16,TAU*i/4+PI/2-.16);
   const x=Math.cos(i*PI/2),y=Math.sin(i*PI/2);
   b.push(x*.07,y*.07,0,x*.28,y*.28,0);
  }
  if(!launch){
   b.push(0,0,-.28,0,0,.28);
   for(const z of [-.11,.11])arc(a,1,z);
  }
  lines(g,color,.56,true).put(a);
  lines(g,0xd6fffa,1).put(b);
  return g;
 }
 const pad=marker(blue,true),gate=marker(teal);
 pad.scale.setScalar(46);
 // The default transparent model makes the launch plane visible before
 // any trial exists. It carries no weights and never enters the solver.
 const ghost=group(),ghostLines=[],frameLines=[];
 for(const z of [-GAP/2,GAP/2]){
  const r=SIDE/2;
  const pane=mesh(ghost,new T.PlaneGeometry(SIDE,SIDE),basic(0x4edce4,.105));pane.position.z=z;
  for(let i=-8;i<=8;i++){
   const x=i*PITCH;
   (i%4?ghostLines:frameLines).push(-r,x,z,r,x,z,x,-r,z,x,r,z);
  }
  for(const x of [-r,r])for(const y of [-r,r]){
   frameLines.push(x,y,-GAP/2,x,y,GAP/2);
   const X=x*1.06,Y=y*1.06;
   frameLines.push(X*.74,Y,z,X,Y,z,X,Y,z,X,Y*.74,z);
  }
 }
 lines(ghost,0x7bfffb,.24,true).put(ghostLines);lines(ghost,0x9cfff1,.75,true).put(frameLines);
 const sweep=mesh(ghost,new T.PlaneGeometry(SIDE,6),basic(0x68fff3,.18,{blending:T.AdditiveBlending}));
 sweep.position.z=GAP/2+.1;
 const aimLines=lines(scene,0x64ffce,.56),rings=lines(scene,0x78daff,.36);
 const otherGhost=lines(scene,0x8cffeb,.88,true);
 // A short moving band is an illustrative phase front (slowed down).
 // Its local +Z is rotated onto the exact incident direction.
 const wave=group();
 const waveShell=mesh(wave,new T.CylinderGeometry(21,21,128,48,1,true),
  new T.ShaderMaterial({transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,
   uniforms:{time},vertexShader:`
    varying vec2 q;varying float nb;
    void main(){
     q=uv;nb=abs(dot(normalize((modelViewMatrix*vec4(position,1.)).xyz),normalMatrix*normal));
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
   fragmentShader:`
    uniform float time;varying vec2 q;varying float nb;
    void main(){
     float d=6.*q.y-time*.93;
     float crest=pow(.5+.5*cos(6.283185*d),10.);
     float trough=pow(.5-.5*cos(6.283185*d),12.);
     float ray=pow(.5+.5*cos(6.283185*8.*q.x),52.);
     float tail=smoothstep(0.,.8,q.y);
     float rim=pow(1.-nb,2.);
     vec3 c=vec3(.12,.55,1.)*(.085+.13*ray+.19*rim);
     c+=vec3(.17,.69,1.)*crest*(.21+.51*rim);
     c+=vec3(.34,.26,1.)*trough*(.14+.22*rim);
     gl_FragColor=vec4(c,tail);
    }`}));
 waveShell.rotation.x=PI/2;waveShell.position.z=-64;
 function arrow(parent,color){
  const g=group(parent);
  const shaft=mesh(g,new T.CylinderGeometry(.53,.53,1,8),basic(color,.97));
  const tip=mesh(g,new T.ConeGeometry(2.48,8,14),basic(color));
  const glow=mesh(g,new T.CylinderGeometry(1.47,1.47,1,12),basic(color,.14,{blending:T.AdditiveBlending}));
  for(const part of [shaft,tip,glow])part.rotation.x=PI/2;
  const zdir=vec(0,0,1);
  g.point=(p,d,length)=>{
   g.position.copy(p);g.quaternion.setFromUnitVectors(zdir,d);
   shaft.scale.y=glow.scale.y=length-6;
   shaft.position.z=glow.position.z=(length-6)/2;tip.position.z=length-4;
  };return g;
 }
 const incoming=arrow(wave,0x93eaff),force=arrow(scene,gold);
 incoming.point(vec(0,0,-95),vec(0,0,1),58);
 const selection=lines(scene,0xbaf9ff,.97),selectionBox=[];
 for(const u of [-1,1])for(const v of [-1,1]){
  const x=u*28,y=v*28;
  selectionBox.push(x*.72,y,0,x,y,0,x,y,0,x,y*.72,0,x,y,-3,x,y,3);
 }
 selection.put(selectionBox);
 const trails=[0x8ebeff,teal,bad].map(c=>lines(scene,c,.93));
 const join=lines(scene,0xb89aff,.80,true),forecast=lines(scene,0xaecaff,.58);
 const peers=lines(scene,0x6ecaff,.45),otherForces=lines(scene,gold,.89);
 const pulse=new T.InstancedMesh(new T.SphereGeometry(1.25,8,5),basic(0xf6ddff,.98),4096);
 scene.add(pulse);
 pulse.frustumCulled=false;
 const pulseM=new T.Matrix4();
 function dashed(arr,A,B,space=6,part=.54){
  const n=Math.max(1,Math.ceil(A.distanceTo(B)/space));
  for(let i=0;i<n;i++)for(const u of [i/n,(i+part)/n]){
   arr.push(A.x+u*(B.x-A.x),A.y+u*(B.y-A.y),A.z+u*(B.z-A.z));
  }
 }
 // Camera orbit uses world +Z as up. Home and Fit keep start, goal and
 // moving bodies in frame, including the continuation past the crossing.
 const baseYaw=.48,baseElev=.60,halfTan=Math.tan(camera.fov*PI/360);
 let yaw=baseYaw,elev=baseElev,width=0,height=0,range=530,mode='fit',watch=null;
 const target=vec(),out=vec(),up=vec(),right=vec(),forward=vec();
 function basis(){
  out.set(Math.sin(yaw)*Math.cos(elev),-Math.cos(yaw)*Math.cos(elev),Math.sin(elev));
  right.set(Math.cos(yaw),Math.sin(yaw),0);
  up.crossVectors(out,right);forward.copy(out).negate();
 }
 basis();cosmos(forward.clone(),right.clone(),up.clone());
 let mission=ArenaModel.missions[0],units=[],active=null,flags={},previewPoints=[];
 const byId=new Map();
 const showPopulation=population(128);
 function update(m,list,selected,options={}){
  mission=m;units=list;active=list.find(o=>o.id===selected)||list[0];flags=options;
  byId.clear();
  units.forEach((o,i)=>byId.set(o.id,i));
  if(mode==='focus'&&!byId.has(watch))mode='fit';
 }
 function layout(rows){
  const aspect=width/height;
  if(mode==='focus'){
   const row=rows[byId.get(watch)];
   if(row){target.fromArray(row.p);return}
   mode='fit';
  }
  if(mode!=='fit')return;
  const compact=aspect<.85,objects=[];
  let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minD=Infinity,maxD=-Infinity;
  function add(point,size){
   const p=vec(...point),x=p.dot(right),y=p.dot(up),z=p.dot(out);
   minX=Math.min(minX,x-size);maxX=Math.max(maxX,x+size);
   minY=Math.min(minY,y-size);maxY=Math.max(maxY,y+size);
   minD=Math.min(minD,z-size);maxD=Math.max(maxD,z+size);
   objects.push({x,y,z,size});
  }
  if(!units.length){
   add([0,0,0],44);add(mission.target,mission.radius+12);
  }
  for(const [i,o] of units.entries()){
   add(o.p,36);add(o.result.target,mission.radius+11);add(rows[i].p,32);
  }
  const mx=(maxX+minX)/2,my=(maxY+minY)/2,md=(maxD+minD)/2;
  const left=width>=930?270:width*.055;
  const top=Math.min(height*.196,154),bottom=compact&&!units.length?Math.min(height*.31,255):Math.min(height*.19,147);
  const areaX=(width-left-width*.055)/height*halfTan,areaY=(height-top-bottom)/height*halfTan;
  range=0;
  for(const {x,y,z,size} of objects){
   range=Math.max(range,z-md+Math.max((Math.abs(x-mx)+size)/areaX,(Math.abs(y-my)+size)/areaY));
  }
  range*=1.052;
  const shiftX=(left-width*.055)*range*halfTan/height,shiftY=(bottom-top)*range*halfTan/height;
  target.copy(right).multiplyScalar(mx-shiftX).addScaledVector(up,my-shiftY).addScaledVector(out,md);
 }
 function cameraPose(){
  camera.position.copy(target).addScaledVector(out,range);
  camera.lookAt(target);camera.updateMatrixWorld();
 }
 function resize(){
  const W=canvas.clientWidth||1,H=canvas.clientHeight||1;
  const scale=Math.min(window.devicePixelRatio||1,2,Math.sqrt(2700000/(W*H)));
  if(W===width&&H===height&&scale===dpr.value)return;
  width=W;height=H;dpr.value=scale;renderer.setPixelRatio(scale);
  renderer.setSize(W,H,false);camera.aspect=W/H;camera.updateProjectionMatrix();
 }
 function fit(){mode='fit';watch=null}
 function home(){yaw=baseYaw;elev=baseElev;basis();fit()}
 function focus(id){
  if(!byId.has(id))return;
  mode='focus';watch=id;range=195/Math.min(1,width/height);
 }
 function turn(dx,dy){
  if(mode==='fit')mode='manual';
  yaw-=dx*.006;elev=clamp(elev+dy*.006,-1.535,1.535);
  basis();cameraPose();
 }
 function pan(dx,dy){
  mode='manual';
  const k=2*range*halfTan/height;
  target.addScaledVector(right,-dx*k).addScaledVector(up,dy*k);cameraPose();
 }
 function zoom(k){
  if(mode==='fit')mode='manual';
  range=clamp(range*k,29,12000);cameraPose();
 }
 const ray=new T.Raycaster(),ndc=new T.Vector2(),plane=new T.Plane(vec(0,0,1),0);
 function dropPoint(x,y){
  const rect=canvas.getBoundingClientRect();
  ndc.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height);
  ray.setFromCamera(ndc,camera);
  const p=ray.ray.intersectPlane(plane,vec());
  if(!p||p.length()>3000)return null;
  return [p.x,p.y,0];
 }
 const q=vec();
 function project(p){
  q.fromArray(p).project(camera);
  if(q.z>1||q.z< -1)return {x:null,y:null};
  const r=canvas.getBoundingClientRect();
  return {x:r.left+(1+q.x)*r.width/2,y:r.top+(1-q.y)*r.height/2};
 }
 let frameRows=[];
 function pick(x,y){
  let id=null,best=Infinity;
  const rect=canvas.getBoundingClientRect();
  ndc.set(2*(x-rect.left)/rect.width-1,1-2*(y-rect.top)/rect.height);
  ray.setFromCamera(ndc,camera);
  const box=new T.Box3(),hit=vec(),R=vec(SIDE,SIDE,GAP+3.5);
  for(const r of frameRows){
   box.setFromCenterAndSize(vec(...r.p),R);
   if(ray.ray.intersectBox(box,hit)){
    const d=hit.distanceTo(camera.position);
    if(d<best){id=r.id;best=d}
   }
  }
  if(id!=null)return id;
  best=24;
  for(const r of frameRows){
   const p=project(r.p);if(p.x===null)continue;
   const d=Math.hypot(x-p.x,y-p.y);
   if(d<best){id=r.id;best=d}
  }
  return id;
 }
 const fingers=new Map();
 canvas.style.touchAction='none';
 canvas.addEventListener('pointerdown',e=>{
  if(e.button>1)return;
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,pan:e.button===1||e.shiftKey,drag:false});
 });
 canvas.addEventListener('pointermove',e=>{
  const a=fingers.get(e.pointerId);if(!a)return;
  const x=e.clientX,y=e.clientY,dx=x-a.x,dy=y-a.y;
  if(fingers.size===2){
   const b=[...fingers.values()].find(t=>t!==a);
   const d1=Math.hypot(a.x-b.x,a.y-b.y),d2=Math.hypot(x-b.x,y-b.y);
   pan(dx/2,dy/2);if(d1>6&&d2>6)zoom(d1/d2);
  }else{
   if(!a.drag&&Math.hypot(dx,dy)<4)return;
   if(a.pan||e.shiftKey)pan(dx,dy);else turn(dx,dy);
  }
  a.x=x;a.y=y;a.drag=true;
  if(canvas.hasPointerCapture(e.pointerId)===false&&e.buttons)canvas.setPointerCapture(e.pointerId);
 });
 for(const event of ['pointerup','pointercancel','lostpointercapture','pointerleave'])
  canvas.addEventListener(event,e=>fingers.delete(e.pointerId));
 canvas.addEventListener('wheel',e=>{
  e.preventDefault();zoom(Math.exp(clamp(e.deltaY*(e.deltaMode?16:1),-220,220)*.00125));
 },{passive:false});
 function preview(points){previewPoints=points||[]}
 const axisZ=vec(0,0,1),smallCircle=[];
 arc(smallCircle,1);
 function addCircle(arr,x,y,z,r){
  for(let i=0;i<smallCircle.length;i+=3)arr.push(x+smallCircle[i]*r,y+smallCircle[i+1]*r,z);
 }
 function frame(t=0){
  time.value=performance.now()*.001;
  resize();
  frameRows=units.map(o=>({id:o.id,kind:o.kind,h:o.h,...ArenaModel.at(o.result,t)}));
  layout(frameRows);cameraPose();showPopulation(frameRows);
  const previewing=previewPoints.length>0;
  const offset=previewPoints[0]||active?.p||[0,0,0],start=vec(...offset);
  const selected=active&&frameRows[byId.get(active.id)];
  const pos=selected&&!previewing?vec(...selected.p):start;
  const goal=start.clone().add(vec(...mission.target));
  const angle=mission.angle*PI/180;
  const incident=active?vec(...active.result.load.incident):vec(Math.sin(angle),0,Math.cos(angle));
  deck.visible=flags.grid!==false;
  pad.position.copy(start);pad.position.z=-5;
  gate.position.copy(goal);gate.scale.setScalar(mission.radius);gate.visible=flags.targets!==false;
  ghost.visible=previewing||!units.length;ghost.position.copy(start);
  sweep.position.y=23*Math.sin(time.value*1.75);
  selection.visible=!!selected&&!previewing;selection.position.copy(pos);
  wave.position.copy(pos);wave.quaternion.setFromUnitVectors(axisZ,incident);
  wave.visible=flags.waves!==false&&mission.watts>0;
  force.visible=!!selected&&!previewing&&flags.forces!==false&&mission.watts>0;
  if(force.visible){
   const F=vec(...selected.force),mag=F.length();
   if(mag>1e-10)force.point(pos,F.normalize(),56+Math.min(28,mag*7));else force.visible=false;
  }
  const aim=[],circle=[],ghosts=[],live=[[],[],[]],predict=[],other=[],forces=[],links=[];
  if(gate.visible)dashed(aim,start,goal,8,.45);
  for(const p of previewPoints.slice(1)){
   for(let i=0;i<selectionBox.length;i+=3)ghosts.push(p[0]+selectionBox[i],p[1]+selectionBox[i+1],p[2]+selectionBox[i+2]);
   if(gate.visible)addCircle(circle,p[0]+mission.target[0],p[1]+mission.target[1],mission.target[2],mission.radius);
  }
  for(const [i,o] of units.entries()){
   const s=o.result,c=frameRows[i],main=o===active,b=vec(...c.p);
   const done=t>=Math.min(s.time,mission.duration),state=done?(s.passed?1:2):0;
   if(gate.visible&&!main)addCircle(circle,...s.target,mission.radius);
   if(flags.paths!==false){
    live[state].push(...o.p,...c.p);
    if(!done&&main&&s.reached)dashed(predict,b,vec(...s.cross),7,.48);
    if(done){
     addCircle(live[state],...s.cross,main?5:3);
     if(!s.passed&&gate.visible&&main)dashed(live[state],vec(...s.cross),vec(...s.target),6,.46);
    }
   }
   if(!main&&mission.watts>0){
    if(wave.visible)other.push(...b.clone().addScaledVector(incident,-42).toArray(),...c.p);
    if(flags.forces!==false)forces.push(...c.p,...b.clone().addScaledVector(vec(...c.force).normalize(),30).toArray());
   }
  }
  // A schematic of the generation boundary, anchored to launch sites.
  // Only launch neighbours exchange masks; there is no in-flight radio force.
  let n=0;
  const fade=clamp((400-t)/115,0,1);
  join.material.opacity=.82*fade;pulse.material.opacity=.98*fade;
  if(fade>0)for(const [i,j] of flags.links||[]){
   const a=units[byId.get(i)],b=units[byId.get(j)];
   if(!a||!b)continue;
   const A=vec(...a.p),B=vec(...b.p);
   dashed(links,A,B,6,.65);
   if(n+2>pulse.instanceMatrix.count)continue;
   const phase=(t/194+.135*n)%1;
   for(const u of [phase,1-phase]){
    const point=A.clone().lerp(B,u);
    pulse.setMatrixAt(n++,pulseM.makeTranslation(point.x,point.y,point.z));
   }
  }
  pulse.count=n;pulse.visible=n>0;if(n)pulse.instanceMatrix.needsUpdate=true;
  trails.forEach((l,i)=>l.put(live[i]));join.put(links);
  aimLines.put(aim);rings.put(circle);otherGhost.put(ghosts);
  forecast.put(predict);peers.put(other);otherForces.put(forces);
  renderer.render(scene,camera);
 }
 return {update,frame,dropPoint,pick,project,fit,focus,home,preview};
}
