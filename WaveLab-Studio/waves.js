// Incident phase animation and power-weighted outgoing modes. The finite-width ribbons
// indicate flux directions and a slowed clock, not a solution of the local near field.
let waveMode=1,visualPhase=null;
const waveCamera=()=>waveMode>0||vectorHUD.active(),photonScale=1e9/299792458;
const rays3=new T.Group(),sheet=new T.PlaneGeometry(1,1);
near.add(rays3);
function ribbon(){
 const material=new T.ShaderMaterial({
  uniforms:{cycles:{value:9},phase:{value:0},energy:{value:1},kind:{value:0},toward:{value:0}},
  vertexShader:'varying vec2 p; void main(){p=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
  fragmentShader:[
  'varying vec2 p; uniform float cycles,phase,energy,kind,toward;',
  'void main(){',
  'float x=2.*p.x-1.,z=p.y, l=mix(z,1.-z,toward);',
  'float v=cos(6.2831853*cycles*(z-toward)+phase);',
  'float a=exp(-3.3*x*x)*(1.-smoothstep(.69,1.,l))*smoothstep(0.,.05,l);',
  'vec3 ink=mix(vec3(.09,.38,1.),vec3(1.,.19,.18),smoothstep(-.26,.26,v));',
  'float band=.09+.88*pow(abs(v),1.85);',
  'if(kind>.5){ ink=vec3(1.,.71,.24);band=.11+.28*pow(.5+.5*v,3.)+.45*pow(.5+.5*cos(53.*x),16.); }',
  'float edge=pow(1.-abs(abs(x)-.82),65.);',
  'gl_FragColor=vec4(ink,energy*(a*band+.16*edge*(1.-l)));}',
  ].join('\n'),side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending});
 let beam=new T.Mesh(sheet,material);rays3.add(beam);return beam
}
const bands3=Array.from({length:9},ribbon);
function spray(i,origin,direction,L,width,period,alpha,solar,inward,phase){
 let mesh=bands3[i];mesh.visible=true;
 const y=direction.clone().normalize(),x=V().crossVectors(y,cam.position.clone().normalize());
 if(x.lengthSq()<1e-8)x.crossVectors(y,Math.abs(y.z)>.9?Y:Z);
 x.normalize();const z=V().crossVectors(x,y);
 mesh.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(x,y,z));
 mesh.position.copy(origin).addScaledVector(y,L*(inward?-.5:.5));mesh.scale.set(width,L,1);
 let u=mesh.material.uniforms;u.cycles.value=clamp(L/period,.2,23);u.phase.value=-phase;u.energy.value=alpha;u.kind.value=+solar;u.toward.value=+inward
}
function thrustArrow(color){
 let m=new T.MeshBasicMaterial({color,depthTest:false,depthWrite:false,transparent:true}),g=new T.Group();
 let shaft=new T.Mesh(new T.CylinderGeometry(.43,.43,1,10),m),tip=new T.Mesh(new T.ConeGeometry(2,5,16),m);
 shaft.renderOrder=60;tip.renderOrder=61;g.add(shaft,tip);rays3.add(g);
 return (dir,len)=>{
  g.visible=len>1e-4;if(!g.visible)return;
  shaft.position.y=(len-5)*.5;shaft.scale.y=len-5;tip.position.y=len-2.5;
  g.quaternion.setFromUnitVectors(Y,dir.clone().normalize())
 }
}
const redForce=thrustArrow(0xff6947),sunForce=thrustArrow(0xffc561),rfForce=thrustArrow(0x60f7f1);
const lightData=v=>P.loads(env,v.t,v.d,v.v,v.q,v.w,true);
function shadowName(v){return v.shadowBy==='jupiter'?'木星の影':v.shade?env.planet.name+'の影':c.solar?'日照':'太陽光 OFF'}
function drawRadiation(v,frame){
 let vectors=vectorHUD.draw(v,frame);
 rays3.visible=!!waveMode;
 $('space').classList.toggle('radiation',!!waveMode);$('waveToggle').classList.toggle('sel',!!waveMode);
 if(!waveMode)return;
 let phase=visualPhase??(performance.now()*.0056%TAU),a=lightData(v),ref=craft.quaternion;
 let s=V(...v.sunDir).negate().applyQuaternion(frame),b=V(...v.beamDir).applyQuaternion(frame);
 let B=waveMode!==3,S=waveMode!==2,src=V(...a.spot).multiplyScalar(1000*craft.scale.x).applyQuaternion(ref);
 const wavelength=299.792458/c.ghz*craft.scale.x,beamPeak=Math.min(1,Math.sqrt(v.beam/.7)),sunPeak=Math.min(1,Math.sqrt(v.sun/1.2));
 bands3.forEach(mesh=>mesh.visible=false);
 if(B&&v.beam>1e-10){
  spray(0,src,b,56,clamp(c.sigma*1.65*craft.scale.x,10,48),wavelength,.97*beamPeak,false,true,phase);
  let modes=a.rays.filter(o=>o.power>v.beam*.012).sort((x,y)=>y.power-x.power).slice(0,5);
  modes.forEach((m,i)=>{
   let f=Math.sqrt(m.power/v.beam);
   spray(i+1,src,V(...m.dir).applyQuaternion(ref),53-3*i,9+20*f,wavelength,beamPeak*Math.min(1,1.75*f),false,false,phase)
  })
 }
 if(S&&v.sun>1e-10){
  let normal=Z.clone().applyQuaternion(ref),mir=s.clone().reflect(normal);
  spray(6,craft.position,s,59,44,10,sunPeak,true,true,phase);
  if(c.reflect>0)spray(7,craft.position,mir,52,30,10,sunPeak*Math.sqrt(c.reflect),true,false,phase);
  if(c.reflect+c.sAbs<1)spray(8,craft.position,s,48,34,10,sunPeak*Math.sqrt(1-c.reflect-c.sAbs),true,false,phase)
 }
 if(vectors){
  // Use just one set of arrows with a common linear scale. Keep the phase
  // animation visible as context, even when studying a different quantity.
  for(const mesh of bands3)if(mesh.visible)mesh.material.uniforms.energy.value*=.67;
  sunForce(null,0);rfForce(null,0);redForce(null,0);
  return
 }
 const aS=V(...v.Fsolar).applyQuaternion(frame),aB=V(...v.Fbeam).applyQuaternion(frame),sum=V().addVectors(aS,aB);
 let mag=Math.max(aS.length(),aB.length(),sum.length()),len=v=>v.length()>1e-17?8+34*v.length()/mag:0;
 sunForce(aS,S?len(aS):0);rfForce(aB,B?len(aB):0);redForce(sum,B&&S?len(sum):0);
 $('radiationKey').innerHTML='<b>入射と出射 · 模式</b>'+
 (B?'<span style="color:#87f9fd"><i></i> '+(c.beam?fmt(c.ghz,1)+' GHz':'人工波 OFF')+'　'+fmt(norm(v.Fbeam)*1e9,2)+' nN</span>':'')+
 (S?'<span style="color:#ffcb77">☀ '+shadowName(v)+'　'+fmt(norm(v.Fsolar)*1e9,2)+' nN</span>':'')+
 (B&&S?'<span style="color:#ff896f">↗ 光と電波の合力　'+fmt(sum.length()*1e9,2)+' nN</span>':'<span>矢印 · 推力 nN</span>')
}
function waveSelect(n){waveMode=n;choose(0);dirty=true}
click('waveToggle',()=>waveSelect(+!waveMode));
click('radiationKey',()=>fluxPanel());click('fluxOpen',()=>fluxPanel());
function fluxPanel(){
 start('入射・出射と推力');
 let v=rows[at(time)],a=lightData(v),sol=norm(v.Fsolar)*1e9,rf=norm(v.Fbeam)*1e9;
 let force=V(...v.Fsolar).add(V(...v.Fbeam)),q=Q().fromArray(v.q),n=Z.clone().applyQuaternion(q);
 let u=V(...v.sunDir).negate(),b=V(...v.beamDir),pSum=V();
 let sum=0;
 for(let m of a.rays){sum+=m.power;pSum.addScaledVector(V(...m.dir).applyQuaternion(q),m.power)}
 pSum.addScaledVector(u,v.sun*(1-c.reflect-c.sAbs)).addScaledVector(u.clone().reflect(n),v.sun*c.reflect);
 let balance=V().addScaledVector(u,v.sun).addScaledVector(b,v.beam).sub(pSum).multiplyScalar(photonScale).sub(force.clone().multiplyScalar(1e9));
 const outSun=v.sun*(1-c.sAbs),energy=v.sun+v.beam-v.abs-outSun-sum-v.scattered;
 
 tabs.innerHTML=['非表示','両方','人工波','太陽光'].map((label,i)=>btn('lightMode'+i,label,waveMode===i?'sel':'')).join('');
 for(let i=0;i<4;i++)click('lightMode'+i,()=>{waveSelect(i);closePanel()});
 let cell=(name,w,out,f,col,desc)=>'<div style="color:'+col+'">'+name+'<strong>'+fmt(f,3)+' nN</strong><p>'+desc+'<br>入射 '+fmt(w,4)+' W<br>出射 '+fmt(out,4)+' W</p></div>';
 let app=(m)=>{let j=[0,1,-2,-1];return m.k===16?'鏡面反射':m.k===0?'直進 / 0 次':'回折 ('+j[m.k%4]+', '+j[m.k>>2]+')'};
 let total=force.clone().multiplyScalar(1e9),arr=[['太陽光',v.Fsolar],['人工波',v.Fbeam],['光と電波',force.toArray()],['気体抵抗',v.Fdrag],['全外力¹',v.F]];
 body.innerHTML='<p>'+env.planet.name+'周回　'+fmt(v.t,2)+' s　·　'+shadowName(v)+'　·　太陽距離 '+fmt(v.au,4)+' au</p><div class="sfBoxes">'+
 cell('太陽光 · 広帯域',v.sun,outSun,sol,amber,fmt(v.irradiance,2)+' W/m²')+
 cell('人工波 · '+c.ghz+' GHz',v.beam,sum,rf,'#78e8f9',c.beam?('波長 '+fmt(299.792458/c.ghz,2)+' mm'):'送信 OFF')+
 '</div>'+btn('motionFlux','この力でどう動く？　›','moEntry')+'<h3 style="color:'+coral+'">光と電波の合力　'+fmt(total.length(),4)+' nN</h3>'+
 '<table><tr><th>慣性系 nN</th><th>X</th><th>Y</th><th>Z</th></tr>'+arr.map(([name,v])=>'<tr><td>'+name+'</td>'+v.map(x=>'<td>'+fmt(x*1e9,3)+'</td>').join('')+'</tr>').join('')+'</table>'+
 '<p>¹ 天体重力を除いた力。各波の力は入射運動量流と出射運動量流の差です。無指向に散った成分の正味の運動量をゼロと仮定しています。</p>'+
 '<h3>人工波の出射方向と電力</h3><div id="orders">'+(a.rays.filter(m=>m.power>1e-14).sort((x,y)=>y.power-x.power).map(m=>'<div><span>'+app(m)+'</span><i><i style="width:'+100*m.power/v.beam+'%"></i></i><span>'+fmt(m.power*1e3,2)+' mW</span></div>').join('')||'機体に入射する人工波はありません。')+'</div>'+
 '<p>太陽光は紫外線・可視光・赤外線などを合計した光圧です。電波は外部装置からの照射です。木星の自然電波やプラズマは含みません。</p>'+
 '<h3>収支の確認</h3><p>吸収 '+fmt(v.abs,5)+' W　未解像散乱 '+fmt(v.scattered,5)+' W<br>エネルギー収支残差 '+Math.abs(energy).toExponential(2)+' W<br>運動量流の残差 '+balance.length().toExponential(2)+' nN</p>'+
 '<p>3D では太陽光を金、人工波の正負の位相を赤と青で示します。回折・反射・直進のうち入射の 1.2% 超の上位 5 方向を表示。位相は低速化し、波の幅・明るさ・矢印の長さを視認用に調整しています。色は電場強度の測定値ではありません。</p>';
 foot.innerHTML=btn('sunEdit','太陽光設定')+btn('beamEdit','外部照射')+btn('seeField','電場断面 · FDTD','primary');
 click('motionFlux',()=>flight.motion.open(1));click('sunEdit',()=>{settings();section(1)});click('beamEdit',()=>{settings();section(2)});click('seeField',()=>fieldPanel('after'));body.scrollTop=0;
 return {energy,impulse:balance.length(),sum}
}
flight.waves=(n,ph=null)=>{visualPhase=ph;waveSelect(n);draw()};
flight.flux=fluxPanel;

