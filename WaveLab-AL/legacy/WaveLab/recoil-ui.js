// Diffraction and a separate, gravity-free photon recoil test.
// The draft never mutates the source editor until the player adopts it.
function installRecoilLab(api){
 const el=k=>document.getElementById(k),dlg=el('rcLab'),viewer=el('viewer');
 const all=q=>Array.from(dlg.querySelectorAll(q)),scene=api.scene;
 const fmt=(x,p=2)=>Math.abs(x)>0&&Math.abs(x)<.00001?'≈0':x.toFixed(p);
 const length=v=>Math.hypot(...v),angle=x=>fmt(x,2)+'°',mm=x=>fmt(x,3)+' mm';
 const cyan='#71f3dc',warm='#ff9f68',ice='#91ccff',gray='#a0b7ce',rose='#ff8a80';
 const examples=[
  ['arcs','同心弧','入力位置を中心に弧を並べ、上方への放射を狙います。'],
  ['steerPlus','＋Y 偏向','波を＋Y 側に傾けます。機体は反対の −Y 側へ押されます。'],
  ['steerMinus','−Y 偏向','波を −Y 側へ。＋Y 偏向と機体が動く向きを比べましょう。'],
  ['fresnel','曲線集光','導波路と受信点までの距離を使い、中央付近で波の山をそろえます。'],
  ['split','二点分岐','受信点 A と C に向かう波を重ねた格子です。'],
  ['fork','フォーク','枝分かれした溝で位相を一周させ、渦状の波を狙います。'],
  ['chirp','可変ピッチ','X 方向に溝の間隔を変え、場所ごとに出射角を変えます。'],
  ['apodized','周辺減衰','縁の散乱を弱め、開口の端で強度が急変するのを抑えます。'],
  ['organic','有機格子','弧状の溝を不規則に変形した初期構造です。'],
  ['stripes','直線格子','等間隔の溝。扇状に広がる入力と位相が合う場所は限られます。'],
  ['random','ランダム','同じシードの不規則な構造を基準に比較します。'],
  ['flat','全面一様','全面を同じ振幅で開いた対照です。無放射とは異なります。']
 ];
 let base,draft,prior,mode,channel,shape,result,path,mark,ref,refMark,axis,opts,active,cut,job=0;
 let playing=false,frame=0,stamp=0,raf=0,plane=1,pending=false,wave=true,solid=false,trialName='',forward=true;
 const bind=(id,f)=>el(id).onclick=f;
 const names=['波と構造','出射分布','直進試験'];
 function select(key,val){
  for(const b of all('[data-'+key+']')){
   const on=b.dataset[key]===String(val);
   b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))
  }
 }
 function buttons(key,items){
  return items.map(([k,v])=>'<button data-'+key+'="'+k+'">'+v+'</button>').join('')
 }
 function layout(){
  dlg.innerHTML=`<div class="rcHead"><div><small>WAVE LAB</small><strong id="rcTitle">格子と直進試験</strong></div>
  <button id="rcDone" aria-label="閉じる">✕</button></div>
  <nav>${buttons('rcmode',names.map((s,i)=>[i,'0'+(i+1)+'　'+s]))}</nav>
  <section class="rcGrid">
   <div class="rcVisual">
    <div id="rcStage"><div id="rcMount"></div><canvas id="rcChart" hidden width="1000" height="680"></canvas>
    <div id="rcCaption"></div></div>
    <div id="rcScenes" class="rcLine"><button id="rcSolid">構造だけ</button><button id="rcWave">波を停止</button><button id="rcHome">視点を戻す</button></div>
    <div id="rcScrub" class="rcLine" hidden><button id="rcRun">再生</button><input type="range" min="0" max="240" step="1" aria-label="試験時刻" id="rcTime"><output id="rcT"></output><button id="rcPlane">Y–Z</button></div>
    <div id="rcRead"></div>
   </div>
   <div class="rcControls">
    <div id="rcSource" class="rcStrip"><b>格子の形</b><button id="rcOriginal">元の設計</button><button id="rcDemo">直進の見本</button></div>
    <div id="rcTiles">${buttons('rcpattern',examples.map(([k,s])=>[k,'<canvas width="128" height="84"></canvas>'+s]))}</div>
    <p id="rcHint"></p>
    <div class="rcStrip" id="rcLayerStrip"><b>物理NN</b>${buttons('rclayers',[[0,'なし'],[1,'1層'],[2,'2層'],[3,'3層']])}</div>
    <div id="rcSetup" hidden>
     <div class="rcStrip"><b>目標方向</b>${buttons('rctarget',[[0,'−Z 直進'],[1,'＋Y 20°'],[-1,'−Y 20°']])}</div>
     <div class="rcFields">
      <label>機体質量<select id="rcMass"><option value="1">1 g</option><option value="10" selected>10 g</option><option value="50">50 g</option></select></label>
      <label>給電電力<select id="rcPower"><option value="0">0 W</option><option value=".5">0.5 W</option><option value="1">1 W</option><option value="2" selected>2 W</option><option value="5">5 W</option></select></label>
      <label>放射時間<select id="rcCut"><option value="60">60 秒</option><option value="200">200 秒</option><option value="600" selected>600 秒</option></select></label>
      <label>姿勢・Y 軸<select id="rcSpin"><option value="0">固定</option><option value=".1">＋0.1°/s</option><option value=".3">＋0.3°/s</option><option value="-.3">−0.3°/s</option></select></label>
     </div>
     <div class="rcLine"><button id="rcFit">直進を学習</button><button id="rcBack">学習前に戻す</button></div>
     <p id="rcTraining" role="status"></p>
    </div>
    <div id="rcWhich" class="rcLine"><button id="rcPrev">‹ 前の格子</button><button id="rcNext">次の格子 ›</button></div>
    <button id="rcGo">この構造で直進試験 →</button>
   </div>
  </section>
  <div class="rcBottom"><button id="rcSave">結果 CSV</button><button id="rcAdopt">波動設計に反映</button></div>
  <details id="rcTheory"><summary>波の向き・反作用・試験の前提</summary>
  <p>導波路から格子に入り、受信面の側へ進む波を計算します。赤と青は電場の実部の正負。水色と緑の矢印は入力と受信面側の目印です。干渉縞の動きは、局所的なエネルギーの流れと一致しないことがあります。受信面は観測用で、放射を吸収しません。</p>
  <p>直進試験では送信源と電源を機体に載せ、導波路へ給電します。外へ放射した電磁波の運動量と逆向きに反作用が生じます。機体内部の給電に外力を加えません。放射を止めると得た速度で等速直線運動を続けます。</p>
  <p>初速ゼロ、重力・抵抗なし。姿勢は外部固定または指定角速度で、自由回転とトルクは解きません。600 秒後に目標方向へ 1 mm 以上進み、速度がある全標本で目標から 5° 以内なら合格です。判定は 2.5 秒刻みで、自己復元や軌道維持を意味しません。</p>
  <p>64×64 の連続振幅マスクと最大 3 枚の線形位相層。最終開口の角スペクトルを上半球に投影し、各方向の電力を光速で割って合成します。残りは内部吸収とし、排熱の正味の運動量はゼロと仮定します。反射・偏波・実導波路の結合効率や回路損失は未計算です。物理形状に対応する厳密な全波解析や実測ではありません。</p>
  <p>格子を選び直すと、手描きの固定セルを残して格子を再生成します。物理NNの層数を減らすと上の層は試案から外れます。採用するまでは元の設計を変更しません。</p></details>`;
 }
 function patternName(k){return examples.find(x=>x[0]===k)?.[1]||'編集形状'}
 function tiles(){
  for(const b of all('[data-rcpattern]')){
   const m=new WavePhysics({...draft.config,pattern:b.dataset.rcpattern,input:channel}),ctx=b.querySelector('canvas').getContext('2d');
   ctx.fillStyle='#091725';ctx.fillRect(0,0,128,84);
   for(let j=0;j<64;j++)for(let i=0;i<64;i++){
    const a=m.mask[(63-j)*64+i];ctx.fillStyle='rgb('+Math.round(34+162*a)+','+Math.round(49+176*a)+','+Math.round(64+172*a)+')';ctx.fillRect(i*2,Math.round(1.31*j),2,2)
   }
  }
 }
 function params(){
  const a=active*Math.PI/9;axis=[0,Math.sin(a),-Math.cos(a)];
  opts={watts:+el('rcPower').value,mass:+el('rcMass').value,spin:+el('rcSpin').value,cut:+el('rcCut').value,duration:600};
  cut=opts.cut
 }
 function compute(){
  params();result=Recoil.measure(draft,channel);path=Recoil.trace(result,opts);mark=Recoil.grade(path,axis);
  ref=prior?Recoil.trace(Recoil.measure(prior,channel),opts):null;refMark=ref?Recoil.grade(ref,axis):null
 }
 const stat=(label,value,color)=>'<div><small>'+label+'</small><b style="color:'+color+'">'+value+'</b></div>';
 const stats=(...items)=>'<div class="rcStats">'+items.join('')+'</div>';
 const xyz=(v,p=3)=>v.map(x=>Math.abs(x)<.5*10**(-p)?(0).toFixed(p):fmt(x,p)).join(' / ');
 function summary(){
  const measured=draft.config.mode==='em',layers=draft.phases.length;
  const tot=length(result.force)*opts.watts;
  const title=shape?patternName(shape):'元の設計';
  el('rcCaption').textContent=title+'　/　'+(layers?'NN '+layers+' 層':'単板')+'　·　入力 '+(channel+1)+'　·　'+draft.config.freq+(measured?' GHz':' kHz');
  let out='';
  if(mode<2){
   const p=draft.forward(channel).powers;
   out=stats(...p.map((x,i)=>stat('受信 '+('ABC'[i]),fmt(100*x)+'%',x===Math.max(...p)?cyan:gray)));
   out+='<p>'+(mode===0?'赤と青は波の正負です。導波路から格子へ入り、上の受信面へ進みます。ドラッグで回転できます。':
    '中心が真上の ＋Z、外周が水平です。各点は放射方向、白い輪は運動量の平均方向を示します。')+'</p>';
   if(mode===1)out+='<p>放射 '+fmt(100*result.fraction)+'%　｜　反作用 XYZ（nN / W）<br><strong>'+xyz(result.force,4)+'</strong></p>';
  }else{
   const zero=length(path.at(-1).v)<1e-14;
   out=stats(stat('600 秒での前進',mm(mark.along),ice),stat('最大の横ずれ',mm(mark.side),warm),stat('最大角度差',zero&&tot===0?'—':angle(mark.worst),mark.ok?cyan:rose))+
   '<div class="rcResult"><b style="color:'+(mark.ok?cyan:rose)+'">'+(mark.ok?'直進成功':!tot?'静止':mark.along<1?'距離不足':'角度超過')+'</b><span>目標へ 1 mm 以上・全区間 5° 以内</span></div>'+
   '<p id="rcNow"></p>';
   if(ref)out+='<p>学習前 → 現在　'+(opts.watts>0?angle(refMark.worst)+' → '+angle(mark.worst):'無給電')+'　／　横ずれ '+fmt(refMark.side)+' → '+fmt(mark.side)+' mm</p>'
  }
  el('rcRead').innerHTML=out;
  el('rcBack').disabled=!prior;
  el('rcTraining').textContent=(trialName?trialName+'　':'')+(layers?'格子を保ち、位相層だけを':'単板のため格子の振幅を')+'12回まで調整します。'+(opts.spin?'学習時は姿勢固定です。':'');
  el('rcFit').disabled=!opts.watts||pending;
  el('rcHint').textContent=shape?examples.find(x=>x[0]===shape)[2]:'今の編集内容を読み込みました。形を選ぶとここで試せます。';
  if(!measured)el('rcHint').textContent='音波モードでは格子と受信量を比較できます。電磁波の反作用は「直進の見本」で試せます。';
 }
 function show(k=mode){
  if(mode!==k)dlg.scrollTop=0;
  mode=k;pause();params();
  const em=draft.config.mode==='em';
  if(!em)mode=0;
  if(em)compute();else result={force:[0,0,0]};
  select('rcmode',mode);select('rcpattern',shape);select('rclayers',draft.phases.length);select('rctarget',active);
  all('[data-rcmode]').forEach(b=>b.disabled=!em&&b.dataset.rcmode!=='0');
  el('rcTitle').textContent=mode===2?'直進試験　機内送信・無重力':'格子と直進試験';
  el('rcMount').hidden=mode!==0;el('rcChart').hidden=mode===0;
  el('rcSetup').hidden=el('rcScrub').hidden=mode!==2;
  el('rcScenes').hidden=mode!==0;
  el('rcTiles').hidden=el('rcSource').hidden=el('rcHint').hidden=el('rcGo').hidden=mode===2;
  el('rcGo').disabled=!em;el('rcWhich').hidden=mode!==2;el('rcSave').disabled=!em;
  el('rcLayerStrip').hidden=mode===2;
  el('rcSolid').textContent=solid?'波を表示':'構造だけ';
  el('rcWave').textContent=wave?'波を停止':'波を再生';
  el('rcWave').disabled=solid;
  summary();
  if(!mode){
   scene?.mode(solid?'solid':'field');scene?.update(draft,draft.forward(channel));scene?.direction(true)
  }else if(mode===1)plotAngular();
  else {frame=240;paint()}
 }
 function canvas(){
  const g=el('rcChart').getContext('2d');
  g.setTransform(2,0,0,2,0,0);g.clearRect(0,0,500,340);
  const bg=g.createRadialGradient(250,165,5,250,165,295);bg.addColorStop(0,'#11273b');bg.addColorStop(1,'#050c16');g.fillStyle=bg;g.fillRect(0,0,500,340);
  const line=(pts,col,w=1,dash=[])=>{
   g.beginPath();g.setLineDash(dash);g.strokeStyle=col;g.lineWidth=w;
   pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.stroke();g.setLineDash([])
  };
  function circle(x,y,r,color,fill=false,w=1){
   g.beginPath();g.arc(x,y,r,0,2*Math.PI);g.lineWidth=w;
   if(fill){g.fillStyle=color;g.fill()}else{g.strokeStyle=color;g.stroke()}
  }
  const text=(x,y,str,color=gray,align='left',size=15)=>{
   g.font='600 '+size+'px "Segoe UI","Yu Gothic UI",sans-serif';g.textAlign=align;g.fillStyle=color;g.fillText(str,x,y)
  };
  return {g,line,circle,text}
 }
 function plotAngular(){
  const {g,line,circle,text}=canvas(),x=250,y=177,r=136;
  [1,.866,.5].forEach(t=>circle(x,y,t*r,'#385266'));
  line([[90,y],[410,y]],'#456479');line([[x,42],[x,313]],'#456479');
  text(13,23,'放射強度',ice);text(488,23,'相対値  /  dB',gray,'right');
  text(x,34,'＋Y',ice,'center');text(x,332,'−Y',ice,'center');text(78,y+6,'−X',ice);text(398,y+6,'＋X',ice);
  let peak=result.points.reduce((s,v)=>Math.max(s,v[3]),0);
  const ramp=['#254275','#286cba','#4dd1ec','#82f9d8','#f8e993','#ff996c','#fff7e0'];
  const rgb=t=>ramp[Math.min(6,Math.floor(7*t))];
  for(let j=0;j<7;j++){g.fillStyle=ramp[j];g.fillRect(463,77+(6-j)*23,9,23)}
  text(468,68,'0',gray,'center');text(466,258,'−35',gray,'center');
  if(!peak){text(x,y+8,'放射なし',gray,'center');return}
  for(const [u,v,,power] of [...result.points].sort((a,b)=>a[3]-b[3])){
   const t=1+10*Math.log10(power/peak)/35;
   if(t>0){g.globalAlpha=Math.min(1,.22+t);circle(x+u*r,y-v*r,2.7+4.5*t,rgb(t),true)}
  }
  g.globalAlpha=1;
  const o=result.outgoing,l=length(o),X=x+r*o[0]/l,Y=y-r*o[1]/l;
  circle(X,Y,10,'#07111a',false,3);circle(X,Y,10,'#fff',false,1.7);
  text(13,300,'平均方向',gray);text(13,322,'＋Z から '+angle(Math.acos(Math.min(1,o[2]/l))*180/Math.PI),cyan);
 }
 function paint(){
  if(mode!==2)return;
  const {g,line,circle,text}=canvas(),a=path[frame],i=plane,unit=i?'Y':'X';
  const extent=Math.max(1,...path.map(v=>length(v.p)),...(ref||[]).map(v=>length(v.p)));
  const top=57,scale=212/extent,from=[250,top];
  const p=v=>[250+v[i]*scale,top-v[2]*scale];
  const project=({p:v})=>p(v);
  for(let k=0;k<=8;k++)line([[28,top+k*27.75],[472,top+k*27.75]],'#20344a');
  for(let k=-7;k<=7;k++)line([[250+k*27.75,top],[250+k*27.75,top+222]],'#20344a');
  const target=axis.map(z=>z*extent),finish=p(target),dx=finish[0]-250,dy=finish[1]-top;
  g.beginPath();g.moveTo(...from);g.lineTo(250+dx-19.4,top+dy);g.lineTo(250+dx+19.4,top+dy);g.closePath();g.fillStyle='#6df2d713';g.fill();
  line([from,finish],'#83b9de',1.45,[5,5]);
  circle(...finish,8,'#83b9de');circle(...finish,3,'#83b9de',true);
  if(ref)line(ref.map(project),warm,2.5,[5,4]);
  line(path.map(project),'#79eee698',2,[3,5]);
  line(path.slice(0,frame+1).map(project),cyan,3);
  if(cut<600){const q=project(path[Math.round(240*cut/600)]);circle(...q,5,warm,true);text(q[0]+10,q[1]+4,'放射終了',warm)}
  const [x,y]=project(a);
  function vector(v,col,n){
   if(!length(v))return;
   const dx=v[i]*n/length(v),dy=-v[2]*n/length(v),d=Math.hypot(dx,dy);if(d<2)return;
   g.save();g.translate(x,y);g.rotate(Math.atan2(dy,dx));line([[0,0],[d,0]],col,2.5);line([[d-7,4],[d,0],[d-7,-4]],col,2.4);g.restore()
  }
  // A magnified side view of the two faces, independent of the position scale.
  g.save();g.translate(x,y);if(!i)g.rotate(opts.spin*a.t*Math.PI/180);
  g.fillStyle='#0d2330';g.strokeStyle='#e9f8ff';g.fillRect(-14,-4,28,8);g.strokeRect(-14,-4,28,8);
  for(let k=-12;k<=12;k+=4){g.fillStyle=cyan;g.fillRect(k-1,-6,2,4)}
  g.restore();
  vector(a.v,ice,25);vector(a.f,warm,15);
  text(15,24,length(a.f)?'放射中':length(a.v)?'放射停止・惰性飛行':'静止',length(a.f)?warm:ice);
  text(250,24,(shape?patternName(shape):'元の設計')+'  /  '+(draft.phases.length?'NN '+draft.phases.length+'層':'単板'),cyan,'center');
  text(484,25,(i?'Y–Z':'X–Z')+' 投影　'+mm(extent),gray,'right');
  text(18,48,'−'+unit);text(483,48,'＋'+unit,gray,'right');
  text(12,283,'−Z',ice);text(14,318,'━ 軌跡',cyan);text(107,318,'┄ 目標軸',ice);
  text(213,318,'→ 速度',ice);text(300,318,'→ 力',warm);if(ref)text(486,318,'┄ 学習前',warm,'right');
  el('rcTime').value=frame;el('rcT').textContent=Number(a.t.toFixed(1))+' 秒';
  el('rcNow').textContent='位置 XYZ　'+xyz(a.p)+' mm　／　速さ '+fmt(length(a.v),4)+' mm/s　／　力 '+fmt(length(a.f),3)+' nN'
 }
 function pause(){
  cancelAnimationFrame(raf);playing=false;el('rcRun').textContent='再生'
 }
 function play(){
  if(playing){pause();return}
  if(frame===240)frame=0;
  stamp=performance.now()-frame*40;playing=true;el('rcRun').textContent='停止';
  const tick=t=>{
   if(!dlg.open||mode!==2)return;
   frame=Math.max(0,Math.min(240,Math.floor((t-stamp)/40)));paint();
   if(frame===240)pause();else raf=requestAnimationFrame(tick)
  };
  raf=requestAnimationFrame(tick)
 }
 function change(k,next=mode){
  const d=draft.dump();d.pattern=k;d.input=channel;d.iteration=0;
  const fresh=new WavePhysics({...draft.config,input:channel,pattern:k});
  d.mask=d.mask.map((v,j)=>d.locks[j]?v:fresh.mask[j]);
  draft=new WavePhysics(d);shape=k;prior=null;trialName='';show(next)
 }
 function learn(){
  if(pending||!opts.watts)return;
  pause();pending=true;const id=++job;
  const target=axis.slice(),m=new WavePhysics(draft.dump()),source=draft;
  el('rcFit').disabled=true;el('rcTraining').textContent='放射の向きから形状を計算中…';
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
   if(id!==job||!dlg.open)return;
   try{
    const n=m.iteration;Recoil.train(m,channel,target,12);
    if(source!==draft||mode!==2||axis[1]!==target[1])return;
    trialName='更新 '+(m.iteration-n)+' 回。';
    if(n!==m.iteration){prior=source;draft=m}else trialName='更新なし。固定範囲を確認してください。';
   }finally{pending=false;if(id===job&&dlg.open){show();dlg.scrollTop=0}}
  }))
 }
 function saveRun(){
  const items=['time_s,x_mm,y_mm,z_mm,vx_mm_s,vy_mm_s,vz_mm_s,fx_nN,fy_nN,fz_nN,mass_g,watts,cut_s,spin_deg_s,goal_x,goal_y,goal_z,origin_pattern,phase_plates,input,frequency_GHz,iteration'];
  const which=examples.some(([k])=>k===draft.config.pattern)?draft.config.pattern:'custom';
  for(const {t,p,v,f} of path)items.push([t,...p,...v,...f,opts.mass,opts.watts,cut,opts.spin,...axis,which,draft.phases.length,channel+1,draft.config.freq,draft.iteration].join(','));
  api.save('LUNA60-Recoil.csv',new Blob([items.join('\r\n')],{type:'text/csv'}))
 }
 function open(){
  if(dlg.open)return;
  base=api.get();draft=new WavePhysics(base.model);prior=null;mode=0;shape='';active=0;trialName='';
  channel=base.channel;wave=base.playing;solid=false;plane=1;pending=false;
  layout();el('rcMount').appendChild(viewer);dlg.showModal();dlg.scrollTop=0;
  scene?.spin(false);scene?.view('home');tiles();show();
  bind('rcDone',()=>dlg.close());
  bind('rcOriginal',()=>{draft=new WavePhysics(base.model);shape='';channel=base.channel;prior=null;trialName='';tiles();show(0)});
  bind('rcDemo',()=>{
   draft=new WavePhysics({pattern:'steerPlus',layers:2});channel=1;shape='steerPlus';active=0;plane=1;prior=null;
   el('rcSpin').value=0;el('rcPower').value=2;el('rcMass').value=10;el('rcCut').value=600;el('rcPlane').textContent='Y–Z';
   trialName='＋Y 偏向と2層の見本。';tiles();show(2);play()
  });
  bind('rcSolid',()=>{solid=!solid;show(0)});
  bind('rcWave',()=>{wave=!wave;api.play(wave);el('rcWave').textContent=wave?'波を停止':'波を再生'});
  bind('rcHome',()=>scene?.view('home'));
  bind('rcGo',()=>{show(2);play()});
  bind('rcRun',play);bind('rcSave',saveRun);
  bind('rcPlane',()=>{plane=1-plane;el('rcPlane').textContent=plane?'Y–Z':'X–Z';paint()});
  bind('rcBack',()=>{if(prior){draft=prior;prior=null;trialName='';show()}});
  bind('rcFit',learn);
  const step=n=>{const k=examples.findIndex(q=>q[0]===shape);change(examples[(k<0?(n>0?0:examples.length-1):(k+n+examples.length)%examples.length)][0]);dlg.scrollTop=0};
  bind('rcPrev',()=>step(-1));bind('rcNext',()=>step(1));
  el('rcTime').oninput=e=>{pause();frame=+e.target.value;paint()};
  for(const node of all('select'))node.onchange=()=>{if(node.id==='rcSpin')plane=+node.value?0:1;el('rcPlane').textContent=plane?'Y–Z':'X–Z';show()};
  for(const node of all('[data-rcmode]'))node.onclick=()=>show(+node.dataset.rcmode);
  for(const node of all('[data-rctarget]'))node.onclick=()=>{active=+node.dataset.rctarget;show()};
  for(const node of all('[data-rcpattern]'))node.onclick=()=>change(node.dataset.rcpattern);
  for(const node of all('[data-rclayers]'))node.onclick=()=>{
   const layers=+node.dataset.rclayers;if(layers===draft.phases.length)return;
   draft=new WavePhysics({...draft.dump(),layers,iteration:0});prior=null;trialName='';tiles();
   if(['fresnel','split'].includes(shape))change(shape);else show()
  };
  bind('rcAdopt',()=>{
   const d=draft.dump();if(d.task==='limited')d.task='custom';
   finish();dlg.close();api.apply(d,channel)
  })
 }
 function finish(){
  if(!base)return;
  job++;pause();el('stage').prepend(viewer);api.play(base.playing);api.restore();base=null
 }
 dlg.addEventListener('close',finish);
 bind('rcOpen',open)
}
