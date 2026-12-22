// Laboratory controls shared by the stand-alone editor and Studio.
const BenchPanel=(()=>{
 const $=k=>document.getElementById('be'+k),q=s=>Array.from($('Lab').querySelectorAll(s));
 const round=(x,n=1)=>x==null?'—':Number(x.toFixed(n)).toFixed(n);
 const degrees=(x,n=1)=>x==null?'—':round(x,n)+'°';
 const length=v=>Math.hypot(...v);
 const btn=(k,t)=>'<button id="be'+k+'">'+t+'</button>';
 const lines=(data,pairs)=>pairs.map(([k,v])=>'<button data-'+data+'="'+k+'">'+v+'</button>').join('');
 function dial(id,title){
  // Y–Z projection. A rightward drag selects +Y; up is +Z.
  const key='angle'+id;
  return `<div class="bmDirection"><div class="bmCompass">
   <svg data-compass="${id}" viewBox="0 0 120 120" role="slider" tabindex="0" aria-label="照射 ${id} の入射角" aria-valuemin="0" aria-valuemax="360">
    <circle cx="60" cy="60" r="42" fill="#091621" stroke="#3d6179"/>
    <circle cx="60" cy="60" r="36" fill="none" stroke="#314e65" stroke-width="5" stroke-dasharray="1 8.425"/>
    <path d="M23 60H97M60 23V97" stroke="#284053"/>
    <path d="M37 61H83" stroke="#afbbca" stroke-width="3"/>
    <text x="60" y="12">0°</text><text x="110" y="63">90°</text>
    <text x="60" y="118">180°</text><text x="10" y="63">270°</text>
    <g id="beNeedle${id}"><path d="M60 92V22" stroke="#7eeedb" stroke-width="2.2"/>
     <path d="M60 18L53 31L60 28L67 31Z" fill="#69f7dc"/>
     <circle cx="60" cy="18" r="4.5" fill="#cbfff8" stroke="#45baa8"/></g>
    <circle cx="60" cy="60" r="3" fill="#f9d496"/>
   </svg>
  </div><div class="bmRingTools">
   <label>${title}<span><input type="number" min="-360" max="360" step="1" id="be${key}" aria-label="入射角 ${id} 度"> °</span></label>
   <input id="beArc${id}" type="range" min="0" max="360" step="1" aria-label="角度スライダー ${id}">
   <div class="bmSnap">${[0,90,180,270].map(v=>'<button data-snap="'+id+v+'">'+v+'°</button>').join('')}</div>
   <small id="beFace${id}"></small></div></div>`
 }
 function drawDial(id,v){
  const a=v<0?v+360:v;
  $('Needle'+id).setAttribute('transform','rotate('+a+' 60 60)');
  $('Needle'+id).parentNode.setAttribute('aria-valuenow',a);
  $('Arc'+id).value=a;
  const f=ExternalLab.powerFactor(v);
  $('Face'+id).textContent=(!f?'真横':a>90&&a<270?'裏面から':'表面から')+'　実効 '+round(f*+$('watts'+id).value,2)+' W'
 }
 function bindDial(id,onAngle){
  const area=$('Needle'+id).parentNode,num=$('angle'+id),range=$('Arc'+id);
  let pointer=null,pending=null,last=0;
  function change(x,release=false){
   const value=Math.min(360,Math.max(-360,Math.round(x)));
   num.value=value;drawDial(id,value);clearTimeout(pending);
   const flush=()=>{last=performance.now();onAngle(id,value)};
   if(release||performance.now()-last>140)flush();else pending=setTimeout(flush,145)
  }
  function move(e,done=false){
   if(e.pointerId!==pointer)return;
   const b=area.getBoundingClientRect(),dx=e.clientX-b.left-b.width/2,dy=e.clientY-b.top-b.height/2;
   if(Math.hypot(dx,dy)>4)change((Math.atan2(dx,-dy)*180/Math.PI+360)%360,done)
  }
  area.onpointerdown=e=>{
   if(pointer!==null||e.button!==0)return;
   pointer=e.pointerId;area.setPointerCapture(pointer);move(e)
  };
  area.onpointermove=e=>move(e);
  area.onpointerup=e=>{move(e,true);pointer=null};
  area.onpointercancel=area.onlostpointercapture=()=>{pointer=null};
  area.onkeydown=e=>{
   const by=e.shiftKey?15:1,step={ArrowUp:by,ArrowRight:by,ArrowDown:-by,ArrowLeft:-by}[e.key];
   if(step){e.preventDefault();change((+range.value+step+360)%360,true)}
  };
  for(const b of q('[data-snap^="'+id+'"]'))b.onclick=()=>change(+b.dataset.snap.slice(1),true);
  num.oninput=()=>{if(num.value)drawDial(id,+num.value)};
  num.onchange=()=>change(+num.value,true);
  num.onkeydown=e=>{if(e.key==='Enter')num.blur()};
  range.oninput=()=>change(+range.value);
  range.onchange=()=>change(+range.value,true);
  return ()=>clearTimeout(pending)
 }
 function layout(){
  $('World').insertAdjacentHTML('beforebegin',`
   <div id="beViewportBar"><label><select id="beView" aria-label="視点">
    <option value="iso">斜め</option><option value="top">上面 +Z</option><option value="bottom">下面 −Z</option>
    <option value="front">正面 −Y</option><option value="back">背面 +Y</option><option value="right">右 +X</option><option value="left">左 −X</option>
   </select></label>
   <div id="beSections">${lines('section',[['full','立体波'],['slice','断面'],['layers','層別']])}</div>
   ${btn('Keys','操作 ?')}</div>`);
  $('Meters').insertAdjacentHTML('afterend',`<div id="beGuide">
   <canvas id="beNearPic" width="96" height="96"></canvas><div><b id="beNearTitle"></b><small id="beTip"></small></div>
   <button id="beGallery">成功例 ›</button></div>`);
  $('Design').insertAdjacentHTML('beforebegin',`<div id="beBench" hidden>
   <div class="bmHead"><b>運動の拘束</b>${btn('Details','詳細設定')}</div>
   <div id="beModes"><span id="beMov"></span><span id="beRot"></span><span id="beMassLabel"></span></div>
   <div class="bmHead"><b>機体全体の力</b><small>実験室座標 ／ nN</small></div>
   <div class="bmAxes" id="beForce"></div>
   <div class="bmRow"><span>X 軸トルク</span><strong id="beTorque"></strong></div>
   <div class="bmRow"><span>回転角・角速度</span><strong id="beAttitude"></strong></div>
   <div class="bmRow"><span>機体への入射角</span><strong id="beRelative"></strong></div>
   <div class="bmRow"><span>速度・原点からの距離</span><strong id="bePosition"></strong></div>
   <div id="beJudgment"></div>
   <div id="beStackLine" class="bmHead"><b>内部の波</b><small>入射側から順に選択</small></div>
   <div id="beStack"><canvas id="beProbe" width="256" height="256"></canvas><div><div id="beNodes"></div><small id="beProbeInfo"></small></div></div>
   <div class="bmHead"><button id="beTurnDemo">非対称の回転例</button><button id="beBenchCsv">運動 CSV</button></div>
  </div>`);
  $('Trial').insertAdjacentHTML('beforeend','<button id="beInspect">この設計で力と回転を調べる　→</button>');
  $('Settings').insertAdjacentHTML('afterbegin','<p class="bmMessage">円の周りをドラッグするか、度数を入力します。矢印は波の進む向きです。0° は ＋Z、90° は ＋Y、180° は −Z、270° は −Y です。</p>');
  $('Lab').insertAdjacentHTML('beforeend',`
   <dialog id="beMotion" class="bmPopup">
    <div class="bmHead"><h3>詳細設定</h3><button data-dismiss="Motion" aria-label="設定を閉じる">✕</button></div>
    <p>移動と回転は別々に解放できます。設定を適用すると0秒から計算し直します。</p>
    <label class="bmSwitch"><span><b>移動</b><small>合力に応じて X・Y・Z 方向へ</small></span><input id="beMove" type="checkbox"></label>
    <label class="bmSwitch"><span><b>回転</b><small>重心を通る X 軸のトルクで回転</small></span><input id="beRotate" type="checkbox"></label>
    <div class="bmHead">再生速度<select id="beRate">${[5,15,30,60,120].map(n=>'<option value="'+n+'">'+n+'×</option>').join('')}</select></div>
    <p>初速・初期角速度はゼロ。入射は実験室に固定され、板が傾くと受ける電力も変化します。入出射の作用点からトルクを近似し、一様な板の慣性で計算します。軌道重力・反射・3軸自由姿勢は含みません。</p>
    <div class="bmHead">${btn('Fix','両方を固定')}<button class="beGo" id="beApplyMotion">適用して再生</button></div>
   </dialog>
   <dialog id="beCatalog" class="bmPopup">
    <div class="bmHead"><h3>成功した設計</h3><button data-dismiss="Catalog" aria-label="一覧を閉じる">✕</button></div>
    <p>形状と照射条件を一緒に読み込みます。数値は姿勢固定・移動ありでの600秒後の誤差です。回転を解放すると結果が変わります。</p>
    <div id="beCards"></div><p id="beWait" role="status"></p>
   </dialog>
   <dialog id="beShortcuts" class="bmPopup">
    <div class="bmHead"><h3>ビューポートの操作</h3><button data-dismiss="Shortcuts" aria-label="操作説明を閉じる">✕</button></div>
    <p>ドラッグで視点を回転、ホイールまたはピンチで拡大・縮小。Shift＋ドラッグまたは中ボタンで平行移動します。</p>
    <p>1 で正面、3 で右側、7 で上面、F で全体に戻ります。Space は試験の再生・停止です。作図は「01 自由造形」で格子を選び、方眼をドラッグ。編集面を選び、G で移動、矢印キーで1セルずつ、Shift 併用で4セルずつ移動。R で90°回転、Ctrl＋Z で元に戻せます。</p>
    <p>照射方向は「02 外部照射」の円か数値で指定します。「目標の速度角」は採点と学習の目標です。「03 直進・転向」は姿勢固定の予測、「04 組合せ実験」は拘束を選べる試験です。</p>
    <p>断面は中央の Y–Z 面、層別は各面を通った直後の電場。赤と青は電場の正負です。内部の強度図は面ごとに明るさを正規化しています。</p>
   </dialog>`)
 }
 function create(api){
  layout();
  const P=BenchPresets,el=(k,fn)=>$(k).onclick=fn;
  const read=api.read,scene=()=>read().scene;
  let flags={move:false,rotate:false,rate:60},section='full',nearest=null;
  let trace=null,cached=null,stamp=null,layer=0,token=0,playing=false;
  const cancel=['A','B'].map(id=>bindDial(id,api.onAngle));
  const refreshAngles=()=>{for(const id of ['A','B'])drawDial(id,read().cfg['angle'+id])};
  function setSection(next){
   section=next;scene()?.section(next);api.choose('section',next);
   if(next==='slice')$('View').value='right';
   if(next!=='full')api.light();
   if(read().mode===3){stamp=null;paint(+$('Time').value)}
  }
  for(const b of q('[data-section]'))b.onclick=()=>setSection(b.dataset.section);
  $('Lab').addEventListener('beamview',e=>{$('View').value=e.detail});
  const view=k=>{$('View').value=k;scene()?.view(k)};
  $('View').onchange=()=>view($('View').value);
  for(const b of q('[data-dismiss]'))b.onclick=()=>$(b.dataset.dismiss).close();
  el('Keys',()=>$('Shortcuts').showModal());
  $('Lab').addEventListener('keydown',e=>{
   if(q('dialog[open]').length||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,textarea,[role="slider"]')||read().busy)return;
   const v={'1':'front','3':'right','7':'top'}[e.key];
   if(v){view(v);e.preventDefault()}
   if(e.key.toLowerCase()==='f')$('Home').click();
   if(e.code==='Space'&&read().mode>=2&&e.target.tagName!=='BUTTON'){e.preventDefault();$('Play').click()}
  });
  function guide(){
   const {m,cfg}=read();
   nearest=P.nearest(m,cfg);
   const {item,similarity}=nearest;
   LabSketch.preview($('NearPic'),P.mask(item.id));
   $('NearTitle').textContent=(similarity<.25?'参考例':'近い成功例')+'　'+item.name+'　／　'+item.layers+'層';
   let hint=item.hint;
   if(!(cfg.wattsA||(cfg.switched&&cfg.wattsB)))hint='入射電力がゼロです。「02 外部照射」で電力を上げてください。';
   else if(!ExternalLab.powerFactor(cfg.angleA))hint='真横からの照射では板の投影面積がゼロです。角度を変えてみましょう。';
   else if(cfg.switched&&Math.abs((cfg.angleB-cfg.angleA)%360)<1e-9&&cfg.targetA!==cfg.targetB)
    hint='姿勢固定では強さだけで転向できません。照射 B の角度も変えてみましょう。';
   else if(!m.mask.some(v=>v>0))hint='白紙は全吸収のため、位相層へ波が届きません。まず透過する部分を描きます。';
   else if(Math.cos(cfg.angleA*Math.PI/180)<0&&cfg.targetA===0)hint='裏から入射しています。正面への直進を狙うなら表面へ戻すか、目標の速度角を見直します。';
   else if(!m.phases.length&&cfg.targetA===0)hint='正面から照射し、上下の形をそろえます。斜め照射なら位相層を加えて学習を試せます。';
   $('Tip').textContent=hint;
   $('Guide').title='振幅分布と層数・条件を比較した近さ '+Math.round(100*similarity)+'%。成功確率ではありません。'
  }
  function gallery(){
   api.pause();const box=$('Cards');
   const items=P.list.slice().sort((a,b)=>+(b.id===nearest.item.id)-+(a.id===nearest.item.id));
   box.replaceChildren();$('Wait').textContent='';
   const serial=++token;
   for(const t of items){
    const b=document.createElement('button');b.dataset.winner=t.id;
    const x=t.cfg,angles=x.switched?x.angleA+'° → '+x.angleB+'°':x.angleA+'°';
    b.innerHTML='<canvas width="128" height="128"></canvas><div><strong>'+t.name+'　'+t.layers+'層</strong>'+
     '<small>'+(x.switched?'転向':'直進')+'　入射 '+angles+'　／　誤差 '+degrees(t.grade.errorB,2)+'</small><small>'+t.hint+'</small></div><span>›</span>';
    LabSketch.preview(b.querySelector('canvas'),P.mask(t.id));
    b.onclick=()=>{
     box.inert=true;b.querySelector('span').textContent='…';$('Wait').textContent='設計を再計算中…';
     requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(serial!==token||!$('Catalog').open)return;
      try{
       const sample=P.load(t.id),prior=t.steps?P.load(t.id,false).model:null;
       if(!ExternalLab.run(sample.model,sample.cfg).grade.ok)throw Error('保存した試験結果を再現できませんでした。');
       $('Catalog').close();api.install(sample.model,sample.cfg,prior);
       api.notify(t.name+'　姿勢固定での成功例を再現しました')
      }catch(e){$('Wait').textContent=e.message}
      finally{box.inert=false}
     }))
    };
    box.append(b)
   }
   box.inert=false;$('Catalog').showModal();$('Catalog').scrollTop=0
  }
  el('Gallery',gallery);
  el('Inspect',()=>api.tab(3));
  el('TurnDemo',()=>{
   const mask=LabSketch.preset('ring');mask.fill(0,0,2048);
   const model=new WavePhysics({mask,layers:2});
   flags={move:true,rotate:true,rate:60};
   api.install(model,{...api.defaults(),switched:false},null);api.play()
  });
  el('Details',()=>{
   api.pause();$('Move').checked=flags.move;$('Rotate').checked=flags.rotate;$('Rate').value=flags.rate;
   $('Motion').showModal()
  });
  el('Fix',()=>{$('Move').checked=$('Rotate').checked=false});
  el('ApplyMotion',()=>{
   flags={move:$('Move').checked,rotate:$('Rotate').checked,rate:+$('Rate').value};
   $('Motion').close();api.tab(3);api.play()
  });
  function probe(row,item){
   const {m}=read(),n=m.phases.length,rev=item.back&&n>0;
   const names=['格子',...m.phases.map((_,i)=>'層 '+(i+1))];
   if(rev)names.reverse();
   layer=Math.min(layer,n);
   const key=names.join('-');
   if($('Nodes').dataset.key!==key){
    $('Nodes').dataset.key=key;
    $('Nodes').innerHTML=lines('node',names.map((v,i)=>[i,v]));
    for(const b of q('[data-node]'))b.onclick=()=>{layer=+b.dataset.node;stamp=null;paint(+$('Time').value)}
   }
   api.choose('node',layer);
   const data=item.res.planes[layer],cv=$('Probe'),c=cv.getContext('2d'),values=new Float64Array(data.re.length);
   let peak=0,power=0;
   for(let i=0;i<values.length;i++){
    const a=values[i]=row.watts*(data.re[i]**2+data.im[i]**2);
    peak=Math.max(peak,a);power+=a
   }
   for(let i=0;i<values.length;i++){
    const f=peak?Math.sqrt(values[i]/peak):0;
    c.fillStyle='rgb('+Math.floor(6+228*f*f)+','+Math.floor(16+235*f)+','+Math.floor(28+212*Math.sqrt(f))+')';
    c.fillRect((i%64)*4,(63-(i>>6))*4,4,4)
   }
   $('ProbeInfo').textContent=names[layer]+' 直後　相対強度 ／ 入射基準の合計 '+(row.watts?round(power*100/row.watts)+'%':'—')
  }
  const label=(id,base,v)=>{$(id).textContent=base+' '+(v?'ON':'OFF');$(id).classList.toggle('bmLit',v)};
  function sync(){
   const {m,cfg,mode,prior}=read();cancel.forEach(f=>f());refreshAngles();guide();
   $('Bench').hidden=mode!==3;$('Presets').hidden=mode===3;
   $('Guide').hidden=mode===2;
   $('ViewportBar').hidden=mode===2;
   stamp=cached=null;trace=null;
   if(mode!==3){scene()?.pose(null);return}
   label('Mov','移動',flags.move);label('Rot','回転 X',flags.rotate);
   $('MassLabel').textContent=cfg.mass+' g　'+flags.rate+'×';
   trace=BenchMotion.run(m,cfg,flags);
   const g=trace.grade;
   const v=$('Judgment'),ref=read().result.grade;
   const prev=read().reference?.grade;
   const fixed=(prev?'学習前 '+degrees(prev.errorB,2)+' → ':'')+degrees(ref.errorB,2);
   v.className=g?(g.ok?'good':'bad'):'';
   const reason=!g?'移動を固定中':g.ok?'成功':g.errorB==null?'失敗・静止':(g.alongB<1||(cfg.switched&&g.alongA<.25))?'失敗・変位不足':'失敗・角度超過';
   v.innerHTML='<b>'+reason+'</b>　'+(g?'終点誤差 '+degrees(g.errorB,2):'詳細設定で移動を ON')+
    '<small>姿勢固定での終点誤差　'+fixed+'</small>'+
    (g&&cfg.switched?'<small>切替時の誤差 '+degrees(g.errorA,2)+'　／　速度の転向 '+degrees(g.turn,2)+'</small>':'');
   $('Time').max=trace.path.length-1;
   $('Progress').textContent=(prior?'学習前と比較中。':'')+(m.phases.length?'格子を保ち位相層だけを':'格子の振幅を')+'姿勢固定の条件で学習し、現在の拘束で再試験します。';
   paint(0)
  }
  function paint(i){
   if(!trace||read().mode!==3)return;
   const row=trace.path[i],{m,cfg,result}=read();
   const id=row.part?'B':'A',now=performance.now();
   if(stamp===i)return;
   if(!cached||cached.angle!==row.relative||cached.watts!==row.watts||cached.part!==row.part){
    // At rest, reuse the two fields computed by the fixed-attitude solver.
    const item=row.theta===0?(row.part?result.b:result.a):ExternalLab.measure(m,row.relative);
    cached={angle:row.relative,watts:row.watts,part:row.part,item};
    scene()?.update(m,item,row.watts)
   }
   scene()?.pose(row,trace.com,trace.path);
   if(stamp===null||!playing||trace.path[stamp]?.part!==row.part||now-(cached.probed||0)>120){
    probe(row,cached.item);cached.probed=now
   }
   stamp=i;
   $('Time').value=i;$('Now').textContent=row.t+' s';api.choose('part',row.part);
   $('Label').textContent=id+'　'+cfg['angle'+id]+'°　'+round(row.watts,2)+' W';
   $('Legend').textContent=section==='slice'?'中央 Y–Z 断面　／　赤・青は電場の正負':section==='layers'?'位相層と通過直後の電場':'矢印は向きのみ　／　軌跡は実寸';
   $('Meters').innerHTML=api.stat('入射',round(row.watts,2)+' W')+api.stat('透過',round(row.watts*row.fraction,2)+' W','beBlue')+api.stat('合力',round(length(row.f),3)+' nN','beOrange');
   $('Force').innerHTML=row.f.map((v,j)=>'<span><em>'+'XYZ'[j]+'</em> '+(v>=.0005?'+':'')+round(v,3)+'</span>').join('');
   $('Torque').textContent=round(row.torque,3)+' nN·mm';
   $('Attitude').textContent=degrees(row.theta,2)+' ／ '+degrees(row.omega,3)+'/s';
   $('Relative').textContent=degrees(row.relative)+'　'+(!row.watts?'照射なし':cached.item.back?'裏面':'表面');
   $('Position').textContent=round(length(row.v),3)+' mm/s ／ '+round(length(row.p),2)+' mm'
  }
  function exportRun(){
   if(!trace)return;
   const {cfg,m}=read();
   const rows=['t_s,beam,angle_deg,intercepted_W,incidence_local_deg,transmitted_W,x_mm,y_mm,z_mm,vx_mm_s,vy_mm_s,vz_mm_s,fx_nN,fy_nN,fz_nN,torque_x_nNmm,theta_x_deg,omega_x_deg_s,move,rotate,mass_g,frequency_GHz,layers,gap_mm,com_z_mm,inertia_g_mm2,target_A_deg,target_B_deg'];
   for(const r of trace.path)rows.push([r.t,r.part?'B':'A',cfg[r.part?'angleB':'angleA'],r.watts,r.relative,r.watts*r.fraction,...r.p,...r.v,...r.f,r.torque,r.theta,r.omega,+flags.move,+flags.rotate,cfg.mass,m.config.freq,m.phases.length,m.gap,trace.com,trace.inertia,cfg.targetA,cfg.switched?cfg.targetB:cfg.targetA].join(','));
   api.save('LUNA60-Bench.csv',new Blob([rows.join('\r\n')],{type:'text/csv'}))
  }
  el('BenchCsv',exportRun);
  return {sync,paint,view,setSection,guide,refreshAngles,
   close(){token++;cancel.forEach(fn=>fn());trace=cached=null},
   get:()=>({...flags}),set:v=>{flags={move:v?.move===true,rotate:v?.rotate===true,rate:[5,15,30,60,120].includes(v?.rate)?v.rate:60}},
   running:on=>{playing=on}}
 }
 return {dial,create}
})();
