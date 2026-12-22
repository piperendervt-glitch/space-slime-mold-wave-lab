const dialog=$('flightDialog'),body=$('sfBody'),foot=$('sfFoot'),tabs=$('sfTabs');
let draft,visual,tab=0,workH,workLocks,generation,newBody,workTitle,staged,initialSet,savedTime;
const params={},schema=[];
function specs(id,text){
 schema[id]=text.trim().split('\n').map(row=>{
  let [k,label,min,max,hint]=row.trim().split('|');
  params[k]={label,min:min===''||!min?null:+min,max:max?+max:null,hint};return k
 })
}
specs(0,'alt|初期高度 km|0.01|7500000000|天体中心から半径を引いた値\nincl|軌道傾斜角 °|0|180\ngravity|天体重力|||OFF でも目標円軌道は不変\ngravScale|重力の倍率|0|3|基準は 1 × GM\ndrag|希薄気体の抵抗|||仮定した一様な共回転大気\nrho|質量密度 kg/m³|0|1e-7|高度・時刻による変化は未反映\ncd|抗力係数|0|5');
specs(1,'solar|太陽放射圧|||広帯域の積分値を使用\neclipse|天体による食|||影では太陽光の力を停止\nirr|日射の基準 W/m²|0|5000|1 au で約 1361\nau|太陽までの距離 au|0.1|50|照度は距離の二乗に反比例\nsunEl|光源の仰角 °|-90|90|慣性 XY 面から +Z 方向\nsunAz|光源の方位 °|-360|360|+X から +Y 方向\nreflect|鏡面反射率|0|1|0 〜 1\nsAbs|太陽光の吸収率|0|1|残りは直進透過');
specs(2,'beam|外部ビーム|||目標点を追う外部送信機\nwatts|全ビーム電力 W|0|100\nghz|周波数 GHz|5|300\nsigma|強度の標準偏差 mm|2|1000\nbx|中心 X mm|-1000|1000\nby|中心 Y mm|-1000|1000\nmove|中心の X 振幅 mm|0|1000\ncycle|移動・点滅の周期 s|2|86400\nblink|点滅照射\nduty|照射時間 %|0|100\ntilt|伝搬傾斜角 °|0|180|+Z 軸からの角度\nbeamAz|伝搬方位 °|-360|360');
specs(3,'mass|機体総質量 g|1|10000|搭載物を含む試験値\nside|一辺 mm|10|200\nthick|等価厚さ mm|1|100|慣性の計算用\ninertia|慣性の倍率|0.1|10|均質直方体を 1 とする\ncomX|重心 X mm|-20|20\ncomY|重心 Y mm|-20|20\ncomZ|重心 Z mm|-20|20|2 層の中間から測る\nn|屈折率|1|5|周波数依存性を無視\ngap|層の間隔 mm|0.4|30\ndepth|最大起伏 mm|0|15\nabsorb|電波吸収率|0|1\nrefl|電波鏡面反射率|0|1\neff|透過分の回折割合|0|1|残りは直進透過');
specs(4,'free|姿勢を自由にする|||OFF は慣性系で姿勢を外部固定\ntorque|外力のトルク|||光圧・電波・気体抵抗から計算\ntorqueScale|外力トルク倍率|0|10|実際の力の腕を使う基準は 1\ngg|重力勾配トルク|||重力 ON 時のみ有効\nroll|初期姿勢 X °|-360|360\npitch|初期姿勢 Y °|-360|360\nyaw|初期姿勢 Z °|-360|360\nwx|初期角速度 X °/s|-3|3\nwy|初期角速度 Y °/s|-3|3\nwz|初期角速度 Z °/s|-3|3');
specs(5,'dx|初期位置差 X mm|-10000|10000\ndy|初期位置差 Y mm|-10000|10000\ndz|初期位置差 Z mm|-10000|10000\nvx|速度差 X mm/s|-100|100\nvy|速度差 Y mm/s|-100|100\nvz|速度差 Z mm/s|-100|100\nkick|外乱を 1 回加える|||外部からの運動量の注入\nkickTime|発生時刻 s|0.01|86400\ndv|速度変化 X mm/s|-100|100\ndw|角速度変化 Y °/s|-2|2');
specs(6,'duration|判定時間 s|1|86400|最大 24 時間\ndt|積分の時間刻み s|0.05|10|小さいほど細かく検証\ntol|許容偏差 mm|0.01|100000000|同時刻の目標からの距離\nstrict|全時間で範囲内|||ON は一度でも外れると失敗\nminStay|最低滞在率 %|0|100|厳格判定 OFF 時のみ適用');
specs(7,'forces|外力ベクトル|||赤・天体重力を除く合力\ntorques|トルクベクトル|||紫・重力勾配を含む\nexploded|層を離して表示|||表示だけを変更\nclouds|地球の雲\nstars|恒星の背景\nexposure|天体の表示輝度|0.2|2');
specs(8,'iterations|世代数|1|300\npop|候補数 / 世代|1|48\nmutation|変異の割合|0.001|1\nlevels|高さの段階数|2|65\nseed|乱数シード|0|4294967295\nrobust|初期条件を振る|||位置・姿勢・電力の 3 ケース\nlowLayer|下層を学習\nupLayer|上層を学習');
const whole=['seed','levels','iterations','pop','duration'];
const headings=['天体','太陽光','外部照射','身体','姿勢','初期値・外乱','判定','表示'];
const hints=[
'球対称の中心重力で比較します。地球の扁平、第三天体、太陽風、実時刻の大気や暦は含みません。人工ビームは「外部照射」で停止できます。',
'広帯域の太陽光と人工ビームを別々に計算します。反射率・吸収率は仮定値です。背景の照明は観察用に残ります。',
'目標円軌道に追従するガウスビームを仮定します。送信や追尾に外部設備が必要です。回折応答は薄い 2 層の近似です。',
'質量・重心は独立指定です。樹脂・支持体の実測値を入力してください。16 × 16 セルの凹凸が回折位相を変えます。金色・水色は層の識別色です。',
'外力トルクと重力勾配は独立です。両方を切っても初期回転は残ります。固定時は外部拘束で回転を抑える比較実験です。',
'開始時に X は進行方向、Y は軌道面の法線、Z は天体の外向きです。位置・速度は慣性系、角速度は機体系で指定します。',
'初期設定は全ステップが許容範囲内なら成功です。厳格判定を切ると最終時点が範囲内で滞在率が指定値以上なら成功です。天体衝突は失敗です。境界の通過時刻は時間刻みの精度です。',
'ドラッグで旋回し、ホイールやピンチで拡大します。矢印は方向だけを示します。表示設定は物理計算に影響しません。地球・月の画像は Three.js の作例素材です。ベンヌは球と代用の表面模様で表示します。'];
function start(name){
 $('sfDialogName').textContent=name;body.replaceChildren();foot.replaceChildren();tabs.replaceChildren();
 if(!dialog.open){wasPlaying=playing;dialog.showModal()}
}
function stopWorker(){if(worker)worker.terminate();worker=null}
dialog.onclose=()=>{stopWorker();dirty=true;clock=performance.now()};
function closePanel(){stopWorker();dialog.close()}
click('sfClose',closePanel);
const btn=(id,s,cl='')=>'<button class="'+cl+'" id="'+id+'">'+s+'</button>';
function error(msg){let t=$('sfMessage');if(t){t.textContent=msg;t.className='warn'}else toast(msg)}
function validate(d,vis=view){
 if(!Object.hasOwn(P.planets,d.planet)||!['stay','track','torque','recover'].includes(d.goal))throw Error('天体か学習目標の指定が無効です。');
 for(let [key,range] of Object.entries(params)){
  let v=Object.hasOwn(vis,key)?vis[key]:d[key];
  if(range.min===null?typeof v!=='boolean':!Number.isFinite(v)||v<range.min||v>range.max||(whole.includes(key)&&!Number.isInteger(v)))throw Error(range.label+' の範囲を確認してください。'+(range.min===null?'':range.min+' ～ '+range.max))
 }
 if(d.sAbs+d.reflect>1||d.absorb+d.refl>1)throw Error('吸収率と鏡面反射率の合計を 1 以下にしてください。');
 if(d.goal==='recover'&&(!Number.isFinite(d.recoverHold)||d.recoverHold<.01||d.recoverHold>d.duration))throw Error('復帰課題では判定時間を維持区間以上にしてください。');
 if(d.duration/d.dt>40000)throw Error('時間刻みを大きくするか、4 万ステップ以内にしてください。');
 if(d.kick&&d.kickTime>=d.duration)throw Error('外乱の時刻には判定終了より前を指定してください。');
 if(d.gap<d.depth+.4)throw Error('層の間隔が狭すぎます。最大起伏 + 0.4 mm 以上にしてください。')
}
function fields(n,d=draft){
 return '<div class="sfGrid">'+schema[n].map(k=>{
  let {label,min,max,hint}=params[k],v=d[k],test=min===null;
  return '<label class="sfField"><span>'+label+((hint||!test)?'<small>'+(hint||'範囲　'+min+' ～ '+max)+'</small>':'')+'</span><input id="f_'+k+'" type="'+(test?'checkbox" '+(v?'checked':''):'number" min="'+min+'" max="'+max+'" step="'+(whole.includes(k)?1:'any')+'" value="'+v+'"')+'></label>'
 }).join('')+'</div>'
}
function bind(n,d=draft,callback=()=>{}){
 for(let k of schema[n]){
  let t=$('f_'+k);
  t.oninput=()=>{
   t.classList.toggle('invalid',!t.checkValidity()||t.type==='number'&&t.value==='');
   d[k]=t.type==='checkbox'?t.checked:t.valueAsNumber;
   callback(k)
  }
 }
}
function settings(){
 start('詳細設定');draft={...c};visual={...view};
 tabs.innerHTML=headings.map((s,j)=>btn('sTab'+j,s)).join('');
 headings.forEach((s,j)=>click('sTab'+j,()=>section(j)));
 foot.innerHTML=btn('resetTab','この項目を戻す')+'<small id="sfMessage">計算条件を変えると直前の飛行を A に保存します。</small>'+btn('useEnv','適用','primary');
 click('resetTab',()=>{let d=tab===7?visual:draft;for(let k of schema[tab])d[k]=tab===7?({forces:false,torques:false,exploded:false,clouds:true,stars:true,exposure:1})[k]:P.defaults[k];if(!tab)d.alt=P.planets[d.planet].alt;if(tab===1)d.au=P.planets[d.planet].au;section(tab)});
 click('useEnv',()=>{
  try{
   validate(draft,visual);
   let changed=Object.keys(c).filter(k=>c[k]!==draft[k]);
   if(changed.length)loadSim({...snap(),c:draft,res:null},true,true);
   view=visual;closePanel();if(changed.length)toast('条件を更新しました。「比較」で A と B を確認できます。')
  }catch(e){error(e.message)}
 });section(tab)
}
function section(n){
 tab=n;headings.forEach((_,j)=>$('sTab'+j).classList.toggle('sel',j===n));
 let d=n===7?visual:draft;
 let pl=P.planets[draft.planet];
 body.innerHTML=(n===0?'<div class="sfFlex"><select id="f_planet">'+Object.keys(P.planets).map(k=>'<option value="'+k+'" '+(d.planet===k?'selected':'')+'>'+P.planets[k].name+'</option>').join('')+'</select>'+btn('natural','基準重力・太陽光のみ')+btn('labReset','実験の初期値')+'</div><p>基準 GM　'+pl.mu.toExponential(9)+' m³/s²　　半径 '+pl.R/1000+' km</p>':'')+
 '<p>'+hints[n]+'</p>'+fields(n,d)+'<p id="sfContext" class="warn"></p>';
 body.scrollTop=0;
 if(n===1&&draft.planet==='sun')for(let key of ['au','sunEl','sunAz','eclipse']){$('f_'+key).disabled=true;$('f_'+key).closest('label').style.opacity=.48}
 if(n===0){
  $('f_planet').onchange=e=>{Object.assign(d,P.world(e.target.value,d));section(n)};
  click('natural',()=>{Object.assign(d,{gravity:true,gravScale:1,gg:true,free:true,torque:true,torqueScale:1,solar:true,irr:1361,au:pl.au,eclipse:true,beam:false,drag:false,kick:false});section(n)});
  click('labReset',()=>{draft={...P.defaults};section(n)})
 }
 function context(){
  let notes=[];
  if(n<2){
   let own=draft.planet==='sun',au=own?(pl.R/1000+draft.alt)/149597870.7:draft.au;
   if(own&&n===1)$('f_au').value=au;
   notes.push(pl.info, (own?'高度から計算 · ':'')+fmt(au,4)+' au　日照時 '+fmt(draft.solar?draft.irr/(au*au):0,2)+' W/m²。');
   if(!own&&au!==pl.au)notes.push('基準の太陽距離 '+pl.au+' au から変更中。')
  }
  if(n===2)notes.push('真空波長 '+fmt(299.792458/draft.ghz,3)+' mm。天体の自然放射とは独立に設定する人工光源です。');
  if(!draft.gravity||draft.gravScale!==1)notes.push('天体重力を変更した比較条件です。');
  if(!draft.free)notes.push('姿勢を外部固定中。トルクを回転に反映しません。');
  else if(!draft.torque||draft.torqueScale!==1||!draft.gg)notes.push('トルクを一部除外または変更中。');
  if(draft.drag&&draft.planet!=='earth')notes.push('仮想の大気を追加しています。');
  if(draft.beam)notes.push('人工ビーム ON。');
  if(n===3){let approx=(.8+draft.depth*2*h.reduce((a,b)=>a+b,0)/512)*draft.side**2*.00124;if(d.mass<approx)notes.push('PLA 換算で層だけで約 '+fmt(approx)+' g。総質量が不足しています。')}
  if(n===6&&draft.goal==='recover'){notes.push('復帰課題。最後の '+draft.recoverHold+' 秒すべてを許容内に維持すると成功します。');$('f_strict').disabled=$('f_minStay').disabled=true}
  if(n===6)notes.push('目標周期 約 '+fmt(TAU*Math.sqrt((pl.R+draft.alt*1000)**3/pl.mu),0)+' s。');
  $('sfContext').textContent=notes.join(' ')
 }
 bind(n,d,context);context()
}
click('envOpen',settings);

