/* #097 trial viewer. Only the worker advances the dynamics. The body
   display uses the same geometry and measured samples, including pitch.
   Long-run samples are unevenly spaced. Scrubbing always uses SI time. */
function mountSunView(host,back){
 'use strict';
 const $=k=>host.querySelector('#sv'+k),D=SunData,day=86400;
 const all=new Map(D.entries.map(e=>[e.id,e])),at=id=>all.get(id);
 const names=SunShapes.names,kind=e=>names[e.g.kind],title=e=>'#'+e.id+' '+kind(e);
 const modes={ancestor:'祖先 #097',frozen:'投入時の応答に固定',locked:'姿勢を固定',gravity:'重力のみ',memoryOff:'記憶を使わない',neutral:'応答を中立に固定'};
 const fmt=(x,d=2)=>x.toLocaleString('ja-JP',{maximumFractionDigits:d});
 const sign=(x,d=2)=>(x>0?'＋':'')+fmt(x,d);
 const set=(k,v)=>$(k).textContent=v,press=(k,on)=>$(k).setAttribute('aria-pressed',String(on));
 const get=k=>+$(k).value;
 const hrs=t=>t>=day?fmt(t/day,3)+' 日':t>=3600?fmt(t/3600,2)+' 時間':fmt(t,0)+' 秒';
 const km=x=>Math.abs(x)<1000?fmt(x,1)+' m':fmt(x/1000,x<1e5?2:1)+' km';
 const status=(a,places=2)=>a.first!=null?fmt(a.first,places)+' 日で離脱':a.cut?'判定保留':fmt(a.days)+' 日維持';
 const opts=map=>Object.entries(map).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('');
 const available=[...new Set([D.best,...D.picks,'097',...D.champions,...all.keys()])];
 const download=(name,content)=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([content],{type:'text/csv;charset=utf-8'}));
  a.download='LUNA60-Sun097-'+name+'.csv';a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),2000);
 };
 host.innerHTML=`
 <div class="svRow svTop">
  <div class="svField">
   <button id="svBack">‹ 戻る</button>
   <select id="svPick" aria-label="試す個体"></select>
   <select id="svCase" aria-label="初期条件と外乱"></select>
  </div>
  <div class="svField">
   <label>期間<select id="svDays">${opts({1:'1日',30:'30日',365:'365日',1096:'1,096日',3653:'3,653日'})}</select></label>
   <label>許容<select id="svLimit">${opts({1000:'1,000 km',10000:'10,000 km'})}</select></label>
   <button id="svImport" title="夜間探索の候補をJSONから読み込んで再試験">夜間読込</button>
   <input hidden type="file" id="svFile" accept=".json,application/json">
   <button id="svData" aria-label="飛行記録をCSV形式で保存">CSV</button>
  </div>
 </div>
 <div id="svNotice" role="status"></div>
 <div class="svLayout">
  <div class="svMain">
   <div class="svStage">
    <canvas id="svBody" aria-label="受光面、入射光と合力。ドラッグで回転、ホイールで拡大"></canvas>
    <canvas id="svGlobe" hidden aria-label="太陽と目標、選択した個体と対照の軌道"></canvas>
    <div class="svHud"><strong id="svName"></strong><small id="svPose"></small></div>
    <div class="svTools svRow">
     <button id="svShape" aria-pressed="true">個体</button>
     <button id="svOrbit" aria-pressed="false">全軌道</button>
     <button id="svHome" aria-label="視点を戻す" title="視点を戻す">↺</button>
    </div>
    <span id="svLegend" class="svLegend"></span>
    <div class="svWait" id="svWait" hidden role="status">
     <b id="svProgress"></b><progress id="svBusy" aria-label="試験を計算中"></progress>
     <button id="svRetry" hidden>再試行</button>
    </div>
   </div>
   <div class="svRow svTime">
    <button id="svPlay" class="ok" aria-label="飛行を再生" aria-pressed="false">▶</button>
    <span id="svClock">0 秒</span>
    <input type="range" id="svSeek" min="0" step="any" max="1" value="0" aria-label="経過時間">
    <select id="svRate" aria-label="再生倍率"><option value=".1">0.1×</option><option value=".5">0.5×</option><option value="1" selected>1×</option><option value="4">4×</option></select>
    <button id="svJump">離脱へ</button>
   </div>
   <div class="svRow svLine">
    <div><b id="svIndex"></b><small id="svBirth"></small></div>
    <div class="svProgress"><div id="svMarks"></div><input id="svGen" aria-label="世代ごとの代表" type="range" min="0" step="1" value="0"></div>
    <button id="svLink" title="親を表示">親へ</button>
    <button id="svSweep" aria-pressed="false">▶ 進化を再生</button>
   </div>
  </div>
  <div class="svSide">
   <div class="svCard">
    <div class="svRow"><h2>目標点からの距離</h2><b id="svStatus">計算中</b></div>
    <div class="svRow"><strong id="svInstant">—</strong>
     <select id="svPlotType" aria-label="グラフの量">${opts({x:'位置ずれ',angle:'姿勢角',action:'材料応答'})}</select>
    </div>
    <div id="svPlot" aria-label="時間変化。グラフを押して時刻を移動"></div>
    <div class="svKey"><span>選択個体</span><span id="svRefKey"></span><span id="svThreshold">許容</span></div>
    <div class="svSettings">
     <button data-end="7200">最初の2時間</button><button data-end="86400">1日</button><button data-end="2592000">30日</button><button data-end="0">全期間</button>
    </div>
   </div>
   <section class="svCard svCompare">
    <div class="svRow"><h2>初離脱まで・30秒刻み</h2><select id="svCompare" aria-label="比較対象">${opts(modes)}</select></div>
    <div class="svBar" id="svA"><i></i><span></span><b></b></div>
    <div class="svBar" id="svB"><i></i><span></span><b></b></div>
    <p id="svComment"></p><small id="svUncertainty"></small>
   </section>
   <div class="svCard svSense">
    <span>受光<b id="svLight"></b></span><span>記憶<b id="svHeat"></b></span>
    <span>材料応答<b id="svAction"></b></span><span>合力<b id="svForce"></b></span>
    <span>回転<b id="svSpin"></b></span><span>トルク<b id="svTorque"></b></span>
   </div>
  </div>
 </div>
 <div class="svMore">
  <details id="svTrials"><summary>保存した試験結果を比較</summary><div class="svTable" id="svRecords"></div></details>
  <details id="svDetail"><summary>受光と回転の仕組み・計算条件</summary><div id="svInfo"></div></details>
 </div>`;
 const pickText=id=>(id===D.best?'★ ':id==='097'?'祖先 ':D.picks.includes(id)?'形態代表 ':'')+title(at(id));
 for(const id of available)$('Pick').add(new Option(pickText(id),id));
 D.cases.forEach((c,i)=>$('Case').add(new Option(c.name,String(i))));
 $('Pick').value=D.best;
 $('Days').value='365';$('Limit').value='10000';
 $('Gen').max=D.champions.length-1;
 const maxScore=Math.max(...D.champions.map(id=>at(id).score))||1;
 $('Marks').innerHTML=D.champions.map((id,i)=>'<i data-gen="'+i+'" title="'+(i?'第'+i+'世代':'祖先')+'　'+title(at(id))+'" style="height:'+Math.max(8,100*at(id).score/maxScore)+'%"></i>').join('');
 const model=evoView($('Body'));
 let globe,wide=false,dead=false,anim,worker,chosen,frame=0,clock=0,prev=0,run,ref,playing=false,sweep=false,sweepStart=0;
 let stopT=0,windowT=0,gen=0,busy=false,legend='',cursor=()=>{},range=0,lastGlobe=0;
 const memo=new Map(),refLabel=()=>modes[$('Compare').value];

 // External files are data only. Never trust archived scores as flight results
 // and never merge them into a built-in generation, lineage or test table.
 const night=new Set();
 function parseNight(obj){
  const bad=()=>{throw Error('invalid night data')};
  const int=n=>Number.isSafeInteger(n)&&n>=0;
  if(obj?.format!=='sun-night-1'||!int(obj.generation)||!Array.isArray(obj.entries)||
    !obj.entries.length||obj.entries.length>12)bad();
  const seen=new Set();
  return obj.entries.map(e=>{
   if(!e||typeof e.id!=='string'||!/^N[0-9]{1,9}$/.test(e.id)||seen.has(e.id)||!int(e.stage)||
      e.stage>4||!Number.isFinite(e.score))bad();
   const raw=e.g;
   if(!raw||!SunShapes.kinds.includes(raw.kind)||!Array.isArray(raw.w)||raw.w.length!==4||
      !raw.w.every(x=>Number.isFinite(x)&&Math.abs(x)<Number.MAX_VALUE/100))bad();
   const g={kind:raw.kind,w:[...raw.w]};
   for(const k of ['fold','aspect','twist','absorb','reflect','contrast','tau','horizon','cut']){
    if((k==='cut'&&raw.kind==='pyramid'||k==='horizon')&&raw[k]===undefined)continue;
    if(!Number.isFinite(raw[k]))bad();
    g[k]=raw[k];
   }
   if(g.tau<=0||('cut' in g&&(g.cut<.1||g.cut>.85))||
      Object.keys(raw).some(k=>!Object.hasOwn(g,k)))bad();
   SunShapes.build(g);
   seen.add(e.id);
   return {id:e.id,g,score:e.score,stage:e.stage,gen:0,parent:null,nightGen:obj.generation};
  });
 }
 let request=0;
 $('Import').onclick=()=>$('File').click();
 $('File').onchange=async()=>{
  const file=$('File').files[0];$('File').value='';if(!file)return;
  const ticket=++request;
  let entries;
  try{
   entries=parseNight(JSON.parse(await file.text()));
  }catch{
   if(!dead&&ticket===request){
    set('Notice','夜間探索の結果を読み込めません。best.json（sun-night-1 形式・候補1〜12件）を指定してください。');
    $('Notice').className='svError';
   }
   return;
  }
  if(dead||ticket!==request)return;
  stop();cancel();memo.clear();
  for(const k of night)all.delete(k);
  night.clear();$('Pick').querySelector('optgroup')?.remove();
  const group=document.createElement('optgroup');group.label='夜間探索';
  for(const e of entries){
   all.set(e.id,e);night.add(e.id);
   group.append(new Option('夜間 '+title(e)+'　段階 '+e.stage,e.id));
  }
  $('Pick').prepend(group);$('Compare').value='ancestor';
  choose(entries[0].id);
 };
 function pause(){
  playing=false;press('Play',false);set('Play','▶');$('Play').setAttribute('aria-label','飛行を再生');
 }
 function stop(){
  pause();sweep=false;press('Sweep',false);set('Sweep','▶ 進化を再生');
 }
 function cancel(){
  if(worker){worker.terminate();worker=null}
 }
 function progress(message,error=false){
  busy=!!message;
  $('Wait').hidden=!busy;$('Retry').hidden=!error;$('Busy').hidden=error;
  set('Progress',message);
  for(const k of ['Play','Seek','Jump','Data','PlotType','Orbit','Shape'])$(k).disabled=busy;
  if(busy){
   set('Status',error?'未完了':'計算中');$('Status').className='';
   set('Instant','—');set('Clock','—');$('Seek').value=0;
   set('Comment',message);set('Uncertainty','');$('Plot').innerHTML='';$('Plot').style.minHeight='92px';
   for(const k of ['Light','Heat','Action','Force','Spin','Torque'])set(k,'—');
   for(const k of ['A','B']){const b=$(k);b.querySelector('b').textContent='—';b.querySelector('i').style.width='0%'}
  }else $('Plot').style.minHeight='';
 }

 function dispatch(){
  cancel();run=null;ref=null;
  const id=chosen.id,scenario=D.cases[get('Case')],days=get('Days'),limit=get('Limit');
  const rival=$('Compare').value,control=rival==='ancestor'?'097':id;
  const pair=[[id,'free'],[control,rival==='ancestor'?'free':rival]];
  const names=pair.map(([i,mode])=>[i,mode,get('Case'),days,limit].join('/'));
  $('A').querySelector('span').textContent='#'+id+'　自由回転';
  $('B').querySelector('span').textContent=refLabel();
  set('RefKey',refLabel());
  const tasks=[];
  for(const [j,[i,mode]] of pair.entries())if(!memo.has(names[j]))tasks.push({genome:at(i).g,scenario,days,mode,limit,key:names[j]});
  function ready(){
   cancel();progress('');
   run=memo.get(names[0]);ref=memo.get(names[1]);
   for(const name of names){const item=memo.get(name);memo.delete(name);memo.set(name,item)}
   while(memo.size>6)memo.delete(memo.keys().next().value);
   stopT=run.rows.at(-1).t;
   frame=clock=0;
   if(wide)setupGlobe();
   compare();setRange(range);sweepStart=performance.now();
  }
  if(!tasks.length){ready();return}
  const message=n=>'飛行を計算中　'+n+' / '+tasks.length+(days>1096?'　長期試験には時間がかかります':'');
  progress(message(1));
  function failed(m){cancel();stop();progress(m||'計算を完了できませんでした',true)}
  const source=['evoFaces','sunShapes','sunFlight'].map(k=>document.getElementById(k).textContent).join('\n')+
   '\nonmessage=({data})=>{try{let g,model;for(const item of data){const key=JSON.stringify(item.genome);if(key!==g){g=key;model=SunFlight.compile(item.genome)}postMessage({key:item.key,run:SunFlight.run(item.genome,{...item,record:true,model})})}}catch(e){postMessage({error:e.message})}}';
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  try{worker=new Worker(url)}catch{failed('この環境では別スレッドを起動できません');return}finally{URL.revokeObjectURL(url)}
  const current=worker;let done=0;
  worker.onmessage=({data})=>{
   if(dead||current!==worker)return;
   if(data.error){failed(data.error);return}
   memo.set(data.key,data.run);
   if(++done===tasks.length)ready();else set('Progress',message(done+1));
  };
  worker.onerror=()=>{if(!dead&&current===worker)failed()};
  worker.postMessage(tasks);
 }
 function choose(id,i=null){
  const e=at(id),external=night.has(id);
  $('Notice').className='';
  set('Notice',external?'夜間探索の best.json から第'+e.nightGen+'世代までの候補'+night.size+'件を読込。段階 '+e.stage+' の個体を画面の条件で再計算します。下の保存試験表は内蔵の個体のみです。':'');
  gen=i??Math.max(0,e.gen);chosen=e;
  $('Pick').value=id;
  $('Gen').value=gen;
  [...$('Marks').children].forEach((m,j)=>m.className=external?'':gen===j?'svHere':j<gen?'svPast':'');
  set('Index',gen?'第'+gen+' / '+$('Gen').max+'世代':'祖先 #097');
  set('Birth',gen?(D.champions[gen]===id?'世代代表':'誕生世代')+'　#'+id:'開始個体');
  if(external){set('Index','夜間探索');set('Birth','#'+id)}
  $('Link').disabled=!e.parent;
  set('Link',e.parent?'親 #'+e.parent:'親なし');
  const g=e.g,body=SunShapes.build(g);
  model.update(body);
  $('Compare').querySelector('option[value="ancestor"]').disabled=id==='097';
  if(id==='097'&&$('Compare').value==='ancestor')$('Compare').value='frozen';
  else if(sweep&&id!=='097')$('Compare').value='ancestor';
  set('Name',title(e));set('Pose','1 au　回転自由');
  const c=D.cases[get('Case')];
  if(!wide)model.draw({dir:[-Math.sin((c.pitch||0)*Math.PI/180),0,Math.cos((c.pitch||0)*Math.PI/180)],angle:c.pitch||0,
   force:[0,0,0],action:0,heat:0,flux:1361*(c.light??1)});
  const condition=['進行 '+sign(c.dv??-.4,4)+' m/s','半径 '+sign(c.radial||0,4)+' m/s','初期ずれ '+sign(c.offset||0)+' km',
   '姿勢 '+sign(c.pitch||0)+'°','角速度 '+sign(c.spin||0,6)+'°/s','質量 '+fmt(body.mass*1000*(c.mass??1),3)+' g','日射 '+fmt((c.light??1)*100,2)+'%'];
  if(c.wave)condition.push('27日周期 ±'+fmt(c.wave*100,3)+'%');
  if(c.kick)condition.push((c.when??90)+'日目に '+sign(c.kick,4)+' m/s');
  if(c.shift)condition.push('応答バイアス '+sign(c.shift,4));
  const dims=['折り '+fmt(g.fold,2)+'°','取付 '+sign(g.twist,2)+'°','縦横比 '+fmt(g.aspect,3),
   '反射 '+fmt(g.reflect*100,2)+'%','吸収 '+fmt(g.absorb*100,2)+'%','変調 '+fmt(g.contrast,3),'記憶 '+fmt(g.tau,1)+' s'];
  const cutName={oblique:'頂点のずれ',ridge097:'棟の長さ',frustum:'上辺の比',twin:'右峰の比',saddle:'中心高の比',diamond:'端の幅',wing097:'翼の幅'};
  if(cutName[g.kind])dims.splice(3,0,cutName[g.kind]+' '+fmt((g.cut??.45)*100,1)+'%');
  const chips=list=>'<div class="svChips">'+list.map(v=>'<b>'+v+'</b>').join('')+'</div>';
  $('Info').innerHTML='<b>'+c.name+'</b>'+chips(condition)+'<p>'+title(e)+'　'+(external?'夜間の候補':e.parent?'親 #'+e.parent:'元の系統')+'　総膜面積 '+fmt(body.area*1e4)+' cm²</p>'+chips(dims)+
   '<p>光の方向と強度、吸収の記憶、定数に重み ['+g.w.map(v=>fmt(v,3)).join(' / ')+'] を掛け合わせ、和を tanh で −1〜＋1 に変換。左右で反射と透過の配分が変わります。面色は反射率、発光点は記憶の表示です。</p>'+
   '<p>回転は軌道面に垂直な軸のまわりの1自由度。光圧トルクと重力勾配で姿勢が変化します。時計や外部測位で目標を読み取る機能はありません。惑星の摂動、熱放射の反動、反射後の再衝突は省略。材料は仮想の特性です。</p>'+
   '<p>棒グラフは世代ごとに保存した代表の探索得点。複数条件で離脱までの長さを評価しています。各世代の代表には異なる親を持つ個体も含みます。★ は候補を精密に再試験した選抜個体です。</p>'+
   '<p>長期の表示では計算点を間引くため、速い回転の向きが逆に見える場合があります。「最初の2時間」で動きを確認してください。回転が速すぎるとその時点で計算を打ち切り、維持とは数えません。</p>';
  dispatch();
 }
 function compare(){
  const id=$('Compare').value;
  for(const [k,r] of [['A',run],['B',ref]]){
   const bar=$(k);
   bar.querySelector('i').style.width=100*(r.first??r.days)/get('Days')+'%';
   bar.querySelector('b').textContent=status(r,2)+(r.cut&&r.first!=null?' *':'');
  }
  const messages={
   ancestor:'同じ初期条件で #097 も自由に回転させます。',
   frozen:'形をそろえて、対照の材料応答を投入時の値に固定します。',
   memoryOff:'対照は過去の吸収を使う重みをゼロにします。',
   locked:'対照の姿勢を軌道座標で保持し、回転を拘束します。',
   gravity:'対照は光圧ゼロで飛行します。',
   neutral:'対照は左右の反射率を基準値にそろえます。'
  };
  const gap=(run.first??run.days)-(ref.first??ref.days);
  let note=messages[id];
  if(run.cut||ref.cut)note='高速回転で'+(run.cut&&ref.cut?'両方':run.cut?'選択個体':'対照')+'を途中で打ち切り。打ち切り後の結果は不明です。';
  else if(run.first==null&&ref.first==null)note+=' 両方とも全期間で圏内です。';
  else if(Math.abs(gap)*day<30)note+=' 記録上の差は計算刻み未満です。';
  else note+=' '+(gap>0?'選択個体':'対照')+'が'+(run.first==null||ref.first==null?'少なくとも ':' ')+fmt(Math.abs(gap),Math.abs(gap)<.1?4:2)+' 日長く圏内を維持。';
  note+=' 最大ずれ '+km(run.max*1000)+'、再進入 '+run.returns+' 回。';
  set('Comment',note);
  const caseNo=get('Case'),sensitive=chosen.id==='D0805'&&get('Days')===1096&&get('Limit')===10000&&[1,7].includes(caseNo);
  set('Uncertainty',sensitive?'判定は不確実。保存試験の30秒刻みでは'+(caseNo===1?'維持、15秒の高精度試験では1,091日で離脱。':'1,012日で離脱、15秒の高精度試験では維持。'):'回転の差が積み重なるため、計算刻みや実行環境によって日数や判定が変わります。');
  $('Uncertainty').className=sensitive?'svWarn':'';
  set('Jump',run.first!=null?'離脱へ':run.cut?'中断へ':'終点へ');
  $('Info').querySelector('.svResult')?.remove();
  $('Info').insertAdjacentHTML('afterbegin','<p class="svResult">圏内 '+fmt(run.inside*100,2)+'%　最大角速度 '+fmt(run.rate,5)+'°/s　応答範囲 '+fmt(run.actionMin,6)+' 〜 '+fmt(run.actionMax,6)+'</p>');
 }

 // Sampling is much denser during initial rotation. Never infer time from
 // a row number, or connect wrapped angles across the ±180° boundary.
 function indexAt(rows,t){
  let a=0,b=rows.length-1;
  while(a<b){const c=(a+b+1)>>1;if(rows[c].t>t)b=c-1;else a=c}
  return a;
 }
 function plot(){
  const axis=$('PlotType').value,dist=axis==='x',limit=get('Limit')*1000;
  const num=r=>r[axis];
  const A=run.rows.slice(0,indexAt(run.rows,windowT)+1),B=ref.rows.slice(0,indexAt(ref.rows,windowT)+1);
  let max=dist?Math.max(1,...A.map(num),...B.map(num)):axis==='angle'?180:1;
  const clipLine=dist&&max<limit*.12;
  if(dist&&!clipLine)max=Math.max(limit,max);
  const log=dist&&max>limit*6;
  const relative=x=>log?Math.log1p(x/limit)/Math.log1p(max/limit):x/max;
  const x=t=>10+310*t/windowT;
  const y=v=>dist?102-78*relative(v):63-39*relative(v);
  const tick=v=>dist?km(v):fmt(v,2)+(axis==='angle'?'°':'');
  const grid=Array.from({length:5},(_,i)=>'M'+(10+i*310/4)+' 21v81 M10 '+(24+i*78/4)+'h310').join(' ');
  const line=rows=>rows.map((r,i)=>(i&&!(axis==='angle'&&Math.abs(num(r)-num(rows[i-1]))>180)?'L':'M')+x(r.t).toFixed(2)+' '+y(num(r)).toFixed(2)).join('');
  const guide=clipLine?'':'<path d="M10 '+y(dist?limit:0)+'h310" stroke="#acc1d0" stroke-dasharray="3 4"/>';
  const c=D.cases[get('Case')],impulse=(c.when??90)*day;
  const marker=c.kick&&impulse<=windowT?'<line x1="'+x(impulse)+'" x2="'+x(impulse)+'" y1="22" y2="102" stroke="#e89af4" stroke-dasharray="2 3"/>':'';
  set('Threshold',dist?(clipLine?'許容は枠外':'許容 '+fmt(limit/1000,0)+' km'):'ゼロ');
  $('Plot').innerHTML=`<svg viewBox="0 0 330 124" preserveAspectRatio="none" role="img" aria-label="${$('PlotType').selectedOptions[0].text}の時系列">
   <path fill="none" stroke="#426888" opacity=".35" d="${grid}"/>${guide}${marker}
   <path fill="none" stroke="#ffca80" d="${line(B)}" stroke-width="1.5" stroke-dasharray="4 3"/>
   <path fill="none" stroke="#73f4d9" d="${line(A)}" stroke-width="1.7"/>
   <text x="10" y="13">${dist?'':'±'}${tick(max)}${log?'　対数目盛':''}</text>
   <text x="320" y="13" text-anchor="end">${marker?'外乱 '+(c.when??90)+'日目':''}</text>
   <text x="10" y="119">0</text><text x="165" y="119" text-anchor="middle">${hrs(windowT/2)}</text>
   <text x="320" y="119" text-anchor="end">${hrs(windowT)}</text>
   <line id="svMarker" y1="20" y2="102" stroke="#fff" opacity=".6"/><circle id="svDot" r="3.2" fill="#defeef"/>
  </svg>`;
  cursor=r=>{const u=x(r.t);$('Marker').setAttribute('x1',u);$('Marker').setAttribute('x2',u);
   $('Dot').setAttribute('cx',u);$('Dot').setAttribute('cy',y(num(r)))};
 }
 function setupGlobe(){
  if(!globe)globe=cosmos($('Globe'));
  const mm=v=>v.map(x=>x*1000),paired=ref.rows.at(-1).t>=stopT;
  const rows=run.rows.map(r=>{
   const p=mm(r.p),base=[0,0,0];
   if(paired){
    const i=indexAt(ref.rows,r.t),a=ref.rows[i],b=ref.rows[i+1];
    const f=b?(r.t-a.t)/(b.t-a.t):0;
    for(let k=0;k<3;k++)base[k]=(a.p[k]+(b?(b.p[k]-a.p[k])*f:0))*1000;
   }
   return {t:r.t,phase:r.phase,units:[{id:1,origin:[0,0,0],p,base}]};
  });
  globe.update({world:'sun',radius:149597870700,duration:run.period,rows,
   summary:[{max:run.max*1e6,baseMax:paired?ref.max*1e6:0}]});
  legend=paired?'実線 選択　破線 対照':'対照は途中で打ち切り　破線 基準';
 }
 function orbitFrame(){
  const a=globe.frame(frame,1);
  set('Legend',legend+'　ずれ ×'+fmt(a.factor,a.factor<10?2:0));
 }
 function draw(){
  const r=run.rows[frame];
  $('Seek').value=r.t;cursor(r);
  set('Clock',hrs(r.t));set('Instant',km(r.x));
  const outside=r.x>get('Limit')*1000;
  const stopped=frame===run.rows.length-1,returned=run.first!=null&&run.first*day<r.t;
  set('Status',stopped&&run.cut?'判定保留':outside?'離脱':returned?'再進入':stopped?'維持':'判定中');
  $('Status').className=outside||stopped&&run.cut?'svOut':'';
  set('Pose',wide?'太陽 1 au　'+fmt(r.t/run.period,3)+' 周':'姿勢 '+sign(r.angle,1)+'°　1軸自由');
  set('Light',fmt(r.hit,3)+' W');set('Heat',fmt(r.heat*100,2)+'%');
  set('Action',fmt(r.action,5));set('Force',fmt(Math.hypot(...r.force),3)+' nN');
  set('Spin',sign(r.spin,4)+'°/s');set('Torque',sign(r.torque[1],3)+' nN·mm');
  if(wide)orbitFrame();
  else{model.draw(r);set('Legend',(windowT<=7200?'入射と合力の方向':'回転は「最初の2時間」で確認'))}
 }
 function seek(t){
  if(!run||busy)return;
  clock=Math.min(windowT,Math.max(0,t));frame=indexAt(run.rows,clock);
  draw();
 }
 function setRange(seconds){
  range=seconds;
  const buttons=host.querySelectorAll('[data-end]');
  if(seconds>=stopT&&seconds!==7200)range=0;
  if(stopT<=7200)range=0;
  windowT=range?run.rows[indexAt(run.rows,range)].t:stopT;
  for(const b of buttons){
   b.setAttribute('aria-pressed',String(+b.dataset.end===range));
   b.disabled=+b.dataset.end>=stopT;
  }
  $('Seek').max=windowT;
  plot();seek(0);
 }
 function refresh(keepSweep=false){
  if(!keepSweep)stop();
  choose($('Pick').value,gen);
 }
 function mode(orbit){
  wide=orbit;
  press('Shape',!orbit);press('Orbit',orbit);
  $('Globe').hidden=!orbit;$('Body').hidden=orbit;
  if(!run||busy)return;
  if(orbit)setupGlobe();
  draw();
 }
 function generation(i){
  choose(D.champions[i],i);
 }
 function tick(t){
  if(dead)return;
  const dt=prev?Math.min(150,t-prev):0;prev=t;
  if(!busy&&run){
   if(sweep&&t-sweepStart>820){
    if(gen<D.champions.length-1)generation(gen+1);else stop();
   }else if(playing){
    clock=Math.min(windowT,clock+get('Rate')*dt*windowT/15000);
    const i=indexAt(run.rows,clock);
    if(i!==frame){frame=i;draw()}
    if(clock>=windowT)pause();
   }
   if(wide&&t-lastGlobe>=50&&!busy&&run){orbitFrame();lastGlobe=t}
  }
  anim=requestAnimationFrame(tick);
 }
 $('Play').onclick=()=>{
  const was=playing;stop();if(was||!run)return;
  if(clock>=windowT)seek(0);
  playing=true;set('Play','Ⅱ');press('Play',true);$('Play').setAttribute('aria-label','飛行を一時停止');
 };
 $('Seek').oninput=()=>{stop();seek(get('Seek'))};
 $('Jump').onclick=()=>{
  stop();setRange(0);
  const row=run.rows.find(r=>r.x>1000*get('Limit'));seek(row?.t??stopT);
 };
 $('Back').onclick=back;
 $('Pick').onchange=()=>{stop();choose($('Pick').value)};
 $('Gen').oninput=()=>{stop();generation(get('Gen'))};
 $('Marks').onclick=e=>{if(e.target.dataset.gen!=null){stop();generation(+e.target.dataset.gen)}};
 $('Sweep').onclick=()=>{
  const was=sweep;stop();if(was)return;
  sweep=true;set('Sweep','Ⅱ 進化を停止');press('Sweep',true);generation(0);
 };
 $('Link').onclick=()=>{if(chosen.parent){stop();choose(chosen.parent)}};
 for(const k of ['Case','Days','Limit','Compare','Retry'])$(k)[k==='Retry'?'onclick':'onchange']=()=>refresh();
 $('PlotType').onchange=()=>{if(!busy&&run){plot();draw()}};
 $('Plot').onpointerdown=e=>{
  if(busy||!run)return;
  const rect=$('Plot').querySelector('svg').getBoundingClientRect();stop();
  seek(((e.clientX-rect.left)/rect.width*330-10)*windowT/310);
 };
 for(const b of host.querySelectorAll('[data-end]'))b.onclick=()=>{if(!busy&&run){stop();setRange(+b.dataset.end)}};
 $('Orbit').onclick=()=>mode(true);$('Shape').onclick=()=>mode(false);
 $('Home').onclick=()=>wide?globe?.home():model.home();
 $('Data').onclick=()=>{
  const header='id,case_index,mode,limit_km,t_s,x_m,z_m,distance_m,x_speed_mps,z_speed_mps,pitch_deg,spin_degps,action,memory,hit_W,body_fx_nN,body_fz_nN,torque_nNmm';
  const lines=[header],rival=$('Compare').value;
  for(const [series,id,m] of [[run,chosen.id,'free'],[ref,rival==='ancestor'?'097':chosen.id,rival==='ancestor'?'free':rival]]){
   for(const r of series.rows)lines.push([id,get('Case'),m,get('Limit'),r.t,r.p[0],r.p[2],r.x,r.v[0],r.v[2],r.angle,r.spin,r.action,r.heat,r.hit,r.force[0],r.force[2],r.torque[1]].join(','));
  }
  download(chosen.id+'-'+get('Case')+'-'+rival,lines.join('\n')+'\n');
 };

 // The sensitivity matrix always refers to the archived high-resolution
 // tests, not a user's changed duration or threshold in the live controls.
 function records(){
  const result=(id,i,mode='free')=>D.tests.find(r=>r.id===id&&r.caseIndex===i&&r.mode===mode);
  const cell=(id,i,m)=>{
   const r=result(id,i,m);
   return !r?'—':r.first!=null?fmt(r.first,1):r.cut?'保留':'維持';
  };
  const rows=D.cases.map((c,i)=>'<tr><td><button data-trial="'+i+'">'+(i<4?'学':'検')+' '+c.name+'</button></td><td>'+cell('097',i)+'</td><td class="pass">'+cell(D.best,i)+'</td><td>'+cell(D.best,i,'frozen')+'</td></tr>');
  const groups=D.picks.map(id=>'<tr><td><button data-pick="'+id+'">'+title(at(id))+'</button></td><td>'+cell(id,0)+'</td><td>'+cell(id,4)+'</td></tr>');
  $('Records').innerHTML='<b>初離脱の日数　1,096日間・許容10,000 km</b><p>保存値は30秒刻み。D0805 の −360 mm/s と120日目の衝撃は、高精度な15秒刻みでは判定が逆転しました。ブラウザーでの再計算でも差が出ます。</p><p>学は学習、検は選抜後の検証。祖先と選抜個体を自由回転で試し、選抜個体の応答を投入時に固定した条件と比べました。初離脱がなければ維持です。行のボタンで再試験できます。</p>'+
    '<table><thead><tr><th>条件</th><th>#097</th><th>#'+D.best+'</th><th>応答固定</th></tr></thead><tbody>'+rows.join('')+'</tbody></table>'+
    '<p>形態ごとの代表　初速差を反転した影響</p><table><thead><tr><th>個体</th><th>−400 mm/s</th><th>＋400 mm/s</th></tr></thead><tbody>'+groups.join('')+'</tbody></table>';
  $('Records').onclick=e=>{
   const {trial,pick}=e.target.dataset;if(trial==null&&!pick)return;
   stop();range=0;$('Case').value=trial??'0';$('Limit').value=10000;$('Days').value=1096;
   $('Compare').value=pick==='097'?'frozen':'ancestor';
   choose(pick||D.best);host.closest('dialog').scrollTop=0;
  };
 }
 records();choose(D.best);
 anim=requestAnimationFrame(tick);
 return ()=>{dead=true;cancelAnimationFrame(anim);cancel();memo.clear();model.dispose();globe?.dispose()};
}
