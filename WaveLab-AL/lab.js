(()=>{
'use strict';
const $=s=>document.getElementById(s),V=(...a)=>new T.Vector3(...a),TAU=2*Math.PI,K=1e9/299792458;
const f=(v,n=3)=>Number(v).toFixed(n),signed=(v,n=3)=>(v>=.5*10**(-n)?'+':'')+f(Math.abs(v)<.5*10**(-n)?0:v,n),clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const mint=0x66f1d6,gold=0xffd27b,red=0xff725a,ice=0x69c7ff,purple=0xc499ff;
const modes=[
 ['01  外部照射','PROPULSION','横方向の推力','60 GHz   /   外部ガウスビーム　・　3D FDTD'],
 ['02  受動操舵','SELF STEERING','動く光点への応答','横 2 軸を解放　・　検証経路 01 / 128'],
 ['03  姿勢制御','ATTITUDE CONTROL','姿勢と並進の連成','6 自由度　・　600 秒で角速度に外乱'],
 ['04  熱応答','THERMAL RESPONSE','記憶による出射の切替','仮想干渉器　・　熱容量 12 J/K'],
 ['05  太陽帆','ORBITAL SIMULATION','太陽光による軌道変化','1 au　・　50 mm 角　・　10 g'],
 ['06  エネルギー','ARTIFICIAL LIFE','蓄積と生存','維持費 0.12 W　・　初期 60 J / 容量 120 J'],
 ['07  世代交代','EVOLUTION','生存時間だけで選抜','14 世代　・　未学習経路 01 / 40'],
 ['08  群体','COLLECTIVE','照射の競合と集合','横 1 軸　・　各個体は異なる奥行き'],
 ['09  地上試験','ACOUSTICS','超音波の偏向予測','40 kHz　・　空気中　・　音圧の相対振幅']
];
const sets=[
 {flat:'平板',ramp:'単純格子',trained:'学習 2 層',mirror:'反転',early:'初期 2 層'},
 {120:'2 分',600:'10 分',1500:'25 分',2400:'40 分',angle:'入射角',x:'横ずれ X',y:'横ずれ Y'},
 {0:'標準',1:'復元勾配優先',2:'腕を反転',3:'偏心'},
 {fixed:'固定',instant:'即時応答',memory:'熱遅延'},
 {off:'放射圧なし',mirror:'正対鏡',pro:'理想帆 ＋',retro:'理想帆 −',fixed:'固定回折',optical:'光学 2 層',thermal:'熱応答',ideal_hot:'理想温度制御',history:'恒星基準あり',blind:'方位不明'},
 {mirror:'正対鏡',optical:'光学 2 層',thermal:'熱応答',history:'恒星基準あり'},
 {champion:'選抜個体',initial:'初代最良',failed:'初代失敗',no_grating:'操舵なし',reversed:'向き反転',no_thermal:'熱応答なし'},
 {solo:'単体',independent:'独立光源',shadow:'遮蔽',scatter:'散乱',bonded:'ばね結合',repel:'逆格子'},
 {none:'試験片なし',plate:'平板',slots:'スリット'}
];
modes.push(['10  天体周辺','LOCAL ORBIT','天体の影と重力','質点重力　・　食と模擬フレア　・　人工送信'],['11  照射環境','SOURCES','照射条件による変化','固定した受動体　・　外部照射の局所モデル']);
sets.push({Earth:'地球',Moon:'月',Bennu:'ベンヌ'},{fixed:'固定',spot:'光点移動',source:'発生源移動',blink:'点滅',pair:'2 方向',opposed:'対向',shadow:'半面遮蔽',reflected_path:'反射経路'});
sets[1].sectors='四方向 FDTD';
const defaults=['trained','1500','1','memory','optical','thermal','champion','bonded','slots','Earth','spot'];
let m=0,key=defaults[0],years=1,phi=0,amp=1,mass=10,target=[1,0,0],custom=null,release=false;
let progress=0,playing=true,spin=false,section=false,follow=true,phaseSpeed=1,phase=0,az=.50,el=.39,zoom=1,baseTime=12;
let rec=[],columns='',objects={},last=0,oldGraph='',curve=null;
const stage=$('alCanvas'),renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
stage.appendChild(renderer.domElement);renderer.setPixelRatio(Math.min(2,devicePixelRatio));
const scene=new T.Scene(),cam=new T.PerspectiveCamera(39,1,.1,2600);cam.up.set(0,0,1);
const hemi=new T.HemisphereLight(0xe2f6ff,0x355077,1.72);scene.add(hemi);
for(let [x,y,z,c,i] of [[-25,-50,65,0xfff6df,2.4],[28,12,43,0x7dbbff,2.2],[24,-15,-35,0x8cbadd,1.5]]){
 let l=new T.DirectionalLight(c,i);l.position.set(x,y,z);scene.add(l)
}
const world=new T.Group();scene.add(world);
function resize(){let w=stage.clientWidth,h=stage.clientHeight;if(w*h){renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix()}}
new ResizeObserver(resize).observe(stage);resize();
function item(g,mat,parent=world){let o=new T.Mesh(g,mat);parent.add(o);return o}
function line(points,color,opacity=.7,parent=world,closed=false){
 let g=new T.BufferGeometry().setFromPoints(points),o=new (closed?T.LineLoop:T.Line)(g,new T.LineBasicMaterial({color,transparent:true,opacity}));parent.add(o);return o
}
function circle(r,z,c,op=.5,parent=world){
 return line(Array.from({length:129},(_,i)=>V(r*Math.cos(i*TAU/128),r*Math.sin(i*TAU/128),z)),c,op,parent)
}
function box(x,y,z,a,b,d,col,parent,opacity=1){
 let o=item(new T.BoxGeometry(a,b,d),new T.MeshStandardMaterial({color:col,roughness:.36,metalness:.34,transparent:opacity<1,opacity}),parent);o.position.set(x,y,z);return o
}
function dot(x,y,z,r,c,parent=world){const o=item(new T.SphereGeometry(r,24,18),new T.MeshBasicMaterial({color:c}),parent);o.position.set(x,y,z);return o}
function vector(c,parent=world){
 let a=new T.Group();a.visible=false;parent.add(a);
 let mat=new T.MeshBasicMaterial({color:c}),shaft=item(new T.CylinderGeometry(.34,.34,1,10),mat,a),head=item(new T.ConeGeometry(1.15,3.3,16),mat,a);
 a.set=(p,v,l)=>{a.position.copy(p);a.visible=v.length()>1e-6&&l>.1;if(!a.visible)return;
 a.quaternion.setFromUnitVectors(V(0,1,0),v.clone().normalize());let h=Math.min(3.3,l*.45);shaft.scale.y=l-h;shaft.position.y=(l-h)/2;head.scale.y=h/3.3;head.position.y=l-h/2};return a
}
function clear(){
 let seen=new Set();world.traverse(o=>{if(o.geometry&&!seen.has(o.geometry)){o.geometry.dispose();seen.add(o.geometry)}
 if(o.material&&!seen.has(o.material)){o.material.map?.dispose();o.material.dispose();seen.add(o.material)}});
 world.clear();objects={};curve=null
}
function grid(z){
 for(let j=-8;j<=8;j++)for(let i=0;i<2;i++)line([-80,80].map(t=>V(i?t:j*10,i?j*10:t,z)),0x538ca3,j?.13:.24)
}
function planeField(data,parent){
 const raw=atob(data.slice),pixels=new Uint8Array(data.w*data.h*4);
 for(let k=0;k<raw.length/2;k++){pixels[4*k]=raw.charCodeAt(2*k);pixels[4*k+1]=raw.charCodeAt(2*k+1);pixels[4*k+3]=255}
 const map=new T.DataTexture(pixels,data.w,data.h);map.magFilter=map.minFilter=T.LinearFilter;map.needsUpdate=true;
 const mat=new T.ShaderMaterial({transparent:true,side:T.DoubleSide,depthWrite:false,uniforms:{map:{value:map},phase:{value:0}},vertexShader:'varying vec2 t;void main(){t=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:'uniform sampler2D map;uniform float phase;varying vec2 t;void main(){vec2 e=texture2D(map,t).rg*2.-1.;float u=dot(e,vec2(cos(phase),-sin(phase)));vec3 c=mix(vec3(.14,.52,1.),vec3(1.,.37,.19),smoothstep(-.07,.07,u));gl_FragColor=vec4(c,min(.94,abs(u)*1.6));}'});
 mat.map=map;let o=item(new T.PlaneGeometry(56,27.2),mat,parent);o.rotation.x=Math.PI/2;o.position.z=6.4;o.renderOrder=4;objects.field=o
}
function plate(parent,b){
 let Y=section?25.6:51.2,cy=section?12.8:0;
 if(b==='custom'){
  let inst=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({roughness:.36,metalness:.32}),4096),o=new T.Object3D();
  for(let i=0;i<4096;i++){
   let h=.8+3.2*custom.mask[i];o.position.set((i%64-31.5)*.8,((i>>6)-31.5)*.8,h/2);o.scale.set(.78,.78,section&&i<2048?.01:h);o.updateMatrix();inst.setMatrixAt(i,o.matrix);inst.setColorAt(i,new T.Color(custom.locks[i]?gold:0x5fb8bf))
  }parent.add(inst);return
 }
 let d=b==='early'?REC.plates:REC.finalist;
 const rows=d.profiles[b==='early'?'trained':b];
 for(let j=0;j<rows.length;j++){
  const p=rows[j];let z=j*d.gap;
  for(let i=0;i<p.length;i++){
   const h=p[i],color=new T.Color().setHSL(j?.102:.525,j?.58:.48,.32+.067*h);
   box((i-31.5)*.8,cy,z+h/2,.79,Y,h,color,parent)
  }
  const a=25.6;line([V(-a,cy-Y/2,z),V(a,cy-Y/2,z),V(a,a,z),V(-a,a,z)],j?gold:mint,.9,parent,true)
 }
 if(rows.length>1)for(let y of section?[25.2]:[-25.2,25.2])box(0,y,d.gap/2,51.22,.815,d.gap,0x84b9cc,parent,.54)
}
function emitter(){
 let o=new T.Group();world.add(o);
 for(let r of [4,8,12,16])circle(r,0,ice,.53,o);
 const base=item(new T.CylinderGeometry(16.5,17,1.3,64),new T.MeshStandardMaterial({color:0x20394f,roughness:.32,metalness:.6}),o);base.rotation.x=Math.PI/2;base.position.z=-.8;
 objects.source=o;return o
}
function wavefronts(parent){
 let set=[];for(let i=0;i<13;i++)set.push(circle(10,0,ice,.4,parent));return set
}
function rebuild(){
 clear();let O=objects;
 O.body=new T.Group();world.add(O.body);O.force=vector(red);O.torque=vector(purple);O.inc=vector(ice);O.out=vector(gold);
 if(m===9){
  let r={Earth:6371000,Moon:1737000,Bennu:245}[key],scale=26/(r+rec[0][3]);O.scale=scale;
  let sphere=item(new T.SphereGeometry(r*scale,48,28),new T.MeshStandardMaterial({color:key==='Earth'?0x336b96:0x807469,roughness:.8}));
  const pts=rec.map(v=>V(v[1]*scale,v[2]*scale,0));O.past=line(pts,mint,1);O.future=line(pts,gold,.4);
  O.planet=dot(0,0,0,.98,mint);
  for(let i of [-1,1])line([V(0,i*r*scale,0),V(48,i*r*scale,0)],ice,.5);
  return
 }
 if(m===4&&!section){
  dot(0,0,0,2.6,gold);for(let i=0;i<8;i++)circle(3+.4*i,0,gold,.18-.018*i);
  circle(26,0,0xb5cfeb,.68);for(let r of [13,39,52])circle(r,0,0x7898ac,.21);
  O.planet=dot(0,0,0,1.1,mint);O.ring=circle(1,0,mint,.48);
  const points=rec.map(v=>orbitPoint(v));if(years===1){O.past=line(points,mint,1);O.future=line(points,gold,.42)}
  return
 }
 grid(-27);
 if(m===7){
  O.cells=rec[0][1].map((_,i)=>{let a=new T.Group();world.add(a);box(0,0,0,12,5,1,0x55949f,a);for(let k=-2;k<=2;k++)box(k*2.4,0,.8,1.8,5,.65,0xdaa568,a);a.lamp=dot(0,0,2,1,mint,a);return a});
  O.links=Array.from({length:6},()=>line([V(),V()],gold));return
 }
 if(m===8){
  if(key==='plate')box(0,0,0,51,39,1.3,0x699ba9,O.body);
  if(key==='slots'){
   for(let i=0;i<5;i++)box((i-2)*11.2,0,0,5.6,39,1.3,0x699ba9,O.body);
   for(let i of [-18,18])box(0,i,0,50.4,3,1.3,0x699ba9,O.body)
  }
  for(let i of [-7,7])dot(i,0,-17,2,ice);O.sensor=dot(0,0,0,1.4,gold);return
 }
 if(m===1&&key==='sectors'){
  REC.finalist.profiles.trained.forEach((a,j)=>{
   let ins=new T.InstancedMesh(new T.BoxGeometry(1,1,1),new T.MeshStandardMaterial({metalness:.4,roughness:.36}),4096),ob=new T.Object3D();
   for(let l=0;l<4096;l++){
    let x=l%64-31.5,y=(l>>6)-31.5,h=a[Math.floor(Math.max(Math.abs(x),Math.abs(y)))];
    if(!j&&Math.abs(y)>31)h=REC.finalist.gap;
    ob.position.set(.8*x,.8*y,j*REC.finalist.gap+h*.5);ob.scale.set(.797,.797,h);ob.updateMatrix();ins.setMatrixAt(l,ob.matrix);ins.setColorAt(l,new T.Color().setHSL(j?.105:.52,.48,.28+.11*h))
   }
   O.body.add(ins)
  })
 }
 else if(!m){plate(O.body,key);if(key!=='custom'&&!release)planeField(REC.em[key],O.body)}
 else{
  const col=m===3?0x985234:0x39777f;
  box(0,0,-.6,40,30,1.2,col,O.body);
  for(let i=-8;i<=8;i++)for(let j of [-1,1]){
   let h=1+.8*Math.cos(i*1.6);let o=box(i*2.3,j*7.5,h/2,1.86,14.6,h,j===1?0x7cbbbe:0xbca371,O.body);o.rotation.y=.3*Math.sign(i);
  }
  if(m===2){O.cp=dot(0,0,0,1.1,gold,O.body);O.com=dot(0,0,0,1.15,mint,O.body);O.local=Array.from({length:4},()=>vector(ice,O.body))}
 }
 if(m===10){
  O.second=vector(ice);if(key==='shadow')box(13,0,-9,26,45,.7,0x788c99,world,.68)
 }
 emitter();O.waves=wavefronts(world);O.flow=wavefronts(world);O.flow.forEach(o=>o.material.color.setHex(gold));
 O.target=circle(2,.2,mint,.85);O.target.visible=false;
 if(m===1&&REC.tracking[key]||m===2||m===6||!m&&release){
  let pts=rec.map(v=>m===2?V(v[1],v[2],v[3]):m===6?V(v[1],0,0):V(v[1],v[2],v[3]*(m===0?1:0)));
  O.past=line(pts,mint,.95);O.future=line(pts,gold,.32)
 }
}
function orbitPoint(v){
 let r=26*(years===1?1+(v[3]-1)*100:v[3]);return V(r*v[1]/v[3],r*v[2]/v[3],0)
}
function result(){
 if(key==='custom')return {Fx:custom.f[0],Fy:custom.f[1],Fz:custom.f[2],abs_W:1-custom.total,Ty:null,comZ:1,comX:0};
 return REC.em[key]
}
function e1(){
 let r=result(),yaw=key==='custom'?0:Math.atan2(target[1],target[0]),co=Math.cos(yaw),si=Math.sin(yaw),a=[0,0,0],v=[0,0,0],b=0,w=0;rec=[];
 columns='s,x_mm,y_mm,z_mm,Fx_nN,Fy_nN,Fz_nN,pitch_rad,yaw_rad,relative_illumination';
 for(let t=0;t<=(release?600:0);t++){
  let coB=Math.cos(b),siB=Math.sin(b),d=amp*Math.max(0,coB)*Math.exp(-.005*(a[0]**2+a[1]**2))/(1+(a[2]/140)**2);
  // Local extrapolation around normal incidence: rotate the outgoing momentum, then subtract it from the lab input.
  let x=(coB*r.Fx+siB*(r.Fz-K))*d,y=r.Fy*d,z=(K+coB*(r.Fz-K)-siB*r.Fx)*d;
  let F=[co*x-si*y,si*x+co*y,z];rec.push([t,...a,...F,b,yaw,d]);
  for(let j=0;j<3;j++){v[j]+=F[j]*.001/mass;a[j]+=v[j]}
  w+=(r.Ty||0)*d*.001/(mass*220);b+=w
 }
}
function setData(){
 if(!m)e1();
 if(m===1){
  rec=REC.tracking[key]|| (key==='angle'?REC.angle:REC.offset.slice(key==='x'?0:29,key==='x'?29:58));
  columns=REC.tracking[key]?'s,x_mm,y_mm,spotX_mm,spotY_mm,Fx_nN,Fy_nN':'angle_deg_or_offset_mm,P_W,Fx_nN,Fy_nN,Fz_nN,Ty_nNmm'
 }
 if(m===1&&key==='sectors'){rec=REC.sectors;columns='dx_mm,dy_mm,Fx,Fy,Fz,Tx,Ty,Tz,abs_W,box_nN'}
 if(m===9){rec=REC.local[key];columns='s,x_m,y_m,alt_m,sun_W,beacon_W'}
 if(m===10){rec=REC.source[key];columns='s,Fx,Fy,Fz,Tx,Ty,Tz'}
 if(m===2){rec=REC.attitude[key];columns='s,x,y,z,vx,vy,vz,qx,qy,qz,qw,wx,wy,wz,roll,pitch,yaw,Fx,Fy,Fz,Tx,Ty,Tz,intercept_W,cpx,cpy,cpz'}
 if(m===3){rec=REC.thermal[key];columns='s,T_K,Fx_nN,Fz_nN,charge_J,Pin_W,A,minus,plus,phase_rad'}
 if(m===4){rec=REC.orbit[key+years];columns='yr,xAU,yAU,rAU,da_km,e,i_deg,h,Ekg,K,W,J,Ct,abs_W'}
 if(m===5){rec=REC.energy[key];columns='s,Pin,A,R,T,S,work_W,charge_J,T_K,converted_W,rad_W,net_J'}
 if(m===6){rec=REC.evolution[key];columns='s,x,beam,E,T,P,Fx,generated,demand,net'}
 if(m===7){rec=REC.swarm[key];columns='s,x_mm,absorbed_W,links'}
 if(m===8){rec=REC.acoustic.filter(v=>v.part===key&&+v.phase_deg===phi).map(v=>[+v.theta_deg,+v.amp]);columns='deg,relative_amplitude'}
 baseTime=m===0&&!release?8:16
}
function pick(node,items,val,callback,drop=false){
 if(drop){
  let a=document.createElement('select');for(let [k,label] of Object.entries(items))a.add(new Option(label,k));a.value=val;a.onchange=()=>callback(a.value);node.append(a)
 }else for(let [k,label] of Object.entries(items)){
  let b=document.createElement('button');b.textContent=label;b.dataset.value=k;b.classList.toggle('active',k===String(val));b.onclick=()=>callback(k);node.append(b)
 }
}
function setMode(i,k,reset=true){
 m=i;key=k||defaults[m];if(reset){progress=0;zoom=1;az=.5;el=m===4||m===9?1.14:.39;section=false;follow=true} $('alMode').value=m;
 let [a,b,c,d]=modes[m];$('alKind').textContent='LUNA   /   '+a.slice(0,2)+'     '+b;$('alTitle').textContent=c;
 $('alSub').textContent=!m?(release?'近軸の解放近似　・　初期姿勢は正対':key==='custom'?'単層のスカラー近似　・　固定領域を保持':d):m===1&&key==='sectors'?'60 GHz　・　0.2 mm 格子　・　5 条件の固定測定':m===1&&!REC.tracking[key]?'角度と位置を個別に走査　・　局所出射モデル':d;
 const picks=$('alPicks'),acts=$('alActions');picks.replaceChildren();acts.replaceChildren();
 pick(picks,sets[m],key,k=>{progress=0;setMode(m,k,false)},m===4||m===6||m===7||m===10);
 if(!m){
  pick(acts,{a:'←',b:'→',c:'↑',d:'↓'},'',k=>{target={a:[-1,0,0],b:[1,0,0],c:[0,1,0],d:[0,-1,0]}[k];if(key==='custom')fit();else setMode(0,key,false)});
  pick(acts,{t:release?'固定に戻す':'運動を解放'},'',()=>{release=!release;progress=0;setMode(0,key,false)})
 }
 if(m===8)pick(acts,{compare:'実測 CSV'},'',()=>$('acFile').click());
 if(m===4)pick(picks,{1:'1 年',30:'30 年',100:'100 年',1000:'1,000 年'},years,n=>{years=+n;progress=0;setMode(m,key,false)});
 if(m===8)pick(acts,{0:'同相',180:'逆相'},phi,n=>{phi=+n;setMode(m,key,false)});
 $('alSection').textContent=m===4?(section?'軌道':'機体'):'断面';$('alSection').hidden=![0,4].includes(m);
 $('alFocus').hidden=!(m===1||m===2||m===6||m===0&&release);
 $('alPhase').hidden=m===7||m===8||m===9||m===4&&!section;
 $('alKey').innerHTML=(m===9?[[mint,'日照'],[red,'食'],[ice,'影の境界']]:m===4&&!section?[[gold,'太陽'],[mint,'機体'],[ice,years===1?'半径差 ×100':'実半径']]:m===7?[[mint,'40 mW 以上'],[red,'未満'],[gold,'結合']]:m===8?[[ice,'送信'],[gold,'受信角']]:m===2?[[mint,'重心'],[gold,'圧力中心'],[red,'合力'],[purple,'トルク']]:[[ice,'入射'],[gold,'出射'],[red,'合力']]).map(([c,l])=>'<b style="color:#'+c.toString(16)+'">'+l+'</b>').join('');
 setData();rebuild();render(0)
}
function graph(series,col,index,bars=false){
 let canvas=$('alGraph'),g=canvas.getContext('2d'),M=Math.max(.0001,...series.map(Math.abs)),n=series.length;
 g.clearRect(0,0,600,184);g.lineWidth=1;g.strokeStyle='#344857';
 for(let h of [12,92,172]){g.beginPath();g.moveTo(0,h);g.lineTo(600,h);g.stroke()}
 if(bars){
  let positive=series.every(v=>v>=-1e-5);
  series.forEach((v,i)=>{g.fillStyle=i===index?'#73edda':'#567789';let height=Math.max(2,Math.abs(v)*(positive?143:78)/M);
   g.fillRect(i*600/n+12,(positive?160:92)-(v<0?0:height),600/n-24,height)})
 }else{
  g.strokeStyle=col;g.lineWidth=3;g.beginPath();
  for(let i=0;i<n;i++)g.lineTo(i*598/Math.max(1,n-1),92-series[i]*77/M);g.stroke();
  let x=index*598/Math.max(1,n-1);g.fillStyle='#f0c481';g.fillRect(x,0,2,180);g.beginPath();g.arc(x,92-series[index]*77/M,6,0,TAU);g.fill()
 }
}
function info(title,num,unit,sub,fields,notes){
 $('alLead').innerHTML='<small>'+title+'</small><strong>'+num+' <em>'+unit+'</em></strong><span>'+sub+'</span>';
 $('alValues').innerHTML=fields.map(([a,b])=>'<div class="met"><span>'+a+'</span><b>'+b+'</b></div>').join('');
 $('alNotes').textContent=notes
}
function frame(i){
 let v=rec[i],O=objects,B=O.body,pos=B.position,F=V(),P=1,ray=V(0,0,1),inpoint=V(0,0,-21),out=V(),aim=V(0,0,2),q=new T.Quaternion(),time=f(v[0],0)+' s',show=true;
 let plot=(k,c='#69e5d1')=>graph(rec.map(a=>a[k]),c,i);
 if(m===0){
  let r=result(),customized=key==='custom';F.set(...v.slice(4,7));pos.set(...v.slice(1,4));B.rotation.set(0,v[7],v[8],'ZYX');P=v[9];
  if(O.field){O.field.material.uniforms.phase.value=phase;O.field.visible=P>0}
  let want=V(...target),dir=want.clone().normalize(),err=want.distanceTo(F),bound=Math.max(0,want.distanceTo(V(0,0,amp*K))-amp*K);
  let angle=F.length()&&want.length()?f(F.angleTo(want)*180/Math.PI,1)+'°':'—';
  let H=Object.keys(sets[0]),fx=H.map(k=>(k==='custom'?custom.f[0]:REC.em[k].Fx)*amp);
  graph(fx,'',H.indexOf(key),true);
  let other=F.clone().addScaledVector(dir,-dir.dot(F)).length();
  info('横力   /   Fx',signed(F.x),'nN',sets[0][key]+'　·　'+f(amp,2)+' W',[
   ['Fy / Fz  (nN)',signed(F.y)+' / '+signed(F.z)],['目標方向',signed(F.dot(dir))+' nN'],['直交成分',f(other)+' nN'],['角度差 / 残差',angle+' / '+f(err,2)+' nN'],
   [customized?'未配分':'吸収',f(100*r.abs_W,1)+' %'],[release?'変位':customized?'固定セル':'Ty（機体系）',release?f(pos.length(),2)+' mm':customized?custom.locks.reduce((a,b)=>a+b,0):signed(r.Ty*amp)+' nN·mm']],
   (customized?'二値化後の Fx '+signed(custom.binary[0]*amp)+' nN。位相板の理想近似。':release?'照射量・姿勢から反力を近似。法線付近に限定。':'Eᵧ 断面・0.2 mm 格子。積分面による差 '+f(r.box_nN*amp)+' nN。')+
   '\n棒は選択順の機体 X 成分。平面波での最小残差 '+f(bound)+' nN。');
  time=release?time:'姿勢固定';aim.z=4;
 }else if(m===1){
  if(key==='sectors'){
   pos.set(v[0],v[1],0);F.set(v[2],v[3],v[4]);time=(i+1)+' / '+rec.length;aim.z=5;
   info('固定位置の横力',f(Math.hypot(v[2],v[3])),'nN','ずれ ('+v[0]+', '+v[1]+') mm', [['Fx',signed(v[2])+' nN'],['Fy',signed(v[3])+' nN'],['Fz',signed(v[4])+' nN'],['Tx / Ty',signed(v[5],2)+' / '+signed(v[6],2)],['面間差',f(v[9])+' nN']],
   '中央、左、右、下、上の順で表示。曲線は Fx。四方向を別途解析した静止試験です。自由飛行の安定性は未確認。');plot(2)
  }else if(REC.tracking[key]){
   pos.set(v[1],v[2],0);inpoint.set(v[3],v[4],-21);O.target.visible=true;O.target.position.set(v[3],v[4],2);F.set(v[5],v[6],0);
   let pair=REC.tracks.filter(q=>q.sec===key);
   info('光点からの距離',f(Math.hypot(v[1]-v[3],v[2]-v[4]),2),'mm','1 区間 '+sets[1][key]+' × 6',[
    ['横力 X',signed(v[5])+' nN'],['横力 Y',signed(v[6])+' nN'],['滞在 / 格子',f(pair[1].inside_pct,2)+'%'],['滞在 / 平板',f(pair[0].inside_pct,2)+'%'],['RMS',f(pair[1].rms_mm,2)+' mm']],
    '曲線は機体 X。滞在は検証 128 経路の半径 2 mm 内の平均。軸方向と姿勢は拘束。');plot(1)
  }else{
   let ang=key==='angle'?v[0]*Math.PI/180:0;if(key==='x')pos.x=v[0];if(key==='y')pos.y=v[0];
   ray.set(Math.sin(ang),0,Math.cos(ang));inpoint.copy(ray).multiplyScalar(-24);F.set(v[2],v[3],v[4]);P=v[1];time=v[0]+(key==='angle'?'°':' mm');
   info(key==='angle'?'入射角':'機体のずれ',v[0],key==='angle'?'°':'mm','受動出射の仮定', [['入射',f(P)+' W'],['Fx',signed(v[2])+' nN'],['Fy',signed(v[3])+' nN'],['Fz',signed(v[4])+' nN']], '正負の変化を見る走査です。入射角 ±90° では投影面積をゼロとします。');plot(key==='y'?3:2)
  }
 }else if(m===2){
  pos.set(v[1],v[2],v[3]);B.quaternion.fromArray(v,7).normalize();F.set(...v.slice(17,20));P=v[23];O.cp.position.set(...v.slice(24,27));O.com.position.z=1.4;
  O.torque.set(pos.clone().add(V(0,0,5)),V(...v.slice(20,23)).applyQuaternion(B.quaternion),13);
  let height=key==='1'?10:key==='2'?-7:7;
  O.local.forEach((a,j)=>{let x=j%2?10:-10,y=j>=2?8:-8;a.set(V(x,y,1),V(.019*x,.029*y,.23),5.6)});
  info('ピッチ',signed(v[15],2),'°','6 自由度　・　減衰なし', [['ロール',signed(v[14],2)+'°'],['ヨー',signed(v[16],2)+'°'],['Z 移動',f(v[3],1)+' mm'],['Ty',signed(v[21])+' nN·mm'],['照射量',f(P,2)+' W']],
   '曲線はピッチ。青の局所矢印は出射分布の模式図。局所的な復元勾配があっても、長時間の姿勢収束は未確認。');plot(15)
 }else if(m===3){
  P=v[5];F.set(v[2],0,v[3]);info('横力   /   Fx',signed(v[2]),'nN',sets[3][key]+'　・　仮定物性',[['温度',f(v[1],1)+' K'],['位相差',signed(v[9],2)+' rad'],['吸収',f(v[6]*100,1)+'%'],['蓄積',f(v[4],1)+' J'],['− / ＋ 出射',f(v[7],2)+' / '+f(v[8],2)]],
  '曲線は横力。温度が屈折率差と干渉を変えます。仮想材料の応答で、PLA での実証はありません。');plot(2,'#ffaf79')
 }else if(m===4){
  time=f(v[0],years===1?3:1)+' 年';let pt=orbitPoint(v);
  if(O.planet){O.planet.position.copy(pt);O.ring.scale.setScalar(pt.length());show=false;O.force.set(pt,V(-pt.y,pt.x,0).multiplyScalar(v[12]),12)}
  else {P=key==='off'?0:3.4025/v[3]**2;F.set(v[12],0,key==='mirror'?2:(key==='pro'||key==='retro')?1.08866:key==='fixed'?.47772:.69586).multiplyScalar(P*K)}
  info('軌道長半径の変化',Math.round(v[4]).toLocaleString('en-US'),'km',sets[4][key],[['太陽距離',f(v[3],6)+' au'],['離心率',f(v[5],6)],['接線係数',signed(v[12],4)],['仕事',f(v[11],1)+' J'],['経過',time]],
   '曲線は長半径差。'+(years===1?'半径差を 100 倍で表示。':'間引き表示のため周回方向は読み取れません。')+(key==='retro'&&years===1000?' 0.18 au で停止。':'')+' 正対や帆の傾きは外部拘束。');plot(4)
 }else if(m===5){
  let a=REC.ledger.find(r=>r.mode===key&&r.demand_W===.12);time=key==='mirror'?f(v[0],0)+' s':f(v[0]/86400,2)+' d';
  info('蓄積エネルギー',f(v[7],1),'J','上限 120 J　・　生存中を再生',[['吸収',f(v[2])+' W'],['変換',f(v[9])+' W'],['温度',f(v[8],1)+' K'],['生存',a.life_s<86400?f(a.life_s,0)+' s':'365.25 d'],['維持可能',f(a.sustainable_pct,1)+'%']],
   '曲線は蓄積。完全反射鏡の発電はゼロ。総収支は停止まで、または 1 年間。');plot(7);P=v[1];F.z=key==='mirror'?2*K*P:K*.696*P;if(key!=='mirror'){let a=REC.orbit[key+1];F.x=K*P*a[Math.round(i*(a.length-1)/Math.max(1,rec.length-1))][12]}
 }else if(m===6){
  pos.x=v[1];inpoint.x=v[2];F.x=v[6];P=v[5];let a=REC.holdout.find(h=>h.model===key);
  info('残量',f(v[3],2),'J',sets[6][key]+'　・　900 s / 区間',[['温度',f(v[4],1)+' K'],['変換',f(v[7])+' W'],['平均生存',f(a.life_s,0)+' s'],['維持可能',f(a.sustainable_fraction*100,1)+' %'],['追従 RMS',f(a.rms_mm,2)+' mm']],
  '曲線は残量。平均は検証 40 経路。操舵を無効にした対照でも生存率が高く、追従の優位は未確認。');plot(3)
 }else if(m===7){
  show=false;
  O.cells.forEach((a,j)=>{a.position.set(v[1][j]*.44,(j-(O.cells.length-1)/2)*6,0);a.scale.setScalar(.54);a.lamp.material.color.setHex(v[2][j]>=.04?mint:red)});
  O.links.forEach((l,j)=>{l.visible=v[3].includes(j);if(l.visible){let p=l.geometry.attributes.position;p.setXYZ(0,...O.cells[j].position.toArray());p.setXYZ(1,...O.cells[j+1].position.toArray());p.needsUpdate=true;l.frustumCulled=false}});
  info('群体の吸収',f(v[2].reduce((a,b)=>a+b,0)),'W',sets[7][key],[['個体数',v[1].length],['結合',v[3].length],['40 mW 以上',v[2].filter(x=>x>=.04).length],['横の広がり',f(Math.max(...v[1])-Math.min(...v[1]),1)+' mm']],
   '曲線は合計吸収。奥行きは識別用。独立光源は各 1 W、その他は全体で 1 W。');graph(rec.map(a=>a[2].reduce((u,v)=>u+v,0)),'#61ddcd',i)
 }else if(m===9){
  show=false;time=f(v[0]/3600,2)+' h';O.planet.position.set(v[1]*O.scale,v[2]*O.scale,0);O.planet.material.color.setHex(v[4]?mint:red);
  O.inc.set(V(-37,-12,0),V(1,0,0),11);
  info('高度',f(v[3]/1000,key==='Bennu'?3:2),'km',sets[9][key]+' ・ '+(v[4]?'日照':'食'),[['日射',f(v[4],2)+' W'],['人工送信',f(v[5],2)+' W'],['経過',time]],
   '曲線は日射。X 正方向に平行光を照射。ベンヌは球形近似の表面到達で計算終了。実観測を使った時系列予報ではありません。');plot(4)
 }else if(m===10){
  let t=v[0],dx=4*Math.sin(TAU*t/600);F.set(v[1],v[2],v[3]);
  if(key==='spot')inpoint.x=dx;if(key==='source'){ray.set(-dx,0,75).normalize();inpoint.copy(ray).multiplyScalar(-22)}
  if(key==='blink')P=t%120<60?1:0;
  if(key==='opposed'||key==='reflected_path')O.second.set(V(12,0,24),V(key==='opposed'?0:.24,0,-1),16);
  if(key==='pair'){ray.set(.2,0,.98).normalize();O.second.set(V(-12,0,-21),V(-.2,0,.98),17)}
  info('横力',signed(F.x),'nN',sets[10][key],[['Fy',signed(v[2])+' nN'],['Fz',signed(v[3])+' nN'],['Ty',signed(v[5])+' nN·mm'],['経過',time]],
  '曲線は Fx。複数の入射は相互に非干渉。反射は戻り光 0.21 W を与えた比較。出射の個別分布は省略。');plot(1)
 }else if(m===8){
  show=false;let ang=v[0]*Math.PI/180;O.sensor.position.set(26*Math.sin(ang),0,26*Math.cos(ang));O.out.set(V(),O.sensor.position,v[1]*24);
  time=v[0]+'°';info('相対振幅',f(v[1]),'',sets[8][key]+' ・ '+phi+'°',[['受信角',time],['送信距離','90 mm'],['受信距離','500 mm'],['周期','16 mm']],
   '1 次元開口の予測。表示距離は模式図。完全遮音の平板を仮定。測定 CSV は同梱の比較プログラムで読み込めます。');plot(1)
 }
 if(O.past){O.past.geometry.setDrawRange(0,i+1);O.future.geometry.setDrawRange(i,rec.length-i)}
 if(show){
  let center=pos.clone().add(aim);O.source.position.copy(inpoint);O.source.quaternion.setFromUnitVectors(V(0,0,1),ray);
  if(m===2||m===0&&release){let dz=pos.z-inpoint.z;if(dz>25){O.waves.forEach(s=>s.scale.setScalar(1.1))}}
  let a=inpoint.clone().add(V(12,0,0));O.inc.set(a,ray,P>0?16:0);
  let len=F.length();O.force.set(center.clone().add(V(0,-7,0)),F,Math.min(30,9+len*6));
  out.copy(ray).multiplyScalar(P*K).sub(F);if(out.length()>1e-7)out.normalize();
  O.out.set(center,out,24);if(m===10)O.out.visible=false;
  for(let j=0;j<13;j++){
   let t=((j+phase/TAU)%13)/13,s=O.waves[j],u=O.flow[j];
   s.position.copy(inpoint).addScaledVector(ray,(m===2||m===0&&release?Math.max(18,pos.z-inpoint.z):18)*t);s.quaternion.copy(O.source.quaternion);s.material.opacity=P>0?.46*(1-t*.5):0;
   u.position.copy(center).addScaledVector(out,26*t);u.quaternion.setFromUnitVectors(V(0,0,1),out);u.scale.setScalar(.8+t*.45);u.material.opacity=P>0&&m!==10?.52*(1-t):0
  }
 }
 $('alNow').textContent=time;$('alScrub').value=progress*10000;
 return follow?pos.clone():V()
}
function render(dt){
 if(!rec.length||document.body.classList.contains('design'))return;
 let i=Math.min(rec.length-1,Math.floor(progress*(key==='sectors'?rec.length:rec.length-1)+.00001));
 let p=frame(i),d=(m===4&&!section?105:100)*Math.max(1.03,1.14/cam.aspect)/zoom;
 if((m===2||m===0&&release)&&!follow){d*=1+rec[i][3]/70;p.z=rec[i][3]/2}
 if(m===4&&!section){d*=Math.max(1,rec[i][3]*.92)}
 if(spin)az+=dt*.24;
 let dir=V(Math.sin(az)*Math.cos(el),-Math.cos(az)*Math.cos(el),Math.sin(el));cam.position.copy(p).addScaledVector(dir,d);cam.lookAt(p);
 renderer.render(scene,cam)
}
function loop(t){
 let dt=Math.min(.08,(t-last)/1000);last=t;
 if(!document.body.classList.contains('design')&&!$('alDlg').open){
  if(playing){phase+=dt*TAU*.72*phaseSpeed;progress=(progress+dt*parseFloat($('alRate').value)/baseTime)%1}
  if(playing||spin)render(dt)
 }
 requestAnimationFrame(loop)
}

function flip(id,on){$(id).classList.toggle('active',on)}
function syncButtons(){
 flip('alSpin',spin);flip('alSection',section);flip('alFocus',follow);$('alPlay').textContent=playing?'Ⅱ':'▶';
 $('alPhase').textContent=phaseSpeed?'位相 '+phaseSpeed+'×':'位相 停止'
}
modes.forEach(([n],i)=>$('alMode').add(new Option(n,i)));
$('alMode').onchange=()=>{setMode(+$('alMode').value);syncButtons()};
$('alPlay').onclick=()=>{playing=!playing;syncButtons()};
$('alAgain').onclick=()=>{progress=phase=0;render(0)};
$('alScrub').oninput=()=>{playing=false;progress=+$('alScrub').value/10000;phase=progress*TAU*6;syncButtons();render(0)};
$('alPhase').onclick=()=>{phaseSpeed=phaseSpeed===1?.25:phaseSpeed===.25?0:1;syncButtons()};
$('alSpin').onclick=()=>{spin=!spin;syncButtons()};
$('alFocus').onclick=()=>{follow=!follow;syncButtons();render(0)};
$('alSection').onclick=()=>{section=!section;az=section?0:.5;el=section?.025:m===4||m===9?1.14:.39;spin=false;setMode(m,key,false);syncButtons()};
$('alReset').onclick=()=>{section=false;spin=false;zoom=1;az=.5;el=m===4||m===9?1.14:.39;setMode(m,key,false);syncButtons()};
const pointers=new Map(),spacing=()=>{let [a,b]=Array.from(pointers.values());return Math.hypot(a[0]-b[0],a[1]-b[1])};
stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);pointers.set(e.pointerId,[e.clientX,e.clientY]);spin=false;syncButtons()};
stage.onpointerup=stage.onpointercancel=e=>pointers.delete(e.pointerId);
stage.onpointermove=e=>{
 let old=pointers.get(e.pointerId);if(!old)return;let sep=pointers.size>1?spacing():0;
 pointers.set(e.pointerId,[e.clientX,e.clientY]);
 if(sep)zoom=clamp(zoom*spacing()/sep,.35,6);else{az-=(e.clientX-old[0])*.009;el=clamp(el+(e.clientY-old[1])*.008,-1.56,1.56)}
 render(0)
};
stage.addEventListener('wheel',e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.35,6);render(0)},{passive:false});
$('toWave').onclick=()=>{document.body.classList.add('design');editor.resume()};
$('toAL').onclick=()=>{document.body.classList.remove('design');resize();render(0)};
let shared=null;
$('inspectBody').onclick=()=>{
 const d=editor.get(),area=$('bodyCompare');
 if(d.mode!=='em'||d.freq!==60){area.textContent='波動設計の設定を 60 GHz に変更してください。';return}
 const cases=[['正面',{}],['X −5',{x:-5}],['X ＋5',{x:5}],['Y −5',{y:-5}],['Y ＋5',{y:5}],['−15°',{angle:-15}],['＋15°',{angle:15}],['低温',{dn:-.05}],['高温',{dn:.05}]];
 let rows=[];
 for(let [label,probe] of cases){
  const a=customScreen(d,[1,0,0],false,{...probe,only:true}),torque=V(),incoherent=V();
  for(let j=0;j<4;j++){
   let r=customScreen(d,[1,0,0],false,{...probe,only:true,sector:j}),force=V(...r.f);
   torque.add(V(r.px,r.py,0).cross(force));incoherent.add(force)
  }
  rows.push([label,...a.f,a.intercept,a.unresolved,...torque.toArray(),incoherent.distanceTo(V(...a.f))])
 }
 area.innerHTML='<table><tr><th>条件</th><th>Fx</th><th>Fy</th><th>Fz</th></tr>'+rows.map(r=>'<tr><td>'+r[0]+'</td>'+r.slice(1,4).map(v=>'<td>'+signed(v)+'</td>').join('')+'</tr>').join('')+'</table><p>単位 nN。電力モードの近似。低温と高温は屈折率を ±0.05 変えた仮定。CSV のトルクは四分割を非干渉とした概算です。最後の列は全体の干渉計算との力の差です。</p>';
 shared=['condition,Fx_nN,Fy_nN,Fz_nN,intercept_W,unresolved_W,Tx_patch,Ty_patch,Tz_patch,patch_error_nN',...rows.map(r=>r.join(','))].join('\n');
 $('inspectSave').disabled=false
};
$('inspectSave').onclick=()=>{if(shared)download('LUNA60-shared-body.csv',shared,'text/csv')};
const dlg=$('alDlg');
$('alSettings').onclick=()=>{
 $('bodyCompare').replaceChildren();$('inspectSave').disabled=true;['watts','grams','tx','ty','tz'].forEach((s,i)=>$(s).value=[amp,mass,...target][i]);$('alHint').textContent='波動設計の 64 × 64 セルと再生条件を保存します。';dlg.showModal()
};
$('alClose').onclick=()=>dlg.close();
function apply(){
 let a=['watts','grams','tx','ty','tz'].map(s=>$(s).valueAsNumber);
 if(!a.every(Number.isFinite)||a[0]<0||a[0]>5||a[1]<1||a[1]>100||Math.hypot(...a.slice(2))>100){$('alHint').textContent='入射 0〜5 W、総質量 1〜100 g、目標 100 nN 以内で入力してください。';return false}
 amp=a[0];mass=a[1];target=a.slice(2);dlg.close();return true
}
function fit(){
 let a=editor.get();custom=customScreen(a,target);editor.put({...a,mask:custom.mask});sets[0].custom='手描き';release=false;setMode(0,'custom');syncButtons()
}
$('alApply').onclick=()=>{if(apply()){setMode(0,m===0?key:'trained');syncButtons()}};
$('alWaveFit').onclick=()=>{if(editor.get().mode!=='em'||editor.get().freq!==60){$('alHint').textContent='波動設計を 60 GHz に戻してから選択してください。';return}if(apply())fit()};
function download(name,contents,type){
 let a=document.createElement('a');a.href=URL.createObjectURL(new Blob([contents],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)
}
$('alSave').onclick=()=>download('LUNA60-AL.json',JSON.stringify({version:'AL-1',m,key,years,phi,amp,mass,target,release,progress,az,el,zoom,phase,section,follow,model:editor.get(),hand:custom?.mask}),'application/json');
$('alLoad').onclick=()=>$('alFile').click();
$('alFile').onchange=async()=>{
 try{
  let file=$('alFile').files[0];if(!file||file.size>3e6)throw Error();
  const d=JSON.parse(await file.text());
  if(d.version!=='AL-1'||!Number.isInteger(d.m)||!sets[d.m]||typeof d.key!=='string'||!(Object.hasOwn(sets[d.m],d.key)||d.key==='custom'&&d.m===0)||d.key==='custom'&&!d.hand||!Array.isArray(d.target)||d.target.length!==3||![d.amp,d.mass,...d.target,d.progress,d.az,d.el,d.zoom,d.phase].every(Number.isFinite)||![0,180].includes(d.phi)||![1,30,100,1000].includes(d.years)||d.mass<1||d.mass>100||d.amp<0||d.amp>5||d.progress<0||d.progress>1||d.zoom<.35||d.zoom>6)throw Error();
  let p=new WavePhysics(d.model);let restored=d.hand?customScreen(new WavePhysics({...p.dump(),mask:d.hand}).dump(),d.target,false):null;
  editor.put(p.dump());custom=restored;if(custom)sets[0].custom='手描き';else delete sets[0].custom;
  ({years,phi,amp,mass,target,release,progress,az,el,zoom,phase,section,follow}=d);spin=playing=false;
  setMode(d.m,d.key,false);syncButtons();dlg.close()
 }catch(e){$('alHint').textContent='読み込めません。実験画面で保存した JSON を選んでください。'}
 $('alFile').value=''
};
$('alCSV').onclick=()=>download('LUNA60-'+(m+1)+'-'+key+'.csv',[columns,...rec.map(row=>row.map(x=>Array.isArray(x)?'"'+JSON.stringify(x)+'"':x).join(','))].join('\r\n'),'text/csv');
$('acFile').onchange=async()=>{
 let file=$('acFile').files[0];if(!file)return;
 try{
  if(file.size>2000000)throw Error();
  let lines=(await file.text()).trim().split(/\r?\n/);
  if(lines.shift().trim()!=='part,phase_deg,theta_deg,amplitude_V'||!lines.length)throw Error();
  let rows=lines.map(x=>x.split(','));
  let reference=Math.max(...rows.filter(x=>x[0]==='none').map(x=>+x[3]));if(!Number.isFinite(reference)||reference<=0)throw Error();
  let results=rows.map(([part,p,t,a])=>{
    let r=REC.acoustic.find(z=>z.part===part&&z.phase_deg===p&&z.theta_deg===t);
    if(!r||!a||!Number.isFinite(+a)||+a<0)throw Error();return [part,+p,+t,+a,+r.amp,+a/reference,+a/reference-r.amp]
  });
  $('alNotice').textContent=results.length+' 点を比較　正規化 RMS '+f(Math.sqrt(results.reduce((s,r)=>s+r[6]**2,0)/results.length),5);
  download('40kHz-comparison.csv',['part,phase_deg,theta_deg,amplitude_V,predicted,normalized,residual',...results.map(x=>x.join(','))].join('\n'),'text/csv')
 }catch(e){$('alNotice').textContent='形式エラー。試験片なしの正の基準値と、指定の 4 列が必要です。'}
 $('acFile').value='';$('alNotice').hidden=false;setTimeout(()=>$('alNotice').hidden=true,6000)
};
window.lab={show:(n,k)=>{setMode(n,k);syncButtons()},seek:(p,t,a)=>{playing=false;progress=p;phase=t;az=a;render(0)},status:()=>({m,key,progress,rows:rec.length,az,zoom,custom})};
const initialMode=Math.max(0,Math.min(10,(parseInt(location.hash.slice(1),10)||1)-1));setMode(initialMode);syncButtons();requestAnimationFrame(loop)
})();