function result(s){return '<span style="color:'+(s.ok?mint:coral)+'">'+(s.impact?'衝突':s.ok?'成功':'失敗')+'</span>'}
function summaryBox(x,tag,col){
 let s=x.res.stats;
 return '<div><div style="color:'+col+'">'+tag+'　'+x.title+'</div><strong>'+result(s)+'　'+fmt(s.stay)+'%</strong><p>最大偏差 '+fmt(s.max,2)+' mm</p></div>'
}
function comparison(){
 start('飛行の比較');
 let ref=A||{...preset('trained')};if(!ref.res)ref.res=P.simulate(ref.c,ref.h);
 let B=snap(),s=B.res.stats,old=ref.res.stats;
 let diff=Object.keys(c).filter(k=>ref.c[k]!==c[k]);
 let changes=h.filter((z,i)=>z!==ref.h[i]).length;
 const f=t=>t===null?'なし':fmt(t,2)+' s',outcome=[['許容偏差',x=>x.c.tol+' mm'],['判定時間',x=>x.c.duration+' s'],['初回離脱',x=>f(x.res.stats.first)],['再進入回数',x=>x.res.stats.back],['偏差 RMS',x=>fmt(x.res.stats.rms,2)+' mm'],['最終偏差',x=>fmt(x.res.rows.at(-1).dist,2)+' mm'],['最大姿勢角¹',x=>fmt(x.res.stats.theta,2)+'°'],['トルク RMS',x=>fmt(x.res.stats.torque,3)+' pN·m'],['吸収熱相当',x=>fmt(x.res.stats.totalEnergy,1)+' J']];
 let same=['planet','duration','tol','strict','minStay','alt','incl','dt','recoverHold'].every(k=>c[k]===ref.c[k]);
 let val=v=>typeof v==='boolean'?(v?'ON':'OFF'):v;
 body.innerHTML='<div class="sfBoxes">'+summaryBox(ref,A?'A 直前':'A 見本',amber)+summaryBox(B,'B 現在',mint)+'</div>'+
 '<canvas id="sfComparison"></canvas><p>'+(same?'同じ目標と判定基準。':'<span class="warn">目標軌道・判定基準・刻みのいずれかが異なります。</span>')+' 起伏の差 '+changes+' / 512 セル。終了までの計算値を表示しています。</p>'+
 '<table><thead><tr><th>評価項目</th><th style="color:'+amber+'">A</th><th style="color:'+mint+'">B</th></tr></thead><tbody>'+
 outcome.map(([label,fn])=>'<tr><td>'+label+'</td><td>'+fn(ref)+'</td><td>'+fn(B)+'</td></tr>').join('')+
 diff.map(k=>'<tr><td>'+(params[k]?.label||({planet:'天体',goal:'学習目標',recoverHold:'復帰維持 s'})[k])+'</td><td>'+val(ref.c[k])+'</td><td>'+val(c[k])+'</td></tr>').join('')+'</tbody></table><p>¹ 慣性系の基準姿勢からの回転角です。軌道維持と姿勢復元は別の評価です。</p>'+
 '<h3>条件を選んで再生</h3><div class="sfFlex" id="sfCases">'+Object.entries({base:'学習前',trained:'学習後',fixed:'学習後・姿勢固定',torque:'外力トルクなし',return:'離脱と再進入',long:'5,700 秒',heavy:'学習後・15 g',beam:'照射停止',moon:'月周回',bennu:'ベンヌ周回'}).map(([k,v])=>btn('case_'+k,v)).join('')+'</div><p>見本は各実験の初期設定に切り替わります。最初の比較では A に学習済みの見本を表示します。</p>';
 foot.innerHTML=btn('sfExample','前後の見本')+btn('selectA','A を再生')+btn('selectB','B を再生','primary');
 function play(x){loadSim(x,true,true);closePanel()}
 click('selectA',()=>play(ref));click('selectB',()=>{seek(0,true);closePanel()});
 click('sfExample',()=>{loadSim(preset('base'),false);loadSim(preset('trained'),true);comparison()});
 for(let b of $('sfCases').children)b.onclick=()=>play(preset(b.id.slice(5)));
 chart($('sfComparison'),false,ref);body.scrollTop=0
}
click('compareOpen',comparison);
function heat(){
 let cv=$('sfHeat'),g=cv.getContext('2d'),cells=newBody?.best||workH;g.clearRect(0,0,640,320);
 for(let k=0;k<2;k++){
  for(let y=0;y<16;y++)for(let x=0;x<16;x++){
   let j=cellIndex(x,y,k),i=k*320+x*20,b=(15-y)*20;
   g.fillStyle='hsl('+(k?40:174)+',62%,'+(14+63*cells[j])+'%)';
   g.fillRect(i,b,x%4===3?16:19,y%4===0?16:19);
   if(workLocks[j]){g.strokeStyle='#ff8760';g.lineWidth=3;g.strokeRect(i+2,b+2,13,13)}
  }
 }
 $('lockCount').textContent='固定 '+workLocks.filter(Boolean).length+' / 512';
}
function curve(){
 let [g,w,y]=ctxFor($('trainGraph')),data=generation,lo=Math.min(...data),hi=Math.max(...data);
 let pts=data.map((v,i)=>[10+(w-20)*i/draft.iterations,y-24-(y-50)*(v-lo)/(hi-lo||1)]);
 for(let a of [0,.5,1])line(g,[[10,26+a*(y-50)],[w-10,26+a*(y-50)]],'#adcdea30');
 line(g,pts,mint,2);dot(g,pts.at(-1),mint);words(g,'損失 '+fmt(hi,5)+' → '+fmt(data.at(-1),5),9,14,mint,12);
 words(g,'0',10,y-6);words(g,draft.iterations+' 世代',w-10,y-6,blue,11,'right')
}
function applyShape(){
 let t=newBody?('学習 '+newBody.iter+' 世代'):workTitle;
 let config={c:{...draft},h:(newBody?.best||workH).slice(),title:t,locks:workLocks.slice(),history:newBody?generation:[]};
 if(initialSet)loadSim(initialSet,false);
 loadSim(config,true,true);closePanel();toast('形状を反映しました。比較で学習前後を確認できます。')
}
function trainSetup(){
 start('物理ニューラルネットワークの学習');
 initialSet=null;newBody=null;draft={...c};workH=h.slice();workLocks=locks.slice();workTitle=title;
 body.innerHTML='<p>下層と上層の高さを探索し、回折による運動量の変化で軌道を調整します。学習はこの端末で実行します。飛行中の形状は固定です。</p>'+
 '<div class="sfFlex"><select id="startShape"><option value="current">現在の形状から</option><option value="default">初期 2 層</option><option value="flat">平板</option><option value="grating">単純格子</option><option value="random">ランダム</option><option value="sectors">四方格子</option><option value="editor">波動設計から上層へ</option></select>'+
 '<select id="trainGoal"><option value="track">軌道偏差を低減</option><option value="stay">滞在率を優先</option><option value="torque">トルクを低減</option></select></div>'+
 fields(8)+'<h3>固定するセルをタップ</h3><div class="sfFlex"><canvas width="640" height="320" id="sfHeat"></canvas><div><p>左は下層、右は上層。明るいほど高く、<br>赤枠のセルは学習中に変化しません。</p><p id="lockCount"></p>'+btn('clearLocks','固定を解除')+'</div></div><p>波動設計のマスクを 4 × 4 ごとに平均して上層の起伏に変換します。既存の位相層や材料は転用しません。</p>';
 foot.innerHTML='<small id="sfMessage"></small>'+btn('applyH','形状だけ適用')+btn('beginTraining','学習を開始','primary');
 if(c.goal==='recover')$('trainGoal').add(new Option('最後の '+c.recoverHold+' 秒で復帰','recover'));$('trainGoal').value=draft.goal;$('trainGoal').onchange=e=>draft.goal=e.target.value;
 function resetShape(){
  let k=$('startShape').value;
  workH=h.slice();workTitle=title;
  if(k==='editor'){
   let m=editor.get();
   for(let y=0;y<16;y++)for(let x=0;x<16;x++){
    let j=cellIndex(x,y,1),v=0,keep=false;
    for(let a=0;a<4;a++)for(let b=0;b<4;b++){
     let sub=(4*y+a)*64+4*x+b;v+=Number(m.mask[sub])/16;keep=keep||!!m.locks[sub]
    }
    if(!workLocks[j])workH[j]=clamp(v,0,1);if(keep)workLocks[j]=true
   }
   workTitle='波動設計取込'
  }else if(k!=='current'){
   workH=P.make(k,draft.seed,draft.levels).map((v,i)=>workLocks[i]?h[i]:v);
   workTitle=$('startShape').selectedOptions[0].textContent
  }
  heat()
 }
 $('startShape').onchange=resetShape;bind(8,draft,k=>{if(['seed','levels'].includes(k)&&draft.levels>=2&&Number.isInteger(draft.levels)&&Number.isInteger(draft.seed))resetShape()});
 click('clearLocks',()=>{workLocks.fill(false);heat()});
 $('sfHeat').onclick=e=>{
  let q=e.target.getBoundingClientRect(),x=Math.floor(32*(e.clientX-q.x)/q.width),y=15-Math.floor(16*(e.clientY-q.y)/q.height);
  if(x>=0&&x<32&&y>=0&&y<16){let j=cellIndex(x%16,y,x>>4);workLocks[j]=!workLocks[j];heat()}
 };
 heat();body.scrollTop=0;
 $('sfMessage').textContent=!c.beam?'外部照射 OFF。回折形状が軌道に影響しない条件です。':'物理モデル上の形状探索です。';
 click('applyH',()=>{try{validate(draft);applyShape()}catch(e){error(e.message)}});
 click('beginTraining',()=>{
  try{
   validate(draft);if(workLocks.every((b,i)=>b||!(i>=256?draft.upLayer:draft.lowLayer)))throw Error('少なくとも一つのセルを学習対象にしてください。');
   if(workH.some(v=>!Number.isFinite(v)))throw Error('形状の数値を確認してください。');
   initialSet={c:{...draft},h:workH.slice(),locks:workLocks.slice(),title:workTitle,res:P.simulate(draft,workH)};
   if(initialSet.res.stats.impact)throw Error('衝突が発生します。初期条件を変更してください。');
   executeTraining()
  }catch(e){error(e.message)}
 })
}
function executeTraining(){
 start('形状の探索と再評価');generation=[];
 body.innerHTML='<h3 id="genLabel">学習を準備中</h3><progress id="trainProgress" value="0" max="'+draft.iterations+'"></progress><canvas id="trainGraph"></canvas><div id="recheck"></div><h3>現在の候補　下層 / 上層</h3><canvas id="sfHeat" width="640" height="320"></canvas><p id="lockCount"></p>';
 body.scrollTop=0;heat();
 foot.innerHTML='<small id="sfMessage">粗い時間刻みで探索中。適用前に指定の刻みで再計算します。</small>'+btn('cancelTrain','中止');
 click('cancelTrain',()=>{stopWorker();trainSetup()});
 let url=URL.createObjectURL(new Blob([TRAINCODE],{type:'text/javascript'}));
 worker=new Worker(url);URL.revokeObjectURL(url);
 worker.onerror=e=>{error('学習の実行に失敗しました。'+e.message);stopWorker()};
 worker.onmessage=e=>{
  let r=e.data;newBody=r;
  if(!generation.length)generation.push(r.start);generation.push(r.loss);
  $('genLabel').textContent=r.iter+' / '+draft.iterations+' 世代　候補 '+r.iter*draft.pop+' 件';
  $('trainProgress').value=r.iter;heat();curve();
  if(r.iter===draft.iterations){
   stopWorker();let res=P.simulate(draft,r.best);
   $('recheck').innerHTML='<div class="sfBoxes">'+summaryBox(initialSet,'学習前',amber)+summaryBox({res,title:''},'学習後',mint)+'</div><p>探索刻み '+fmt(r.stride,2)+' s　再評価 '+draft.dt+' s　同じ判定条件で比較。学習中の損失と合否は別の指標です。</p>';
   $('sfMessage').textContent=res.stats.ok?'指定時間内の判定に合格しました。':'この条件では軌道維持に失敗しました。';
   $('cancelTrain').textContent='条件に戻る';
   foot.insertAdjacentHTML('beforeend',btn('acceptTrain','採用して飛行','primary'));click('acceptTrain',applyShape)
  }
 };worker.postMessage({c:draft,h:workH,locks:workLocks})
}
click('trainOpen',trainSetup);

