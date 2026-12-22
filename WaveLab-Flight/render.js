const P=FlightPhysics,$=x=>document.getElementById(x),V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Q=()=>new T.Quaternion(),Y=V(0,1,0),Z=V(0,0,1),TAU=2*Math.PI;
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),fmt=(x,n=1)=>Math.abs(x)>999999?x.toExponential(2):x.toFixed(n),norm=P.len;
const mint='#73f5d6',amber='#ffc375',coral='#ff8668',blue='#93baf5';
let c={...P.defaults},h=P.make('default'),locks=h.map(()=>false),history=[],title='初期 2 層',sim,env,rows,last,A=null,time=0,playing=true,index=0,dirty=true,mode=0,previousMap=1,wasPlaying=false,worker=null;
let view={forces:false,torques:false,exploded:false,clouds:true,stars:true,exposure:1};
const stage=$('sky'),renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance',alpha:false});
renderer.setClearColor(0x030916);renderer.autoClear=false;
const overlay=document.createElement('canvas');overlay.style.pointerEvents='none';stage.append(renderer.domElement,overlay);
const far=new T.Scene(),near=new T.Scene(),cam=new T.PerspectiveCamera(41,1,.1,4000),globe=new T.PerspectiveCamera(41,1,.003,50000);
let W,H,dpr;
function resize(){
 W=innerWidth;H=innerHeight;dpr=Math.min(devicePixelRatio,2);renderer.setPixelRatio(dpr);renderer.setSize(W,H,false);
 for(let a of [cam,globe]){a.aspect=W/H;a.updateProjectionMatrix()}
 overlay.width=Math.round(W*dpr);overlay.height=Math.round(H*dpr);dirty=true
}
addEventListener('resize',resize);resize();
const texLoader=new T.TextureLoader(),uniforms={lightVec:{value:V()},kind:{value:0},clouds:{value:1},gain:{value:1}};
for(let tex in MEDIA){let t=texLoader.load(MEDIA[tex],()=>dirty=true);t.anisotropy=4;t.wrapS=T.RepeatWrapping;if(tex==='cloud')t.wrapT=T.RepeatWrapping;uniforms['map_'+tex]={value:t}}
const vs='varying vec3 N;varying vec3 D;varying vec2 U; void main(){vec4 v=modelMatrix*vec4(position,1.);N=mat3(modelMatrix)*normal;D=cameraPosition-v.xyz;U=uv;gl_Position=projectionMatrix*viewMatrix*v;}';
const ps=[
'varying vec3 N;varying vec3 D; varying vec2 U; uniform vec3 lightVec; uniform float kind;uniform float clouds;uniform float gain;',
'uniform sampler2D map_earth,map_water,map_night,map_cloud,map_moon;',
'void main(){vec3 n=normalize(N),v=normalize(D),l=normalize(lightVec);float mu=max(dot(n,v),0.);float s=dot(n,l);float day=smoothstep(-.16,.32,s);',
'vec3 col; if(kind<.5){vec3 land=texture2D(map_earth,U).rgb;float sea=texture2D(map_water,U).r;vec3 water=vec3(.012,.125,.247)+land*vec3(.43,.64,.83);',
'float spec=pow(max(0.,dot(reflect(-l,n),v)),60.);float cloud=texture2D(map_cloud,U).a;float m1=texture2D(map_cloud,U*6.+.125).a;float m2=texture2D(map_cloud,U*18.).a;float m3=texture2D(map_cloud,U*80.).a;float cc=clouds*clamp((cloud+0.44*m1)*(.72+.8*m2+.42*m3)+.08*m2,0.,1.);float shade=texture2D(map_cloud,U+vec2(.0003,-.0003)).a*clouds;',
'vec3 surface=mix(land*vec3(.92,.97,1.),water,sea)*(.99-shade*.58)+sea*spec*vec3(.91,.89,.82);',
'surface=mix(surface,vec3(1.04,1.03,1.),min(cc*1.38,.98));col=surface*(.055+day*(.32+.73*sqrt(max(s,0.))));',
'col+=texture2D(map_night,U).rgb*vec3(1.42,1.08,.85)*(1.-day)*(1.-.65*cc);',
'col=mix(col,vec3(.22,.56,.95)*(.08+.95*smoothstep(-.22,.33,s)),pow(1.-mu,2.7)*.85);',
'col+=vec3(.40,.67,.88)*pow(1.-mu,13.)*(.13+.9*smoothstep(-.28,.29,s));',
'}else{vec3 rock=texture2D(map_moon,U*(kind>1.5?vec2(3.,2.):vec2(1.))).rgb;col=rock*(.085+1.4*sqrt(max(s,0.)))*(kind>1.5?vec3(.44,.41,.38):vec3(.92,.95,1.));}',
'gl_FragColor=vec4(col*gain,1.);}'].join('\n');
const planet=new T.Mesh(new T.SphereGeometry(100,192,112),new T.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:ps}));
const atm=new T.Mesh(new T.SphereGeometry(101.5,192,96),new T.ShaderMaterial({uniforms,vertexShader:vs,transparent:true,side:T.BackSide,depthWrite:false,blending:T.AdditiveBlending,fragmentShader:
'varying vec3 N;varying vec3 D;uniform vec3 lightVec;void main(){vec3 n=normalize(N);float t=abs(dot(n,normalize(D)));float amt=pow(smoothstep(0.,.175,t),3.1);float s=dot(n,lightVec);gl_FragColor=vec4(mix(vec3(.03,.23,.76),vec3(.54,.82,1.),amt),amt*(.14+smoothstep(-.23,.24,s)));}'}));
far.add(planet,atm);
let zseed=795;const rand=()=>((zseed=Math.imul(zseed,1664525)+1013904223>>>0)/4294967296);
const stars=new T.Group();far.add(stars);
for(let j=0;j<3;j++){
 let points=[],colors=[];
 for(let i=0;i<[17500,3500,450][j];i++){
  let a=TAU*rand(),s=2*rand()-1,k=Math.sqrt(1-s*s);points.push(V(k*Math.sin(a),s,k*Math.cos(a)).multiplyScalar(24000));
  let q=(.3+.7*rand())*[.35,.78,1.2][j];colors.push(q*(.66+.55*rand()),q,q*(.7+.67*rand()))
 }
 let geom=new T.BufferGeometry().setFromPoints(points);geom.setAttribute('color',new T.Float32BufferAttribute(colors,3));
 stars.add(new T.Points(geom,new T.PointsMaterial({size:[.85,1.3,2.1][j],sizeAttenuation:false,vertexColors:true,transparent:true,opacity:[.54,.8,.92][j],depthWrite:false})))
}
const craft=new T.Group(),layer=[new T.Group(),new T.Group()];craft.add(...layer);near.add(craft);
const solarLight=new T.DirectionalLight(0xffefcb,2.5),rimLight=new T.DirectionalLight(0xaedcff,2.65);
near.add(solarLight,rimLight,new T.HemisphereLight(0xeaf6ff,0x7cabf1,1.38));
rimLight.position.set(-40,-25,30);
const geom=new T.BoxGeometry(1,1,1),tmp=new T.Object3D(),materials={};
function bar(parent,p,size,col,glow=false){
 let mat=materials[col]??=glow?new T.MeshBasicMaterial({color:col}):new T.MeshStandardMaterial({color:col,metalness:.44,roughness:.47});
 let a=new T.Mesh(geom,mat);a.position.fromArray(p);a.scale.fromArray(size);parent.add(a);return a
}
const cellIndex=(x,y,k)=>k*256+((y>>2)*4+(x>>2))*16+(y%4)*4+x%4;
const plates=layer.map((g,i)=>{
 let tile=new T.InstancedMesh(geom,new T.MeshStandardMaterial({color:0xffffff,roughness:.34,metalness:.27}),256);
 g.add(tile);return tile
});
let trim=new T.Group(),sides=[new T.Group(),new T.Group()];craft.add(trim);layer.forEach((g,k)=>g.add(sides[k]));
function shape(){
 let l=c.side,m=l/16,d=c.depth,gap=c.gap;
 trim.clear();
 for(let k=0;k<2;k++){
  let sign=2*k-1,edge=sides[k];edge.clear();
  let out=plates[k];
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
   let j=cellIndex(x,y,k),height=.03+h[j]*d;
   tmp.position.set((x-7.5)*m,(y-7.5)*m,height/2);tmp.scale.set(m*.94,m*.94,height);tmp.updateMatrix();
   out.setMatrixAt(y*16+x,tmp.matrix);
   let color=new T.Color(k?0x80623a:0x226978).lerp(new T.Color(k?0xffdc8e:0x9af6ed),h[j]);
   out.setColorAt(y*16+x,locks[j]?new T.Color(0xff8753):color)
  }
  out.instanceMatrix.needsUpdate=true;out.instanceColor.needsUpdate=true;out.computeBoundingSphere();
  bar(edge,[0,0,-.2],[l,l,.4],0x293949);
  for(let i=-2;i<=2;i++)for(let axis=0;axis<2;axis++){
   let p=[i*l/4,0,sign*.12],sz=[.17,l,.28];if(axis){p=[0,p[0],p[2]];sz=[l,.17,.28]}
   bar(edge,p,sz,0xdce9ee)
  }
  for(let j=0;j<4;j++){
   let rail=new T.Group();rail.rotation.z=j*Math.PI/2;edge.add(rail);
   bar(rail,[0,-l/2-.24,-sign*.1],[l+.92,.58,.99],0xa7b6c3);
   bar(rail,[0,-l/2-.55,0],[l,.08,.6],0x25303b);
   for(let i=-1;i<=1;i++)bar(rail,[i*l*.29,-l/2-.61,0],[l*.087,.08,.32],k?0xffcc76:0x7afff0,true);
   for(let i of [-1,1])bar(rail,[i*l*.461,-l/2-.54,0],[l*.048,.48,1.28],0xeab95f)
  }
 }
 for(let x of [-1,1])for(let y of [-1,1]){
  let a=l*.475;bar(trim,[a*x,a*y,0],[1.35,1.35,gap],0xb9d8e4);
  for(let i of [-1,1])bar(trim,[a*x,a*y,i*gap*.28],[1.7,1.7,gap*.15],0xffc062)
 }
 craft.scale.setScalar(51.2/l)
}
const forceArrow=new T.ArrowHelper(Z,V(),30,0xff7651,6,3),tArrow=new T.ArrowHelper(Y,V(),30,0xb69cff,6,3);
near.add(forceArrow,tArrow);
const homes=[[-.66,.428,.94],[.21,.44,.87],[.68,.58,1],[0,0,1]],poses=homes.map(p=>p.slice());
function dir(az,el){return V(Math.sin(az)*Math.cos(el),-Math.cos(az)*Math.cos(el),Math.sin(el))}
function scene(row){
 let [az,el,zoom]=poses[mode],a=env.n*row.t,orbitQ=Q().setFromAxisAngle(Y,-a),frame=mode?Q():orbitQ;
 let sun=V(...env.sun).applyQuaternion(frame),tilt=Q().setFromAxisAngle(Z,-c.incl*Math.PI/180);
 uniforms.lightVec.value.copy(sun);uniforms.kind.value=['earth','moon','bennu'].indexOf(c.planet);uniforms.clouds.value=+view.clouds;uniforms.gain.value=view.exposure;
 planet.quaternion.copy(frame).multiply(tilt).multiply(Q().setFromAxisAngle(Y,1.85+TAU*row.t/env.planet.period));
 stars.quaternion.copy(frame);stars.visible=view.stars;
 let axis=dir(az,el);cam.up.copy(Z);cam.position.copy(axis).multiplyScalar(135/Math.min(1,W/H*1.12)/zoom);cam.lookAt(0,0,0);
 globe.quaternion.copy(cam.quaternion);globe.position.set(0,0,0);
 planet.visible=mode<=1;atm.visible=c.planet==='earth'&&planet.visible;
 if(mode===1){
  let k=100/env.planet.R,extent=orbitExtent*k;
  globe.position.copy(axis).multiplyScalar(extent*3.75/Math.min(1,W/H)/zoom);globe.far=Math.max(globe.position.length()*3,50000);globe.near=Math.max(.01,globe.position.length()*.001);
  globe.updateProjectionMatrix();planet.position.set(0,0,0);stars.position.copy(globe.position);
 }else{
  globe.far=50000;globe.near=.003;globe.updateProjectionMatrix();stars.position.set(0,0,0);
  planet.position.copy(V(...row.x).applyQuaternion(frame).multiplyScalar(-100/env.planet.R))
 }
 atm.position.copy(planet.position);renderer.clear();renderer.render(far,globe);
 if(!mode){
  let bq=Q().fromArray(row.q);craft.quaternion.copy(frame).multiply(bq);
  craft.position.copy(V(-c.comX,-c.comY,-c.comZ).multiplyScalar(craft.scale.x).applyQuaternion(craft.quaternion));
  let sep=c.gap/2+(view.exploded?c.side*.18:0);layer[0].position.z=-sep;layer[1].position.z=sep;trim.visible=!view.exploded;
  solarLight.position.copy(sun);solarLight.intensity=row.shade?.22:2.75;
  forceArrow.visible=view.forces&&norm(row.F)>1e-19;tArrow.visible=view.torques&&norm(row.tau)>1e-20;
  if(forceArrow.visible)forceArrow.setDirection(V(...row.F).normalize().applyQuaternion(frame));
  if(tArrow.visible)tArrow.setDirection(V(...row.tau).normalize().applyQuaternion(craft.quaternion));
  renderer.clearDepth();renderer.render(near,cam)
 }
}
let pts=new Map();
function pointerGap(){let [a,b]=pts.values();return Math.hypot(a[0]-b[0],a[1]-b[1])}
stage.onpointerdown=e=>{if(mode===3)return;stage.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY])};
stage.onpointermove=e=>{
 if(!pts.has(e.pointerId))return;
 let p=poses[mode],prev=pts.get(e.pointerId),n=pts.size>1?pointerGap():0;pts.set(e.pointerId,[e.clientX,e.clientY]);
 if(pts.size===1){p[0]-=(e.clientX-prev[0])*.008;p[1]=clamp(p[1]+(e.clientY-prev[1])*.008,-1.559,1.559)}
 else if(n>0)p[2]=clamp(p[2]*pointerGap()/n,.25,mode===1?2.8:5);
 dirty=true
};
stage.onlostpointercapture=stage.onpointerup=stage.onpointercancel=e=>pts.delete(e.pointerId);
stage.onwheel=e=>{e.preventDefault();let p=poses[mode];p[2]=clamp(p[2]*Math.exp(-e.deltaY*.0014),.25,mode===1?2.8:5);dirty=true};

