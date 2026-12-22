/* Isolated, read-only optical comparison. Arrow directions and powers come
   from the passive load model. The scalar field is a separate visualization. */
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
 const initial=(angle%360+360)%360;
 angle=initial;
 let transparent=true,section=false,sweep=false,sectionY=8;
 function trial(shape){
  const result=test&&ArenaModel.solve(shape,test);
  return {shape,result};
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
  <button data-wi="transparent" aria-pressed="true">透過 ON</button>
  <button data-wi="section" aria-pressed="false">断面</button>
  <button data-wi="explode" aria-pressed="false">層を開く</button>
 </div>
 <div class="wiBody">
  <div class="wiStage">
  <div class="wiView">
   <canvas class="wiSpace" tabindex="0" aria-label="2層の位相板。ドラッグまたは矢印キーで回転、ホイール・ピンチまたはプラスとマイナスで拡大縮小"></canvas>
   <div class="wiHeading"><b>${cfg.ghz} GHz</b>　<span id="wiHeadingAngle"></span><small>照射 ${f(watts,2)} W　<span id="wiOrder"></span></small></div>
   <div class="wiActions"><button data-wi="reset" aria-label="視点を戻す" title="視点を戻す">↺</button></div>
   <div class="wiHint">ドラッグで回転・ピンチで拡大</div>
   <svg class="wiAxes" viewBox="-36 -36 72 72" aria-hidden="true">${['X','Y','Z'].map((axis,i)=>`<g fill="${['#ff9b85','#79ebcc','#8ccaff'][i]}"><line stroke="${['#ff9b85','#79ebcc','#8ccaff'][i]}"/><text>${axis}</text></g>`).join('')}</svg>
  </div>
  <div class="wiPlayback" role="group" aria-label="波のスロー再生">
   <button data-wi="pause" title="波の再生と停止"></button>
   <select id="wiRate" data-wi="rate" aria-label="波の再生速度" title="表示だけを減速。等速で毎秒1.05周期">
    <option value="1">等速</option><option value="0.5">1/2 倍</option>
    <option value="0.25">1/4 倍</option><option value="0.1">1/10 倍</option><option value="0.05">1/20 倍</option>
   </select>
   <button data-wi="step" title="停止中に1周期の1/24ずつ進める" aria-label="コマ送り。波の位相を15度進める">コマ送り</button>
   <span class="wiPhase" title="時間位相（1周期は360°）"><i aria-hidden="true"></i>位相 <b></b></span>
  </div>
  <div class="wiBeam">
   <label class="wiSlice" hidden>断面 Y　<output></output><input type="range" min="0" max="15" step="1" value="8" aria-label="断面のY座標"></label>
   <div class="wiDirection">
    <svg id="wiDial" viewBox="-52 -52 104 104" aria-label="進行方向。円周をドラッグして入射角を変更">
     <circle r="41" stroke="#53849c" fill="#091929"/>
     <path d="M-37 0H37M0 -37V37" stroke="#346177" stroke-dasharray="2 3"/>
     <path id="wiTicks" stroke="#7cb1cb" stroke-width="1.25"/>
     <g id="wiNeedle" fill="#78d8ff"><path d="M-1 27V-21H-5L0 -32L5 -21H1V27Z"/><circle cy="-41" r="4.8" stroke="#123f5c"/></g>
     <path id="wiNet" fill="#ffad55" d="M-1.6 0V-15H-5L0 -24L5 -15H1.6V0Z"/>
     <circle r="2.7" fill="#fff"/>
    </svg>
    <div class="wiSettings">
     <div class="wiLine"><label for="wiDegrees">入射角</label><div><input id="wiDegrees" aria-label="入射角（度）" type="number" inputmode="decimal" min="0" max="360" step=".1">°</div>
      <button data-wi="sweep" aria-pressed="false">自動回転</button><button data-wi="initial" title="最初の入射角に戻す">初期角</button>
     </div>
     <input id="wiAngle" aria-label="進行方向を変える" type="range" min="0" max="360" step=".1">
     <div class="wiStops">${[0,90,180,270,360].map((d,i)=>`<button data-angle="${d}">${d}° <span>${['+Z','+X','−Z','−X','+Z'][i]}</span></button>`).join('')}</div>
    </div>
   </div>
  </div></div>
  <div class="wiSide">
   <div class="wiReadings">${names.map((n,i)=>`<button aria-pressed="true" data-ray="${i}" style="--ink:${colors[i]}"><span>${n}</span><strong></strong></button>`).join('')}</div>
   <div class="wiXYZ">合力 XYZ　nN<b id="wiForce"></b></div>
   <div class="wiTime"><label>静止から <output></output> 秒後<input type="range" min="0" max="${duration}" step="1" value="${elapsed}" aria-label="経過秒数"></label>
    <div>速度 XYZ　mm/s</div><b></b>
   </div>
   <output class="wiMobileResult"></output><div class="wiExplain"></div>
  </div>
 </div>
 <small class="wiLegend"><i></i> 赤と青は電場の正負。内部は有限開口のスカラー波計算、外側は進行方向の模式図。角度変更はこの比較試験だけに反映します。</small>
 <details><summary>なぜ動く？　電力と運動量の内訳</summary><div class="wiMath"></div></details>`;
 host.replaceChildren(root);
 const back=host.parentElement?.querySelector('#waveBack');
 if(back) $('.wiTools').prepend(back);
 $('#wiTicks').setAttribute('d',Array.from({length:36},(_,i)=>{
  const a=TAU*i/36,x=Math.sin(a),y=-Math.cos(a),l=i%9?38:34;
  return 'M'+x*l+' '+y*l+'L'+x*40+' '+y*40;
 }).join(''));
 const angleInput=$('#wiAngle'),numberInput=$('#wiDegrees');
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
 // Far-field illustrations are clipped to the corresponding face. Their paths
 // use the actual incident ray and the most powerful transmitted direction.
 const movingBeams=new Map();
 function train(type,origin,dir,length,radius,strength,phase=0){
  let beam=movingBeams.get(type);
  if(!beam){
   const dims=V(),view=V();
   const material=new T.ShaderMaterial({
    uniforms:{dims:{value:dims},view:{value:view},period,lambda:{value:lambda},gain:{value:0},phase:{value:0}},
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`uniform vec3 dims;varying vec3 loc;void main(){loc=position*dims;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
     varying vec3 loc;
     uniform vec3 view,dims;
     uniform float period,lambda,gain,phase;
     void main(){
      vec3 reach=(mix(-dims,dims,step(vec3(0.),view))-loc)/
                 (view+mix(vec3(-1e-6),vec3(1e-6),step(vec3(0.),view)));
      float span=min(reach.x,min(reach.y,reach.z));
      float mid=clamp(-dot(loc.xy,view.xy)/max(1.e-5,dot(view.xy,view.xy)),0.,span);
      vec3 p=loc+view*mid;
      float q=dot(p.xy,p.xy)/(dims.x*dims.x);
      float s=p.z+dims.z;
      float a=cos(6.2831853*(s/lambda+phase-period));
      float taper=smoothstep(0.,.65,s)*smoothstep(0.,.65,dims.z-p.z);
      float w=exp(-3.25*q)*taper*smoothstep(0.,.8,span)*(1.-smoothstep(.95,.999,abs(view.z)));
      vec3 tint=a>0.?vec3(1.,.04,.15):vec3(.055,.20,1.);
      vec3 col=vec3(.053,.011,.082)+a*a*(.46+.54*a*a)*tint;
      gl_FragColor=vec4(col*w*gain,1.);
     }
    `
   });
   const o=mesh(branches[type],new T.BoxGeometry(2,2,2),material);
   o.renderOrder=2;beam={o,view,dims};
   movingBeams.set(type,beam);volumes.push(beam);
  }
  const {o,dims}=beam;
  dims.set(radius,radius,length*.5);
  // Fixed box dimensions are rebuilt in the shader via per-axis scale.
  o.scale.copy(dims);
  o.material.uniforms.phase.value=phase;
  o.material.uniforms.gain.value=strength;
  o.visible=true;
  o.position.copy(origin).addScaledVector(dir,length*.5);
  o.quaternion.setFromUnitVectors(up,dir);
 }
 // A fixed pool avoids shader/geometry churn when dragging through 360°.
 function vector(type){
  const outer=group();branches[type].add(outer);
  const mat=new T.MeshBasicMaterial({color:colors[type],transparent:true,depthWrite:false});
  const line=mesh(outer,new T.CylinderGeometry(1,1,1,9),mat);
  const head=mesh(outer,new T.ConeGeometry(1,1,18),mat);
  head.renderOrder=line.renderOrder=5;
  const pulse=type<3?mesh(outer,new T.SphereGeometry(1,10,8),
    new T.MeshBasicMaterial({color:0xffffff,transparent:true,depthWrite:false})):null;
  if(pulse)pulse.renderOrder=6;
  outer.visible=false;
  function show(origin,dir,length,width,alpha=1){
   outer.visible=true;
   outer.position.copy(origin);outer.quaternion.setFromUnitVectors(axis,dir);
   const cap=Math.min(width*7.2,length*.33),shaft=length-cap;
   mat.opacity=alpha;
   line.position.y=shaft*.5;line.scale.set(width,shaft,width);
   head.position.y=shaft+cap*.5;head.scale.set(width*3.25,cap,width*3.25);
   if(pulse){
    pulse.material.opacity=alpha;pulse.scale.setScalar(width*1.7);
    motion.push({dot:pulse,shaft});
   }
  }
  return {outer,show};
 }
 const arrows=[0,1,1,1,1,2,3,4].map(vector);
 // Data3DTexture has linear interpolation on all three axes, including on
 // phones without float filtering. Encode signed components symmetrically
 // around byte 128. The per-frame scale is undone before mapping to color.
 const fieldView=V(),sheet=cfg.gap*scale*.5;
 const volumeMaterial=new T.ShaderMaterial({
  transparent:true,depthWrite:false,blending:T.AdditiveBlending,
  uniforms:{period,look:{value:fieldView},ph:{value:null},gain:{value:1},
   halfZ:{value:sheet},planeZ:{value:sheet},overhang:{value:sheet},
   section:{value:false},slice:{value:0},zMap:{value:new T.Vector2()}},
  vertexShader:`varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
  fragmentShader:`
   varying vec3 p;
   uniform highp sampler3D ph;
   uniform vec3 look;
   uniform vec2 zMap;
   uniform float period,gain,halfZ,planeZ,overhang,slice;
   uniform bool section;
   float sampleE(vec3 r,vec2 phasor){
    float height=abs(r.z);
    float nz=.5+sign(r.z)*.25*(min(1.,height/planeZ)+max(0.,height-planeZ)/overhang);
    vec3 uv=vec3(.5+r.xy*.05,nz*zMap.x+zMap.y);
    vec2 amp=(texture(ph,uv).rg-vec2(128./255.))*gain;
    return dot(amp,phasor);
   }
   vec3 glow(float e){
    float power=1.-exp(-1.75*e*e);
    vec3 tint=e>0.?vec3(1.,.035,.136):vec3(.067,.236,1.);
    return tint*power+vec3(.45,.4,.5)*pow(power,6.);
   }
   void main(){
    vec3 dims=vec3(10.,10.,halfZ);
    vec3 origin=p*dims;
    vec3 reach=(mix(-dims,dims,step(vec3(0.),look))-origin)/
               (look+mix(vec3(-1e-6),vec3(1e-6),step(vec3(0.),look)));
    float span=max(0.,min(reach.x,min(reach.y,reach.z)));
    float phase=6.283185307*period;
    vec2 t=vec2(cos(phase),sin(phase));
    vec3 color=vec3(0.);
    if(section){
     // Show one exact Y sample through the selected row of cells.
     if(abs(look.y)<.0001)discard;
     float at=(slice-origin.y)/look.y;
     if(at<0.||at>span)discard;
     vec3 r=origin+look*at;
     color=glow(sampleE(r,t))*1.2;
    }else{
     // A narrow luminous central slab keeps the signed wavefronts legible
     // without drawing arbitrary particles or integrating opposite phases.
     float c=clamp(-dot(origin,look),0.,span);
     float a=max(0.,c-3.5),b=min(span,c+3.5);
     float weight=0.;
     for(int i=0;i<16;i++){
      float d=mix(a,b,(float(i)+.5)/16.);
      vec3 r=origin+look*d;
      float w=exp(-.45*(c-d)*(c-d));
      color+=glow(sampleE(r,t))*w;
      weight+=w;
     }
     color*=1.3*smoothstep(0.,.85,span)/max(.001,weight);
    }
    gl_FragColor=vec4(color,1.);
   }
  `
 });
 const field=mesh(scene,new T.BoxGeometry(2,2,2),volumeMaterial);
 field.renderOrder=3;
 let texture=null,sampleShape=null,sampleAngle=null;
 function updateVolume(shape,face,enabled){
  field.visible=enabled;
  if(!enabled)return;
  const u=volumeMaterial.uniforms;
  u.halfZ.value=face+sheet;u.planeZ.value=face;u.section.value=section;
  u.slice.value=(sectionY*4+2-31.5)*20/64;
  field.scale.set(10,10,face+sheet);
  if(sampleShape===shape&&sampleAngle===angle)return;
  const {amp,nx,ny,nz,peak}=WaveProbe.field({h:shape,angle,watts});
  if(!texture){
   texture=new T.Data3DTexture(new Uint8Array(amp.length),nx,ny,nz);
   texture.format=T.RGFormat;texture.type=T.UnsignedByteType;
   texture.minFilter=texture.magFilter=T.LinearFilter;texture.unpackAlignment=1;
   u.ph.value=texture;u.zMap.value.set((nz-1)/nz,.5/nz);
  }
  const bytes=texture.image.data,scalar=127/(peak||1);
  for(let j=0;j<amp.length;j++)bytes[j]=Math.round(amp[j]*scalar)+128;
  texture.needsUpdate=true;u.gain.value=255/scalar;
  sampleShape=shape;sampleAngle=angle;
 }
 const timeInput=$('.wiTime input');
 function velocity(){
  elapsed=Number(timeInput.value);
  const v=ArenaModel.at({load:selected.load,start:[0,0,0]},elapsed).v;
  $('.wiTime output').textContent=elapsed.toLocaleString('ja-JP');
  $('.wiTime b').textContent=components(v,4);
  buttons[4].querySelector('strong').textContent=f(mag(v),4)+' mm/s';
  const vector=arrows[7].outer;
  if(vector.visible||mag(selected.load.force)>1e-12){
   vector.visible=elapsed>0;
   vector.scale.y=elapsed/duration;
  }
 }
 const blank=new T.Matrix4().makeScale(0,0,0);
 const cover=[];
 layers.forEach((body,i)=>body.traverse(o=>{
  if(!o.material||o.isLine)return;
  cover.push({o,i,mat:o.material});
 }));
 // Outline the actual steps in the plate so that switching to glass keeps
 // the relief legible. Only the higher side of each shared edge is drawn.
 const ridges=layers.map((body,i)=>{
  const cells=body.children.find(o=>o.isInstancedMesh);
  const geo=new T.BufferGeometry();
  const pos=new T.BufferAttribute(new Float32Array(256*4*6),3);
  geo.setAttribute('position',pos);
  const lines=new T.LineSegments(geo,new T.LineBasicMaterial({
   color:i?0xfff2dd:0x97fcff,transparent:true,opacity:.24,depthWrite:false
  }));
  lines.renderOrder=4;lines.frustumCulled=false;body.add(lines);
  const matrix=new T.Matrix4();
  return function(){
   lines.visible=transparent;
   if(!transparent)return;
   let count=0;
   for(let k=0;k<256;k++){
    const x=k%16,y=k>>4;
    if(section&&y!==sectionY)continue;
    cells.getMatrixAt(k,matrix);
    const m=matrix.elements,u=m[12],v=m[13],z=m[14]+m[10];
    const lower=j=>cells.instanceMatrix.array[j*16+10]<m[10]-.06;
    const edge=(dx,dy)=>{
     pos.setXYZ(count++,u+.62*(dx-dy),v+.62*(dy+dx),z);
     pos.setXYZ(count++,u+.62*(dx+dy),v+.62*(dy-dx),z);
    };
    if(!x||lower(k-1))edge(-1,0);
    if(x===15||lower(k+1))edge(1,0);
    if(!y||section||lower(k-16))edge(0,-1);
    if(y===15||section||lower(k+16))edge(0,1);
   }
   pos.needsUpdate=true;geo.setDrawRange(0,count);
  };
 });
 let plateShape,plateView;
 function drawPlate(shape,face){
  const mode=[transparent,section,sectionY,face].join(':');
  if(shape===plateShape&&mode===plateView)return;
  plateShape=shape;plateView=mode;
  plate.render({h:shape},{layer:1,arrows:false});
  layers.forEach((body,i)=>body.position.z=(i?1:-1)*(face-sheet));
  for(const {o,mat} of cover){
   mat.transparent=transparent;mat.depthWrite=!transparent;
   mat.opacity=transparent?(section?.4:o.isInstancedMesh?.195:.055):1;
   o.renderOrder=transparent?1:0;
   if(section&&o.isInstancedMesh){
    for(let i=0;i<256;i++)if((i>>4)!==sectionY)o.setMatrixAt(i,blank);
    o.instanceMatrix.needsUpdate=true;
   }
  }
  ridges.forEach(update=>update());
  $('.wiSlice').hidden=!section;
  $('.wiSlice output').textContent=f((sectionY*4+2-31.5)*cfg.side/64,1)+' mm';
 }
 function display(){
  const {shape}=selected;
  if(selected.at!==angle){
   selected.load=WaveProbe.simulate({h:shape,angle,watts});
   selected.at=angle;
  }
  const L=selected.load,result=Math.abs(initial-angle)%360===0?selected.result:null;
  const face=expanded?4.22:transparent?2.37:sheet;
  drawPlate(shape,face);
  for(const {outer} of arrows)outer.visible=false;
  motion.length=0;
  for(const {o} of volumes)o.visible=false;
  updateVolume(shape,face,!!L.hit&&(transparent||expanded||section));
  const inDir=V(...L.incident),strength=Math.sqrt(watts/2*Math.abs(inDir.z));
  if(L.hit){
   const side=L.side,spot=V(...L.spot).multiplyScalar(1000*scale);
   const entry=spot.clone().add(V(0,0,-side*face)),exit=spot.clone().add(V(0,0,side*face));
   const ds=expanded?8.4:10.2;
   const first=entry.clone().addScaledVector(inDir,-ds);
   const phase=(-side*sheet*inDir.z-ds)/lambda;
   train(0,first,inDir,ds,7.7,Math.min(1.22,1.18*strength),phase);
   const lateral=V(-4.1*inDir.z,-3,4.1*inDir.x);
   arrows[0].show(first.clone().add(lateral),inDir,ds*.84,.109);
   const out=L.rays.filter(r=>r.k!==16),ref=L.rays.find(r=>r.k===16);
   if(ref)arrows[5].show(entry.clone().add(V(4,-3,-.45*side)),V(...ref.dir),ds*.67,.086);
   for(const [i,r] of out.slice(0,4).entries()){
    const dir=V(...r.dir),a=Math.sqrt(r.power/L.hit);
    if(i>0&&a<.13)continue;
    if(!i)train(1,exit,dir,ds,7.35,Math.min(1.25,strength*(.36+.84*a)));
    const base=exit.clone().add(V(i?-.85:-4,0,.25*side));
    arrows[i+1].show(base,dir,ds*(i?.48+.32*a:.91),i?.04+.058*a:.104,i?.34+.66*a:1);
   }
   if(mag(L.force)>1e-12){
    const d=V(...L.force).normalize(),gain=Math.min(1.05,Math.sqrt(mag(L.force)/1.5));
    arrows[6].show(exit.clone().add(V(2.1,-2.5,.28*side)),d,ds*gain,.133);
    arrows[7].show(exit.clone().add(V(4.95,-2,.28*side)),d,ds*gain,.08,.88);
   }
  }else if(watts&&!L.side){
   // A tangent wave misses an ideal zero-thickness aperture. Its
   // direction remains visible without drawing fictitious internal flux.
   const start=V(-11*L.incident[0],0,face+4.5);
   train(0,start,inDir,22,2.9,.62,0);
   arrows[0].show(start.clone().add(V(0,-2,2.5)),inDir,21,.101);
  }
  control('transparent').textContent=transparent?'透過 ON':'透過 OFF';
  control('transparent').setAttribute('aria-pressed',transparent);
  control('section').setAttribute('aria-pressed',section);
  $('#wiHeadingAngle').textContent=f(angle,1)+'°';
  $('#wiOrder').textContent=!L.side?'平行':L.side===1?'1層 → 2層':'2層 → 1層';
  $('#wiForce').textContent=components(L.force,4);
  $('#wiNeedle').setAttribute('transform','rotate('+angle+')');
  $('#wiNet').setAttribute('transform','rotate('+Math.atan2(L.fx,L.fz)*180/Math.PI+')');
  $('#wiNet').style.display=Math.hypot(L.fx,L.fz)>1e-12?'':'none';
  angleInput.value=angle;
  if(document.activeElement!==numberInput)numberInput.value=+angle.toFixed(1);
  for(const b of root.querySelectorAll('button[data-angle]'))b.setAttribute('aria-pressed',Number(b.dataset.angle)===angle);
  Object.assign(canvas.dataset,{angle,hit:L.hit,force:L.force.join(','),transparent,section});
  control('before').setAttribute('aria-pressed',selected===old);
  control('now').setAttribute('aria-pressed',selected===current);
  control('explode').setAttribute('aria-pressed',expanded);
  control('explode').textContent=expanded?'層を戻す':'層を開く';
  $('.wiHint').textContent=(section?'断面 XZ':transparent?'内部電場':'外観')+(face!==sheet?'　層間 ×'+f(face/sheet,1)+' 表示':'　ドラッグで回転');
  const verdict=$('.wiVerdict');
  verdict.textContent=result?(result.passed?'通過':result.reached?'逸脱':'時間切れ')+'　'+f(result.error,2)+' mm':'無重力の比較試験';
  verdict.style.color=result&&!result.passed?'var(--gold)':'var(--sea)';
  $('.wiMobileResult').textContent=verdict.textContent;
  $('.wiMobileResult').style.color=verdict.style.color;
  [L.hit,L.out,L.reflect,mag(L.force)].forEach((n,i)=>{
   buttons[i].querySelector('strong').textContent=f(n)+(i===3?' nN':' W');
  });
  velocity();
  const flow=L.rays.reduce((v,r)=>v.map((x,i)=>x+r.power*r.dir[i]),[0,0,0]);
  const input=scaled(L.incident,L.hit*1e9/C),output=scaled(flow,1e9/C);
  const axisIndex=Math.abs(L.fx)>=Math.abs(L.fy)?0:1,axisLabel=axisIndex?'Y':'X';
  const force=L.force[axisIndex];
  $('.wiExplain').textContent=!L.hit?!watts?'照射はオフです。':'板に平行な波は、厚みのない面の近似では受光せず、力はゼロです。':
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
   <p>等速は観察用に毎秒1.05周期まで遅くした表示です。波を停止すると「コマ送り」で1周期の1/24（位相15°）ずつ進めます。再生速度は表示だけに反映し、周波数・入射角・力・飛行時間は変わりません。</p>
   <small>51.2 mm 角の位相板を 5.6 mm 間隔に配置。赤青の縞は入射と最強の透過方向を低速で示す模式図です。矢印の起点と長さは見やすく調整し、透過は強いものから最大4本。円内の水色が入射、橙が合力の XZ 投影です。板内では2枚の薄い位相面が変える透過電場を角スペクトル法で計算し、中央の薄い領域を強調しています。断面では選んだ Y の近くの1面を表示。反射は矢印のみです。力は従来と同じ 4×4 セルごとの回折モデルで求めます。偏光や材料内の多重反射は省略しています。</small>`;
 }
 let yaw,pitch,zoom;
 const reset=()=>{yaw=section?0:.33;pitch=section?0:.235;zoom=1};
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
 function setSweep(active){
  sweep=active;control('sweep').setAttribute('aria-pressed',sweep);
  control('sweep').textContent=sweep?'回転停止':'自動回転';
 }
 let pending=false,spinMs=0;
 function aim(degrees){
  if(!Number.isFinite(degrees))return;
  setSweep(false);
  angle=Math.round(clamp(degrees,0,360)*10)/10;
  pending=true;
 }
 angleInput.oninput=()=>aim(angleInput.valueAsNumber);
 numberInput.onfocus=()=>setSweep(false);
 numberInput.oninput=()=>aim(numberInput.valueAsNumber);
 numberInput.onblur=()=>numberInput.value=+angle.toFixed(1);
 numberInput.onkeydown=e=>{if(e.key==='Enter')numberInput.blur()};
 for(const b of root.querySelectorAll('button[data-angle]'))b.onclick=()=>aim(+b.dataset.angle);
 const dial=$('#wiDial');
 function fromCircle(e){
  const r=dial.getBoundingClientRect(),x=e.clientX-r.x-r.width/2,y=e.clientY-r.y-r.height/2;
  if(Math.hypot(x,y)>5)aim((Math.atan2(x,-y)*180/Math.PI+360)%360);
 }
 dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);fromCircle(e)};
 dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))fromCircle(e)};
 control('sweep').onclick=()=>setSweep(!sweep);
 control('initial').onclick=()=>aim(initial);
 control('transparent').onclick=()=>{transparent=!transparent;display()};
 control('section').onclick=()=>{section=!section;reset();display()};
 $('.wiSlice input').oninput=e=>{sectionY=Number(e.target.value);display()};
 control('reset').onclick=reset;
 control('explode').onclick=()=>{expanded=!expanded;display()};
 control('before').onclick=()=>{if(old){selected=old;display()}};
 control('now').onclick=()=>{selected=current;display()};
 // A separate optical clock drives all wave shaders and propagation marks.
 // Neither the sweep controller nor the physical trial consumes this time.
 let waveCycles=0,waveRate=1;
 const phase=$('.wiPhase'),phaseText=phase.querySelector('b');
 function advanceWave(delta){
  waveCycles+=delta;
  // Keep the GPU argument within a single turn to retain phase precision.
  period.value=waveCycles%1;
  phase.dataset.cycles=String(waveCycles);
  const degrees=Math.floor(period.value*360+1e-7)%360;
  phase.style.setProperty('--phase',degrees+'deg');
  phaseText.textContent=degrees+'°';
 }
 control('rate').onchange=e=>waveRate=Number(e.target.value);
 control('step').onclick=()=>{if(paused)advanceWave(1/24)};
 function pause(){
  control('step').disabled=!paused;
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
  const unit=Math.min(w/30,h/(expanded?34:32))*zoom;
  camera.left=-(camera.right=w/(2*unit));camera.bottom=-(camera.top=h/(2*unit));
  camera.up.copy(up);
  camera.position.set(Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)).multiplyScalar(100);
  camera.lookAt(0,0,0);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  const ray=camera.getWorldDirection(V());
  for(const v of volumes)v.view.copy(ray).applyQuaternion(v.o.quaternion.clone().invert());
  fieldView.copy(ray);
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
  const dt=clamp(now-last,0,125);
  if(!paused)advanceWave(dt*.00105*waveRate);
  if(sweep){
   spinMs+=dt;
   if(spinMs>=50){angle=(angle+spinMs*.018)%360;spinMs=0;pending=true}
  }
  if(pending){pending=false;display()}
  last=now;
  for(const {dot,shaft} of motion)dot.position.y=(waveCycles*lambda)%shaft;
  view();raf=requestAnimationFrame(frame);
 }
 function cleanup(){
  if(closed)return;closed=true;
  cancelAnimationFrame(raf);texture?.dispose();dispose(scene);renderer.dispose();renderer.forceContextLoss();root.remove();
 }
 reset();advanceWave(0);pause();display();frame(performance.now());
 return cleanup;
}
