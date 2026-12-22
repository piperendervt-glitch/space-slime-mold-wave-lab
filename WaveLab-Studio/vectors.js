// Vector histories in the same Three.js scene as the craft. A point is a
// physical vector at one integration step. The origin is always the COM.
const vectorHUD=(()=>{
 const fields={
  solar:['太陽光','#ffcb64','nN',1e9,'Fsolar'],
  beam:['人工波','#63f4ff','nN',1e9,'Fbeam'],
  sum:['光＋電波','#ff785b','nN',1e9,null],
  force:['全外力','#ff8866','nN',1e9,'F'],
  torque:['トルク','#c7a1ff','pN·m',1e12,'tau',true],
  actual:['公転速度','#85c2ff','m/s',1,null],
  velocity:['速度差','#68ebff','mm/s',1000,'v'],
  position:['位置差','#73f6bd','mm',1000,'d'],
  spin:['角速度','#ffabc6','°/s',180/Math.PI,'w',true]
 };
 const frames={orbit:'軌道系',body:'機体系',inertial:'慣性系'};
 const descriptions={
  light:'太陽光と人工波、それぞれが機体に及ぼす力と、そのベクトル和です。気体抵抗は含みません。',
  sum:'太陽光と人工波による力を足し合わせたものです。気体抵抗は含みません。',
  solar:'太陽光が機体に及ぼす力です。食に入るとゼロになります。',
  beam:'外部送信機からの人工波が機体に及ぼす力です。照射の方向とは異なる場合があります。',
  force:'光圧、人工波、気体抵抗の合力です。天体の中心重力は含みません。',
  torque:'重心まわりの合トルクです。有効な外力トルクと重力勾配トルクを含みます。姿勢固定時は運動に反映しません。',
  actual:'中心天体から見た機体の慣性速度です。目標もほぼ同じ速さで公転するため、ずれを見るには「目標との速度差」を選びます。',
  velocity:'機体の慣性速度から、同時刻の目標点の慣性速度を引いた値です。回転座標での位置差の時間微分とは異なります。',
  position:'目標点から機体への変位を、矢印の始点を重心に移して表示します。',
  spin:'慣性空間に対する機体の角速度です。右ねじの進む方向がベクトルの向きです。'
 };
 const frameNotes={
  orbit:'X は目標軌道の進行方向、Y は軌道面の法線、Z は天体の中心から目標点への方向です。',
  body:'X と Y は機体の面内、Z は面に垂直な方向です。過去の向きも現在の機体にそろえて表示します。',
  inertial:'開始時の軌道系の軸を固定します。軌道とともに動くカメラから見ると、軸は回転します。'
 };
 let config={on:true,kind:'light',frame:'orbit',seconds:450,forecast:true,axes:false};
 let status={};
 const group=new T.Group(),radius=46,capacity=600;
 near.add(group);
 const legend=document.createElement('button');
 legend.id='vectorKey';legend.title='先端の軌跡・XYZ 成分と表示設定';
 $('space').append(legend);
 const list=k=>k==='light'?['solar','beam','sum']:[k];
 const numeric=x=>{
  const a=Math.abs(x);
  if(a>0&&(a<.001||a>=1e4))return x.toExponential(2);
  return x.toFixed(a>100?1:a>=1?2:3)
 };
 // d, v and the forces are inertial. tau and w are body components.
 // Convert using the attitude or orbital angle at *each* sample first.
 function component(r,k,frame){
  const [,,,factor,key,bodyFixed]=fields[k],p=k==='actual'?V(env.n*r.R[2],0,-env.n*r.R[0]).add(V(...r.v)):key?V().fromArray(r[key]):V(...r.Fsolar).add(V(...r.Fbeam));
  if(frame==='body'){
   if(!bodyFixed)p.applyQuaternion(Q().fromArray(r.q).invert())
  }else{
   if(bodyFixed)p.applyQuaternion(Q().fromArray(r.q));
   if(frame==='orbit')p.applyAxisAngle(Y,-env.n*r.t)
  }
  return p.multiplyScalar(factor)
 }
 // Use triangles for a constant screen-space line width on mobile WebGL.
 // Each instance joins adjacent *3D* points. Arc length continues over
 // segment boundaries, so dash spacing is independent of integration dt.
 function pathMesh(){
  const geo=new T.InstancedBufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute([0,-1,0,1,-1,0,1,1,0,0,1,0],3));
  geo.setIndex([0,1,2,0,2,3]);
  const names=['pStart','pEnd','pStyle'];
  for(const name of names)geo.setAttribute(name,new T.InstancedBufferAttribute(new Float32Array(capacity*2*3),3));
  const u={ink:{value:new T.Color()},screenSize:{value:new T.Vector2()}};
  const material=new T.ShaderMaterial({uniforms:u,transparent:true,depthTest:false,depthWrite:false,side:T.DoubleSide,
   vertexShader:`
    attribute vec3 pStart,pEnd,pStyle;
    uniform vec2 screenSize;
    varying vec3 vLine;
    void main(){
     vec4 a=projectionMatrix*modelViewMatrix*vec4(pStart,1.);
     vec4 b=projectionMatrix*modelViewMatrix*vec4(pEnd,1.);
     if(min(a.w,b.w)<.11){gl_Position=vec4(2.,2.,2.,1.);return;}
     vec2 d=(b.xy/b.w-a.xy/a.w)*screenSize;
     vec2 tang=d/max(length(d),.00001);
     vec2 ortho=vec2(-tang.y,tang.x);
     vec4 pos=mix(a,b,position.x);
     pos.xy+=(ortho*position.y*5.+tang*(position.x-.5)*1.4)*pos.w/screenSize;
     gl_Position=pos;
     vLine=vec3(position.y,pStyle.x+position.x*pStyle.y,pStyle.z);
    }`,
   fragmentShader:`
    uniform vec3 ink;
    varying vec3 vLine;
    void main(){
     bool forecast=vLine.z<0.;
     if(forecast&&fract(vLine.y/2.15)>.57)discard;
     float edge=abs(vLine.x);
     float alpha=(1.-smoothstep(.69,1.,edge))*abs(vLine.z);
     vec3 shade=mix(ink,vec3(.014,.035,.092),smoothstep(.33,.67,edge));
     gl_FragColor=vec4(shade,alpha);
     #include <colorspace_fragment>
    }`
  });
  material.forceSinglePass=true;
  const mesh=new T.Mesh(geo,material);
  mesh.frustumCulled=false;mesh.renderOrder=71;group.add(mesh);
  return (points,now,scale,color)=>{
   let n=0,arc=0;
   u.ink.value.set(color);u.screenSize.value.set(W,H);
   for(let i=0;i<points.length;i++){
    points[i].multiplyScalar(scale);
    if(!i)continue;
    const a=points[i-1],b=points[i],length=a.distanceTo(b);
    if(i===now+1)arc=0;
    if(length<1e-9)continue;
    geo.attributes.pStart.setXYZ(n,a.x,a.y,a.z);
    geo.attributes.pEnd.setXYZ(n,b.x,b.y,b.z);
    geo.attributes.pStyle.setXYZ(n,arc,length,i>now?-.83:.48+.52*i/now);
    arc+=length;n++
   }
   geo.instanceCount=n;mesh.visible=n>0;
   for(const key of names)geo.attributes[key].needsUpdate=true
  }
 }
 function flat(color,opacity=1){
  return new T.MeshBasicMaterial({color,transparent:true,opacity,depthTest:false,depthWrite:false})
 }
 const cylinder=new T.CylinderGeometry(1,1,1,12),cone=new T.ConeGeometry(1,1,20);
 function series(){
  const container=new T.Group(),path=pathMesh(),paint=flat(0xffffff),edge=flat(0x041021,.82);
  group.add(container);
  const parts=[edge,paint].map((mat,i)=>{
   const shaft=new T.Mesh(cylinder,mat),head=new T.Mesh(cone,mat);
   shaft.renderOrder=68+i;head.renderOrder=72+i;
   container.add(shaft,head);
   return (length,size)=>{
    const r=(i?.37:.56)*size,hr=(i?1.66:1.99)*size,hl=(i?4.4:4.85)*size;
    shaft.scale.set(r,length-hl,r);shaft.position.y=(length-hl)/2;
    head.scale.set(hr,hl,hr);head.position.y=length-hl/2
   }
  });
  return (points,now,scale,color)=>{
   path(points,now,scale,color);
   const tip=points[now],length=tip?.length()||0;
   container.visible=length>1e-7;
   if(!container.visible)return;
   paint.color.set(color);
   container.quaternion.setFromUnitVectors(Y,tip.clone().normalize());
   const size=Math.min(length/6.2,clamp(4.45*cam.position.length()/H,.55,1.35));
   for(const render of parts)render(length,size)
  }
 }
 const lines=[series(),series(),series()];
 const origin=new T.Mesh(new T.SphereGeometry(.7,16,10),flat(0xf8ffff));
 origin.renderOrder=76;group.add(origin);
 const axes=new T.Group();group.add(axes);
 for(const [i,axis] of ['X','Y','Z'].entries()){
  const direction=V().setComponent(i,1);
  const geo=new T.BufferGeometry().setFromPoints([V(),direction.clone().multiplyScalar(radius)]);
  const line=new T.Line(geo,new T.LineBasicMaterial({color:0xe8f7ff,transparent:true,opacity:.58,depthTest:false,depthWrite:false}));
  line.renderOrder=65;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=64;
  const g=canvas.getContext('2d');g.font='bold 46px sans-serif';g.textAlign='center';
  g.lineWidth=8;g.strokeStyle='#051221';g.strokeText(axis,32,49);g.fillStyle='#e0f2ff';g.fillText(axis,32,49);
  const label=new T.Sprite(new T.SpriteMaterial({map:new T.CanvasTexture(canvas),transparent:true,depthTest:false,depthWrite:false}));
  label.position.copy(direction).multiplyScalar(radius+2.5);label.scale.set(4.4,4.4,1);label.renderOrder=66;
  axes.add(line,label)
 }
 function renderHistory(r,frame){
  const {on,kind,seconds,forecast}=config;
  group.visible=on;
  $('space').classList.toggle('vectorMode',on);
  $('vectorOpen').classList.toggle('sel',on);
  if(!on)return false;
  // Reference rotation at the current step places the whole history in
  // the same coordinate system as the displayed craft.
  group.quaternion.identity();
  if(config.frame==='body')group.quaternion.copy(craft.quaternion);
  if(config.frame==='inertial')group.quaternion.copy(frame);
  axes.visible=config.axes;
  const t=r.t,now=at(t),end=forecast?at(t+seconds):now;
  let start=at(t-seconds);
  if(rows[start].t<t-seconds-1e-6)start++;
  const before=Math.min(capacity,now-start),after=Math.min(capacity,end-now),samples=[];
  for(let i=0;i<before;i++)samples.push(rows[start+Math.floor((now-start)*i/before)]);
  samples.push(r);
  for(let i=1;i<=after;i++)samples.push(rows[now+Math.ceil((end-now)*i/after)]);
  const keys=list(kind),unit=fields[keys[0]][2];
  let peak=0;
  const data=keys.map(k=>samples.map(sample=>{
   const p=component(sample,k,config.frame);
   peak=Math.max(peak,p.length());return p
  }));
  const scale=peak?radius/peak:0;
  const past=t-rows[start].t,future=rows[end].t-t;
  const current=keys.map((k,j)=>({key:k,xyz:data[j][before].toArray(),magnitude:data[j][before].length()}));
  status={...config,t,unit,current,peak,scale,past,future,before,after};
  lines.forEach((line,i)=>line(data[i]||[],before,scale,fields[keys[i]]?.[1]||'#ffffff'));
  const span=n=>fmt(n,n<1&&n>0?2:c.dt<1?1:0)+' s';
  legend.innerHTML='<b>'+({light:'力の軌跡',actual:'公転速度',velocity:'速度差',position:'位置差',spin:'角速度',torque:'トルク'}[config.kind]||'力の軌跡')+' <small>'+frames[config.frame]+' · '+unit+'</small></b>'+
   current.map(({key,magnitude})=>'<span style="color:'+fields[key][1]+'"><i></i>'+fields[key][0]+(key==='solar'&&r.shade?'（食）':'')+'<strong>'+numeric(magnitude)+'</strong></span>').join('')+
   '<small><i></i>過去 '+span(past)+(forecast?'　<i class="prediction"></i>予測 '+span(future):'')+'</small>';
  return true
 }
 function apply(next){
  config={...config,...next};choose(0);dirty=true
 }
 function panel(){
  start('ベクトルの軌跡');
  const r=rows[at(time)];
  const options=(items,value)=>Object.entries(items).map(([k,n])=>'<option value="'+k+'" '+(k===value?'selected':'')+'>'+n+'</option>').join('');
  const kinds={light:'太陽光・人工波・合力',sum:'光と電波の合力',solar:'太陽光の力',beam:'人工波の力',force:'全外力（中心重力を除く）',torque:'合トルク',actual:'機体の公転速度',velocity:'目標との速度差',position:'目標との位置差',spin:'角速度'};
  body.innerHTML=btn('motionVector','移動ベクトルを読む　›','moEntry')+'<div class="sfGrid" id="vectorSettings">'+
   '<label class="sfField">物理量<select id="vectorKind">'+options(kinds,config.kind)+'</select></label>'+
   '<label class="sfField">座標系<select id="vectorFrame">'+options(frames,config.frame)+'</select></label>'+
   '<label class="sfField">片側の長さ（秒）<input type="number" id="vectorSeconds" min="'+c.dt+'" max="86400" step="any" value="'+Math.max(c.dt,config.seconds)+'"></label>'+
   '<label class="sfField">予測を破線で重ねる<input type="checkbox" id="vectorForecast" '+(config.forecast?'checked':'')+'></label>'+
   '<label class="sfField">XYZ 軸を表示<input type="checkbox" id="vectorAxes" '+(config.axes?'checked':'')+'></label></div>'+
   '<div id="vectorReadout"></div><p>重心からの矢印が現在値です。先端を結んだ実線は過去、破線は同じ条件で計算した予測です。どちらも保存中の計算範囲内を表示し、長い区間は片側最大 600 分割に間引きます。急な変化も計算点を直線で結びます。</p>'+
   '<p>表示区間内の最大値を基準に、すべての矢印と線を同じ倍率で拡大します。XYZ 軸は各軸の正方向にその基準長だけ伸びます。ゼロの矢印は表示しません。「波・推力」で波の重ね描きを切り替えられます。</p>';
  click('motionVector',()=>flight.motion.open());
  function refresh(){
   const k=$('vectorKind').value,f=$('vectorFrame').value,keys=list(k),unit=fields[keys[0]][2];
   $('vectorReadout').innerHTML='<h3>'+fmt(r.t,2)+' s　·　'+frames[f]+'　（'+unit+'）</h3>'+
    '<table><thead><tr><th>物理量</th><th>X</th><th>Y</th><th>Z</th><th>大きさ</th></tr></thead><tbody>'+
    keys.map(key=>{
     const p=component(r,key,f);
     return '<tr><td style="color:'+fields[key][1]+'">'+fields[key][0]+'</td>'+[...p.toArray(),p.length()].map(v=>'<td>'+numeric(v)+'</td>').join('')+'</tr>'
    }).join('')+'</tbody></table><p>'+descriptions[k]+'</p><p>'+frameNotes[f]+'</p>'
  }
  $('vectorKind').onchange=$('vectorFrame').onchange=refresh;refresh();
  foot.innerHTML='<small id="sfMessage"></small>'+btn('vectorOff','軌跡を隠す')+btn('vectorApply','3D に表示','primary');
  click('vectorOff',()=>{apply({on:false});closePanel()});
  click('vectorApply',()=>{
   const seconds=$('vectorSeconds').valueAsNumber;
   if(!(seconds>=c.dt&&seconds<=86400))return error(c.dt+' ～ 86400 秒で指定してください。');
   apply({on:true,kind:$('vectorKind').value,frame:$('vectorFrame').value,seconds,forecast:$('vectorForecast').checked,axes:$('vectorAxes').checked});
   closePanel()
  });
  body.scrollTop=0
 }
 click('vectorOpen',panel);click('vectorKey',panel);
 flight.vectorStatus=()=>config.on?status:{...config};
 flight.vectors=next=>{
  apply(next===false?{on:false}:{on:true,...next});draw();return flight.vectorStatus()
 };
 return {draw:renderHistory,active:()=>config.on}
})();
