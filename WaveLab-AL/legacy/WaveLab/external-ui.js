// External plane wave experiment. The guided-wave editor is untouched until adoption.
function installExternalLab(api){
 'use strict';
 const $=id=>document.getElementById('be'+id),dlg=$('Lab'),all=s=>Array.from(dlg.querySelectorAll(s));
 const bind=(id,fn)=>$(id).onclick=fn;
 const E=ExternalLab,S=LabSketch,W=WavePhysics,mag=v=>Math.hypot(...v);
 const fmt=(x,n=2)=>x==null?'—':Number(x.toFixed(n)).toFixed(n);
 const deg=x=>x==null?'—':fmt(x,1)+'°',mm=x=>fmt(x)+' mm';
 const stat=(s,v,c='')=>'<div><small>'+s+'</small><strong class="'+c+'">'+v+'</strong></div>';
 const defaults=()=>({angleA:0,angleB:40,wattsA:2,wattsB:4,switchTime:300,mass:10,targetA:0,targetB:35,switched:true});
 const spec={angleA:[-360,360,1],angleB:[-360,360,1],wattsA:[0,10,.25],wattsB:[0,10,.25],
  targetA:[-180,180,1],targetB:[-180,180,1],mass:[1,50,1],switchTime:[60,540,15]};
 const names={angle:'入射角',watts:'設定電力',target:'目標の速度角'};
 const buttons=(data,pairs)=>pairs.map(([id,label])=>'<button data-'+data+'="'+id+'">'+label+'</button>').join('');
 function choose(data,val){
  for(const b of all('[data-'+data+']')){
   const on=b.dataset[data]===String(val);
   b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on))
  }
 }
 function slider(key,text,unit,[a,b,h]){
  return '<label class="beScale" for="be'+key+'"><span>'+text+'</span><input type="range" id="be'+key+'" min="'+a+'" max="'+b+'" step="'+h+'"><output id="be'+key+'Val" data-unit="'+unit+'"></output></label>'
 }
 function column(id){
  return '<section class="beIllum" id="beCol'+id+'"><b>'+id+'　'+(id==='A'?'最初の照射':'切替後の照射')+'</b>'+
   Object.entries(names).map(([key,name])=>key==='angle'?BenchPanel.dial(id,name):slider(key+id,name,key==='watts'?' W':'°',spec[key+id])).join('')+'</section>'
 }
 const brush={tool:'brush',width:3,bend:7,pitch:6,count:5,value:1};
 let surface=0,ink=1,phaseInk=.5;
 const planeData=()=>surface?m.phases[surface-1].map(x=>x/(Math.PI*2)):m.mask;
 const hints={move:'ドラッグまたは矢印キーで移動。枠の外は切り捨てます。',brush:'なぞって透過する部分を描きます。',erase:'なぞった部分の振幅をゼロに戻します。',
  line:'始点から終点へドラッグします。',curve:'始点と終点を結び、中央を曲げます。',taper:'細い側から太い側へドラッグします。',
  ring:'中心から外側へドラッグして輪を描きます。',disc:'中心から外側へドラッグして円を塗ります。',grating:'ドラッグした線に沿って複数の溝を並べます。'};
 let bench,m,cfg,origin,scene,pad,mode=0,part=0,index=240,prior,result,reference,job=0,busy=false;
 let running=false,raf=0,showWave=true,anim=true,plane=1,history=[],future=[],tag='',noticeTimer;
 function layout(){
  dlg.innerHTML=`<div class="beBar">
   <div><small>WAVE LAB　/　EXTERNAL</small><b id="beTitle">外部照射実験室</b></div>
   <nav id="beNav">${buttons('step',[[0,'01　自由造形'],[1,'02　外部照射'],[2,'03　直進・転向'],[3,'04　組合せ実験']])}</nav>
   <div class="beActions"><button id="beFiles">保存・読込</button><button id="beExit" aria-label="実験室を閉じる">✕</button></div>
  </div>
  <div id="beGrid">
   <div id="beVisual">
    <div id="beWorld"><div id="beScene"></div>
     <div id="beLabels"><span id="beLabel"></span><span id="bePower"></span></div>
     <div id="beCamera"><button id="beWaves">構造だけ</button><button id="beAnim">波を停止</button><button id="beHome">視点を戻す</button></div>
    </div>
    <div id="bePlot"><canvas id="beChart"></canvas><button id="bePlane">Y–Z 投影</button></div>
    <div id="bePlayback"><button id="bePlay">再生</button><input type="range" min="0" max="240" step="1" value="240" id="beTime" aria-label="経過時間"><output id="beNow"></output></div>
    <div id="beViewLine"><div id="beAB">${buttons('part',[[0,'照射 A'],[1,'照射 B']])}</div><span id="beLegend"></span></div>
    <div class="beStats" id="beMeters"></div>
   </div>
   <div id="beControls">
    <div id="bePresets" class="beLine"><b>見本を読込</b><button id="beStraight">直進</button><button id="beDemo">転向</button><button id="beSame">強さだけ変更</button></div>
    <div id="beDesign">
     <div class="beLine"><b>格子の下絵</b><button id="beSource">波動設計から</button><button id="beUndo" title="元に戻す">↶ 戻す</button><button id="beRedo" title="やり直す">↷</button></div>
     <div id="beMotifs">${S.motifs.map(([k,label])=>'<button data-motif="'+k+'"><canvas width="128" height="128"></canvas>'+label+'</button>').join('')}<button id="beEnlarge" aria-pressed="false"><span>⤢</span>拡大作図</button></div>
     <div id="beTransform"><select id="beObject" aria-label="編集する面"></select>
      <button id="beMoveTool" title="選択面の移動 G">✥ 移動</button>
      <button id="beCW" title="時計回りに90°回転 R">↻ 90°</button>
      <button id="beFlipX" title="左右反転">↔ X</button><button id="beFlipY" title="上下反転">↕ Y</button>
     </div>
     <div id="beDrawing"><canvas id="bePad" aria-label="格子の作図面"></canvas>
      <div><div id="beTools">${buttons('tool',S.tools)}</div><p id="beHint"></p><small>64 × 64　／　51.2 mm</small></div>
     </div>
     <div id="beBrush">${slider('width','線幅',' mm',[1,16,1])}${slider('bend','曲がり',' mm',[-20,20,1])}
      ${slider('pitch','溝の間隔',' mm',[2,16,1])}${slider('count','本数',' 本',[1,12,1])}${slider('value','透過振幅',' %',[0,1,.05])}</div>
     <small id="beLockHint"></small>
    </div>
    <div id="beSettings">
     <div class="beLine" id="beType">${buttons('switch',[[0,'一方向から連続'],[1,'途中で切替']])}</div>
     ${column('A')}${column('B')}
     ${slider('switchTime','切替時刻',' s',spec.switchTime)}${slider('mass','機体質量',' g',spec.mass)}
     <div class="beLine"><label for="beFreq">周波数</label><select id="beFreq">${[55,60,65].map(n=>'<option value="'+n+'">'+n+' GHz</option>').join('')}</select><label for="beGap">層間隔</label><select id="beGap">${[4,8,12,16,20].map(n=>'<option value="'+n+'">'+n+' mm</option>').join('')}</select></div>
     <p>表裏の法線から60°までは設定電力が届き、真横に近づくと減少します。90°・270°では投影面積がゼロです。目標の速度角は採点と学習に使います。</p>
    </div>
    <div id="beTrial">
     <div class="beLine"><b id="beVerdict"></b><span id="beGoal"></span></div>
     <div id="beScores"></div>
     <div id="beChange"></div>
     <p id="beSummary"></p>
    </div>
    <div id="beLayers" class="beLine"><b>物理NN</b>${buttons('nn',[[0,'なし'],[1,'1層'],[2,'2層'],[3,'3層']])}</div>
    <div id="beTrain">
     <div class="beLine"><button id="beFit" class="beGo">目標方向を学習</button><button id="beReset">学習前に戻す</button></div>
     <p id="beProgress"></p>
     <div class="beLine"><button id="beBack">形を直す</button><button id="beTune">照射を変える</button><button id="beCsv">軌跡 CSV</button></div>
    </div>
    <button id="beNext" class="beGo"></button>
    <details id="beWhy"><summary>なぜ動く？　計算条件と判定</summary>
     <p>入ってくる電磁波の運動量から、出ていく運動量を引いた分が機体に渡ります。波を右へ曲げると、その分、機体は左へ押されます。波をそのまま通せば力はゼロです。</p>
     <p>1 W を全吸収すると約 3.34 nN。同じ格子と位相層で応答を比べます。同一方向からの強さだけを変えても、この線形系が静止から進む向きは変わりません。</p>
     <p>静止から600秒、無重力。「03」は姿勢固定、「04」は移動とX軸回転を選べます。切替時と終点で速度の3次元の角度誤差が各5°以内、目標軸への変位が切替時0.25 mm 以上、終点1 mm 以上で成功。一方向の試験は終点のみで判定します。力の切替後も、それまでの速度が残ります。</p>
     <p>白紙は全吸収、全面は格子で全透過。線や円は振幅マスクです。赤青は電場の正負で明るさは表示用に調整し、矢印は方向を示します。3Dの凹凸は振幅0.5の境界です。</p>
     <p>スカラー回折近似。前方に透過しない分は吸収、再放熱の正味の力はゼロと仮定します。実導波路の結合、共振、反射、偏波、熱変形は解きません。「04」のトルクは強度重心からの推定です。機内放射や軌道試験とは別の実験です。</p>
    </details>
   </div>
  </div>
  <div id="beToast" role="status" hidden></div>
  <dialog id="beMenu"><h3>実験の保存と読込</h3>
   <p>設計と照射条件は JSON から再現できます。波動設計に送ると格子と位相層を元の画面で編集できます。</p>
   <button id="beSave">実験を JSON 保存</button><button id="beRead">JSON から復元</button><input hidden type="file" id="beUpload" accept=".json">
   <button id="beAdopt">波動設計に反映して戻る</button><button id="beDismiss">閉じる</button>
  </dialog>`
 }
 function tell(msg){
  clearTimeout(noticeTimer);$('Toast').hidden=false;$('Toast').textContent=msg;
  noticeTimer=setTimeout(()=>$('Toast').hidden=true,3100)
 }
 function signal(key,v){
  const el=$(key),out=$(key+'Val');el.value=v;if(!out)return;
  if(['width','pitch','bend'].includes(key))v=fmt(.8*v,1);
  if(key==='value')v=Math.round(v*(surface?360:100));
  out.textContent=(+v>0&&/^(angle|target)/.test(key)?'+':'')+v+out.dataset.unit
 }
 function tool(key){
  brush.tool=key;choose('tool',key);
  $('MoveTool').classList.toggle('active',key==='move');$('Pad').style.cursor=key==='move'?'move':'crosshair';
  $('Brush').hidden=key==='move';
  for(const k of ['width','bend','pitch','count','value']){
   signal(k,brush[k]);$(k).parentElement.hidden=!(k==='width'?key!=='disc':k==='value'?key!=='erase':k==='bend'?['curve','grating'].includes(key):key==='grating')
  }
  $('Hint').textContent=hints[key];pad?.redraw()
 }
 function editSurface(n){
  surface=n;
  const list=['格子',...m.phases.map((_,i)=>'位相層 '+(i+1))];
  if($('Object').options.length!==list.length)$('Object').innerHTML=list.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('');
  $('Object').value=n;
  $('value').parentNode.firstElementChild.textContent=n?'位相':'透過振幅';
  $('valueVal').dataset.unit=n?'°':' %';$('value').max=n?.95:1;
  brush.value=n?phaseInk:ink;
  if(n)$('LockHint').textContent='位相層 '+n+' を編集中。明るさは位相です。格子の下絵を選ぶと格子の編集に戻ります。';
  tool(brush.tool)
 }
 function editPlane(data){
  if(!surface)return replaceMask(data);
  remember();
  const j=surface-1,locked=m.phaseLocks[j],old=m.phases[j],normal=planeData();
  const phases=m.phases.slice();
  phases[j]=data.map((v,i)=>locked[i]||normal[i]===v?old[i]:v*2*Math.PI%(2*Math.PI));
  m.phases=phases;m.iteration=0;prior=null;refresh();
  if(locked.some(Boolean))tell('固定したセルを保持しました')
 }
 function transform(op,x,y){
  if(mode===0&&!busy)editPlane(S.transform(planeData(),op,x,y))
 }
 function state(){return {model:m.dump(),tag,surface,cfg:{...cfg},motion:bench.get()}}
 function remember(){history.push(state());if(history.length>26)history.shift();future=[]}
 function undo(from,to){
  if(!from.length||busy)return;
  to.push(state());const d=from.pop();m=new W(d.model);cfg=d.cfg;tag=d.tag;bench.set(d.motion);surface=d.surface||0;prior=null;part=0;refresh()
 }
 function replaceMask(mask,key=''){
  remember();surface=0;const draft=Float64Array.from(mask);let locked=false;
  for(let i=0;i<draft.length;i++)if(m.locks[i]){draft[i]=m.mask[i];locked=true}
  tag=key;m.mask=draft;m.iteration=0;prior=null;refresh();
  if(locked)tell('波動設計で固定したセルを保持しました')
 }
 function head(){
  const second=part&&cfg.switched,id=second?'B':'A',power=cfg['watts'+id]*E.powerFactor(cfg['angle'+id]),val=second?result.b:result.a;
  choose('part',+second);
  $('Label').textContent=id+'　'+cfg['angle'+id]+'°　'+fmt(power)+' W';
  $('Power').textContent=m.config.freq+' GHz　'+(m.phases.length?'NN '+m.phases.length+' 層':'格子のみ');
  if(scene)scene.update(m,val,power);
  if(mode!==2){
   $('Meters').innerHTML=stat('入射',fmt(power)+' W')+stat('透過',fmt(power*val.fraction)+' W','beBlue')+stat('受ける力',fmt(power*mag(val.force))+' nN','beOrange');
   $('Legend').textContent=power?'赤・青は電場の正負　／　矢印は向き':'照射なし　0 W'
  }
 }
 function status(){
  const g=result.grade,h=reference?.grade,s=cfg.switched;
  const enough=g.alongB>=1&&(!s||g.alongA>=.25);
  const grade=$('Verdict');
  grade.className=g.ok?'beMint':'beOrange';
  grade.textContent=g.ok?'成功':g.angleB==null?'失敗・静止':!enough?'失敗・変位不足':'失敗・角度超過';
  $('Goal').textContent='600 秒の結果　／　許容 5°';
  const row=(k,t)=>'<tr><td>'+t+' s</td><td>'+deg(cfg['target'+(s?k:'A')])+'</td><td>'+deg(g['angle'+k])+'</td><td class="'+(g['error'+k]!=null&&g['error'+k]<=5?'beMint':'beOrange')+'">'+deg(g['error'+k])+'</td></tr>';
  $('Scores').innerHTML='<table><tr><th>時刻</th><th>目標</th><th>速度角</th><th>誤差 3D</th></tr>'+(s?row('A',cfg.switchTime):'')+row('B',600)+'</table>'+
   '<div class="beStats">'+stat(s?'速度の転向角':'速度角 Y–Z',deg(s?g.turn:g.angleB),'beMint')+stat('目標軸の変位',mm(g.alongB))+stat('最終速度',fmt(mag(result.path[240].v),3)+' mm/s')+'</div>';
  $('Change').hidden=!h;
  if(h)$('Change').textContent='終点の誤差　学習前 '+deg(h.errorB)+'　→　現在 '+deg(g.errorB);
  $('Summary').textContent=(s?'A '+cfg.angleA+'° / '+cfg.wattsA+' W　→　'+cfg.switchTime+' s で B '+cfg.angleB+'° / '+cfg.wattsB+' W':'一方向　'+cfg.angleA+'° / '+cfg.wattsA+' W　600 s 連続')+'　・　'+cfg.mass+' g'+
   (s&&cfg.angleA===cfg.angleB?'。同じ入射角では、強さを変えても力の向きは変わりません。':s&&!cfg.wattsB?'。切替後は惰性で飛行します。':'');
  $('Reset').disabled=!prior;$('Fit').disabled=!(cfg.wattsA*E.powerFactor(cfg.angleA)||(s&&cfg.wattsB*E.powerFactor(cfg.angleB)));
  $('Progress').textContent=(prior?'更新 '+(m.iteration-prior.iteration)+' 回。':'')+(m.phases.length?'格子を保ち、位相層を':'格子の透過振幅を')+'飛行前に最大12回更新します。'
 }
 function refresh(resetIndex=true){
  stop();if(!cfg.switched)part=0;
  result=E.run(m,cfg);reference=prior?E.run(prior,cfg):null;
  if(resetIndex)index=mode===3?0:240;
  if(mode===2)part=+(cfg.switched&&index*2.5>=cfg.switchTime);
  dlg.dataset.view=String(mode);
  choose('step',mode);choose('motif',tag);choose('nn',m.phases.length);choose('switch',+cfg.switched);
  for(const [i,id] of ['Design','Settings','Trial'].entries())$(id).hidden=i!==mode;
  for(const k of Object.keys(spec))signal(k,cfg[k]);
  $('Freq').value=m.config.freq;$('Gap').value=m.gap;
  $('ColB').hidden=$('switchTime').parentElement.hidden=$('AB').hidden=!cfg.switched;
  $('Undo').disabled=!history.length;$('Redo').disabled=!future.length;
  $('LockHint').textContent=m.locks.some(Boolean)?'固定セルは波動設計で解除できます。':tag==='blank'?'白紙は全吸収です。明るく描くほど透過します。':tag==='open'?'全面は格子の透過振幅が1です。':'明るい部分が透過、暗い部分は吸収の近似です。';
  $('Next').hidden=mode>=2;$('Next').textContent=mode===0?'照射条件へ　→':'この設計で試験　→';
  $('Train').hidden=$('Playback').hidden=mode<2;$('Plot').hidden=mode!==2;
  editSurface(Math.min(surface,m.phases.length));
  head();status();bench.sync();if(mode===2)paint()
 }
 function go(i,run=false){
  if(busy)return;
  if(mode>=2&&i!==mode)part=0;
  mode=i;refresh();$('Controls').scrollTop=0;$('Grid').scrollTop=0;
  if(run)play()
 }
 function demo(key){
  remember();surface=0;cfg=defaults();tag=key==='straight'?'ring':'discs';cfg.switched=key!=='straight';
  if(key==='same')cfg.angleB=0;
  m=new W({mask:S.preset(tag),layers:cfg.switched?2:0});prior=null;plane=1;part=0;
  showWave=true;anim=true;scene?.waves(true);scene?.play(true);camera();go(2,true)
 }
 function camera(){
  $('Waves').textContent=showWave?'構造だけ':'波を表示';
  $('Anim').textContent=anim?'波を停止':'波を再生';$('Anim').disabled=!showWave
 }
 function stop(){running=false;bench?.running(false);cancelAnimationFrame(raf);$('Play').textContent='再生'}
 function play(){
  if(running){stop();return}
  if(index===240)index=0;
  const ms=mode===3?2500/bench.get().rate:40;
  let start=performance.now()-index*ms;running=true;bench.running(true);$('Play').textContent='停止';paint();
  function tick(now){
   if(!running||!dlg.open)return;
   index=Math.min(240,Math.max(0,Math.floor((now-start)/ms)));paint();
   if(index===240)stop();else raf=requestAnimationFrame(tick)
  }
  raf=requestAnimationFrame(tick)
 }
 // Same scale on both axes for all traces. Physical velocity is continuous at A → B.
 function paint(){
  if(mode===3&&dlg.open)return bench.paint(index);
  if(!result||mode!==2||!dlg.open)return;
  const {path}=result,d=path[index],p=+(cfg.switched&&d.t>=cfg.switchTime);
  if(p!==part){part=p;head()}
  $('Time').value=index;$('Now').textContent=d.t+' s';
  $('Plane').textContent=(plane?'Y':'X')+'–Z 投影';
  $('Meters').innerHTML=stat('移動距離（原点から）',mm(mag(d.p)))+stat('速度',fmt(mag(d.v),3)+' mm/s','beBlue')+stat('力',fmt(mag(d.f))+' nN','beOrange');
  $('Legend').innerHTML='<span class="beMint">━ 軌跡</span>　<span class="beBlue">↗ 速度</span>　<span class="beOrange">↗ 力</span>'+(reference?'　┄ 学習前':'');
  const cv=$('Chart'),w=cv.clientWidth,h=cv.clientHeight;if(w<10||h<10)return;
  const px=Math.min(2,devicePixelRatio||1);
  if(cv.width!==Math.round(w*px)||cv.height!==Math.round(h*px)){cv.width=Math.round(w*px);cv.height=Math.round(h*px)}
  const c=cv.getContext('2d');c.setTransform(px,0,0,px,0,0);c.clearRect(0,0,w,h);
  const points=path.concat(reference?.path||[]).map(q=>q.p);
  const hi=j=>Math.max(...points.map(v=>v[j])),lo=j=>Math.min(...points.map(v=>v[j]));
  const scale=Math.min((w-100)/Math.max(1,hi(plane)-lo(plane)),(h-68)/Math.max(1,hi(2)-lo(2)));
  const x0=w/2-scale*(hi(plane)+lo(plane))/2,y0=h/2+scale*(hi(2)+lo(2))/2;
  const pos=v=>[x0+scale*v[plane],y0-scale*v[2]];
  const cyan='#64f8dd',blue='#7ebdff',orange='#ff995d',gray='#9baec3';
  const line=(coords,color,width=1,dashes=[])=>{
   c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dashes);c.beginPath();
   for(const [x,y] of coords)c.lineTo(x,y);
   c.stroke();c.setLineDash([])
  };
  const dot=([x,y],color,r)=>{c.beginPath();c.fillStyle=color;c.arc(x,y,r,0,Math.PI*2);c.fill()};
  const text=(x,y,s,color=gray)=>{c.fillStyle=color;c.font='11px "Segoe UI",sans-serif';c.fillText(s,x,y)};
  const grid=10**(Math.floor(Math.log10(38/scale))),unit=grid*[1,2,5,10].find(k=>grid*k*scale>=30),step=scale*unit;
  if(step>0){
   for(let x=x0%step;x<w;x+=step)line([[x,0],[x,h]],'#162b39');
   for(let y=y0%step;y<h;y+=step)line([[0,y],[w,y]],'#162b39')
  }
  line([[x0,0],[x0,h]],'#3a586c');line([[0,y0],[w,y0]],'#304958');
  text(12,20,'↑ +Z　→ +'+(plane?'Y':'X'));
  const heading=v=>Math.hypot(v[plane],v[2])<1e-12?'—':deg(Math.atan2(v[plane],v[2])*180/Math.PI);
  text(12,39,'速度 '+heading(d.v),blue);text(12,55,'力 '+heading(d.f),orange);text(12,h-10,'1 目盛 '+Number(unit.toPrecision(3))+' mm');
  if(reference)line(reference.path.map(x=>pos(x.p)),'#a99e84',1.8,[4,4]);
  line(path.map(x=>pos(x.p)),'#36867e',1.4,[2,4]);
  dot([x0,y0],gray,3);line(path.slice(0,index+1).map(x=>pos(x.p)),cyan,2.5);
  if(cfg.switched){
   const a=pos(path[cfg.switchTime/2.5].p);
   dot(a,orange,3);text(a[0]+(a[0]>w-90?-73:8),a[1]+11,'切替 '+cfg.switchTime+' s',orange)
  }
  const [x,y]=pos(d.p);
  const arrow=(v,col,len)=>{
   const u=v[plane],z=v[2];if(Math.hypot(u,z)<1e-12)return;
   const t=Math.atan2(-z,u),tip=[x+len*Math.cos(t),y+len*Math.sin(t)];
   const wing=a=>[tip[0]-7*Math.cos(t+a),tip[1]-7*Math.sin(t+a)];
   line([[x,y],tip],col,2);line([wing(-.5),tip,wing(.5)],col,2)
  };
  arrow(d.v,blue,31);arrow(d.f,orange,17);dot([x,y],cyan,5);dot([x,y],'#05171c',2)
 }
 function setBusy(v){
  busy=v;
  for(const id of ['Nav','Grid','Files'])$(id).inert=v;
  $('Fit').disabled=v
 }
 async function learn(){
  if(busy)return;stop();const id=++job,old=m,draft=new W(old.dump()),params={...cfg};setBusy(true);
  try{
   for(let i=0;i<12;i++){
    $('Progress').textContent='共通の設計を学習中　'+(i+1)+' / 12';
    await new Promise(done=>requestAnimationFrame(done));
    if(id!==job||!dlg.open)return;
    if(!E.train(draft,params,1))break
   }
   if(id!==job||!dlg.open)return;
   if(draft.iteration===old.iteration)tell('改善なし。角度・構造・固定セルを確認してください');
   else{remember();prior=old;m=draft;if(!m.phases.length)tag=''}
  }catch(e){tell(e.message)}
  finally{if(id===job){setBusy(false);refresh();$('Grid').scrollTop=0;$('Controls').scrollTop=0}}
 }
 function csv(){
  const q=cfg,lines=['time_s,beam,angle_deg,watts,target_deg,x_mm,y_mm,z_mm,vx_mm_s,vy_mm_s,vz_mm_s,fx_nN,fy_nN,fz_nN,mass_g,frequency_GHz,layers,gap_mm,switch_s,transmitted_W'];
  for(const {t,p,v,f} of result.path){
   const b=q.switched&&t>=q.switchTime,k=b?'B':'A',w=q['watts'+k]*E.powerFactor(q['angle'+k]);
   lines.push([t,k,q['angle'+k],w,q['target'+k],...p,...v,...f,q.mass,m.config.freq,m.phases.length,m.gap,q.switched?q.switchTime:'',w*(b?result.b:result.a).fraction].join(','))
  }
  api.save('LUNA60-External.csv',new Blob([lines.join('\r\n')],{type:'text/csv'}))
 }
 function loadModel(d){
  if(![55,60,65].includes(d.freq)||![4,8,12,16,20].includes(d.gap)||d.mode!=='em'||!Number.isInteger(d.layers)||
   !Array.isArray(d.mask)||d.phases?.length!==d.layers||!(d.distance>=6&&d.distance<=60))throw Error('shape');
  return new W({...d,task:'custom',pattern:'organic',match:false})
 }
 async function read(){
  const f=$('Upload').files[0];$('Upload').value='';if(!f)return;
  const id=job;
  try{
   if(f.size>3000000)throw Error('size');
   const data=JSON.parse(await f.text()),q=data.cfg;
   if(data.format!=='LunaExternal1'||typeof q.switched!=='boolean')throw Error('format');
   const r=defaults();r.switched=q.switched;
   for(const [k,[min,max,step]] of Object.entries(spec)){
    if(!Number.isFinite(q[k])||q[k]<min||q[k]>max||!Number.isInteger((q[k]-min)/step))throw Error('setting');
    r[k]=q[k]
   }
   const next=loadModel(data.model);E.run(next,r);
   if(id!==job||!dlg.open)return;
   remember();surface=Number.isInteger(data.surface)&&data.surface>=0?Math.min(data.surface,next.phases.length):0;bench.set(data.motion);m=next;cfg=r;tag=S.motifs.some(([k])=>k===data.tag)?data.tag:'';
   prior=null;part=0;$('Menu').close();go(0);tell('照射条件と設計を復元しました')
  }catch{if(id===job){$('Menu').close();tell('外部照射実験室で保存した JSON を選んでください')}}
 }
 function setup(){
  layout();
  bench=BenchPanel.create({
   read:()=>({m,cfg,scene,mode,prior,result,reference,busy}),choose,stat,defaults,save:api.save,
   tab:go,pause:stop,play,notify:tell,
   light:()=>{showWave=true;scene?.waves(true);camera()},
   onAngle(id,v){
    if(!dlg.open||mode!==1)return;
    cfg['angle'+id]=v;part=+(id==='B');refresh()
   },
   install(model,settings,old){
    remember();surface=0;m=model;cfg=settings;tag='';prior=old;part=0;
    showWave=anim=true;scene?.play(true);scene?.waves(true);camera();go(3)
   }
  });
  for(const b of all('[data-step]'))b.onclick=()=>go(+b.dataset.step);
  for(const b of all('[data-tool]'))b.onclick=()=>tool(b.dataset.tool);
  for(const b of all('[data-motif]')){
   const k=b.dataset.motif;S.preview(b.querySelector('canvas'),S.preset(k));
   b.onclick=()=>replaceMask(S.preset(k),k)
  }
  for(const b of all('[data-switch]'))b.onclick=()=>{cfg.switched=!!+b.dataset.switch;part=0;refresh()};
  for(const b of all('[data-part]'))b.onclick=()=>{
   const n=+b.dataset.part;
   if(mode>=2){stop();index=n?cfg.switchTime/2.5:0;paint()}else{part=n;head()}
  };
  for(const b of all('[data-nn]'))b.onclick=()=>{
   const n=+b.dataset.nn;if(m.phases.length===n)return;
   remember();m=new W({...m.dump(),layers:n,iteration:0});prior=null;refresh()
  };
  for(const k of Object.keys(brush))if(k!=='tool')$(k).oninput=()=>{brush[k]=+$(k).value;if(k==='value'){if(surface)phaseInk=brush.value;else ink=brush.value}signal(k,brush[k]);pad.redraw()};
  for(const k of Object.keys(spec)){
   if(k.startsWith('angle'))continue;
   $(k).oninput=()=>signal(k,+$(k).value);
   $(k).onchange=()=>{
    cfg[k]=+$(k).value;
    if(k.endsWith('A')||k.endsWith('B'))part=+k.endsWith('B');
    refresh()
   }
  }
  for(const k of ['Freq','Gap'])$(k).onchange=()=>{
   remember();m=new W({...m.dump(),freq:+$('Freq').value,gap:+$('Gap').value,iteration:0});prior=null;refresh()
  };
  bind('Source',()=>{
   remember();surface=0;const d=origin.model;
   m=new W({...d,mode:'em',freq:[55,60,65].includes(d.freq)?d.freq:60,gap:[4,8,12,16,20].includes(d.gap)?d.gap:12});
   tag='';prior=null;refresh();tell('波動設計から格子と位相層をコピーしました　'+m.config.freq+' GHz')
  });
  $('Object').onchange=()=>{surface=+$('Object').value;refresh();if(surface)bench.setSection('layers')};
  bind('MoveTool',()=>tool(brush.tool==='move'?'brush':'move'));
  bind('CW',()=>transform('cw'));bind('FlipX',()=>transform('flipX'));bind('FlipY',()=>transform('flipY'));
  dlg.addEventListener('keydown',e=>{
   if(mode!==0||busy||e.metaKey||e.ctrlKey||e.altKey||e.target.matches('input,select,textarea')||all('dialog[open]').length)return;
   if(e.key.toLowerCase()==='g')tool('move');
   if(e.key.toLowerCase()==='r')transform('cw');
   const dir={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowDown:[0,-1],ArrowUp:[0,1]}[e.key];
   if(dir&&brush.tool==='move'){e.preventDefault();transform('move',...dir.map(v=>v*(e.shiftKey?4:1)))}
  });
  bind('Enlarge',()=>{
   const large=dlg.classList.toggle('beLarge');
   $('Enlarge').innerHTML=large?'<span>⤡</span>縮小作図':'<span>⤢</span>拡大作図';
   $('Enlarge').setAttribute('aria-pressed',String(large));
   if(large)$('Drawing').scrollIntoView({block:'center'})
  });
  bind('Next',()=>go(mode+1,mode===1));bind('Back',()=>go(0));bind('Tune',()=>go(1));
  bind('Undo',()=>undo(history,future));bind('Redo',()=>undo(future,history));
  bind('Straight',()=>demo('straight'));bind('Demo',()=>demo('turn'));bind('Same',()=>demo('same'));
  bind('Home',()=>{scene?.home();$('View').value=$('Sections').querySelector('[data-section=slice]').classList.contains('active')?'right':'iso'});bind('Waves',()=>{showWave=!showWave;scene?.waves(showWave);camera()});
  bind('Anim',()=>{anim=!anim;scene?.play(anim);camera()});
  bind('Play',play);bind('Plane',()=>{plane=1-plane;paint()});
  $('Time').oninput=()=>{stop();index=+$('Time').value;paint()};
  bind('Fit',learn);bind('Reset',()=>{if(prior){remember();m=prior;prior=null;refresh()}});
  bind('Csv',csv);bind('Files',()=>$('Menu').showModal());bind('Dismiss',()=>$('Menu').close());
  bind('Save',()=>{api.save('LUNA60-External.json',new Blob([JSON.stringify({format:'LunaExternal1',...state()})],{type:'application/json'}));$('Menu').close()});
  bind('Read',()=>$('Upload').click());$('Upload').onchange=read;
  bind('Adopt',()=>{
   const d=m.dump();d.task='custom';d.input=origin.channel;d.active=[origin.channel];
   $('Menu').close();dlg.close();api.apply(d,origin.channel)
  });
  bind('Exit',()=>dlg.close());
  dlg.addEventListener('keydown',e=>{
   if(!busy&&!$('Menu').open&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();e.shiftKey?undo(future,history):undo(history,future)
   }
  });
  new ResizeObserver(()=>{if(dlg.open&&mode===2)paint()}).observe($('Plot'));
  dlg.addEventListener('close',()=>{
   job++;stop();bench.close();pad?.destroy();pad=null;scene?.destroy();scene=null;setBusy(false);
   $('Toast').hidden=true;api.restore()
  })
 }
 function open(){
  if(dlg.open)return;
  if(!$('Nav'))setup();
  origin=api.get();
  if(!m){tag='discs';m=new W({mask:S.preset(tag),layers:2});cfg=defaults()}
  dlg.showModal();mode=0;part=0;setBusy(false);
  try{scene=BeamView.create($('Scene'));scene.waves(showWave);scene.play(anim)}
  catch{tell('3D表示には WebGL 2 が必要です。形状と軌跡は操作できます。')}
  pad=S.create($('Pad'),{read:planeData,settings:()=>({...brush}),
    preview:mask=>{if(surface)return;if(mask.every((v,i)=>v===m.mask[i]))head();else scene?.preview(mask)},commit:editPlane});
  camera();tool(brush.tool);bench.setSection('full');go(0)
 }
 bind('Open',open)
}
