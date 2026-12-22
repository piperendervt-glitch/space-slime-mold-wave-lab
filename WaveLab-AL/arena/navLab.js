/* Compare optical navigation with an independent simulation truth. */
function mountNavigation(host,back){
 'use strict';
 const stages={map:'01　明暗で測る',memory:'02　光の記憶',array:'03　立体・紐',earth:'04　地球周回',sun:'05　太陽周回'};
 const variants={beam:'固定ビーム',uniform:'一様な場',shift:'光源が 8 mm 移動'};
 const opts=obj=>Object.entries(obj).map(([key,v])=>'<option value="'+key+'">'+v+'</option>').join('');
 const $=key=>host.querySelector('#nv'+key),fmt=(n,d=2)=>n==null?'—':n.toLocaleString('ja-JP',{minimumFractionDigits:d,maximumFractionDigits:d});
 const color=['#59f3d5','#ffbd6c','#b8a1ff','#85c0ff'],names={one:'単面',cube:'6面',pair:'紐の両端'};
 const label=(title,key,items,value)=>'<label><span>'+title+'</span><select id="nv'+key+'" aria-label="'+title+'">'+
   opts(items).replace('value="'+value+'"','value="'+value+'" selected')+'</select></label>';
 const norm=(p,q)=>p?100*Math.hypot(...p.map((x,j)=>x-q[j])):null;
 let stage='map',seed=603,k=0,run,view,playing=false,sim=0,last=0,raf=0;
 let isArray,isOrbit,isSun,key,vals,curves,unit,divisor,mark,details,selectedMap='beam',shape='lens',impulse=.02;
 host.innerHTML=`
 <div class="nvTop"><button id="nvBack">‹ 戻る</button>
  <select id="nvStage" aria-label="実験を切り替える">${opts(stages)}</select>
  <button id="nvNext" title="次の実験へ">次の実験 ›</button>
  <select id="nvExample" aria-label="成功と失敗の実例を選ぶ"></select>
  <div id="nvConditions"></div>
 </div>
 <div class="nvBody">
  <div class="nvScene">
   <div id="nvSurface"></div>
   <div class="nvHud"><b id="nvTag"></b><small id="nvNote"></small></div>
   <button id="nvHome" aria-label="視点を戻す">↺</button>
   <div id="nvGuide"></div>
  </div>
  <div class="nvTime">
   <button id="nvPlay" class="ok" aria-label="再生"></button>
   <span id="nvTime"></span>
   <input id="nvSeek" type="range" min="0" step="1" value="0" aria-label="実験の時間">
   <select id="nvRate" aria-label="再生速度"><option value="0.25">¼×</option><option selected value="1">1×</option><option value="2">2×</option><option value="4">4×</option></select>
   <button id="nvStep"></button>
  </div>
  <div class="nvRight">
   <div class="nvLine"><b id="nvMetric"></b><span id="nvBadge"></span></div>
   <div class="nvPrimary"><strong id="nvValue"></strong><span id="nvSub"></span></div>
   <div id="nvObservation"></div>
   <div id="nvChart"></div>
   <div id="nvKeys"></div>
   <div id="nvTable"></div>
   <small id="nvText"></small>
   <div class="nvLine"><button id="nvSeed"></button><button id="nvExport">CSV 保存</button></div>
  </div>
 </div>
 <details id="nvResults"><summary>繰り返し試験の結果を見る</summary><p id="nvArchive"></p></details>
 <details id="nvMore"><summary>どの情報で位置が分かる？　計算条件と限界</summary><div id="nvInfo"></div></details>`;
 const examples=[
  ['明暗＋記憶で達成','memory',615,{}],
  ['再進入しても未達成','memory',603,{}],
  ['明暗が消えたら？','memory',603,{Test:'uniform'}],
  ['光源が動いたら？','memory',603,{Test:'shift'}],
  ['短い紐での視差','array',603,{Span:'0.3'}],
  ['長い紐での視差','array',603,{}],
  ['長さが5%ずれたら？','array',603,{Bias:'0.05'}],
  ['地球で1周を維持','earth',603,{Laps:'1'}],
  ['地球で5周目に離脱','earth',603,{}],
  ['太陽で10周を維持','sun',603,{}],
  ['太陽で初速を反転','sun',603,{Sign:'1'}]
 ];
 $('Example').innerHTML='<option value="">'+(innerWidth<366?'実例':'実例を選ぶ')+'</option>'+examples.map(([s],i)=>'<option value="'+i+'">'+s+'</option>').join('');
 $('Example').onchange=e=>{
  if(!e.target.value)return;
  const [,choice,num,values]=examples[+e.target.value];
  seed=num;selectedMap='beam';shape='lens';impulse=.02;
  $('Stage').value=choice;setStage(values);$('Example').value='';
  $('Play').click();
 };
 function archive(){
  const total=k=>NavCounts[k].join(' / ');
  const span=k=>NavCounts[k][2]+' cm';
  $('Archive').textContent=isOrbit?
   '標準ノイズ・校正ずれなしの16試験で、'+$('Laps').value+'周を維持　'+
   (isSun?'＋400':'＋1')+' mm/s で '+total(stage+'1-'+$('Laps').value)+'、'+
   (isSun?'−400':'−1')+' mm/s で '+total(stage+'-1-'+$('Laps').value)+'。':
   isArray?'出力不明の1源・紐の両端・標準ノイズ。64試験の推定誤差 RMS は間隔0.3 mで '+span('span0.3-0')+'、2.4 mで '+span('span2.4-0')+'。2.4 mの校正が＋5%ずれると '+span('span2.4-0.05')+'。':
   'レンズ・衝撃 ±0.020 mm/s・時定数45秒・標準ノイズ。各100試験の達成数（明暗のみ ／ 明暗＋記憶）　'+
    Object.entries(variants).map(([k,title])=>title+' '+NavCounts[k].map[0]+' ／ '+NavCounts[k].memory[0]).join('、')+'。';
 }
 function setStage(overrides={}){
  stage=$('Stage').value;isArray=stage==='array';isSun=stage==='sun';isOrbit=isSun||stage==='earth';
  $('Next').textContent=isSun?'最初の実験へ':'次の実験 ›';
  const noise=label('ノイズ','Noise',isOrbit?{0:'理想',1:'標準',10:'10倍',100:'100倍'}:{0:'なし',1:'標準',3:'3倍'},1);
  $('Conditions').innerHTML=isOrbit?
   label('初速差','Sign',isSun?{'1':'＋400 mm/s','-1':'−400 mm/s'}:{'1':'＋1 mm/s','-1':'−1 mm/s'},isSun?-1:1)+
   label('期間','Laps',{1:'1 周',5:'5 周',10:'10 周'},10)+noise+label('校正','Bias',{0:'ずれなし',1:'＋1σ','-1':'−1σ'},0):
   isArray?label('電波源','Test',{multi:'既知の4源',unknown:'出力不明・4源',single:'出力不明・1源',uniform:'一様な場'},'single')+
    label('受光器','Detector',names,'pair')+label('間隔','Span',{'0.3':'0.3 m','1.2':'1.2 m','2.4':'2.4 m'},'2.4')+
    label('長さの校正','Bias',{0:'ずれなし','0.05':'＋5%','-0.05':'−5%'},0)+noise:
   label('照射','Test',variants,selectedMap)+label('形態','Shape',Object.fromEntries(FieldFlight.bank.designs.map(d=>[d.id,d.name])),shape)+
    label('衝撃 mm/s','Impulse',{'0':'なし','0.015':'＋0.015','0.02':'＋0.020','-0.02':'−0.020','0.03':'＋0.030'},impulse)+
    (stage==='memory'?label('時定数','Tau',{15:'15 秒',45:'45 秒',90:'90 秒',180:'180 秒'},45):'')+noise;
  for(const [k,v] of Object.entries(overrides))$(k).value=v;
  $('Conditions').onchange=compute;
  $('Step').textContent=isOrbit?'1周後':isArray?'中間へ':'衝撃へ';
  $('More').open=false;
  compute();
 }
 function compute(){
  pause();sim=k=0;
  const noise=+$('Noise').value;
  if(isOrbit){
   run=SunNav.run({seed,world:stage,sign:+$('Sign').value,laps:+$('Laps').value,noise,bias:+$('Bias').value});
   unit=isSun?'km':'m';divisor=isSun?1000:1;key='x';
   curves=['自然光','観測なし','完全測位'];
   vals=r=>[r.x,r.dead,r.aid].map(v=>v/divisor);
   details=isSun?'太陽の方向と光量を測り、初速差の推定を更新します。':'地球の影に入る時刻と出る時刻を測り、初速差の推定を更新します。';
   $('Info').innerHTML='<p>'+details+' 推定位置と速度を使い、光圧によるずれが小さくなるように姿勢を選びます。太陽光だけを使い、外部から位置と速度を受け取りません。既知なのは投入位置・時計・姿勢・基準軌道・重力モデルです。未知量は最初の進行方向の速度差だけです。</p><p>標準ノイズは地球の影の時刻が1 ms、太陽方向が10 μrad、光量が20 ppm。校正の＋1σは標準ノイズ1個分の一定の偏りです。姿勢を瞬時に変えられると仮定し、大気抵抗や他の天体は省いています。実物の性能を示す結果ではありません。</p><p>判定は各記録時点で基準軌道上を動く目標から'+(isSun?'10,000 km':'20 m')+'以内。観測なしは初速差をゼロとして推測航法を続け、完全測位は位置と速度の真値を使います。3D表示は直近の周回を描き、天体の大きさと偏差を誇張しています。</p>';
   $('Guide').innerHTML='<i>━ 自然光で推定</i>　<em>┄ 観測なし</em>　基準軌道';
  }else if(isArray){
   key=$('Detector').value;
   run=ArrayNav.run({seed,scenario:$('Test').value,span:+$('Span').value,spanError:+$('Bias').value,noise});
   unit='cm';divisor=.01;curves=Object.values(names);vals=r=>Object.keys(names).map(name=>norm(r[name],r.truth));
   details='位置が既知の電波源を観測。決められた経路を通して位置推定だけを評価します。';
   $('Guide').innerHTML='<i>━ 実際の経路</i>　<span>● 推定</span>　<em>● 電波源</em>';
   $('Info').innerHTML='<p>'+details+' 受光面の向きと紐の方向を既知とし、校正済みの面ごとの受光量を使います。1体は面の向きから電波源の方向を知り、2体は両端の方向差から距離を推定できます。単面の測定だけでは方向が不足する条件があります。</p><p>紐は張った直線を仮定。両端の観測を共有し中点を求めます。推定に使う長さに校正のずれを設定できます。判定は121時点のうち位置誤差10 cm以内の点数。RMSは推定できた時点だけの二乗平均平方根です。推定できない時点は達成に含めません。紐の振動や軌道制御は扱いません。</p>';
  }else{
   key=stage;selectedMap=$('Test').value;shape=$('Shape').value;impulse=+$('Impulse').value;
   run=MapNav.run({id:shape,scenario:selectedMap,seed,noise:noise*.01,strength:Math.abs(impulse),kick:impulse<0?-1:1,tau:+($('Tau')?.value||45)});
   unit='mm';divisor=1;curves=['明暗のみ','制御なし','明暗＋記憶','完全測位'];
   vals=r=>['map','fixed','memory','aid'].map(j=>r[j].p[0]);
   $('Step').textContent=impulse?'衝撃へ':'中間へ';
   details=key==='memory'?'今の光と材料に残る応答の差で速度を推定。':'左右の受光差を校正表に照らし、光軸からのずれを推定。';
   $('Guide').innerHTML='<i>━ 実位置</i>　'+(selectedMap==='uniform'?'推定不可':'<span>● 推定</span>')+'　<em>━ 制御なし</em>　矢印は力';
   $('Info').innerHTML='<p>'+details+' 60 GHzの平行な人工ビームを空間に固定し、外部測位は切ります。第1層の入口を16区画に分け、左右の受光差を総量で割ります。中心の左右25 mmを1 mm刻みで事前に校正。推定できるのは光軸からの相対位置です。一様な場では手掛かりがなく、光源が移動すると基準自体がずれます。</p><p>記憶は受光差に対して飽和し時間とともに緩和する仮想材料です。15秒ごとに第2層を7通りから選びます。試験は10 g、真空、無重力、姿勢固定。標準ノイズは各区画で±1%。15分に横から衝撃を加えます。光源移動は同時刻に＋8 mm。切替機構・制御器の消費電力、材料の実特性は未検証です。</p><p>30分間の横ずれが常に±5 mm以内で、Z方向に50 mm以上進むと達成。制御なしは第2層を平坦に固定。完全測位は位置・速度の真値を利用します。3Dの横ずれと個体は拡大し、矢印は力の向きを示します。</p>';
  }
  const canvas=document.createElement('canvas');canvas.id='nvCanvas';canvas.setAttribute('aria-label','ドラッグで回転、ピンチで拡大');
  $('Surface').replaceChildren(canvas);view?.dispose();view=navView(canvas,stage,run,key);
  $('Seek').max=run.rows.length-1;$('Seek').value=0;
  $('Seed').textContent='試験 #'+seed+'　次へ ›';
  chart();summary();archive();draw();
 }
 function chart(){
  const values=run.rows.map(vals),limit=run.limit/divisor;
  const both=!isArray&&!isOrbit;
  let peak=limit;for(const v of values)for(const n of v)if(n!=null)peak=Math.max(peak,Math.abs(n));
  const log=!both&&peak>limit*6;
  const axis=v=>log?Math.log1p(v/limit):v;
  const x=i=>10+326*i/(values.length-1),y=v=>(both?68:116)-(both?46:94)*axis(v)/axis(peak);
  const p=v=>v.toFixed(2);
  const lines=curves.map((_,j)=>{
   let d='',pen=false;
   for(let i=0;i<values.length;i++){
    const a=values[i][j];
    if(a===null){pen=false;continue}
    d+=(pen?'L':'M')+p(x(i))+' '+p(y(a));pen=true;
   }
   return '<path fill="none" d="'+d+'" stroke="'+color[j]+'" stroke-width="1.65" '+(j===1?'stroke-dasharray="4 3"':'')+'/>';
  }).reverse().join('');
  const v0=y(limit),v1=y(both?-limit:0);
  $('Chart').innerHTML='<svg viewBox="0 0 346 134" role="img" aria-label="全試験の推移と現在の時刻">'+
   '<rect x="10" y="'+v0+'" width="326" height="'+(v1-v0)+'" fill="#47cfba13"/>'+
   '<path d="M10 '+v0+'h326 M10 '+v1+'h326" stroke-dasharray="3 3" stroke="#a4d1da99"/>'+
   '<path d="M91 18V116 M173 18V116 M254 18V116 M10 '+y(0)+'h326" stroke="#9dc4ea30"/>'+
   '<text x="10" y="12">'+(both?'±':'')+fmt(peak,peak<50?1:0)+' '+unit+(log?'　対数目盛':'')+'</text>'+
   '<text x="336" y="12" text-anchor="end">許容 '+fmt(limit,0)+' '+unit+'</text>'+
   '<text x="10" y="130">0</text><text x="336" y="130" text-anchor="end">'+(isOrbit?run.laps+'周':isArray?'20分':'30分')+'</text>'+
   (both?'<text x="173" y="130" text-anchor="middle">'+(impulse?'衝撃　':'')+'15分</text>':'')+
   lines+'<line id="nvCursor" y1="15" y2="118" stroke="#f2f7ffb3"/><circle id="nvDot" r="3.1" fill="#fff"/></svg>';
  mark=()=>{
   const j=isOrbit?0:isArray?Object.keys(names).indexOf(key):key==='memory'?2:0;
   const m=$('Cursor'),a=$('Dot');m.setAttribute('x1',x(k));m.setAttribute('x2',x(k));
   a.style.display=values[k][j]==null?'none':'';a.setAttribute('cx',x(k));a.setAttribute('cy',y(values[k][j]??0));
  };
 }
 function summary(){
  const values=isOrbit?[run.max.x,run.max.dead,run.max.aid].map(v=>v/divisor):null;
  const head=isArray?['観測方法','RMS','10 cm 以内']:['全期間','最大ずれ','判定'];
  const rows=curves.map((title,j)=>{
   const a=isArray?run.summary[Object.keys(names)[j]]:isOrbit?null:run.summary[['map','fixed','memory','aid'][j]];
   const ok=isOrbit?values[j]<=run.limit/divisor:!isArray&&a.pass;
   const v=isArray?(a.rms==null?null:a.rms*100):isOrbit?values[j]:a.max;
   const result=isArray?a.passed+' / '+a.n:ok?'達成':'未達成';
   return '<tr><th style="color:'+color[j]+'">━ '+title+'</th><td>'+(v===null?'推定不可':fmt(v,v<100?2:0)+' '+unit)+'</td><td class="'+(isArray?'':ok?'pass':'miss')+'">'+result+'</td></tr>';
  });
  $('Table').innerHTML='<table><thead><tr>'+head.map(s=>'<th>'+s+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table>';
  $('Metric').textContent=isArray?'推定位置の誤差':isOrbit?'目標点からの距離':'中心からの横ずれ X';
  $('Text').textContent=isOrbit?'初期位置・時刻・姿勢が既知。未知量は進行方向の初速差のみ。':
   isArray?details:details+' 30分間 ±5 mm 以内、前進50 mm 以上。';
 }
 function draw(){
  const r=run.rows[k],end=k===run.rows.length-1;
  const factor=view.draw(k);mark();$('Seek').value=k;
  const set=(value,sub,ok,note)=>{
   $('Value').textContent=value;$('Sub').textContent=sub;
   $('Badge').textContent=note||(!ok?'許容外':'許容内');$('Badge').className=ok?'pass':'miss';
  };
  $('Time').textContent=isSun?fmt(r.t/86400,1)+' 日':isOrbit?fmt(r.t/60,1)+' 分':
   Math.floor(r.t/60)+':'+String(r.t%60).padStart(2,'0');
  let info,caption,note;
  if(isArray){
   const error=norm(r[key],r.truth);
   set(error==null?'推定不可':fmt(error)+' cm','許容 10 cm',error!==null&&error<=10,error===null?'情報不足':'');
   info=run.scenario==='uniform'?'場所が違っても同じ受光。位置を識別できません。':
    key==='pair'?'両端の測定を共有　間隔 '+run.span+' m　校正 '+fmt(run.spanError*100,0)+'%':
    key==='one'?'片面の明るさを観測。':'6方向の面で受光。方向と距離の手掛かりを分離します。';
   caption=names[key]+'　／　位置推定';note=run.sources.length+' 電波源　'+(key==='pair'?'紐で連結した2体':'単体')+'　経路指定';
  }else if(isOrbit){
   const metric=v=>fmt(v/divisor,isSun?0:2)+' '+unit;
   set(metric(r.x),'推定誤差 '+metric(r.error),r.x<=run.limit);
   $('Text').textContent=(end&&run.max.aid>run.limit?'完全測位でも未達成。この姿勢制御では基準を保てません。':'初期位置・時刻・姿勢が既知。未知量は進行方向の初速差のみ。');
   info=(isSun?'方向・光量':'影の境界')+'　観測 '+r.updates+' 回　姿勢 '+r.angle+'°　初速差の推定 '+fmt(r.dvHat*1000,isSun?1:3)+' mm/s';
   caption=(isSun?'太陽 1 au':'地球 550 km')+'　'+Math.min(run.laps,1+Math.floor(k/720))+' / '+run.laps+' 周';
   note='自然光のみ　'+(r.shade?'日陰':'日照')+'　偏差 ×'+fmt(factor,0);
  }else{
   const m=r[key],x=m.p[0],valid=run.scenario!=='uniform';
   $('Text').textContent=(!valid?'一様場では受光量が位置に依存せず、制御器はノイズにも反応します。':r.offset?'光軸が移動。元の中心から測った真の位置と、光軸基準の推定値が食い違います。':details)+' 30分間 ±5 mm 以内、前進50 mm 以上。';
   set(fmt(x)+' mm','推定 '+(valid?fmt(m.estimate)+' mm':'識別不能'),Math.abs(x)<=5,
    Math.abs(x)<=5&&run.summary[key].first!==null&&r.t>=run.summary[key].first?'再進入':'');
   const peak=Math.max(...m.readings);
   const cells=Array.from({length:16},(_,i)=>'<i style="opacity:'+(.14+.86*m.readings[(3-(i>>2))*4+(i%4)]/peak)+'"></i>').join('');
   const a=key==='memory'?'推定速度 '+fmt(m.vHat,4)+' mm/s':'左右差 '+fmt(100*MapNav.signal(m.readings),1)+' %';
   info='<div class="nvGrid">'+cells+'</div><div>'+(valid?a:'位置情報なし ・ 校正は無効')+'<br>横力 '+fmt(m.f[0],3)+' nN　前進 '+fmt(m.p[2],1)+' mm</div>';
   caption=(key==='map'?'明暗のみ':'明暗＋記憶')+'　'+FieldFlight.design(shape).name;
   note='60 GHz　'+r.watts+' W　'+(r.t>=900&&impulse?'衝撃後':'外部測位 OFF')+(r.offset?'　光軸＋8 mm':'');
  }
  $('Tag').textContent=caption;$('Note').textContent=note;$('Observation').innerHTML=info;
  if(end&&playing)pause();
 }
 function pause(play=false){
  playing=play;
  $('Play').setAttribute('aria-pressed',play);$('Play').textContent=play?'Ⅱ':'▶';
  $('Play').setAttribute('aria-label',play?'一時停止':'再生');
 }
 function seek(n){pause();sim=k=Math.min(run.rows.length-1,n);draw()}
 $('Back').onclick=back;$('Stage').onchange=()=>setStage();
 $('Next').onclick=()=>{$('Stage').selectedIndex=($('Stage').selectedIndex+1)%5;setStage()};
 $('Seed').onclick=()=>{seed++;compute()};
 $('Home').onclick=()=>view.home();
 $('Step').onclick=()=>seek(isOrbit?k+720:60);
 $('Seek').oninput=e=>seek(+e.target.value);
 $('Play').onclick=()=>{if(k===run.rows.length-1)seek(0);pause(!playing)};
 $('Export').onclick=()=>{
  const fields=isOrbit?'distance_m,dead_m,aid_m,estimate_m,error_m,angle_deg,dvHat_mps,updates':
    isArray?'one_cm,cube_cm,pair_cm,x_m,y_m,z_m,est_x_m,est_y_m,est_z_m':
    'map_mm,fixed_mm,memory_mm,aid_mm,xHat_mm,vHat_mmps,fx_nN,y_mm,z_mm,watts,axis_mm,action,received_W,contrast,previous_mm,vx_mmps';
  const settings=[...$('Conditions').querySelectorAll('select')];
  const lines=[['stage','seed',...settings.map(s=>s.id.slice(2)),'t_s',fields].join(',')];
  for(const r of run.rows){
   const v=r[key];
   const d=isOrbit?[r.x,r.dead,r.aid,r.estimate,r.error,r.angle,r.dvHat,r.updates]:
     isArray?[...vals(r),...r.truth,...(v||[null,null,null])]:
     [...vals(r),run.scenario==='uniform'?null:v.estimate,stage==='memory'&&run.scenario!=='uniform'?v.vHat:null,v.f[0],v.p[1],v.p[2],r.watts,r.offset,v.act,v.hit,v.q,v.old,v.v[0]];
   lines.push([stage,seed,...settings.map(s=>s.value),r.t,...d].join(','));
  }
  const a=document.createElement('a');a.download='LUNA60-nav-'+stage+'-'+seed+'.csv';
  a.href=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
 };
 function frame(now){
  const dt=last?Math.min(.15,(now-last)/1000):0;last=now;
  if(playing){
   sim+=dt*Number($('Rate').value)*(run.rows.length-1)/12;
   const i=Math.min(run.rows.length-1,Math.floor(sim+1e-7));
   if(i!==k){k=i;draw()}
  }else view.draw(k);
  raf=requestAnimationFrame(frame);
 }
 setStage();raf=requestAnimationFrame(frame);
 return ()=>{cancelAnimationFrame(raf);view.dispose()};
}