function download(name,s,type){
 let u=URL.createObjectURL(new Blob([s],{type})),a=document.createElement('a');a.href=u;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(u),15000)
}
function cleanSnapshot(t){if(!t)return null;let {c,h,locks,title,history}=t;return {c,h,locks,title,history}}
function csvExport(){
 let fields=['t_s','dx_m','dy_m','dz_m','dvx_m_s','dvy_m_s','dvz_m_s','qx','qy','qz','qw','wx_rad_s','wy_rad_s','wz_rad_s','error_mm','in_band','stay_s','re_entries','alt_m','speed_m_s','Fx_N','Fy_N','Fz_N','Tx_Nm','Ty_Nm','Tz_Nm','beam_W','sun_W','absorbed_W','unresolved_W','shade','shadow_source','solar_W_m2','au','solar_Fx_N','solar_Fy_N','solar_Fz_N','beam_Fx_N','beam_Fy_N','beam_Fz_N','drag_Fx_N','drag_Fy_N','drag_Fz_N','past_judgment','prediction'];
 download('LUNA60-path.csv',[fields.join(','),...rows.filter(v=>v.t<=Math.max(c.duration,band[1])+1e-7).map(v=>[v.t,...v.d,...v.v,...v.q,...v.w,v.dist,+v.valid,v.inside,v.back,v.alt,v.speed,...v.F,...v.tau,v.beam,v.sun,v.abs,v.scattered,+v.shade,v.shadowBy,v.irradiance,v.au,...v.Fsolar,...v.Fbeam,...v.Fdrag,+(v.t>c.duration),+(v.t>time)].join(','))].join('\r\n'),'text/csv')
}
function saveData(){
 let o={version:1,B:cleanSnapshot(snap()),A:cleanSnapshot(A),view,mode,time,poses,timeline,wave:waveMode,rate:$('sRate').value,stats:sim.stats};
 download('LUNA60-flight.json',JSON.stringify(o,null,2),'application/json')
}
function readShape(x,vis){
 if(!x||!x.c)throw Error('機体データがありません。');
 let d=Object.fromEntries(Object.keys(P.defaults).map(k=>[k,x.c[k]]));if(d.goal==='recover')d.recoverHold=x.c.recoverHold;validate(d,vis);
 if(!Array.isArray(x.h)||x.h.length!==512||x.h.some(v=>!Number.isFinite(v)||v<0||v>1)||!Array.isArray(x.locks)||x.locks.length!==512||x.locks.some(v=>typeof v!=='boolean'))throw Error('形状または固定セルが無効です。');
 if(typeof x.title!=='string'||x.title.length>28||/[<>&"']/.test(x.title)||!Array.isArray(x.history)||x.history.length>301||x.history.some(v=>!Number.isFinite(v)))throw Error('学習の記録が無効です。');
 return {c:d,h:x.h,locks:x.locks,title:x.title,history:x.history,res:P.simulate(d,x.h)}
}
$('sfInput').onchange=async e=>{
 let file=e.target.files[0];if(!file)return;
 try{
  if(file.size>8000000)throw Error('8 MB 以下の保存ファイルを選んでください。');
  let o=JSON.parse(await file.text());
  if(o.version!==1||![0,1,2,3].includes(o.mode)||!Number.isFinite(o.time))throw Error('保存形式が異なります。');
  let vis=Object.fromEntries(schema[7].map(k=>[k,o.view[k]]));
  let b=readShape(o.B,vis),a=o.A?readShape(o.A,vis):null;
  if(!Array.isArray(o.poses)||o.poses.length!==4||o.poses.some(p=>!Array.isArray(p)||p.length!==3||p.some(v=>!Number.isFinite(v))||p[2]<.25||p[2]>5))throw Error('視点が無効です。');
  if(o.timeline&&typeof o.timeline.follow==='boolean'&&Number.isFinite(o.timeline.width))timeline={follow:o.timeline.follow,width:clamp(o.timeline.width,10*b.c.dt,86400)};
  if([0,1,2,3].includes(o.wave))waveMode=o.wave;
  let loadedTime=o.time<=b.c.duration+120000*b.c.dt?o.time:b.c.duration;
  loadSim(b,false,false,loadedTime);A=a;view=vis;choose(o.mode);poses.splice(0,4,...o.poses);
  if(Array.from($('sRate').options).some(z=>z.value===o.rate))$('sRate').value=o.rate;
  closePanel();toast(loadedTime===o.time?'保存条件を読み込み再計算しました。':'長時間の記録のため判定時刻まで読み込みました。')
 }catch(e){error('読み込み失敗　'+e.message)}finally{$('sfInput').value=''}
};
function records(){
 start('飛行記録と保存');
 let s=sim.stats,v=rows[index];
 body.innerHTML='<div class="sfBoxes">'+summaryBox(snap(),time>=s.t?'判定結果':'判定予測',mint)+'<div>判定時間 '+c.duration+' s<strong>'+fmt(s.rms)+' mm</strong><p>偏差 RMS　再進入 '+s.back+' 回</p></div></div>'+
 (c.goal==='recover'?'<p>復帰条件　最後の '+c.recoverHold+' 秒の最大偏差 '+(s.tailMax==null?'未到達':fmt(s.tailMax,2))+' mm ／ 許容 '+c.tol+' mm</p>':'')+'<h3>時刻 '+fmt(v.t,2)+' s の物理量</h3><p>照射を受けた電力 '+fmt(v.beam,4)+' W　日射 '+fmt(v.sun,4)+' W　吸収 '+fmt(v.abs,4)+' W<br>表面力トルク '+fmt(norm(v.tor)*1e12,4)+' pN·m　重力勾配 '+fmt(norm(v.gg)*1e12,4)+' pN·m<br>姿勢 '+(c.free?'自由':'固定')+'　外力トルク '+(c.torque?'ON':'OFF')+'　最大姿勢角 '+fmt(s.theta)+'°</p>'+
 '<h3>時刻へ移動</h3><div class="sfFlex" id="eventLog">'+events.filter(e=>e[0]<=Math.max(c.duration,band[1])).slice(0,50).map(([t,b],j)=>btn('jump'+j,(b?'再進入 ':'離脱 ')+fmt(t,2)+' s')).join('')+btn('jumpEnd','判定時刻')+'</div>'+
 '<p>CSV は '+fmt(rows[0].t,1)+' 秒から判定または表示中の予測終端まで。prediction=1 は予測、past_judgment=1 は判定後。'+(clipped?'古い記録は整理済みです。':'')+'</p><h3>判定の読み方</h3><p>青の目標は理想的な円軌道です。許容範囲はその時刻の目標位置を中心にした半径 '+c.tol+' mm の球です。予測は同じ設定と予定外乱を使った数値積分の未再生区間です。現実の観測による予測ではありません。</p>'+
 '<p class="warn">薄い回折層と剛体運動の近似モデルです。正面入射の 3D 全波計算と横力が一致せず、実機での維持・復元は未確認です。初期の 10 g は通常 PLA の推定質量を下回る比較値です。</p>'+
 '<p>基準値の出典は NASA / JPL の天文定数。画像は Three.js examples の地球・月。姿勢固定やトルクの除外には仮想的な外部拘束が必要です。CSV の力は天体重力を除く慣性系、トルクは機体系の外力と重力勾配の設定後の和です。</p>';
 events.filter(e=>e[0]<=Math.max(c.duration,band[1])).slice(0,50).forEach(([t],j)=>click('jump'+j,()=>{seek(t);closePanel()}));
 click('jumpEnd',()=>{seek(s.t);closePanel()});
 foot.innerHTML='<small id="sfMessage">JSON に条件・形状・比較対象・再生位置を保存</small>'+btn('csvExp','軌跡 CSV')+btn('loadExp','読込')+btn('saveExp','JSON 保存','primary');
 click('csvExp',csvExport);click('loadExp',()=>$('sfInput').click());click('saveExp',saveData);
 body.scrollTop=0
}
click('logOpen',records);
window.flight.training=()=>trainSetup();

click('mapDemo',()=>{
 start('離脱と再進入の例');
 body.innerHTML='<p>地球の高度 550 km で、進行方向に +0.65 mm/s の初期速度差を与えます。300 秒時点に外乱で −1.4 mm/s と角速度変化を加えます。</p><p>222 秒で離脱し、383 秒で再進入、722 秒で再離脱する例です。再進入には外部の力が働きます。直前の飛行は比較の A に残ります。</p>';
 foot.innerHTML=btn('cancelDemo','戻る')+btn('runDemo','マップで再生','primary');click('cancelDemo',closePanel);
 click('runDemo',()=>{loadSim(preset('return'),true,true);closePanel()})
});
