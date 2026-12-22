/* Isolated, read-only optical comparison. Arrow directions and powers come
   from ClayPlate, not from the illustration or the predicted verdict. */
function inspectWaves(host,options){
 'use strict';
 let {h,initialH,angle,watts,mission,t}=options;
 const cfg=FlightPhysics.defaults, C=299792458, TAU=2*Math.PI, wavelength=299.792458/cfg.ghz;
 const V=(...a)=>new T.Vector3(...a),mag=a=>Math.hypot(...a),clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
 const f=(x,p=3)=>(Math.abs(x)<.5*10**(-p)?0:x).toFixed(p);
 const components=(v,p=3)=>v.map(x=>f(x,p)).join('　');
 const scaled=(v,k)=>v.map(x=>x*k);
 const test=mission?.target?{...mission,angle:angle??mission.angle,watts:watts??mission.watts}:null;
 angle=angle??mission?.angle??0; watts=watts??mission?.watts??2;
 const duration=test?.duration||2400;
 function trial(shape){
  const result=test&&ArenaModel.solve(shape,test);
  const load=result?.load||ClayPlate.simulate({h:shape,angle,watts});
  return {shape,result,load};
 }
 const current=trial(h),old=initialH?.length===512&&initialH.some((x,i)=>x!==h[i])?trial(initialH):null;
 let selected=current,elapsed=clamp(Math.round(t??Math.min(duration,current.result?.time??600)),0,duration);
 let expanded=false,paused=matchMedia('(prefers-reduced-motion: reduce)').matches;
 const names=['入射','透過','反射','合力','速度'];
 const colors=['#73cdff','#68fadb','#d2a1ff','#ffab57','#f3f9ff'];
 const root=document.createElement('div');
 root.className='waveInspect';
 const $=s=>root.querySelector(s);
 root.innerHTML=`
 <div class="wiTools">
  <div class="wiGroup" ${old?'':'hidden'}><button data-wi="before">投入時</button><button data-wi="now">現在</button></div>
  <output class="wiVerdict"></output>
  <button data-wi="explode" aria-pressed="false">層を開く</button>
 </div>
 <div class="wiBody">
  <div class="wiView">
   <canvas class="wiSpace" tabindex="0" aria-label="2層の位相板。ドラッグまたは矢印キーで回転、ホイール・ピンチまたはプラスとマイナスで拡大縮小"></canvas>
   <div class="wiHeading"><b>${cfg.ghz} GHz</b>　${f(angle,1)}°<small>照射 ${f(watts,2)} W</small></div>
   <div class="wiActions"><button data-wi="pause" title="波の再生と停止"></button><button data-wi="reset" aria-label="視点を戻す" title="視点を戻す">↺</button></div>
   <div class="wiHint">ドラッグで回転・ピンチで拡大</div>
   <svg class="wiAxes" viewBox="-36 -36 72 72" aria-hidden="true">${['X','Y','Z'].map((axis,i)=>`<g fill="${['#ff9b85','#79ebcc','#8ccaff'][i]}"><line stroke="${['#ff9b85','#79ebcc','#8ccaff'][i]}"/><text>${axis}</text></g>`).join('')}</svg>
  </div>
  <div class="wiSide">
   <div class="wiReadings">${names.map((n,i)=>`<button aria-pressed="true" data-ray="${i}" style="--ink:${colors[i]}"><span>${n}</span><strong></strong></button>`).join('')}</div>
   <div class="wiTime"><label>静止から <output></output> 秒後<input type="range" min="0" max="${duration}" step="1" value="${elapsed}" aria-label="経過秒数"></label>
    <div>速度 XYZ　mm/s</div><b></b>
   </div>
   <div class="wiExplain"></div>
  </div>
 </div>
 <small class="wiLegend"><i></i> 赤と青は電場の正負（模式図）。矢印は進行方向。数値を押すと表示を切替。</small>
 <details><summary>なぜ動く？　電力と運動量の内訳</summary><div class="wiMath"></div></details>`;
 host.replaceChildren(root);
 const buttons=[...root.querySelectorAll('[data-ray]')];
 const control=k=>$('[data-wi="'+k+'"]');
 const canvas=$('.wiSpace'),renderer=new T.WebGLRenderer({canvas,alpha:true,antialias:true});
 const camera=new T.OrthographicCamera(-1,1,1,-1,.1,250),scene=new T.Scene();
 const group=()=>new T.Group(),g=group(),plate=ClayPlate.create(T,g);
 const layers=g.children.filter(c=>c.children.some(a=>a.isInstancedMesh));
 const branches=names.map(()=>group());
 scene.add(g,...branches,new T.HemisphereLight(0xd9efff,0x83b5e0,1.7));
 function light(x,y,z,color,intensity){
  const l=new T.DirectionalLight(color,intensity);
  l.position.set(x,y,z);scene.add(l);
 }
 light(-6,-7,12,0xfff5dc,2.25);light(3,6,5,0x82dcff,1.9);
 const space=mesh(scene,new T.PlaneGeometry(2,2),new T.ShaderMaterial({
  depthWrite:false,depthTest:false,
  vertexShader:`varying vec2 q;void main(){q=position.xy;gl_Position=vec4(q,1.,1.);}`,
  fragmentShader:`varying vec2 q;void main(){
    float v=exp(-1.65*dot(q,q));
    gl_FragColor=vec4(vec3(.014,.039,.073)+v*vec3(.068,.121,.181),1.);
   }`
 }));
 space.frustumCulled=false;space.renderOrder=-10;
 const grid=new T.GridHelper(75,30,0x31637c,0x264757);
 grid.material.transparent=true;grid.material.opacity=.37;
 grid.rotation.x=Math.PI/2;grid.position.z=-14;scene.add(grid);
 const scale=20/cfg.side,lambda=scale*wavelength,period={value:0};
 const up=V(0,0,1),axis=V(0,1,0);
 const motion=[],volumes=[];
 function dispose(object){
  const resources=new Set();
  object.traverse(o=>{
   if(o.isInstancedMesh)o.dispose?.();
   if(o.geometry)resources.add(o.geometry);
   if(o.material)resources.add(o.material);
  });
  resources.forEach(r=>r.dispose());
 }
 function mesh(parent,geo,mat){
  const obj=new T.Mesh(geo,mat);parent.add(obj);return obj;
 }
 // Show a thin signed section through the beam centre, following the
 // orthographic camera. The wave travels along local +Z, s/lambda - f*t = const.
 // Each displayed mode has its own arbitrary phase origin. No interference
 // between these illustrative far-field beams is inferred.
 function train(parent,origin,dir,length,radius,strength){
  const dims=V(radius,radius,length*.5),view=V();
  const material=new T.ShaderMaterial({
   uniforms:{dims:{value:dims},view:{value:view},period,lambda:{value:lambda},gain:{value:strength}},
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   vertexShader:`
    varying vec3 loc;
    void main(){loc=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
   `,
   fragmentShader:`
    varying vec3 loc;
    uniform vec3 view,dims;
    uniform float period,lambda,gain;
    void main(){
     vec3 reach=(mix(-dims,dims,step(vec3(0.),view))-loc)/
                (view+mix(vec3(-1e-6),vec3(1e-6),step(vec3(0.),view)));
     float span=min(reach.x,min(reach.y,reach.z));
     float mid=clamp(-dot(loc.xy,view.xy)/max(1.e-5,dot(view.xy,view.xy)),0.,span);
     vec3 p=loc+view*mid;
     float q=dot(p.xy,p.xy)/(dims.x*dims.x);
     float s=p.z+dims.z;
     float a=cos(6.2831853*(s/lambda-period));
     float taper=smoothstep(0.,.95,s)*smoothstep(0.,1.65,dims.z-p.z);
     float w=exp(-3.85*q)*taper*smoothstep(0.,.8,span)*(1.-smoothstep(.95,.999,abs(view.z)));
     float b=a*a;
     vec3 tint=a>0.?vec3(1.,.03,.15):vec3(.042,.114,1.);
     vec3 col=vec3(.093,.021,.152)+b*(.32+.68*b)*tint;
     gl_FragColor=vec4(col*w*gain,1.);
    }
   `
  });
  const o=mesh(parent,new T.BoxGeometry(2*radius,2*radius,length),material);
  o.position.copy(origin).addScaledVector(dir,length*.5);
  o.quaternion.setFromUnitVectors(up,dir);o.renderOrder=2;
  volumes.push({o,view});
 }
 function arrow(type,origin,dir,length,width,alpha=1){
  const outer=group();branches[type].add(outer);
  outer.position.copy(origin);outer.quaternion.setFromUnitVectors(axis,dir);
  const mat=new T.MeshBasicMaterial({color:colors[type],transparent:true,opacity:alpha,depthWrite:false});
  const cap=width*7.2,shaft=length-cap;
  const line=mesh(outer,new T.CylinderGeometry(width,width,shaft,9),mat);
  line.position.y=shaft/2;
  const head=mesh(outer,new T.ConeGeometry(width*3.25,cap,18),mat);
  head.position.y=shaft+cap/2;
  head.renderOrder=line.renderOrder=4;
  if(type<3){
   const dot=mesh(outer,new T.SphereGeometry(width*1.85,10,8),new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:alpha}));
   dot.renderOrder=5;motion.push({dot,shaft});
  }
  return outer;
 }
 // A direct 4x4 Fourier sum samples the scalar field between the two
 // phase screens. Same normal-incidence propagation approximation and
 // cutoff as FlightPhysics.spectrum. Each tile is independently normalized.
 let field=null;
 function sampleGap(shape){
  const coords=[],fields=[],k=TAU/wavelength,phi=k*(cfg.n-1)*cfg.depth;
  for(let tile=0;tile<16;tile++){
   const modes=[];
   for(let j=0;j<16;j++){
    const u=[0,1,-2,-1][j%4],v=[0,1,-2,-1][j>>2];
    const z2=1-(u*u+v*v)*(4*wavelength/cfg.side)**2;
    if(z2<=0)continue;
    const phase=i=>TAU/4*(u*(i%4)+v*(i>>2));
    let a=0,b=0;
    for(let i=0;i<16;i++){
     const p=phi*shape[tile*16+i]-phase(i);
     a+=Math.cos(p)/16;b+=Math.sin(p)/16;
    }
    modes.push({a,b,phase,kz:k*Math.sqrt(z2)});
   }
   for(let i=0;i<16;i++)for(let r=1;r<10;r++){
    const z=r/10;
    let x=0,y=0;
    for(const m of modes){
     const p=m.phase(i)+m.kz*cfg.gap*z;
     x+=m.a*Math.cos(p)-m.b*Math.sin(p);
     y+=m.a*Math.sin(p)+m.b*Math.cos(p);
    }
    fields.push(x,y);
    coords.push(((tile%4)*4+i%4-7.5)*1.25,((tile>>2)*4+(i>>2)-7.5)*1.25,(z-.5)*(cfg.gap*scale+5.5));
   }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3));
  geo.setAttribute('amp',new T.Float32BufferAttribute(fields,2));
  const mat=new T.ShaderMaterial({
   transparent:true,depthWrite:false,blending:T.AdditiveBlending,
   uniforms:{period,pixels:{value:1}},
   vertexShader:`
    attribute vec2 amp;
    uniform float period,pixels;
    varying float value;
    void main(){
     float p=period*6.2831853;
     value=dot(amp,vec2(cos(p),sin(p)));
     gl_PointSize=pixels;
     gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
    }`,
   fragmentShader:`
    varying float value;
    void main(){
     vec2 q=gl_PointCoord-.5;
     vec3 c=value>0.?vec3(1.,.1,.25):vec3(.15,.33,1.);
     gl_FragColor=vec4(c,.43*value*value*exp(-22.*dot(q,q)));
    }`
  });
  field=new T.Points(geo,mat);field.renderOrder=2;scene.add(field);
 }
 const timeInput=$('.wiTime input');
 function velocity(){
  elapsed=Number(timeInput.value);
  const v=ArenaModel.at({load:selected.load,start:[0,0,0]},elapsed).v;
  $('.wiTime output').textContent=elapsed.toLocaleString('ja-JP');
  $('.wiTime b').textContent=components(v,4);
  buttons[4].querySelector('strong').textContent=f(mag(v),4)+' mm/s';
  const vector=branches[4].children[0];
  if(vector){
   vector.visible=elapsed>0;
   vector.scale.y=elapsed/duration;
  }
 }
 function display(){
  const {load:L,shape,result}=selected;
  plate.render({h:shape},{layer:1,arrows:false});
  const distance=expanded?2.75:0,face=cfg.gap*scale/2+distance;
  layers.forEach((body,i)=>body.position.z=i?distance:-distance);
  branches.forEach(b=>{dispose(b);b.clear()});
  motion.length=volumes.length=0;
  if(field){scene.remove(field);dispose(field);field=null}
  if(L.hit){
   const inDir=V(...L.incident),spot=V(...L.spot).multiplyScalar(1000*scale);
   const low=spot.clone().add(V(0,0,-face-.78)),high=spot.clone().add(V(0,0,face+.92));
   const ds=expanded?9:11.5;
   const start=low.clone().addScaledVector(inDir,-ds);
   train(branches[0],start,inDir,ds,6.5,1.12);
   arrow(0,start.clone().add(V(-3,-5,0)),inDir,ds*(.76-.28*Math.abs(inDir.x)),.102);
   const out=L.rays.filter(r=>r.k!==16),ref=L.rays.find(r=>r.k===16);
   if(ref)arrow(2,low.clone().add(V(4,-3,0)),V(...ref.dir),ds*.8,.091);
   for(const [i,r] of out.slice(0,4).entries()){
    const dir=V(...r.dir),a=Math.sqrt(r.power/L.hit);
    if(i>0&&a<.13)continue;
    if(!i)train(branches[1],high,dir,ds,6.15,.45+.75*a);
    const base=high.clone().add(V(i?-.8:-3.7,0,0));
    arrow(1,base,dir,ds*(i?.57+.32*a:1),i?.04+.058*a:.098,i?.34+.66*a:1);
   }
   if(mag(L.force)>1e-12){
    const d=V(...L.force).normalize();
    arrow(3,high.clone().add(V(2.8,-2,0)),d,ds*.95,.126);
    arrow(4,high.clone().add(V(5,-2,0)),d,ds,.092);
   }
   if(expanded)sampleGap(shape);
  }
  control('before').setAttribute('aria-pressed',selected===old);
  control('now').setAttribute('aria-pressed',selected===current);
  control('explode').setAttribute('aria-pressed',expanded);
  control('explode').textContent=expanded?'層を戻す':'層を開く';
  $('.wiHint').textContent=expanded?'層間を拡大表示・計算条件は同じ':'ドラッグで回転・ピンチで拡大';
  const verdict=$('.wiVerdict');
  verdict.textContent=result?(result.passed?'通過':result.reached?'逸脱':'時間切れ')+'　'+f(result.error,2)+' mm':'無重力の比較試験';
  verdict.style.color=result&&!result.passed?'var(--gold)':'var(--sea)';
  [L.hit,L.out,L.reflect,mag(L.force)].forEach((n,i)=>{
   buttons[i].querySelector('strong').textContent=f(n)+(i===3?' nN':' W');
  });
  velocity();
  const flow=L.rays.reduce((v,r)=>v.map((x,i)=>x+r.power*r.dir[i]),[0,0,0]);
  const input=scaled(L.incident,L.hit*1e9/C),output=scaled(flow,1e9/C);
  const axisIndex=Math.abs(L.fx)>=Math.abs(L.fy)?0:1,axisLabel=axisIndex?'Y':'X';
  const force=L.force[axisIndex];
  $('.wiExplain').textContent=!L.hit?'照射がないため、静止した個体は動きません。':
   Math.abs(force)<.0005?'横力はほぼゼロ。入射と出射の横方向の運動量がほぼ釣り合います。':
   axisLabel+'方向の運動量流は入射 '+f(input[axisIndex])+'、出射 '+f(output[axisIndex])+' nN。差の '+f(force)+' nN が個体を'+(force>0?'＋':'−')+axisLabel+' 側に加速します。';
  const powers=[L.out,L.reflect,L.abs,L.scatter],labels=['透過','反射','吸収','未解像の散乱'];
  const tints=[colors[1],colors[2],'#ffb970','#7c92ac'];
  $('.wiMath').innerHTML=`
   <div>板に届く ${f(L.hit)} W　／　板の外 ${f(watts-L.hit)} W</div>
   <div class="wiBar">${powers.map((n,i)=>`<span style="width:${100*n/(L.hit||1)}%;background:${tints[i]}"></span>`).join('')}</div>
   <div class="wiSplit">${powers.map((n,i)=>`<span style="color:${tints[i]}">${labels[i]}　${f(n)} W</span>`).join('')}</div>
   <p>波の進む向きが変わると、入射と出射の運動量流の差が板に残ります。力は各方向の電力に進行方向の単位ベクトルを掛け、入射から全透過・反射を引いて光速で割った値です。未解像の散乱と吸収後の再放射は正味の運動量をゼロと仮定しています。</p>
   <div class="wiVectors">${[['入射 XYZ',input],['出射 XYZ',output],['合力 XYZ',L.force]].map(([n,v])=>`<div>${n}<b>${components(v,4)}　nN</b></div>`).join('')}</div>
   <p>静止から ${ArenaModel.MASS_G} g の個体を無重力・真空・姿勢固定で追尾照射する比較です。力を質量で割ると加速度。速度は初速に加速度を時間積分した変化を加えたものです。ここでは初速がゼロなので、照射中は合力と速度が同じ向きです。真空では力が消えても得た速度は残ります。軌道上の速度は含みません。</p>
   <small>51.2 mm 角の位相板を 5.6 mm 間隔に配置。赤青の縞は入射と最強の透過方向を低速で示す模式図です。矢印の起点と長さは見やすく調整し、透過は強いものから最大4本。速度の矢印はこの試験内の経過時間に比例します。層を開いたときの点は各 4×4 タイルを垂直入射・同振幅とした層間の相対電場。タイル間干渉と偏光は含みません。</small>`;
 }
 let yaw,pitch,zoom;
 const reset=()=>{yaw=.425;pitch=.30;zoom=1};
 function change(a,b,z=1){
  yaw-=a*.009;pitch=clamp(pitch+b*.009,-1.5,1.5);zoom=clamp(zoom*z,.55,3.5);
 }
 const fingers=new Map();
 canvas.onpointerdown=e=>{
  if(e.button!==0)return;
  fingers.set(e.pointerId,[e.clientX,e.clientY]);canvas.setPointerCapture(e.pointerId);
 };
 canvas.onpointermove=e=>{
  const a=fingers.get(e.pointerId);if(!a)return;
  const x=e.clientX,y=e.clientY;
  if(fingers.size===1)change(x-a[0],y-a[1]);
  if(fingers.size===2){
   const b=[...fingers.values()].find(v=>a!==v);
   const d=Math.hypot(a[0]-b[0],a[1]-b[1]);
   if(d>5)change(0,0,Math.hypot(x-b[0],y-b[1])/d);
  }
  fingers.set(e.pointerId,[x,y]);
 };
 canvas.onlostpointercapture=canvas.onpointerup=canvas.onpointercancel=e=>fingers.delete(e.pointerId);
 canvas.onwheel=e=>{e.preventDefault();change(0,0,Math.exp(-e.deltaY*.0016))};
 canvas.onkeydown=e=>{
  const args={ArrowLeft:[-9,0],ArrowRight:[9,0],ArrowUp:[0,9],ArrowDown:[0,-9],'+':[0,0,1.12],'-':[0,0,.89]}[e.key];
  if(args){e.preventDefault();change(...args)}
 };
 control('reset').onclick=reset;
 control('explode').onclick=()=>{expanded=!expanded;display()};
 control('before').onclick=()=>{if(old){selected=old;display()}};
 control('now').onclick=()=>{selected=current;display()};
 function pause(){
  control('pause').textContent=paused?'▶ 波を再生':'Ⅱ 波を停止';
 }
 control('pause').onclick=()=>{paused=!paused;pause()};
 timeInput.oninput=velocity;
 buttons.forEach((b,i)=>b.onclick=()=>{
  branches[i].visible=!branches[i].visible;b.setAttribute('aria-pressed',branches[i].visible);
 });
 const axes=[...root.querySelectorAll('.wiAxes g')];
 function view(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  if(!w||!h)return;
  const ratio=Math.min(2,devicePixelRatio||1);
  if(canvas.width!==Math.floor(w*ratio)||canvas.height!==Math.floor(h*ratio)){
   renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);
  }
  const unit=Math.min(w/30,h/31)*zoom;
  camera.left=-(camera.right=w/(2*unit));camera.bottom=-(camera.top=h/(2*unit));
  camera.up.copy(up);
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)).multiplyScalar(100);
  camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const ray=camera.getWorldDirection(V());
  for(const v of volumes)v.view.copy(ray).applyQuaternion(v.o.quaternion.clone().invert());
  if(field)field.material.uniforms.pixels.value=unit*1.15*ratio;
  for(const [i,el] of axes.entries()){
   const v=V().setComponent(i,1).applyQuaternion(camera.quaternion.clone().invert());
   const line=el.firstElementChild,text=el.lastElementChild;
   line.setAttribute('x2',v.x*21);line.setAttribute('y2',-v.y*21);
   text.setAttribute('x',v.x*29);text.setAttribute('y',-v.y*29);
  }
  renderer.render(scene,camera);
 }
 let raf=0,last=performance.now(),closed=false;
 function frame(now){
  if(closed)return;
  if(!root.isConnected){cleanup();return}
  if(!paused)period.value=(period.value+clamp(now-last,0,80)*.00135)%4096;
  last=now;
  for(const {dot,shaft} of motion)dot.position.y=(period.value*lambda)%shaft;
  view();raf=requestAnimationFrame(frame);
 }
 function cleanup(){
  if(closed)return;closed=true;
  cancelAnimationFrame(raf);dispose(scene);renderer.dispose();renderer.forceContextLoss();root.remove();
 }
 reset();pause();display();frame(performance.now());
 return cleanup;
}
