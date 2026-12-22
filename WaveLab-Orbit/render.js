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
// Cosmetic, body-fixed procedural fields only. No visual texture feeds the force model.
const vs='varying vec3 N;varying vec3 D;varying vec3 localN;varying vec2 U; void main(){vec4 v=modelMatrix*vec4(position,1.);N=mat3(modelMatrix)*normal;localN=normal;D=cameraPosition-v.xyz;U=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const rockyFields=`
varying vec3 localN;
float jitter(vec3 p){
 p=fract(p*vec3(.1031,.1030,.0973));
 p+=dot(p,p.yxz+33.33);
 return fract((p.x+p.y)*p.z);
}
float grain(vec3 p){
 vec3 q=floor(p),a=fract(p);a=a*a*(3.-2.*a);
 vec2 b=vec2(0.,1.);
 return mix(mix(mix(jitter(q),jitter(q+b.yxx),a.x),mix(jitter(q+b.xyx),jitter(q+b.yyx),a.x),a.y),
   mix(mix(jitter(q+b.xxy),jitter(q+b.yxy),a.x),mix(jitter(q+b.xyy),jitter(q+b.yyy),a.x),a.y),a.z);
}
float fractal(vec3 p){
 return grain(p)*.53+grain(p*2.17+5.2)*.26+grain(p*4.41-13.4)*.14+grain(p*9.47+7.8)*.07;
}
float seam(vec3 p,float f,float width){
 float d=abs(grain(p*f)-.52);
 float spread=max(fwidth(d),.0001);
 return (1.-smoothstep(.0,width+spread,d))*width/(width+spread);
}
vec3 gasGiant(vec3 p){
 vec2 q=vec2(dot(p,vec3(-.071,0.,.997)),p.y+.34);
 float d=length(q*vec2(5.6,12.2));
 float nearStorm=step(.0,-p.x)*(1.-smoothstep(.83,2.1,d));
 float eddies=fractal(p*44.+fractal(p*12.)*1.8)-.49;
 float y=p.y+.04*eddies+.013*sin(p.z*12.+p.x*5.)+.024*sin(d*5.)*nearStorm;
 float belt=(sin(y*31.+1.1)+.56*sin(y*52.-.7)+.20*sin(y*96.+.35)+.4*sin(y*11.))*.48;
 float stria=sin(480.*y+eddies*8.)*.037+sin(y*149.)*.063+(grain(p*350.)-.5)*.055;
 vec3 tint=mix(vec3(.96,.875,.736),vec3(.615,.365,.235),smoothstep(-.22,.42,belt+stria));
 tint=mix(tint,vec3(.42,.46,.5),smoothstep(.59,.98,abs(y))*.81);
 tint=mix(tint,vec3(.94,.868,.757),nearStorm*.95);
 vec3 storm=mix(vec3(.99,.585,.39),vec3(.73,.262,.112),smoothstep(-.2,1.,.75-d+.18*sin(37.*d+eddies*12.)));
 return mix(tint,storm,(1.-smoothstep(.85,1.04,d+eddies*.19))*nearStorm)+stria+eddies*.16;
}
vec3 terrestrial(vec3 p,float id){
 float broad=fractal(p*4.),peaks=fractal(p*29.);
 float rough=texture2D(map_moon,U).g;
 float grit=grain(p*515.)-.5;
 if(id<2.5){
  return vec3(.41,.376,.35)*(.35+peaks*.6+rough*.58+grit*.4);
 }
 if(id<3.5){
  float dust=broad+.36*(peaks-.5)+.06*grit;
  vec3 rock=mix(vec3(.31,.166,.126),vec3(.846,.428,.221),smoothstep(.33,.58,dust));
  rock=mix(rock,vec3(.98,.654,.446),smoothstep(.6,.89,dust));
  rock*=.89+rough*.33+grit*.091;
  float polar=smoothstep(.916,.954,abs(p.y)+(peaks-.48)*.094);
  return mix(rock,vec3(.91,.886,.851),polar);
 }
 vec3 warp=p+vec3(.007*peaks+.054*broad,.008*peaks,.033*broad);
 float line1=seam(warp,6.9,.036),line2=seam(warp.yzx+.7,12.,.022);
 float line3=seam(warp.xzy-.3,31.,.018);
 float scars=clamp(1.18*line1+.74*line2+.5*line3,0.,1.);
 vec3 ice=mix(vec3(.516,.327,.242),vec3(.854,.917,.962),smoothstep(.28,.59,.6*broad+.4*peaks));
 return mix(ice,vec3(.372,.143,.054),scars)*(.85+.3*rough+grit*.081);
}
vec3 luminous(vec3 p,float mu){
 float a=fractal(p*19.);
 float gran=fractal(p*175.+a*3.);
 float spot=1.-smoothstep(.1,.236,a+gran*.091);
 vec3 core=mix(vec3(.98,.331,.065),vec3(1.23,.958,.686),smoothstep(.10,.94,.7*gran+.3*a));
 return core*(.54+.56*pow(mu,.49))*(1.-spot*.69);
}
`;
const ps=[
'varying vec3 N;varying vec3 D; varying vec2 U; uniform vec3 lightVec; uniform float kind;uniform float clouds;uniform float gain;',
'uniform sampler2D map_earth,map_water,map_night,map_cloud,map_moon;',
rockyFields,
'void main(){vec3 n=normalize(N),v=normalize(D),l=normalize(lightVec);float mu=max(dot(n,v),0.);float s=dot(n,l);float day=smoothstep(-.16,.32,s);',
'vec3 col; if(kind<.5){vec3 land=texture2D(map_earth,U).rgb;float sea=texture2D(map_water,U).r;vec3 water=vec3(.012,.125,.247)+land*vec3(.43,.64,.83);',
'float spec=pow(max(0.,dot(reflect(-l,n),v)),60.);float cloud=texture2D(map_cloud,U).a;float m1=texture2D(map_cloud,U*6.+.125).a;float m2=texture2D(map_cloud,U*18.).a;float m3=texture2D(map_cloud,U*80.).a;float cc=clouds*clamp((cloud+0.44*m1)*(.72+.8*m2+.42*m3)+.08*m2,0.,1.);float shade=texture2D(map_cloud,U+vec2(.0003,-.0003)).a*clouds;',
'vec3 surface=mix(land*vec3(.92,.97,1.),water,sea)*(.99-shade*.58)+sea*spec*vec3(.91,.89,.82);',
'surface=mix(surface,vec3(1.04,1.03,1.),min(cc*1.38,.98));col=surface*(.055+day*(.32+.73*sqrt(max(s,0.))));',
'col+=texture2D(map_night,U).rgb*vec3(1.42,1.08,.85)*(1.-day)*(1.-.65*cc);',
'col=mix(col,vec3(.22,.56,.95)*(.08+.95*smoothstep(-.22,.33,s)),pow(1.-mu,2.7)*.85);',
'col+=vec3(.40,.67,.88)*pow(1.-mu,13.)*(.13+.9*smoothstep(-.28,.29,s));',
'}else if(kind<1.5){vec3 rock=texture2D(map_moon,U).rgb;col=rock*(.085+1.4*sqrt(max(s,0.)))*vec3(.92,.95,1.);}',
'else if(kind>5.5)col=luminous(normalize(localN),mu);',
'else{vec3 p=normalize(localN);bool gas=abs(kind-4.)<.5;bool dust=abs(kind-3.)<.5;',
'vec3 surface=gas?gasGiant(p):terrestrial(p,kind);',
'col=surface*(.085+day*(.17+.86*sqrt(max(s,0.))));',
'if(gas||dust){vec3 haze=gas?vec3(.67,.79,.89):vec3(1.,.58,.324);',
'col=mix(col,haze*(.075+.87*smoothstep(-.18,.37,s)),pow(1.-mu,5.)*.71);}}',
'gl_FragColor=vec4(col*gain,1.);}'].join('\n');
const planet=new T.Mesh(new T.SphereGeometry(100,192,112),new T.ShaderMaterial({uniforms,vertexShader:vs,fragmentShader:ps}));
const atm=new T.Mesh(new T.SphereGeometry(101.5,192,96),new T.ShaderMaterial({uniforms,vertexShader:vs,transparent:true,side:T.BackSide,depthWrite:false,blending:T.AdditiveBlending,fragmentShader:
`varying vec3 N;varying vec3 D;varying vec3 localN;
uniform vec3 lightVec;uniform float kind;uniform float gain;
void main(){
 vec3 n=normalize(N);float t=abs(dot(n,normalize(D))),s=dot(n,lightVec);
 if(kind>5.5){
  float r=max(0.,sqrt(max(1.-t*t,0.))*1.68-1.);
  vec3 p=normalize(localN);
  float rays=.72+.09*sin(71.*p.y+4.*sin(13.*p.x))+.09*sin(131.*p.x)+.11*cos(40.*p.z-11.*p.x);
  float falloff=(exp(-r*8.)*.52+exp(-r*30.)*.58)*rays*(1.-smoothstep(.42,.667,r));
  gl_FragColor=vec4(mix(vec3(1.,.378,.076),vec3(1.,.791,.32),exp(-r*29.))*gain,falloff);
 }else{
  float amt=pow(smoothstep(0.,kind<.5?.175:.119,t),3.1);
  vec3 tint=mix(vec3(.03,.23,.76),vec3(.54,.82,1.),amt);
  if(kind>2.5)tint=kind<3.5?vec3(.93,.439,.23):vec3(.482,.597,.77);
  gl_FragColor=vec4(tint,amt*(.14+smoothstep(-.23,.24,s)));
 }
}`}));
far.add(planet,atm);
// A non-physical reticle makes the true-size solar disk locatable at 1 au.
const solarLocator=document.createElement('div');
solarLocator.style.cssText='position:absolute;display:none;left:50%;top:50%;width:30px;height:30px;pointer-events:none;transform:translate(-50%,-50%);border:1px solid #ffd57196;border-radius:50%;box-shadow:0 0 23px #ffb3524a,inset 0 0 11px #ff9c3926';
solarLocator.innerHTML='<span style="position:absolute;left:50%;top:32px;transform:translateX(-50%);white-space:nowrap;color:#ffd58f;text-shadow:0 0 4px black;font-size:11px">太陽位置</span>';
stage.append(solarLocator);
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
 let sun=V(...(row.sunDir||env.sun)).applyQuaternion(frame),tilt=Q().setFromAxisAngle(Z,-c.incl*Math.PI/180);
 uniforms.lightVec.value.copy(sun);uniforms.kind.value=['earth','moon','bennu','mars','jupiter','europa','sun'].indexOf(c.planet);uniforms.clouds.value=+view.clouds;uniforms.gain.value=view.exposure;
 planet.quaternion.copy(frame).multiply(tilt).multiply(Q().setFromAxisAngle(Y,1.85+TAU*row.t/env.planet.period));
 stars.quaternion.copy(frame);stars.visible=view.stars;
 let waves=!mode&&typeof waveCamera==='function'&&waveCamera();
 let axis=dir(az,el);cam.up.copy(Z);cam.position.copy(axis).multiplyScalar((waves?162:135)/Math.min(1,W/H*1.12)/zoom);cam.lookAt(0,0,0);
 globe.quaternion.copy(cam.quaternion);globe.position.set(0,0,0);
 planet.visible=mode<=1;atm.visible=['earth','sun','mars','jupiter'].includes(c.planet)&&planet.visible;
 atm.scale.setScalar((c.planet==='earth'?101.5:c.planet==='sun'?168:100.7)/101.5);
 atm.quaternion.copy(planet.quaternion);
 if(mode===1){
  let k=100/env.planet.R,extent=orbitExtent*k;
  globe.position.copy(axis).multiplyScalar(extent*3.75/Math.min(1,W/H)/zoom);
  planet.position.set(0,0,0);
 }else{
  planet.position.copy(V(...row.x).applyQuaternion(frame).multiplyScalar(-100/env.planet.R))
 }
 let range=globe.position.distanceTo(planet.position);
 let backdrop=Math.max(24000,range*2.5);
 stars.scale.setScalar(backdrop/24000);stars.position.copy(globe.position);
 globe.far=backdrop*1.2;
 globe.near=Math.max(.00001,(range-100)*.45);
 globe.updateProjectionMatrix();
 solarLocator.style.display=mode===1&&c.planet==='sun'&&100*H/(2*range*Math.tan(globe.fov*Math.PI/360))<10?'block':'none';
 atm.position.copy(planet.position);renderer.clear();renderer.render(far,globe);
 if(!mode){
  let bq=Q().fromArray(row.q);craft.quaternion.copy(frame).multiply(bq);
  craft.position.copy(V(-c.comX,-c.comY,-c.comZ).multiplyScalar(craft.scale.x).applyQuaternion(craft.quaternion));
  let sep=c.gap/2+(view.exploded?c.side*.18:0);layer[0].position.z=-sep;layer[1].position.z=sep;trim.visible=!view.exploded;
  solarLight.position.copy(sun);solarLight.intensity=row.shade?.22:2.75;
  forceArrow.visible=view.forces&&norm(row.F)>1e-19;tArrow.visible=view.torques&&norm(row.tau)>1e-20;
  if(forceArrow.visible)forceArrow.setDirection(V(...row.F).normalize().applyQuaternion(frame));
  if(tArrow.visible)tArrow.setDirection(V(...row.tau).normalize().applyQuaternion(craft.quaternion));
  if(typeof drawRadiation==='function')drawRadiation(row,frame);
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

