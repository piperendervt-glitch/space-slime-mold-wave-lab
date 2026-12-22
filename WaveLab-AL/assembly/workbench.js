(()=>{
'use strict';
const O=Optics29,D=Dynamics29,$=id=>document.getElementById(id),ids=Object.keys(O.catalog),pi=Math.PI,deg=pi/180;
const {V,add,sub,mul,unit,norm}=O;
const labels=['単板','L 字','十字','三面角','三軸交差','立方体'];
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x)),fmt=(x,p=3)=>+Math.abs(x)<.5/10**p?'0':String(+x.toFixed(p));
const palette=['#72ebd9','#e8b25c','#86bcff','#7ab9d5','#eebc70','#b7e7ed'],vec=a=>new T.Vector3(...a);
const point=(face,u,v)=>add(V(...face),add(V((face[0]+1)%3,u),V((face[0]+2)%3,v)));
function icon(id){
 const g=O.geometry(id);
 const xy=([x,y,z])=>[18+(x-y)*8.6,15-z*11+(x+y)*4.7].join(',');
 return '<svg viewBox="0 0 36 30">'+g.faces.map((face,i)=>'<polygon stroke-width="1.15" stroke="'+palette[i]+'" fill="'+palette[i]+'" fill-opacity=".22" points="'+[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(p=>xy(point(face,...p))).join(' ')+'"/>').join('')+'</svg>'
}
let current='cube',body,beam=unit([-1,-2,-3]),rho=.65,flux=1361,free=true,clock=0,playing=false,history=null,loads=null,present=null,yaw=38,pitch=28,zoom=1;
let panel=Panel29();
const presets=document.querySelectorAll('#dimensions button');
const opts={rays:true,force:true,ghost:false,split:false},mark=(id,b)=>$(id).setAttribute('aria-pressed',String(b));
for(const [i,id] of ids.entries()){
 const button=document.createElement('button');button.id='pick-'+id;button.title=O.geometry(id).label;
 button.innerHTML=icon(id)+'<span>'+labels[i]+'</span>';button.onclick=()=>select(id);$('shapes').append(button)
}
const canvas=$('model'),host=$('scene'),scene=new T.Scene(),camera=new T.OrthographicCamera(-2,2,2,-2,.1,100);
let renderer;
try{renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true})}
catch{
 $('notice').hidden=false;$('notice').textContent='3D表示にはWebGL 2が必要です。右の数値と形状比較は利用できます。'
}
camera.up.set(0,0,1);
const group=new T.Group();scene.add(group);
scene.add(new T.HemisphereLight(0xe0efff,0x9eb6d8,1.9));
const key=new T.DirectionalLight(0xffedd4,2.1);key.position.set(3,2,6);scene.add(key);
const rim=new T.DirectionalLight(0x85dbff,2.2);rim.position.set(-2,-4,2);scene.add(rim);
let seed=5931;
const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647};
const stars=new T.BufferGeometry(),cloud=[];
for(let j=0;j<1600;j++){const d=unit([rnd()-.5,rnd()-.5,rnd()-.5]);cloud.push(...mul(d,8))}
stars.setAttribute('position',new T.Float32BufferAttribute(cloud,3));
scene.add(new T.Points(stars,new T.PointsMaterial({color:0x9fc7ed,size:1.2,sizeAttenuation:false,opacity:.5,transparent:true})));
const grid=new T.GridHelper(20,80,0x589abc,0x456784);grid.rotation.x=pi/2;grid.position.z=-1.2;grid.material.transparent=true;grid.material.opacity=.26;scene.add(grid);
function texture(accent){
 const cv=document.createElement('canvas');cv.width=cv.height=512;const c=cv.getContext('2d');
 c.fillStyle='#112538';c.fillRect(0,0,512,512);
 c.fillStyle=accent;c.fillRect(0,0,512,10);c.fillRect(0,502,512,10);
 c.fillRect(0,0,10,512);c.fillRect(502,0,10,512);
 for(let i=0;i<8;i++)for(let j=0;j<8;j++){
  const x=18+i*60,y=18+j*60;
  c.fillStyle=(i+j)%2?'#244864':'#1b3f5d';c.fillRect(x,y,56,56);
  c.strokeStyle=accent;c.lineWidth=2;c.beginPath();
  for(let k=0;k<5;k++){
   const s=6+k*4;c.moveTo(x+s,y+45);c.lineTo(x+s,y+9+s/2);c.lineTo(x+50-s/2,y+9+s/2)
  }
  c.stroke();c.fillStyle='#ffe9ab';c.fillRect(x+36,y+34,8,8);
 }
 c.strokeStyle='#e8bb72';c.lineWidth=4;c.beginPath();c.moveTo(0,256);c.lineTo(512,256);c.moveTo(256,0);c.lineTo(256,512);c.stroke();
 const t=new T.CanvasTexture(cv);t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;return t
}
const panels=palette.map((color,i)=>{
 const g=new T.Group(),face=new T.Mesh(new T.BoxGeometry(1,1,.018),new T.MeshStandardMaterial({
  color:0xffffff,roughness:.54,metalness:.28,map:texture(color),side:T.DoubleSide}));
 const edge=new T.LineSegments(new T.EdgesGeometry(face.geometry),new T.LineBasicMaterial({color}));
 g.add(face,edge);group.add(g);return {g,face,edge}
});
function ball(rad,col,target){
 const b=new T.Mesh(new T.SphereGeometry(rad,12,10),new T.MeshBasicMaterial({color:col}));target.add(b);return b
}
const origin=ball(.036,0xfff7e0,group);
function vector(color){
 const a=new T.ArrowHelper(vec([0,0,1]),vec([0,0,0]),1,color,.13,.07);
 for(const o of [a.line,a.cone]){o.renderOrder=9;o.material.depthTest=false;o.material.transparent=true}
 group.add(a);return a
}
const net=vector(0x65ffce),turn=vector(0xe0a6ff);
function setArrow(a,d,k){
 const l=norm(d);a.visible=opts.force&&!opts.split&&l>k*1.e-9;
 if(!a.visible)return;
 a.setDirection(vec(unit(d)));a.setLength(.52+.82*Math.min(1,l/k),.115,.084)
}
const lines=[];
function segment(i){
 if(lines[i])return lines[i];
 const geometry=new T.BufferGeometry();
 geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(6),3));
 const line=new T.Line(geometry,new T.LineBasicMaterial({transparent:true,opacity:.66}));
 line.frustumCulled=false;group.add(line);
 return lines[i]={line,dot:ball(.016,0xffffff,group),a:[0,0,0],b:[0,0,0]}
}
const trailGeometry=new T.BufferGeometry(),trail=new T.Line(trailGeometry,new T.LineBasicMaterial({color:0x71e9d1}));
trailGeometry.setAttribute('position',new T.BufferAttribute(new Float32Array(160*3),3));trail.frustumCulled=false;scene.add(trail);
function displayModel(){
 group.quaternion.fromArray(present.q);
 const active=body.faces,com=body.com;
 for(const [i,m] of panels.entries()){
  m.g.visible=i<active.length;if(!m.g.visible)continue;
  const [axis,s]=active[i],dir=V(axis);
  m.g.quaternion.setFromUnitVectors(vec([0,0,1]),vec(dir));
  const apart=opts.split?(s===0?sub(dir,mul([1,1,1],.333)) :V(axis,Math.sign(s))):[0,0,0];
  m.g.position.copy(vec(add(sub(V(axis,s),com),mul(apart,s===0?.93:.49))));
  const mat=m.face.material;
  mat.transparent=opts.ghost;mat.depthWrite=!opts.ghost;mat.opacity=opts.ghost?.28:1;
  mat.emissive.set(palette[i]);mat.emissiveIntensity=.07*Math.min(1,loads.detail[i].total/(2*panel.area));
 }
 origin.visible=!opts.split;
 setArrow(net,loads.force,18*panel.area);setArrow(turn,loads.torque,240*panel.area*panel.s);
 let ix=0;
 if(opts.rays&&!opts.split)for(const {path,W} of loads.rays){
  if(W<1.e-6*panel.area)continue;
  for(let k=1;k<path.length;k++){
   const s=segment(ix++),color=k===1?0x70ceff:0xffb667;
   s.line.visible=s.dot.visible=true;s.line.material.color.set(color);s.dot.material.color.set(color);
   s.a=sub(path[k-1],com);s.b=sub(path[k],com);s.step=k-1;
   const attr=s.line.geometry.attributes.position;
   attr.setXYZ(0,...s.a);attr.setXYZ(1,...s.b);attr.needsUpdate=true
  }
 }
 for(;ix<lines.length;ix++)lines[ix].line.visible=lines[ix].dot.visible=false;
 const pos=trailGeometry.attributes.position;
 let j=0;for(const f of history||[]){if(f.t>clock)break;pos.setXYZ(j++,...mul(sub(f.p,present.p),1000/panel.sideMM))}
 pos.setXYZ(j++ ,0,0,0);pos.needsUpdate=true;trailGeometry.setDrawRange(0,j);trail.visible=!opts.split;
 $('stage').textContent=opts.split?'分解表示':!flux?'照射なし':!free?'姿勢固定':norm(present.omega)>1.e-7?'回転中':'自由回転';
}
function cameraPose(a=38,b=28,k=1){
 yaw=a;pitch=clamp(b,-89.99,89.99);zoom=clamp(k,.45,3.2);
 camera.position.set(6*Math.cos(yaw*deg)*Math.cos(pitch*deg),6*Math.sin(yaw*deg)*Math.cos(pitch*deg),6*Math.sin(pitch*deg));
 camera.lookAt(0,0,0);resize()
}
function resize(){
 const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;
 const ratio=w/h,s=(opts.split?1.98:1.46)/zoom;
 camera.left=-s*Math.max(ratio,1);camera.right=-camera.left;camera.top=s*Math.max(1/ratio,1);camera.bottom=-camera.top;
 camera.updateProjectionMatrix();
 if(renderer&&(canvas.width!==Math.floor(w*renderer.getPixelRatio())||canvas.height!==Math.floor(h*renderer.getPixelRatio())))renderer.setSize(w,h,false)
}
function draw(time){
 for(const o of lines)if(o.dot.visible){
  const t=(time/1100+.31*o.step)%1;
  o.dot.position.copy(vec(add(o.a,mul(sub(o.b,o.a),t))))
 }
 renderer?.render(scene,camera)
}
function readout(){
 const l=loads;
 $('time').textContent=Math.floor(clock)+' s';$('scrub').value=clock;
 $('acc').textContent=fmt(norm(l.acceleration),4);$('watts').textContent=fmt(l.power)+' W';$('load').textContent=fmt(norm(l.force))+' nN';
 $('moment').textContent=fmt(norm(l.torque),2);$('rotation').textContent='初期姿勢との差 '+fmt(2*Math.acos(Math.min(1,Math.abs(present.q[3])))/deg,2)+'°';
 const rows=[['','X','Y','Z'],['移動 mm',...mul(present.p,1000)],['速度 mm/s',...mul(present.v,1000)],
 ['力 nN',...D.rotate(present.q,l.force)],['トルク¹',...D.rotate(present.q,l.torque)]];
 $('grid').innerHTML=rows.flatMap(row=>row.map(x=>'<span>'+(typeof x==='number'?fmt(x,4):x)+'</span>')).join('');
 $('bounces').textContent='最大 '+(rho?l.maxHits:0)+' 回反射';
 const mx=Math.max(...l.detail.map(x=>x.direct),.0001);
 $('faces').innerHTML=l.detail.map((z,i)=>'<div class="item"><span style="color:'+palette[i]+'">面 '+(i+1)+' ・ '+(l.faces[i][1]<0?'−':l.faces[i][1]>0?'＋':'')+'XYZ'[l.faces[i][0]]+'</span><div><b style="width:'+100*z.direct/mx+'%;background:'+palette[i]+'"></b></div><span>'+fmt(z.direct)+' W</span></div>').join('');
 $('heat').textContent='吸収 '+fmt(l.heat)+' W　外へ反射 '+fmt(l.escaped)+' W　¹ nN·mm'
}
function trajectory(){
 if(history)return history;
 if(free)history=panel.flight(current,beam,rho,flux);
 else{
  const a=mul(panel.solve(current,beam,rho,flux).acceleration,1.e-6);
  history=Array.from({length:151},(_,i)=>({t:2*i,p:mul(a,2*i*i),v:mul(a,2*i),q:[0,0,0,1],omega:[0,0,0]}))
 }
 return history
}
function seek(t){
 clock=clamp(t,0,300);
 if(clock>=300)play(false);
 // Changing inputs only needs the initial response. Integrate on play, scrub or export.
 if(clock===0)present={p:[0,0,0],v:[0,0,0],q:[0,0,0,1],omega:[0,0,0]};
 else{
  const track=trajectory(),i=Math.min(149,Math.floor(clock/2)),a=track[i],b=track[i+1],s=(clock-a.t)/2;
  const blend=key=>add(mul(a[key],1-s),mul(b[key],s));
  present={p:blend('p'),v:blend('v'),q:unit(blend('q')),omega:blend('omega')};
 }
 loads=panel.solve(current,D.unrotate(present.q,beam),rho,flux,true);
 displayModel();readout();draw(performance.now())
}
let last=0;
function play(value){
 if(value&&clock>=300)seek(0);
 playing=value;last=performance.now();$('play').textContent=playing?'Ⅱ':'▶'
}
function angleText(){
 $('tv').textContent=fmt(+$('theta').value,1)+'°';$('pv').textContent=fmt(+$('phi').value,1)+'°';
 $('rv').textContent=fmt(rho*100)+'%';$('fv').textContent=flux+' W/m²'
}
function fresh(){
 play(false);history=null;angleText();seek(0)
}
function select(id){
 current=id;body=panel.geometry(id);
 for(const x of ids)mark('pick-'+x,x===id);
 $('name').textContent=body.label;$('size').textContent=body.faces.length+' 枚　'+fmt(body.grams)+' g　'+panel.sideMM+' mm 角';
 $('panelInfo').classList.remove('warn');
 $('panelInfo').textContent=labels[ids.indexOf(id)]+'　合計 '+fmt(body.grams)+' g　面密度 '+fmt(panel.panelG*1000/panel.sideMM**2)+' kg/m²';
 for(const b of presets)b.setAttribute('aria-pressed',String(panel.sideMM===+b.dataset.mm&&panel.panelG===+b.dataset.g));
 $('split').disabled=id==='plate';if(id==='plate')opts.split=false;
 mark('split',opts.split);fresh();resize()
}
function light(d){
 beam=unit(d);const a=Math.acos(clamp(beam[2],-1,1))/deg;
 $('theta').value=a;
 $('phi').value=norm(beam.slice(0,2))<1.e-9?0:((Math.atan2(beam[1],beam[0])/deg)+360)%360;
 fresh()
}
function adjust(){
 const a=$('theta').value*deg,b=$('phi').value*deg;
 beam=unit([Math.sin(a)*Math.cos(b),Math.sin(a)*Math.sin(b),Math.cos(a)]);
 fresh()
}
function compare(){
 const box=$('compareRows');box.replaceChildren();
 for(const [i,id] of ids.entries()){
  const v=panel.solve(id,beam,rho,flux),tr=document.createElement('tr');
  tr.className=id===current?'selected':'';tr.dataset.id=id;
  tr.innerHTML='<td><button>'+labels[i]+'</button></td>'+[v.grams,v.power,norm(v.acceleration),norm(v.torque)].map(x=>'<td>'+fmt(x,3)+'</td>').join('');
  tr.onclick=()=>{$('ranking').close();select(id)};box.append(tr)
 }
 $('rankNote').textContent=panel.sideMM+' mm 角、1 枚 '+panel.panelG+' g、照度 '+flux+' W/m²、鏡面反射率 '+fmt(rho*100)+'%。受光量は外から最初に入る分だけを合計。反射して別の板を照らす光を重複計上しません。';
 play(false);$('ranking').showModal()
}
function save(){
 const lines=['shape,seconds,free,flux_W_m2,rho,beam_x,beam_y,beam_z,x_m,y_m,z_m,vx_m_s,vy_m_s,vz_m_s,qx,qy,qz,qw,omega_x,omega_y,omega_z,input_W,heat_W,escape_W,fx_nN,fy_nN,fz_nN,tx_nN_mm,ty_nN_mm,tz_nN_mm,side_m,panel_kg,body_kg,integration_step_s'];
 for(const h of trajectory()){
  const v=panel.solve(current,D.unrotate(h.q,beam),rho,flux);
  lines.push([current,h.t,+free,flux,rho,...beam,...h.p,...h.v,...h.q,...h.omega,v.power,v.heat,v.escaped,...D.rotate(h.q,v.force),...D.rotate(h.q,v.torque),
    panel.sideMM/1000,panel.panelG/1000,body.grams/1000,free?panel.step:0].join(','))
 }
 const a=document.createElement('a');a.download='SW29-'+current+'.csv';a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000)
}
for(const k in opts){
 mark(k,opts[k]);$(k).onclick=()=>{opts[k]=!opts[k];mark(k,opts[k]);resize();displayModel();draw(performance.now())}
}
for(const id of ['theta','phi']){
 $(id).step='0.1';$(id).oninput=adjust
}
$('normal').onclick=()=>light([0,0,1]);$('horiz').onclick=()=>light([1,0,0]);
$('diag').onclick=()=>light([-1,-1,-1]);$('tilt').onclick=()=>light([-1,-2,-3]);$('flip').onclick=()=>light(mul(beam,-1));
$('size').onclick=$('settings').onclick=()=>{play(false);$('prefs').showModal();$('prefs').scrollTop=0};$('compare').onclick=compare;
const measurements=[$('sideMM'),$('panelG')];
function configure(mm,g){
 panel=Panel29(mm,g);
 $('sideMM').value=panel.sideMM;$('panelG').value=panel.panelG;select(current)
}
for(const b of presets)b.onclick=()=>configure(+b.dataset.mm,+b.dataset.g);
for(const input of measurements)input.oninput=()=>{
 if(!measurements.every(x=>x.validity.valid)){
  $('panelInfo').classList.add('warn');$('panelInfo').textContent='一辺は 0.01 mm、質量は 0.001 g 刻みで範囲内の数値を入力してください。';
  return
 }
 panel=Panel29(...measurements.map(x=>x.valueAsNumber));select(current)
};
for(const btn of document.querySelectorAll('[data-close]'))btn.onclick=()=>{
 const box=btn.closest('dialog');
 if(box===$('prefs')&&!measurements.every(x=>x.reportValidity()))return;
 box.close()
};
$('prefs').onclose=()=>{if(!measurements.every(x=>x.validity.valid))configure(panel.sideMM,panel.panelG)};
$('flux').oninput=()=>{flux=+$('flux').value;fresh()};$('rho').oninput=()=>{rho=$('rho').value/100;fresh()};
$('free').onchange=()=>{free=$('free').checked;fresh()};
$('factory').onclick=()=>{$('flux').value=flux=1361;rho=.65;$('rho').value=65;$('free').checked=free=true;configure();light([-1,-2,-3])};
$('scrub').oninput=()=>{play(false);seek(+$('scrub').value)};$('reset').onclick=()=>{play(false);seek(0)};
$('play').onclick=()=>play(!playing);$('save').onclick=save;
$('home').onclick=()=>cameraPose();$('side').onclick=()=>cameraPose(0,0);$('top').onclick=()=>cameraPose(90,89.99);
const fingers=new Map();
function pinch(){const [a,b]=fingers.values();return Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))}
canvas.onpointerdown=e=>{canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY})};
canvas.onpointermove=e=>{
 const v=fingers.get(e.pointerId);if(!v)return;
 const dx=e.clientX-v.x,dy=e.clientY-v.y,old=fingers.size===2?pinch():1;
 v.x=e.clientX;v.y=e.clientY;
 if(fingers.size===2)cameraPose(yaw,pitch,zoom*pinch()/old);else cameraPose(yaw-.42*dx,pitch+.42*dy,zoom)
};
canvas.onpointerup=canvas.onlostpointercapture=e=>fingers.delete(e.pointerId);
canvas.onwheel=e=>{e.preventDefault();cameraPose(yaw,pitch,zoom*Math.exp(-e.deltaY*.001))};
window.addEventListener('keydown',e=>{if(e.code==='Space'&&e.target===document.body){e.preventDefault();play(!playing)}});
renderer?.setPixelRatio(Math.min(devicePixelRatio||1,2));
new ResizeObserver(resize).observe(host);
cameraPose();select(current);light(beam);
let lastDraw=0,automated=false;
function tick(t){
 if(!automated&&t-lastDraw>22){
  if(playing){seek(clock+Math.max(0,t-last)*parseFloat($('speed').value)/1000);last=t}
  else draw(t);
  lastDraw=t
 }
 requestAnimationFrame(tick)
}
requestAnimationFrame(tick);
window.assembly=Object.freeze({select,seek,play,light,camera:cameraPose,render:t=>{automated=true;draw(t)},
 state:()=>({current,beam,rho,flux,free,clock,present,power:loads.power,force:loads.force,torque:loads.torque,yaw,pitch,zoom,playing,
   sideMM:panel.sideMM,panelG:panel.panelG,grams:body.grams,step:free?panel.step:0})})
})();
