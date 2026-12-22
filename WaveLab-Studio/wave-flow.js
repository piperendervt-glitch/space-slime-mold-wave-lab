// Local body-frame view. Only the display clock advances here. A single WebGL
// context is reused, including when the inspection time or source changes.
const FlowView=(()=>{
 let gl,scene,eye,plate,field,shafts,phase,clock=0,ticking=0,paused=false;
 let az=.98,el=.48,zoom=1,spread=false,source='beam',data,group,rf,sol;
 let angle=0,playingFrame=0,manual=false,previous,anchors=[];
 const ui=id=>document.getElementById(id);
 const waveColors=['#ff675c','#628dff'],thrust='#ff9165',velocity='#73f4fc';
 function makeScene(){
  gl=new T.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true});
  gl.setClearColor(0x020a13,0);
  scene=new T.Scene();eye=new T.OrthographicCamera(-60,60,42,-42,.01,600);eye.up.set(0,0,1);
  const grid=new T.GridHelper(320,64,0x44627a,0x2b465e);
  grid.rotation.x=Math.PI/2;grid.position.z=-16;grid.material.transparent=true;grid.material.opacity=.23;
  scene.add(grid);
  phase={value:0};
  const geom=new T.BoxGeometry(1,1,1);
  field=new T.InstancedBufferAttribute(new Float32Array(512*2),2);
  geom.setAttribute('wave',field);
  const shader=new T.ShaderMaterial({
   uniforms:{phase},
   vertexShader:`
   attribute vec2 wave;
   varying vec2 uvw,samplePair;
   varying vec3 side;
   void main(){
    uvw=uv;samplePair=wave;side=normal;
    gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
   }`,
   fragmentShader:`
   varying vec2 uvw,samplePair;
   varying vec3 side;
   uniform float phase;
   void main(){
    vec2 rim=abs(2.*uvw-1.);
    float edge=smoothstep(.81,.99,max(rim.x,rim.y));
    float e=dot(samplePair,vec2(cos(phase),sin(phase)));
    float light=.5+.32*abs(side.z)+.14*side.x-.10*side.y;
    vec3 metal=vec3(.18,.28,.36)*light+edge*vec3(.23,.29,.31);
    vec3 field=mix(vec3(.14,.39,1.),vec3(1.,.18,.19),smoothstep(-.03,.03,e));
    gl_FragColor=vec4(metal+field*clamp(1.5*abs(e),0.,1.)*light,.84);
   }`,transparent:true,side:T.DoubleSide
  });
  plate=new T.InstancedMesh(geom,shader,512);plate.frustumCulled=false;plate.renderOrder=2;scene.add(plate);
  group=new T.Group();scene.add(group);
  const rect=new T.PlaneGeometry(1,1);
  shafts=Array.from({length:9},()=>{
   const mat=new T.ShaderMaterial({
    uniforms:{phase,waves:{value:8},gain:{value:1},sun:{value:0},toward:{value:0}},
    vertexShader:`
     varying vec2 p;
     void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
     varying vec2 p;
     uniform float waves,phase,gain,sun,toward;
     void main(){
      float x=p.x*2.-1.,u=mix(p.y,1.-p.y,toward);
      float a=6.2831853*(p.y-toward)*waves-phase;
      float f=cos(a);
      float env=exp(-3.5*x*x)*smoothstep(0.,.12,u)*(1.-smoothstep(.67,1.,u));
      float rim=pow(max(0.,1.-abs(abs(x)-.81)),100.);
      vec3 col=mix(vec3(.12,.32,1.),vec3(1.,.145,.17),smoothstep(-.28,.28,f));
      float bright=.10+.84*pow(abs(f),1.55);
      if(sun>.5){
       col=vec3(1.,.68,.20);
       bright=.17+.42*pow(.5+.5*cos(49.*x),11.)+.31*pow(.5+.5*cos(a),3.);
      }
      gl_FragColor=vec4(col,gain*(env*bright+.17*rim*(1.-u)));
     }`,
    depthWrite:false,depthTest:false,transparent:true,blending:T.AdditiveBlending,side:T.DoubleSide
   });
   const mesh=new T.Mesh(rect,mat);mesh.renderOrder=3;group.add(mesh);return mesh
  });
 }
 function updateShape(){
  const {sample:s,config:cfg,bits,env:e}=data;
  const top=s.beamIn[2]>0?0:1,scale=40/cfg.side;
  const mat=new T.Matrix4(),peak=Math.max(1e-12,...s.tiles.map(x=>x.power));
  for(let i=0;i<512;i++){
   const layer=i>>8,tile=(i>>4)%16,k=i%16,t=s.tiles[tile];
   const size=.46+bits[i]*Math.min(4,cfg.depth*scale);
   const x=(tile%4*4+k%4-7.5)*2.5,y=((tile>>2)*4+(k>>2)-7.5)*2.5;
   const z=(layer?1:-1)*((spread?10:clamp(cfg.gap*scale/2,1.5,5))+size*.5);
   mat.makeScale(2.34,2.34,size);mat.setPosition(x,y,z);plate.setMatrixAt(i,mat);
   const f=t.phases[layer===top?0:2],gain=rf?2.8*Math.sqrt(t.power/peak):0;
   field.setXY(i,gain*f[2*k],gain*f[2*k+1])
  }
  field.needsUpdate=plate.instanceMatrix.needsUpdate=true;
  anchors=[];
  shafts.forEach(m=>m.visible=false);
  const spot=V();s.tiles.forEach((v,i)=>spot.addScaledVector(V(...e.opt.nodes[i]),v.power));
  if(data.r.beam>0)spot.multiplyScalar(1000*scale/data.r.beam);
  spot.add(V(cfg.comX,cfg.comY,cfg.comZ).multiplyScalar(scale));
  function beam(slot,origin,dir,L,width,strength,sun,incoming,mark){
   const D=V(...dir).normalize(),obj=shafts[slot],u=obj.material.uniforms;
   obj.visible=true;obj.userData.direction=D;
   obj.position.copy(origin).addScaledVector(D,L*(incoming?-.5:.5));
   obj.scale.set(width,L,1);u.gain.value=strength;u.toward.value=+incoming;u.sun.value=+sun;
   u.waves.value=sun?5:clamp(L*cfg.ghz/(scale*299.792458),1,18);
   if(mark)anchors.push({o:origin,d:D,enter:incoming});
  }
  if(rf&&data.r.beam>0){
   const brightness=Math.min(1,Math.sqrt(data.r.beam/.05));
   beam(0,spot,s.beamIn,54,clamp(2*cfg.sigma*scale,12,38),brightness,false,true,true);
   s.paths.beam.slice(0,5).forEach((m,i)=>{
    const f=Math.sqrt(m.power/data.r.beam);
    beam(i+1,spot,m.dir,57,8+28*f,brightness*Math.min(1,1.7*f),false,false,!i)
   })
  }
  if(sol&&data.r.sun>0){
   const strength=Math.min(1,Math.sqrt(data.r.sun/.5))*(rf?.64:1),mark=!anchors.length;
   beam(6,V(),s.solarIn,58,34,strength,true,true,mark);
   s.paths.solar.forEach((m,i)=>beam(i+7,V(),m.dir,56,25,strength*Math.sqrt(m.power/data.r.sun),true,false,mark&&!i))
  }
  group.visible=!spread
 }
 function direction3D(){
  const a=eye.position.clone().normalize();
  for(let mesh of shafts)if(mesh.visible){
   const y=mesh.userData.direction,x=V().crossVectors(y,a);
   if(x.lengthSq()<1e-7)x.crossVectors(y,Math.abs(y.z)>.95?Y:Z);
   x.normalize();
   mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,V().crossVectors(x,y)))
  }
 }
 function draw(){
  const wrap=ui('flowStage');if(!wrap||!gl)return;
  const w=wrap.clientWidth,h=wrap.clientHeight;if(!w||!h)return;
  const dpr=Math.min(2,devicePixelRatio),W=Math.round(w*dpr),H=Math.round(h*dpr);
  const canvas=ui('flowInk'),ctx=canvas.getContext('2d');
  if(gl.domElement.width!==W||gl.domElement.height!==H||canvas.width!==W||canvas.height!==H){
   gl.setSize(W,H,false);canvas.width=W;canvas.height=H
  }
  eye.position.set(Math.sin(az)*Math.cos(el),-Math.cos(az)*Math.cos(el),Math.sin(el)).multiplyScalar(160);
  eye.lookAt(0,0,0);eye.rotateZ(.22);
  const half=(spread?34:43)/zoom;
  eye.top=half;eye.bottom=-half;eye.right=half*w/h;eye.left=-eye.right;eye.updateProjectionMatrix();
  direction3D();phase.value=angle;
  gl.render(scene,eye);
  ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);
  function point(p){let q=p.clone().project(eye);return [(q.x+1)*w/2,(1-q.y)*h/2]}
  function badge([x,y],t,col){
   ctx.font='600 11px "Segoe UI","Yu Gothic UI",sans-serif';ctx.textAlign='center';
   let len=ctx.measureText(t).width+12;
   x=clamp(x,len/2+5,w-len/2-5);y=clamp(y,14,h-14);
   ctx.fillStyle='#041121de';ctx.beginPath();ctx.roundRect(x-len/2,y-10,len,20,5);ctx.fill();
   ctx.fillStyle=col;ctx.fillText(t,x,y+4)
  }
  if(!spread){
   const com=V(data.config.comX,data.config.comY,data.config.comZ).multiplyScalar(40/data.config.side);
   const [ox,oy]=point(com);
   for(const a of anchors){
    let [x,y]=point(a.o.clone().addScaledVector(a.d,a.enter?-36:36));
    let [u,v]=point(a.o);
    if(Math.hypot(u-x,v-y)<23)continue;
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(y-v,x-u)+(a.enter?Math.PI:0));ctx.lineWidth=2;
    ctx.strokeStyle='#eef7ff';ctx.beginPath();ctx.moveTo(-5,-4);ctx.lineTo(0,0);ctx.lineTo(-5,4);ctx.stroke();ctx.restore();
    badge([x+(x>w/2?23:-23),y],a.enter?'入射':'出射','#fff')
   }
   function arrow(dir,length,col){
    const vec=V(...dir);if(!vec.length())return;
    let [x,y]=point(com.clone().addScaledVector(vec.normalize(),length)),l=Math.hypot(x-ox,y-oy);
    if(l<3)return;
    ctx.save();ctx.translate(ox,oy);ctx.rotate(Math.atan2(y-oy,x-ox));ctx.beginPath();
    const tip=Math.min(12,l*.43);
    ctx.moveTo(0,-1.9);ctx.lineTo(l-tip,-1.9);ctx.lineTo(l-tip,-5.5);ctx.lineTo(l,0);
    ctx.lineTo(l-tip,5.5);ctx.lineTo(l-tip,1.9);ctx.lineTo(0,1.9);ctx.closePath();
    ctx.lineWidth=2.6;ctx.strokeStyle='#071628';ctx.stroke();ctx.fillStyle=col;ctx.fill();ctx.restore()
   }
   arrow(data.relative,32,velocity);arrow(data.push,28,thrust);
   ctx.fillStyle='#fff';ctx.beginPath();ctx.arc(ox,oy,3.1,0,TAU);ctx.fill()
  }else{
   const first=data.sample.beamIn[2]>0?-1:1;
   for(let i=0;i<2;i++)badge(point(V(-19,-16,first*(i?-11:11))),i?'第2板の直後':'第1板の直後','#eaf5ff')
  }
  if(ui('flowSamples'))drawSamples()
 }
 function drawSamples(){
  const canvas=ui('flowSamples'),ctx=canvas.getContext('2d'),tiles=data.sample.tiles;
  const peak=Math.max(1e-12,...tiles.map(q=>q.power));
  ctx.clearRect(0,0,canvas.width,canvas.height);
  for(let j=0;j<3;j++)for(let t=0;t<16;t++){
   const f=tiles[t].phases[j],scale=Math.sqrt(tiles[t].power/peak);
   for(let k=0;k<16;k++){
    const val=scale*(f[k*2]*Math.cos(angle)+f[k*2+1]*Math.sin(angle));
    const x=j*232+(t%4*4+k%4)*12,y=(15-(t>>2)*4-(k>>2))*12;
    ctx.globalAlpha=.95;ctx.fillStyle='#0b2034';ctx.fillRect(x,y,11,11);
    ctx.globalAlpha=clamp(Math.abs(val)*3.8,0,1);ctx.fillStyle=waveColors[+(val<0)];ctx.fillRect(x,y,11,11)
   }
  }
  ctx.globalAlpha=1
 }
 function bind(stage){
  if(!gl)makeScene();
  stage.prepend(gl.domElement);
  let points=new Map(),distance=()=>{let [a,b]=points.values();return Math.hypot(a.x-b.x,a.y-b.y)};
  stage.onpointerdown=e=>{stage.setPointerCapture(e.pointerId);points.set(e.pointerId,e)};
  stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=e=>points.delete(e.pointerId);
  stage.onpointermove=e=>{
   let prev=points.get(e.pointerId);if(!prev)return;
   let old=points.size===2?distance():0;points.set(e.pointerId,e);
   if(old)zoom=clamp(zoom*distance()/old,.55,2.8);
   else if(points.size===1){az-=.011*(e.x-prev.x);el=clamp(el+.009*(e.y-prev.y),-1.5,1.5)}
   draw()
  };
  stage.onwheel=e=>{e.preventDefault();zoom=clamp(zoom*Math.exp(-e.deltaY*.001),.55,2.8);draw()};
  stage.onkeydown=e=>{
   if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','+','-'].includes(e.key))return;
   e.preventDefault();az+=.16*((e.key==='ArrowRight')-(e.key==='ArrowLeft'));
   el=clamp(el+.11*((e.key==='ArrowUp')-(e.key==='ArrowDown')),-1.5,1.5);
   zoom=clamp(zoom*1.1**((e.key==='+')-(e.key==='-')),.55,2.8);draw()
  };
 }
 function resetCamera(){az=.98;el=.48;zoom=1}
 function reset(r){
  resetCamera();spread=false;manual=false;paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  source=r.beam>0?'beam':r.sun>0?'solar':'both';playingFrame=0;angle=0
 }
 function stop(){cancelAnimationFrame(ticking);ticking=0;playingFrame=0}
 function loop(now){
  ticking=0;if(!ui('flowStage')||!dialog.open)return;
  const dt=Math.min(.12,Math.max(0,now-clock)*.001);clock=now;
  if(!paused&&!manual)angle=(angle+dt*4.9)%TAU;
  if(playingFrame&&now-previous>60){
   playingFrame=Math.min(last.t,playingFrame+(now-previous)*.03);previous=now;
   const i=at(playingFrame);
   if(i===rows.length-1||playingFrame>=last.t)playingFrame=0;
   if(i!==data.cursor){data.jump(i);return}
  }
  if(!manual&&!paused)draw();
  if(playingFrame||(!paused&&!manual))ticking=requestAnimationFrame(loop)
 }
 function startLoop(){
  draw();
  if(!ticking){if(!playingFrame)clock=performance.now();ticking=requestAnimationFrame(loop)}
 }
 function expose(ph,view){
  manual=ph!==null;
  if(manual)angle=ph;
  if(view)[az,el,zoom]=view;
  startLoop()
 }
 function compose({r,m,cursor,jump,compare,top,tag,box,stat,num,btn,pill}){
  const sample=WaveFlowCore.sample(env,h,r);
  rf=source!=='solar';sol=source!=='beam';
  const force=r.Fbeam.map((x,i)=>(rf?x:0)+(sol?r.Fsolar[i]:0));
  const push=P.rot(r.q,force,true),relative=P.rot(r.q,r.v,true);
  data={r,sample,push,relative,config:c,bits:h,env,cursor,jump};
  const f=norm(push)*1e9,accel=f/c.mass,power=(rf?r.beam:0)+(sol?r.sun:0);
  const move=norm(relative),proj=move?relative.reduce((s,v,i)=>s+v*push[i],0)*1e9/(c.mass*move):0;
  const turn=move?norm(P.cross(relative,push))*1e9/(move*c.mass):0;
  const rads=move&&f?Math.atan2(turn,proj)*360/TAU:null;
  const fmt=(v,d=3)=>num(v,d);
  const what=source==='both'?'光と電波':rf?'人工波':'太陽光';
  const variants=['beam','solar','both'],names=[c.ghz+' GHz','太陽光','両方'];
  const title=!power?'機体に波が届いていません':!f?'正味の力はゼロです':!move?'速度差が生まれる向き':turn<accel*1e-6?(proj<0?'速度差を小さくする力':'速度差を大きくする力'):'速度差の向きを変える力';
  const meaning=!power?(source==='solar'&&r.shade?'今は天体の影にいます。':'光源と時刻を変えてみましょう。'):'入射 '+fmt(power)+' W。'+(f?'波の運動量の差が橙の力を生みます。':'入射と出射の運動量が釣り合います。');
  const note=rads===null?(f?'速度差がゼロなので、角度はまだ定まりません。':'この光源による速度変化はありません。'):
   '力と速度差の角度は '+num(rads,1)+'°。'+(turn>accel*1e-6?'この力は速度差を'+(Math.abs(proj)<accel*1e-6?'ほぼ保ち':proj<0?'小さくし':'大きくし')+'ながら、向きを変えます。':'この力で速度差が'+(proj<0?'縮みます。':'広がります。'));
  const keys=variants.map((k,i)=>pill('flow_'+k,names[i],k===source)).join('');
  const run=playingFrame?'時間を停止':'時刻を進める';
  const stage='<div class="flowView"><div class="moSketch"><div id="flowStage" tabindex="0" aria-label="機体に対する波の流れ。ドラッグで回転、ピンチで拡大"><canvas id="flowInk"></canvas><small>低速 · 模式</small></div>'+
   '<div class="moSelect">'+keys+'</div></div>'+
   '<div class="moLegend">'+(spread?tag(waveColors[0],'正')+tag(waveColors[1],'負')+'<small>人工波の振幅</small>':tag(thrust,'波の力 →')+tag(velocity,'速度差 →'))+'</div></div>';
  const samples='<canvas id="flowSamples" width="656" height="192" aria-label="人工波の複素振幅から計算した3断面"></canvas><div class="flowLabels"><span>第1板の直後</span><span>第2板の直前</span><span>第2板の直後</span></div>';
  const insight=spread?'<h3>2枚の格子で波がどう変わる？</h3>'+samples+'<p>'+(r.beam?'左から順に、各板で位相がずれ、板の間で回折と干渉が起こります。赤と青は振幅の正負です。':'この時刻は人工波の入射がありません。')+'</p>':
    '<h3>'+title+'</h3><p>'+meaning+'</p>'+
    box(stat(what+'の力',fmt(f)+' nN',thrust),stat('速度差の大きさ',fmt(m.relativeSpeed)+' mm/s',velocity))+
    '<p>'+note+'</p>';
  const orders=sample.paths.beam.filter(m=>m.k!==0&&m.k!==16),dif=orders.reduce((a,b)=>a+b.power,0);
  const description='波の速度を落とし、各矢印を方向が分かる長さに拡大。白い印は波の進行方向です。灰色の格子は今の設計です。'+
    '人工波の赤と青は位相による正負、金色は太陽光。帯は入射と強い出射の上位5方向を示す模式図です。'+
    '3断面は飛行用2層モデルの複素振幅を区画ごとに入射電力の平方根で重み付けし、表示ごとに明るさを正規化しています。区画間で絶対位相を比較できません。全波解析や実測ではありません。';
  // Keep the canvas, focus and pointer capture while the clock is running.
  const existing=ui('flowStage');
  if(!existing){
   $('moCard').innerHTML=top(m)+'<div id="flowSplit" class="moSplit">'+stage+
    '<div class="moRead"><div class="flowTools">'+btn('flowSpread','層を開く')+btn('flowPause',paused?'波を再生':'波を停止')+btn('flowCenter','視点を戻す')+'</div><div id="flowInsight"></div>'+
    '<div class="moActions">'+btn('flowRun',run)+btn('flowTest','切って比較 ›','sel')+'</div></div></div>';
   bind(ui('flowStage'))
  }else{
   $('moCard').firstElementChild.outerHTML=top(m);
   const legend=$('flowSplit').querySelector('.moLegend');
   if(legend.dataset.spread!==String(spread)){
    legend.innerHTML=spread?tag(waveColors[0],'正')+tag(waveColors[1],'負')+'<small>人工波の振幅</small>':tag(thrust,'波の力 →')+tag(velocity,'速度差 →');
    legend.dataset.spread=String(spread)
   }
   variants.forEach(k=>{const el=ui('flow_'+k);el.classList.toggle('sel',source===k);el.setAttribute('aria-pressed',String(source===k))})
  }
  ui('flowSpread').textContent=spread?'波と力に戻る':'層を開く';
  ui('flowRun').textContent=run;
  ui('flowInsight').innerHTML=insight;
  const showBudget=$('moExtra').querySelector('details')?.open;
  $('moExtra').innerHTML='<p class="moHint">ドラッグで回転・ピンチで拡大。'+(spread?'層の間隔と凹凸を拡大しています。':'波は低速の模式表示。矢印の長さは別々に拡大。')+'光源の切替は表示だけに反映します。</p>'+
    '<details><summary>運動量の収支と表示の見方</summary><p>機体に働く力 ＝ 入ってくる運動量流 − 出ていく運動量流。電力を光速で割り、各波の向きに沿って足し引きします。吸収分は機体へ渡り、未解像散乱の正味の運動量はゼロと仮定します。</p>'+
    '<p>人工波の斜め回折 '+fmt(dif*1000,2)+' mW（'+orders.length+' 方向）。全光源・全出射方向で再計算した力と飛行計算の差は '+sample.residual.toExponential(2)+' nN です。</p>'+
    '<p>選んだ波による加速度 '+fmt(accel)+' µm/s²。'+(move?'速度差に対して平行方向 '+fmt(proj)+' µm/s²、直角方向 '+fmt(turn)+' µm/s²。':'')+'実際の軌道には他の外力や重力も働きます。水色は機体と目標の慣性速度の差です。</p><p>'+description+'</p></details>';
  if(showBudget)$('moExtra').querySelector('details').open=true;
  const refresh=()=>jump(cursor);
  variants.forEach(k=>click('flow_'+k,()=>{source=k;if(k==='solar')spread=false;refresh()}));
  click('flowCenter',()=>{resetCamera();draw()});
  click('flowSpread',()=>{spread=!spread;if(spread)source='beam';refresh()});
  click('flowPause',()=>{paused=!paused;manual=false;ui('flowPause').textContent=paused?'波を再生':'波を停止';startLoop()});
  click('flowRun',()=>{
   if(playingFrame)playingFrame=0;
   else{previous=performance.now();playingFrame=r.t||1e-9;if(r.t===last.t){playingFrame=rows[0].t||1e-9;jump(0);return}}
   ui('flowRun').textContent=playingFrame?'時間を停止':'時刻を進める';startLoop()
  });
  click('flowTest',()=>compare(source==='beam'?'noBeam':source==='solar'?'noSun':'dark'));
  updateShape();startLoop()
 }
 addEventListener('resize',()=>{if(dialog.open&&ui('flowStage'))draw()});
 dialog.addEventListener('close',stop);
 return {compose,reset,stop,expose}
})();
