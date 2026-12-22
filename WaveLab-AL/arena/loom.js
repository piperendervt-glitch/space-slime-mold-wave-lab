/* A separate design workspace. Editing never changes the running optical experiment. */
function mountLoom(root,back,initial){
 'use strict';
 const M=LoomModel,slot='luna60-tether-editor-v1',copy=x=>JSON.parse(JSON.stringify(x));
 const $=id=>root.querySelector('#'+id),all=sel=>[...root.querySelectorAll(sel)];
 const num=x=>Number(x.toPrecision(4)).toLocaleString('ja',{maximumFractionDigits:6});
 const dist=v=>Math.abs(v)>=1000?num(v/1000)+' km':num(v)+' m';
 const force=x=>x>=.001?num(x*1e3)+' mN':x>=1e-6?num(x*1e6)+' µN':x>=1e-9?num(x*1e9)+' nN':x?num(x*1e12)+' pN':'0 N';
 const paths={
  line:'M2 18L22 6M7 13l2 4m5-8 2 4',triangle:'M12 3L22 20H2Z',square:'M4 4H20V20H4Z',
  ring:'M21 12A9 9 0 1 1 3 12A9 9 0 1 1 21 12',cube:'M12 2L22 7V17L12 22L2 17V7ZM2 7L12 12L22 7M12 12V22',
  blank:'M12 4V20M4 12H20',move:'M12 2V22M2 12H22M9 5L12 2L15 5M5 9L2 12L5 15M9 19L12 22L15 19M19 9L22 12L19 15',
  add:'M6 13V21M2 17H10M10 13L16 7M21 5A3 3 0 1 1 15 5A3 3 0 1 1 21 5',
  link:'M7 17L17 7M8 18A3 3 0 1 1 2 18A3 3 0 1 1 8 18M22 6A3 3 0 1 1 16 6A3 3 0 1 1 22 6',
  cut:'M9 12L19 2M5 6L21 20M3 4l5 0 0 4H3ZM3 16H8V21H3ZM7 17L10 14',
  orbit:'M7 7A7 7 0 1 1 6 16M5 10C-4 14 4 20 17 13Q24 9 21 6M2 6L7 7L7 2'
 };
 const svg=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
 const tiles=(key,choices)=>Object.entries(choices).map(([k,v])=>'<button data-'+key+'="'+k+'" aria-label="'+v+'">'+svg(k)+v+'</button>').join('');
 const row=(id,label)=>'<label class="lmAngle">'+label+'<input aria-label="'+label+'" id="lm'+id+'" type="range" min="0" max="360" step="1"><input aria-label="'+label+' 度" type="number" id="lm'+id+'N" min="0" max="360" step="1">°</label>';
 const xyz=['X','Y','Z'],axes=['Tilt','Turn','Spin'];
 const select=(id,options)=>'<select id="lm'+id+'">'+Object.entries(options).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('')+'</select>';
 root.innerHTML='<header><button id="lmExit">‹ 戻る</button><strong>紐の設計室</strong><small id="lmSaved"></small><button id="lmGuide">ガイド</button>'+
  select('World',{earth:'地球 550 km',sun:'太陽 1 au'})+'<button id="lmFile">保存・読込</button></header>'+
  '<main><section id="lmStage"><canvas id="loomCanvas" aria-label="紐と個体をつなぐ3D設計画面"></canvas>'+
  '<div class="lmViews"><div>'+['iso','xz','xy','yz'].map((v,i)=>'<button data-camera="'+v+'">'+['斜め','XZ','XY','YZ'][i]+'</button>').join('')+'<button data-camera="reset" aria-label="視点を戻す">⟲</button></div>'+
  '<div id="lmUndoTools"><button id="lmUndo" aria-label="元に戻す">↶</button><button id="lmRedo" aria-label="やり直す">↷</button></div></div>'+
  '<div id="lmTools">'+tiles('tool',{move:'移動',add:'描く',link:'結ぶ',cut:'切る',orbit:'視点'})+'</div>'+
  '<div id="lmInfo" role="status"></div><div id="lmCorner"><b id="lmCounts"></b><span id="lmMeters"></span><span id="lmScale"></span></div></section>'+
  '<aside><section id="lmEditor"><div id="lmShapes">'+tiles('shape',M.presets)+'</div>'+
  '<div class="lmTabs"><button data-panel="angles">全体の姿勢</button><button data-panel="nodes">個体・接続</button><button data-panel="setup">実験条件</button></div>'+
  '<div id="lmAngles"><div class="lmActions"><button data-align="flat">軌道面に平行</button><button data-align="upright">軌道面に垂直</button><button data-align="face">進行に正対</button></div>'+
  row('Tilt','傾き X')+row('Turn','回転 −Y')+row('Spin','向き Z')+
  '<div class="lmActions"><button data-align="radial">直線を半径方向へ</button><button id="lmZero">姿勢を戻す</button></div>'+
  '<small id="lmAttitude"></small><small>重心を通る X → −Y → Z 軸の順で回転。紫は最初の個体と辺です。</small></div>'+
  '<div id="lmNodes"><div class="lmActions"><label>配置面 '+select('Plane',{xz:'XZ',xy:'XY',yz:'YZ'})+'</label><label>高さ <input id="lmSlice" type="number" value="0" step="1"></label><label><input id="lmSnap" type="checkbox" checked> 格子</label></div>'+
  '<div class="lmXYZ">'+xyz.map(axis=>'<label>'+axis+' <input type="number" id="lm'+axis+'" step="any"></label>').join('')+'</div>'+
  '<div class="lmActions"><button id="lmPut">座標に追加</button><button id="lmSet">選択点を移動</button><button id="lmBreak">線を終える</button></div>'+
  '<div class="lmActions"><button id="lmSplit">全区間を二分</button><button id="lmDelete">選択点を削除</button></div>'+
  '<small>「描く」で点を置き、始点に戻ると閉じます。「結ぶ」で2点を指定。「移動」で線を押すと中間に1体追加します。座標の単位は目盛です。</small></div>'+
  '<div id="lmSetup"><label>1目盛の長さ '+select('Unit',{1:'1 m',10:'10 m',100:'100 m',1000:'1 km',10000:'10 km',100000:'100 km',1000000:'1,000 km'})+'</label>'+
  '<label>紐のばね定数 '+select('K',{0:'天体ごとの初期値','1e-6':'1 µN/m','1e-8':'10 nN/m','1e-10':'0.1 nN/m'})+'</label>'+
  '<label><input id="lmForces" type="checkbox"> 初期の相対加速度を表示</label><small id="lmConditions"></small>'+
  '<small>円軌道に沿って回る座標で静止から開始。1体10 g。紐は質量ゼロで伸びたときだけ引きます。光圧・衝突・切断・姿勢制御は含みません。</small></div>'+
  '<section id="lmTraining"><button id="lmFit">この形で学習設定へ　→</button><small>3,000回の試験データから姿勢を学習。今の形をそのまま試すなら、左下から学習なしで投入できます。</small></section></section>'+
  '<section id="lmResult" hidden><strong>自由に飛ばした結果</strong><div id="lmStats"></div><small id="lmWarning"></small><button id="lmCsv">軌跡・張力 CSV</button><button id="lmJudgeLive" class="ok">この設計で判定・力を分析</button></section></aside></main>'+
  '<footer><button class="ok" id="lmLaunch" title="現在の設計を学習せずに判定">地球へ投入</button><button id="lmPlay">張力を見る</button><button id="lmStop" hidden>編集へ</button><button id="lmQueueAdd">試験に追加</button><button id="lmTrials">試験室</button><span id="lmStatus"></span><select id="lmSpeed" aria-label="再生倍率" hidden><option value="0.25">¼×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select><input aria-label="時刻" type="range" min="0" max="1000" id="lmScrub" hidden><span id="lmTime"></span></footer>'+
  '<section id="lmLibrary" hidden><div><strong>設計の保存</strong><p>形状・接続・姿勢・実験条件をこのブラウザーに自動保存します。複数の案を残したり、別の端末で使う場合は JSON に書き出せます。</p>'+
  '<div class="lmActions"><button id="lmOut">JSON 書出</button><button id="lmIn">JSON 読込</button><button id="lmDone">閉じる</button></div><input id="lmInput" type="file" accept=".json,application/json" hidden><small id="lmMsg"></small></div></section>';
 let d=M.shape(),tool='move',selected=-1,anchor=-1,panel='angles',plane='xz',slice=0;
 let hist=[],future=[],drag=null,view,run=null,worker=null,playing=false,raf=0,index=0,closed=false;
 let temporary='',timer=0,span=8,bounds,live=false;
 const cv=$('loomCanvas'),storage=()=>{
  try{localStorage.setItem(slot,JSON.stringify(d));$('lmSaved').textContent='自動保存済み'}
  catch(e){$('lmSaved').textContent='端末保存不可・JSON書出を使用'}
 };
 function unpack(raw){
  const a=M.validate(JSON.parse(raw));
  return {version:1,name:Object.hasOwn(M.presets,a.name)?a.name:'custom',world:a.world,scale:a.scale,stiffness:a.stiffness,angles:a.angles,points:a.points,edges:a.edges};
 }
 try{const prior=localStorage.getItem(slot);if(prior)d=unpack(prior)}catch(e){$('lmSaved').textContent='保存データを読めません'}
 if(initial){hist.push(copy(d));d=M.validate(initial)}
 const click=(key,fn)=>$(key).onclick=fn;
 const set=(id,value)=>{$(id).value=value};
 const press=(attr,value)=>all('[data-'+attr+']').forEach(b=>b.setAttribute('aria-pressed',b.dataset[attr]===value));
 const resetSelection=()=>{selected=anchor=-1};
 const setSpan=()=>{span=Math.max(8,...d.points.map(p=>Math.hypot(...p)*2.32))};
 function guide(){
  const prefix=anchor<0?'':'#'+(anchor+1)+' → ';
  $('lmInfo').textContent=temporary||(live?(run?'背景をドラッグして視点を回転':'軌道を計算中…'):({
   move:LoomJobs.state.progress[0]?'個体をドラッグして移動　背景で視点を回転':'初めてなら「ガイド」へ　個体をドラッグで移動',
   add:prefix+'配置面を押して描く　始点で閉じる',link:prefix+(anchor<0?'結ぶ個体を2つ選択':'次の個体を選択'),
   cut:'線を押して切断　個体を押して削除',orbit:'ドラッグで視点を回転　ピンチ・ホイールで拡大'
  })[tool]);
 }
 function hint(msg){
  temporary=msg;guide();clearTimeout(timer);timer=setTimeout(()=>{temporary='';guide()},2900);
 }
 function draw(){
  const f=run?.frames[index],g=bounds;
  const points=f?f.points.map(p=>p.map((v,i)=>v/d.scale+g.origin[i])):d.points;
  const accels=!live&&$('lmForces').checked?M.physical(d).points.map(p=>LoomPhysics.acceleration(d.world,p)):null;
  const reference=live;
  view.update({points,edges:d.edges,selected:live?-1:selected,anchor:live?-1:anchor,plane:reference?'xz':plane,slice:reference?0:slice,grid:1,
   snap:$('lmSnap').checked,span,tool:live?'orbit':tool,playback:live,tensions:f?.tensions||null,accels});
 }
 function sync(){
  bounds=M.inspect(d);const g=bounds;
  press('tool',tool);press('shape',d.name);press('panel',panel);
  const geom=M.geometry(d),line=geom.kind==='line';
  const angle=geom.axis?Math.acos(Math.min(1,Math.abs(geom.axis[line?0:1])))*180/Math.PI:0;
  const perp=geom.axis&&Math.abs(geom.axis[1])>(1-1e-9);
  const axisAligned=geom.axis&&Math.abs(geom.axis[0])>(1-1e-9);
  const vertical=geom.axis&&Math.abs(geom.axis[2])>(1-1e-9);
  const match=line?(axisAligned?'flat':perp?'upright':vertical?'radial':''):
   perp?'flat':vertical?'upright':axisAligned?'face':'';
  press('align',match);
  const alignButton=k=>root.querySelector('[data-align='+k+']');
  alignButton('flat').textContent=line?'進行と平行':'軌道面に平行';
  alignButton('face').hidden=line;
  alignButton('radial').hidden=!line;
  $('lmAttitude').textContent=geom.kind==='empty'?'2体以上を置いてください':
   (line?'直線と進行方向':(geom.kind==='plane'?'配置面':'設計時の基準面 XZ')+'と軌道面')+'の角度　'+angle.toFixed(1)+'°'+
   (geom.kind!=='plane'?'':match==='upright'?'　XY 面・進行方向を含む':match==='face'?'　YZ 面・進行方向に直角':match==='flat'?'　XZ 面':'');
  for(const k of ['Angles','Nodes','Setup'])$('lm'+k).hidden=k.toLowerCase()!==panel;
  $('lmCounts').textContent=d.points.length+' 体　'+d.edges.length+' 区間';
  $('lmMeters').textContent='紐の全長 '+dist(g.total*d.scale);
  $('lmScale').textContent='1目盛 '+dist(d.scale);
  $('lmStatus').textContent=g.parts+' 組　'+(g.isolated?'未接続 '+g.isolated+' 体':'合計 '+num(d.points.length*10)+' g');
  $('lmUndo').disabled=!hist.length;$('lmRedo').disabled=!future.length;
  $('lmPlay').disabled=d.points.length<2;
  $('lmLaunch').textContent='▶ '+(d.world==='sun'?'太陽':'地球')+'へ投入';
  $('lmLaunch').disabled=$('lmFit').disabled=!d.edges.length;
  $('lmJudgeLive').disabled=!d.edges.length;
  $('lmDelete').disabled=$('lmSet').disabled=selected<0;
  $('lmBreak').disabled=anchor<0;$('lmSplit').disabled=!d.edges.length;
  $('lmSet').textContent=selected<0?'選択点を移動':'#'+(selected+1)+' を移動';
  if(selected>=0)xyz.forEach((a,i)=>set('lm'+a,+d.points[selected][i].toFixed(7)));
  axes.forEach((a,i)=>{set('lm'+a,d.angles[i]);set('lm'+a+'N',d.angles[i])});
  set('lmWorld',d.world);set('lmPlane',plane);set('lmSlice',slice);
  if(![...$('lmUnit').options].some(o=>+o.value===d.scale))$('lmUnit').add(new Option(dist(d.scale),String(d.scale)));
  set('lmUnit',d.scale);set('lmK',d.stiffness===0?'0':d.stiffness.toExponential(0));
  for(const option of $('lmK').options)option.disabled=d.world==='sun'&&+option.value>1e-10;
  $('lmConditions').textContent='ばね定数 '+force(M.physical(d).stiffness)+'/m。初期値は地球 1 µN/m、太陽 0.1 nN/m。太陽では張力の計算精度を確認した 0.1 nN/m を使います。';
  guide();draw();
 }
 function commit(old){
  if(JSON.stringify(old)===JSON.stringify(d))return;
  hist.push(old);if(hist.length>60)hist.shift();future=[];storage();LoomJobs.mark(0);
 }
 function edit(change,custom=true){
  const old=copy(d),selection=[selected,anchor];
  try{change();if(custom)d.name='custom';M.validate(d);commit(old)}
  catch(e){d=old;[selected,anchor]=selection;hint(e.message)}
  sync();
 }
 function restore(stack,out){
  if(!stack.length)return;
  out.push(d);d=stack.pop();resetSelection();setSpan();storage();sync();
 }
 function link(i){
  if(anchor<0||anchor===i){anchor=anchor===i?-1:i;selected=i;sync();return}
  const exists=d.edges.some(pair=>pair.includes(i)),last=anchor;
  edit(()=>{d.edges.push([last,i]);selected=i;anchor=tool==='link'||exists?-1:i});
 }
 function add(p){
  edit(()=>{
   const i=d.points.push(p.slice())-1;
   if(anchor>=0)d.edges.push([anchor,i]);
   anchor=selected=i;
  });
 }
 function drop(i){edit(()=>{M.remove(d,i);resetSelection()})}
 function node(i){
  if(live)return;
  if(tool==='cut')drop(i);
  else if(tool==='link'||tool==='add')link(i);
  else{selected=i;panel='nodes';sync()}
 }
 function edge(i){
  if(live)return;
  if(tool==='cut')edit(()=>{d.edges.splice(i,1);resetSelection()});
  else if(tool==='move')edit(()=>{M.split(d,i);selected=d.edges[i][1]});
 }
 function move(i,p,final){
  if(live||tool!=='move')return;
  if(!drag)drag=copy(d);
  d.points[i]=p.slice();selected=i;
  if(final){
   try{M.validate(d);if(M.distance(drag.points[i],p)>1e-8)d.name='custom';commit(drag)}
   catch(e){d=drag;hint(e.message)}
   drag=null;panel='nodes';sync();
  }else draw();
 }
 // Recompute every angle from the same unrotated edit, including across axes.
 // Rotating the last preview back and forth introduces rounding differences
 // that can break ties between symmetric designs during selection.
 let angleBase=null,reference=null,preview=null;
 const poseKey=()=>JSON.stringify([d.points,d.angles]);
 function turnControl(values){
  if(preview!==poseKey()){
   reference=copy(d);
   if(Object.hasOwn(M.presets,d.name)){
    const base=M.shape(d.name),rotated=copy(base);
    M.orient(rotated,d.angles);
    if(JSON.stringify(rotated.points)===JSON.stringify(d.points))reference=base;
   }
  }
  const target=copy(reference);
  if(values.some((v,i)=>v!==target.angles[i]))M.orient(target,values);
  d.points=target.points;d.angles=target.angles;preview=poseKey();
 }
 axes.forEach((a,i)=>{
  const range=$('lm'+a),field=$('lm'+a+'N');
  range.oninput=()=>{
   if(!angleBase)angleBase=copy(d);
   const angles=d.angles.slice();angles[i]=+range.value;
   turnControl(angles);sync();
  };
  range.onchange=()=>{if(angleBase){commit(angleBase);angleBase=null;sync()}};
  field.onchange=()=>edit(()=>{
   const angles=d.angles.slice();angles[i]=Math.min(360,Math.max(0,Math.round(+field.value)));turnControl(angles);
  },false);
 });
 function pose(name){
  edit(()=>{M.align(d,name);plane='xz';slice=0},false);
 }
 function changeTool(k){
  if(live)return;
  temporary='';tool=k;anchor=-1;
  if(!['orbit','move'].includes(k))panel='nodes';
  sync();
 }
 all('[data-tool]').forEach(b=>b.onclick=()=>changeTool(b.dataset.tool));
 all('[data-panel]').forEach(b=>b.onclick=()=>{panel=b.dataset.panel;sync()});
 all('[data-camera]').forEach(b=>b.onclick=()=>{
  const cam=b.dataset.camera;
  if(cam==='reset'){setSpan();draw()}
  if(['xz','xy','yz'].includes(cam)&&!live){plane=cam;set('lmPlane',cam);draw()}
  view.view(cam);
 });
 all('[data-shape]').forEach(b=>b.onclick=()=>{
  edit(()=>{
   const key=b.dataset.shape;
   d={...M.shape(key,d.world),scale:d.scale,stiffness:d.stiffness};
   resetSelection();plane='xz';slice=0;setSpan();
   tool=key==='blank'?'add':'move';panel=key==='blank'?'nodes':'angles';
   temporary='';
  },false);
  view.view('reset');
 });
 all('[data-align]').forEach(b=>b.onclick=()=>pose(b.dataset.align));
 click('lmZero',()=>edit(()=>turnControl([0,0,0]),false));click('lmUndo',()=>restore(hist,future));click('lmRedo',()=>restore(future,hist));
 click('lmBreak',()=>{anchor=-1;sync()});click('lmDelete',()=>{if(selected>=0)drop(selected)});
 click('lmSplit',()=>edit(()=>{M.split(d);resetSelection()}));
 const inputPoint=()=>xyz.map(a=>+$('lm'+a).value);
 click('lmPut',()=>add(inputPoint()));
 click('lmSet',()=>edit(()=>{if(selected>=0)d.points[selected]=inputPoint()}));
 $('lmSnap').onchange=draw;
 $('lmPlane').onchange=e=>{plane=e.target.value;slice=0;sync();view.view(plane)};
 $('lmSlice').onchange=e=>{slice=Math.min(10000,Math.max(-10000,+e.target.value));sync()};
 $('lmWorld').onchange=e=>edit(()=>{
  d.world=e.target.value;
  if(d.world==='sun'&&d.stiffness>1e-10)d.stiffness=0;
  hint('目盛の長さは共通。ばね定数は '+force(M.physical(d).stiffness)+'/m です');
 },false);
 $('lmUnit').onchange=e=>edit(()=>{d.scale=+e.target.value},false);
 $('lmK').onchange=e=>edit(()=>{d.stiffness=+e.target.value},false);
 $('lmForces').onchange=draw;
 click('lmExit',back);
 function file(show){$('lmLibrary').hidden=!show;$('lmMsg').textContent=''}
 click('lmFile',()=>file(true));click('lmDone',()=>file(false));
 function download(content,type,name){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
 }
 click('lmOut',()=>{download(JSON.stringify(d,null,2),'application/json','LUNA60-Tether.json');file(false)});
 click('lmIn',()=>$('lmInput').click());
 $('lmInput').onchange=async e=>{
  const source=e.target.files[0];e.target.value='';if(!source)return;
  try{
   if(source.size>512000)throw Error('512 KB 以下の設計ファイルを選んでください');
   const next=unpack(await source.text());if(closed||live)return;
   edit(()=>{d=next;resetSelection();setSpan();tool='move';panel='angles'},false);
   view.view('reset');file(false);
  }catch(e){$('lmMsg').textContent='読込失敗　'+e.message}
 };
 const stat=(title,v)=>'<div class="def"><span>'+title+'</span><b>'+v+'</b></div>';
 function layout(){
  for(const id of ['lmEditor','lmTools','lmUndoTools'])$(id).hidden=live;
  $('lmLaunch').hidden=$('lmQueueAdd').hidden=$('lmTrials').hidden=$('lmGuide').hidden=live;
  $('lmFile').disabled=$('lmWorld').disabled=live;
  $('lmStatus').hidden=live;$('lmTime').hidden=!live;
  $('lmStop').hidden=$('lmResult').hidden=!live;
  $('lmScrub').hidden=$('lmSpeed').hidden=!run;
  $('lmCsv').disabled=!run;
  $('lmPlay').disabled=live&&!run;
  $('lmPlay').textContent=!live?'張力を見る':!run?'計算中…':playing?'Ⅱ 一時停止':'▶ 再生';
  root.classList.toggle('lmLive',live);
  temporary='';guide();
 }
 function seek(n){
  index=Math.min(run.frames.length-1,Math.max(0,n));
  const f=run.frames[index];
  set('lmScrub',Math.round(1000*index/(run.frames.length-1)));
  $('lmTime').textContent=f.time>86400?num(f.time/86400)+' 日':num(f.time)+' s';
  const load=Math.max(0,...f.tensions);
  const slack=d.edges.filter(([a,b],j)=>M.distance(f.points[a],f.points[b])<run.restLengths[j]*(1-1e-9)).length;
  $('lmMeters').textContent='現在の最大張力 '+force(load);
  $('lmScale').textContent='たるみ '+slack+' 区間';
  $('lmStats').innerHTML=stat('現在の最大張力',force(load))+stat('全期間の最大張力',force(run.maxTension))+
   stat('全期間の最大伸び率',num(run.maxStrain*100)+' %')+stat('計算時間（公転の 1/12）',run.duration>86400?num(run.duration/86400)+' 日':num(run.duration)+' s')+
   stat('ばね定数',force(run.stiffness)+'/m')+stat('1体の質量','10 g');
  draw();
 }
 function pause(){
  cancelAnimationFrame(raf);raf=0;playing=false;
 }
 function toggle(){
  if(playing){pause();layout();return}
  if(index===run.frames.length-1)seek(0);
  playing=true;layout();const last=run.frames.length-1;let clock=performance.now(),position=index;
  const tick=now=>{
   position+=Math.max(0,now-clock)*last/12000*(+$('lmSpeed').value);clock=now;
   const n=Math.min(last,Math.round(position));if(index!==n)seek(n);
   if(n===last){pause();layout()}else raf=requestAnimationFrame(tick);
  };
  raf=requestAnimationFrame(tick);
 }
 function stop(){
  pause();if(worker)worker.terminate();worker=null;
  live=false;run=null;index=0;layout();sync();
 }
 function experiment(){
  const props=M.physical(d);
  if(d.points.length<2)return;
  const radius=props.world==='earth'?6921000:149597870700;
  if(bounds.radius*d.scale/radius>.01){hint('範囲が広すぎます。「実験条件」で1目盛を短くしてください');return}
  if(d.world==='sun'&&props.stiffness!==1e-10){hint('太陽の試験では「実験条件」で 0.1 nN/m を選んでください');return}
  live=true;layout();draw();
  $('lmStats').textContent='各個体の運動を計算しています…';$('lmWarning').textContent='';$('lmTime').textContent='';
  const fail=msg=>{stop();hint(msg)};
  const done=data=>{
   if(closed||!live)return;
   if(worker)worker.terminate();worker=null;
   if(data.error){fail(data.error);return}
   run=data;index=0;LoomJobs.mark(1);
   $('lmWarning').textContent=(run.extentRatio>.01?'範囲が広いため近似誤差に注意。':'')+
    '橙はその時刻に張力が強い紐、青灰は弱い紐。圧縮時は力が働きません。接触・破断は省略。最大値は計算刻み内の標本値です。';
   seek(0);toggle();
  };
  const workerText=['physics','loomPhysics'].map(k=>document.getElementById(k).textContent).join('\n')+
   '\nonmessage=e=>{try{postMessage(LoomPhysics.run(e.data))}catch(err){postMessage({error:err.message})}}';
  const url=URL.createObjectURL(new Blob([workerText],{type:'text/javascript'}));
  try{
   worker=new Worker(url);worker.onmessage=e=>done(e.data);
   worker.onerror=e=>{e.preventDefault();fail('物理計算を開始できませんでした')};worker.postMessage(props);
  }catch(e){try{done(LoomPhysics.run(props))}catch(x){fail(x.message)}}
  finally{URL.revokeObjectURL(url)}
 }
 click('lmPlay',()=>{if(run)toggle();else if(!live)experiment()});
 click('lmStop',stop);
 click('lmJudgeLive',()=>{stop();$('lmLaunch').click()});
 $('lmScrub').oninput=e=>{pause();layout();seek(Math.round(e.target.value*(run.frames.length-1)/1000))};
 click('lmCsv',()=>{
  const lines=['t_s,body,x_m,y_m,z_m,edge_from,edge_to,tension_N'];
  for(const f of run.frames){
   f.points.forEach((p,i)=>lines.push([f.time,i+1,...p,'','',''].join(',')));
   d.edges.forEach(([a,b],i)=>lines.push([f.time,'','','','',a+1,b+1,f.tensions[i]].join(',')));
  }
  download(lines.join('\r\n')+'\r\n','text/csv','LUNA60-Tether-Run.csv');
 });
 function key(e){
  if(trials.key(e))return;
  if(e.key==='Escape'){
   e.preventDefault();
   if(!$('lmLibrary').hidden)file(false);else if(live)stop();else if(anchor>=0){anchor=-1;sync()}else back();return;
  }
  if(!$('lmLibrary').hidden||e.target.matches('input,select'))return;
  if(e.code==='Space'&&!e.repeat){e.preventDefault();$('lmPlay').click();return}
  if(live)return;
  if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();$(e.shiftKey?'lmRedo':'lmUndo').click()}
  if(e.key==='Delete'&&selected>=0)drop(selected);
 }
 view=loomView(cv,{node,edge,add,move,hint});
 cv.snapshot=()=>copy({...d,selected,anchor,tool,live,index,frame:run?.frames[index]});
 cv.project=p=>view.project(p);
 const trials=loomTrials(root,{
  get:()=>copy(d),hint,download,
  start:()=>{panel='angles';changeTool('move');hint('形を選ぶか「白紙」から描いてください')},
  demo:()=>{
   if(d.points.length<2||!d.edges.length){hint('形を選んで2体以上を結んでください');return}
   if(d.world!=='earth')edit(()=>{d.world='earth';d.stiffness=0},false);
   experiment();
  },
  edit:shape=>{
   edit(()=>{d=copy(shape);resetSelection();setSpan();tool='move';panel='angles';plane='xz';slice=0},false);
   view.view('reset');hint('修正後は左下の「'+(d.world==='earth'?'地球':'太陽')+'へ投入」で再試験できます');
  }
 });
 document.addEventListener('keydown',key,true);
 setSpan();sync();storage();
 return ()=>{closed=true;clearTimeout(timer);document.removeEventListener('keydown',key,true);pause();worker?.terminate();trials.dispose();view.dispose()};
}
