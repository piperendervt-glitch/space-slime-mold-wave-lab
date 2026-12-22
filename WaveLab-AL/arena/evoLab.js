/* Replay exact genomes. The browser's worker uses the same deterministic
   search as evolution.cjs and writes new lineages separately from built-ins. */
function mountEvolution(host,back,open097){
 'use strict';
 const $=id=>host.querySelector('#ev'+id),E=EvoOrbit,S=EvoSearch,F=EvoFaces;
 const button=(id,name)=>'<button id="ev'+id+'">'+name+'</button>';
 const options=items=>Object.entries(items).map(([k,v])=>'<option value="'+k+'">'+v+'</option>').join('');
 const select=(id,name,items)=>'<select id="ev'+id+'" aria-label="'+name+'">'+options(items)+'</select>';
 const modes={live:'光応答＋姿勢制御',material:'光応答のみ',locked:'反射固定＋姿勢制御',fixed:'反射・姿勢固定',blind:'航法観測なし'};
 const stages={1:'EV01　一定光',2:'EV02　入射方向変化',3:'EV03　衝撃＋測位',4:'EV04　衝撃・測位なし',5:'EV05　自由回転',orbit:'周回飛行'};
 const labels={sun:'太陽 ｜ 光応答＋姿勢',earth:'地球 ｜ 光応答＋姿勢',sunBody:'太陽 ｜ 光応答のみ',earthBody:'地球 ｜ 光応答のみ'};
 const digits=(n,d=2)=>n.toLocaleString('ja-JP',{maximumFractionDigits:d,minimumFractionDigits:d});
 const pressed=(k,v)=>$(k).setAttribute('aria-pressed',String(v)),n=k=>+$(k).value;
 const storage='luna60.evolution.1';
 let local=null,storeOK=true;
 try{local=JSON.parse(localStorage.getItem(storage)||'null');if(local)S.check(local)}catch{local=null;storeOK=false}
 if(local)labels.local='自分の探索';
 const id=x=>'#'+String(x+1).padStart(3,'0');
 host.innerHTML=`
 <div class="evHead"><button id="evBack">‹ 戻る</button>
 ${select('Line','保存した系統',labels)}${select('Stage','実験環境',stages)}
 <button id="evNew">＋ 自動探索</button></div>
 <div class="evFlex"><button id="ev097">#097　自由回転の試験へ ›</button></div>
 <div id="evQueue" hidden>
  <div class="evFlex">
   ${select('World','探索環境',{earth:'地球',sun:'太陽'})}
   ${select('Strategy','探索方法',{live:'光応答＋姿勢',material:'光応答のみ'})}
   <label>種 <input id="evSeed" type="number" value="918" max="4294967295" min="0"></label>
   ${select('Population','個体数',{7:'7体',14:'14体',28:'28体'})}
   ${select('Mutate','変異の大きさ',{'1':'変異 標準','0.5':'変異 小','2':'変異 大'})}
   ${select('Count','追加世代数',{1:'1世代',5:'5世代',20:'20世代',100:'100世代'})}
   <button class="ok" id="evRun">新規に探索</button>${button('Resume','続きから')}${button('Stop','一時停止')}
   ${button('Save','記録を保存')}${button('Import','JSON 読込')}<input hidden type="file" id="evFile" accept=".json">
  </div>
  <div class="evHint" id="evProgress" role="status"></div>
  <small>初速差の正負を各5周、1周180区間で採点。探索中も別の個体を観察できます。自動保存はこのブラウザーに1系統。新規探索・読込前に保存できます。続きからは元の条件を引き継ぎます。</small>
 </div>
 <div class="evFlex evLineage">
  <button id="evEvolve" title="世代ごとの最良個体を再生">▶ 進化を再生</button>
  <b id="evGenNo"></b>
  <div class="evTrack"><div id="evHistory"></div><input type="range" id="evGen" min="1" step="1" aria-label="世代"></div>
  ${select('Pick','この世代の個体',{})}
 </div>
 <div class="evBody">
  <div class="evMain">
   <div class="evScene">
    <canvas id="evCanvas"></canvas><canvas hidden id="evGlobe"></canvas>
    <div class="evHud"><b id="evName"></b><small id="evNote"></small></div>
    <div class="evTools">${button('Shape','個体')}${button('Orbit','全軌道')}${button('Home','↺')}</div>
    <div id="evLegend"></div>
   </div>
   <div class="evTime"><button class="ok" id="evPlay" aria-label="飛行を再生">▶</button><span id="evClock"></span>
   <input type="range" id="evSeek" min="0" value="0" aria-label="時刻">
   <select id="evRate" aria-label="再生速度"><option value=".25">¼×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select>
   ${button('Jump','離脱へ')}</div>
   <div id="evParents" class="evFlex"></div>
  </div>
  <div class="evSide">
   <div class="evFlex" id="evConfig">
   ${select('Sign','投入時の速度差',{})}${select('Laps','試験期間',{})}${select('Mode','制御方式',modes)}
   ${select('Case','検証条件',{standard:'基準 #603',other:'未学習 #907',plus:'校正 ＋1σ',minus:'校正 −1σ',heavy:'初速差 1.2倍'})}
   </div>
   <div class="evRow"><span id="evMetric"></span><b id="evBadge"></b></div>
   <div class="evRow"><strong id="evValue"></strong><span id="evLimit"></span></div>
   <div id="evPlot"></div>
   <div class="evRow" id="evKey"></div><div id="evOutcome"></div>
   <div class="evSense"><span>受光 <b id="evLight"></b></span><span>吸収の記憶 <b id="evHeat"></b></span>
   <span>材料応答 <b id="evAct"></b></span><span>光圧の合力 <b id="evForce"></b></span></div>
   <div id="evExplain"></div>
   <div class="evFlex">${button('Data','飛行 CSV')}${button('Genome','個体を保存')}${button('Pin','★ 固定')}</div>
  </div>
 </div>
 <div id="evPins" class="evFlex"></div>
 <details id="evDetail"><summary>遺伝情報と光応答の仕組み・記憶を切って再試験</summary>
 <label id="evTestPanel">周回中の光応答　${select('Ablation','材料の対照試験',{none:'通常',memoryOff:'記憶の重みをゼロ',frozen:'投入時の応答に固定'})}</label><div id="evGenes"></div></details>
 <details id="evTrials"><summary>保存した最良個体の再試験・三重星系の結果</summary><div id="evTable"></div></details>`;
 let state,chosen,gen,orbit,world,mode,run,compare,frame=0,frac=0,playing=false,auto=false,stamp=0,genTime=0;
 let model,canvas=evoView($('Canvas')),globe,wide=false,lap=-1,raf,worker,busy=false,dead=false;
 const examples={...EvoHistory};
 $('Stage').value='orbit';$('Count').value=5;$('Population').value=14;$('Home').title='視点を戻す';
 const download=(text,name)=>{
  const a=document.createElement('a');a.download='LUNA60-Evolution-'+name;
  a.href=URL.createObjectURL(new Blob([text],{type:name.endsWith('.csv')?'text/csv':'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
 };
 const bodyName=e=>id(e.id)+' '+F.names[e.g.kind];
 function stop(){
  playing=false;pressed('Play',false);$('Play').textContent='▶';
  auto=false;pressed('Evolve',false);$('Evolve').textContent='▶ 進化を再生';
 }
 function line(){
  stop();state=$('Line').value==='local'?local:examples[$('Line').value];world=state.world;
  const earth=world==='earth';
  $('Sign').innerHTML=options(earth?{'1':'＋1 mm/s','-1':'−1 mm/s'}:{'1':'＋400 mm/s','-1':'−400 mm/s'});
  $('Sign').value=earth?'1':'-1';
  $('Laps').innerHTML=options(earth?{1:'1周',10:'10周',100:'100周'}:{1:'1周',10:'10周',30:'30周'});
  $('Laps').value=10;$('Case').value='standard';$('Ablation').value='none';$('Mode').value=state.mode;
  $('Gen').max=state.winners.length;
  const max=state.entries[state.winners.at(-1)].score||1;
  $('History').innerHTML=state.winners.map((idx,i)=>'<i title="第'+(i+1)+'世代" style="height:'+Math.max(3,100*state.entries[idx].score/max)+'%"></i>').join('');
  generation(state.winners.length);
 }
 function generation(i,which){
  gen=i;$('Gen').value=i;$('GenNo').textContent='第'+i+' / '+state.winners.length+'世代';
  [...$('History').children].forEach((el,j)=>el.className=j===i-1?'active':j<i-1?'past':'');
  const top=state.winners[i-1],list=state.entries.slice((i-1)*state.pop,i*state.pop).filter(e=>e.id!==top);
  $('Pick').innerHTML=[state.entries[top],...list].map(e=>'<option value="'+e.id+'">'+(e.id===top?'★ ':'')+bodyName(e)+'</option>').join('');
  $('Pick').value=which??top;
  choose();
 }
 function choose(){
  chosen=state.entries[n('Pick')];const g=chosen.g;
  model=E.compile(g,720,8);
  canvas.update(model.body);
  $('Name').textContent=bodyName(chosen);
  $('Parents').innerHTML='誕生 第'+chosen.gen+'世代　'+(chosen.parents.length?'親 ':'初期生成')+
   chosen.parents.map(p=>'<button data-parent="'+p+'">↖ '+bodyName(state.entries[p])+'</button>').join('')+
   '<span>訓練　＋ '+digits(chosen.life[0])+' ／ − '+digits(chosen.life[1])+' 周</span>';
  for(const b of $('Parents').querySelectorAll('button'))b.onclick=()=>{stop();const e=state.entries[+b.dataset.parent];generation(e.gen,e.id)};
  $('Genes').innerHTML='<b>'+bodyName(chosen)+'　10 g ・ 総面積 26.21 cm²</b>'+
    '<p>縦横比の設定 '+digits(g.aspect)+'　取付角 '+digits(g.twist,1)+'°　折り '+(g.kind==='flat'?'なし':digits(g.fold,1)+'°')+
    '　吸収率 '+digits(g.absorb*100,1)+'%　基準反射率 '+digits(g.reflect*100,1)+'%　変調係数 '+digits(g.contrast)+
    '　記憶の時定数 '+digits(g.tau,1)+' s</p><p>入射方向の X・Z 成分に光量比を掛け、吸収の記憶と定数を加えた4入力に、進化で選んだ重み ['+
    g.w.map(x=>digits(x)).join(' / ')+'] を掛けます。和を tanh で −1〜＋1 に収め、左右の面の反射と直進透過の比率を逆向きに変えます。記憶は吸収電力の指数平均です。実在材料の温度ではありません。</p>'+
    '<p>世代の棒は、正負の初速差で短い方の維持周回数×0.55 と平均×0.45、誤差の小ささ（最大0.08）の合計。各形態を時定数1時間未満／以上に分けて各枠の最良を残し、交配・変異・新規生成します。★ はその世代までの最高得点です。訓練は1周'+state.steps+'区間、各'+state.laps+'周が上限。周回プレビューは720区間に細分し、再試験します。</p>'+
    '<p>自然光のみ。姿勢制御ありでは時計・投入位置・姿勢・重力モデルが既知で、初速差を地球では影の境界、太陽では光量と方向から推定します。予測時間係数 '+digits(g.horizon)+'。姿勢は11候補から瞬時に選びます。光応答のみでは推定器を切り、軌道座標系で姿勢を固定。姿勢保持の反作用・電力・熱放射・大気抵抗は省略。面の重なりと直進透過を考慮し、反射は1回で外へ抜ける近似です。自由回転は EV05 のみ。矢印は向きを示します。</p>';
  simulate();
 }
 function simulate(){
  orbit=$('Stage').value==='orbit';
  if(!orbit&&wide)show(false);
  $('Orbit').disabled=!orbit;
  for(const k of ['Sign','Laps','Case'])$(k).hidden=!orbit;
  const stage=n('Stage');
  $('Mode').hidden=!orbit;
  mode=orbit?$('Mode').value:'live';
  const sign=n('Sign'),laps=n('Laps'),scenario=$('Case').value;
  $('TestPanel').hidden=!orbit||['fixed','locked'].includes(mode);
  const ablation=$('TestPanel').hidden?'none':$('Ablation').value;
  if(orbit){
   const opt={ablation,world,sign,mode,laps,seed:scenario==='standard'?603:907,delta:scenario==='heavy'?1.2:1,
    bias:scenario==='plus'?1:scenario==='minus'?-1:0,model,steps:720,substeps:2,recordEvery:laps>=100?10:laps>=30?3:1};
   run=E.run(chosen.g,opt);
   compare=E.run(chosen.g,{...opt,ablation:'none',mode:ablation!=='none'?mode:mode==='fixed'?'live':'fixed'});
  }else{
   run=EvoBench.run(chosen.g,{stage});compare=EvoBench.run(chosen.g,{stage,mode:'fixed'});
  }
  lap=-1;frame=frac=0;
  $('Seek').max=run.rows.length-1;
  $('Jump').textContent=orbit?(run.first==null?'終点':'離脱へ'):(stage>=3?'衝撃へ':'中間へ');
  $('Metric').textContent=orbit?'目標点からの距離':'横ずれ X';
  $('Limit').textContent=orbit?'許容 '+units(run.limit):'終点 Z '+units(run.endZ);
  const peak=orbit?run.max:run.maxX;
  $('Key').innerHTML='<span>━ 選択　最大 '+units(peak)+'</span><em>┄ '+(ablation!=='none'?'通常':orbit&&mode==='fixed'?'光応答＋姿勢':'固定')+'　'+units(orbit?compare.max:compare.maxX)+'</em>';
  $('Outcome').textContent=orbit?(run.passed?'全'+laps+'周を維持':'最初の離脱 '+digits(run.first,3)+' 周')+'　圏内 '+digits(run.inside*100,1)+'%':
    (stage===5?'回転自由　最大傾き '+digits(run.maxTilt,1)+'°':stage===3?'外部測位あり・姿勢固定':'姿勢固定・外部測位なし');
  $('Outcome').className=orbit&&!run.passed?'miss':'pass';
  $('Explain').textContent=orbit?({material:'姿勢を軌道座標に固定。光と記憶で反射率だけを変えます。',live:'光と記憶で反射率を変更。自然光から初速差を推定し姿勢を選びます。',blind:'初速差をゼロと仮定。光応答あり。航法用の観測は停止。',fixed:'姿勢と反射率を固定。緑の線が固定条件です。',locked:'材料応答を切り、自然光の観測で姿勢を選びます。'})[mode]:
    ['','一定の太陽光で、力と記憶がどう変わるかを確認。','100秒と200秒に光の向きが変わります。','150秒に横から衝撃。位置と速度を与え、反射率を選択。','同じ衝撃を与え、光と吸収の記憶だけで応答。','姿勢を解放。面に働く光圧のトルクで回転します。'][stage];
  if(ablation!=='none')$('Explain').textContent='比較実験　'+$('Ablation').selectedOptions[0].text+'。橙は同じ個体・同じ条件の通常応答です。';
  plot();draw();records();
 }
 function units(z){
  const v=orbit?(world==='earth'?z:z/1000):z*1000;
  return digits(v,Math.abs(v)>=100?0:2)+(orbit?(world==='earth'?' m':' km'):' mm');
 }
 function plot(){
  const value=r=>orbit?r.x:r.p[0];
  const peak=Math.max(.000001,orbit?Math.max(run.limit,run.max,compare.max):Math.max(run.maxX,compare.maxX));
  const log=orbit&&peak>run.limit*5;
  const fn=x=>log?Math.log1p(x/run.limit):x;
  const y=x=>(orbit?94:54)-(orbit?80:40)*fn(x)/fn(peak);
  const x=i=>7+316*i/(run.rows.length-1);
  const line=a=>a.rows.map((r,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(value(r)).toFixed(2)).join('');
  $('Plot').innerHTML='<svg viewBox="0 0 330 110" role="img" aria-label="飛行記録"><path d="M7 '+y(orbit?run.limit:0)+'h316" stroke="#b0d0d481" stroke-dasharray="3 3"/>'+
   '<path d="'+line(compare)+'" stroke="#ffbc6c" stroke-width="1.2" stroke-dasharray="4 3" fill="none"/><path d="'+line(run)+'" stroke="#69f6d3" stroke-width="1.6" fill="none"/>'+
   '<text x="7" y="10">'+units(peak)+(log?'　対数目盛':'')+'</text><text x="7" y="106">0</text><text x="323" y="106" text-anchor="end">'+(orbit?run.laps+'周':'300 s')+'</text>'+
   '<line id="evMarker" y1="14" y2="94" stroke="#ccdffa99"/><circle id="evDot" r="2.8" fill="white"/></svg>';
  cursor=()=>{const i=x(frame);$('Marker').setAttribute('x1',i);$('Marker').setAttribute('x2',i);$('Dot').setAttribute('cx',i);$('Dot').setAttribute('cy',y(value(run.rows[frame])))};
 }
 let cursor=()=>{},lastMeasure=0;
 function records(){
  const key=$('Line').value,r=EvoReport[key];
  const fmt=v=>v.first==null?'10周維持':digits(v.first,3)+'周';
  const w=world==='earth'?'地球':'太陽',way=state.mode==='live'?'光応答＋姿勢':'光応答のみ';
  $('Table').innerHTML=(r?'<b>'+w+'　'+way+'　最良 '+bodyName(state.entries[r.id])+'</b><p>保存データの第1世代代表と歴代最高を、各10周・初速差の両方向で比較。初離脱までを表示。現在の操作とは独立した結果です。記憶や動的変調の効果は「遺伝情報」から切り替えて検証できます。</p>'+
   '<table><tr><th>投入条件</th><th>第1世代</th><th>最高</th><th>反射・姿勢固定</th><th>別の雑音</th></tr>'+
   [1,-1].map(s=>'<tr><td>'+(s>0?'＋':'−')+(world==='earth'?'1':'400')+' mm/s</td><td>'+fmt(r.controls[s].initial)+'</td><td>'+fmt(r.controls[s][state.mode])+'</td><td>'+fmt(r.controls[s].fixed)+'</td><td>'+(r.held[s]?r.held[s].passed+' / 8':'対象外')+'</td></tr>').join('')+
   '</table><p>EV06〜09　地球100周／太陽30周まで延長。初離脱 ＋／− ＝ '+[1,-1].map(s=>r.long[s].first==null?'最後まで維持':digits(r.long[s].first,3)+'周').join(' ／ ')+'。'+
   (r.held[1]?'EV10　未使用の雑音8系列で10周を再試験。校正＋1σ、−1σ、初速差0.8倍、1.2倍でも検証。追加4条件で維持した数は＋／− ＝ '+[1,-1].map(s=>r.held[s].stress.filter(x=>x.ok).length+'件').join(' ／ ')+'。':'姿勢を固定した材料は航法用の観測値を使いません。')+'</p>':
   '自分の探索は「検証条件」の変更で再試験できます。')+
   '<b>EV11　三重星系での追加試験</b><p>地球・太陽の保存系統から姿勢制御ありの最良個体を選び、姿勢を慣性空間に固定。3恒星の光圧を加え、同じ重力だけの軌道からの最大距離を1年分で比較しました。どの条件も10万 kmを超えました。</p>'+
   '<table><tr><th>出身</th><th>位相番号</th><th>反射固定 km</th><th>光応答 km</th></tr>'+
   EvoTriple.map(t=>'<tr><td>'+(t.world==='earth'?'地球':'太陽')+'</td><td>'+Number(t.phase)+'</td><td>'+digits(+t.fixed_km,1)+'</td><td>'+digits(+t.live_km,1)+'</td></tr>').join('')+'</table>';
 }
 function draw(){
  const r=run.rows[frame],k=frame;
  $('Seek').value=frame;cursor();
  $('Clock').textContent=orbit?digits(r.lap,2)+' 周':r.t+' s';
  $('Value').textContent=units(orbit?r.x:r.p[0]);
  $('Badge').className=orbit&&r.x>run.limit?'miss':'pass';
  $('Badge').textContent=!orbit?(run.free?'傾き '+digits(r.tilt,1)+'°':'姿勢固定'):
    r.x>run.limit?'離脱':run.first!=null&&r.lap>=run.first?'再進入':frame===run.rows.length-1?'維持':'判定中';
  $('Light').textContent=digits(r.hit)+' W';$('Heat').textContent=digits(r.heat*100,1)+'%';
  $('Act').textContent=digits(r.action,3);$('Force').textContent=digits(Math.hypot(...r.force))+' nN';
  $('Note').textContent=(r.shade?'日陰':orbit?world==='earth'?'地球 550 km':'太陽 1 au':'無重力')+(orbit?'　姿勢 '+r.angle+'°':'　'+r.t+' s');
  if(!wide){canvas.draw(r);$('Legend').textContent='面色　反射率　／　光点　吸収の記憶';return}
  const total=(run.rows.length-1)/run.laps;
  const j=Math.min(run.laps-1,Math.floor(k/total));
  const mm=p=>p.map(u=>u*1000);
  function chunk(i){
   return {world,radius:run.radius,duration:run.period,
    summary:[{max:1000*run.max,baseMax:1000*compare.max}],
    rows:run.rows.slice(i*total,(i+1)*total+1).map((p,h)=>({t:p.t,phase:p.phase,
     units:[{id:1,origin:[0,0,0],p:mm(p.p),base:mm(compare.rows[i*total+h].p)}]}))};
  }
  if(lap!==j){globe.update(chunk(j),j?chunk(j-1):null);lap=j}
  const a=globe.frame(k-j*total,1);
  $('Legend').textContent='実線　選択　／　破線　比較　　偏差倍率 '+digits(a.factor,a.factor>=10?0:3);
 }
 function show(useOrbit){
  wide=useOrbit;pressed('Orbit',wide);pressed('Shape',!wide);
  $('Globe').hidden=!wide;$('Canvas').hidden=wide;
  if(wide&&!globe)globe=cosmos($('Globe'));
  if(run&&(!wide||orbit))draw();
 }
 function seek(value){
  stop();frame=frac=Math.min(run.rows.length-1,Math.max(0,value));draw();
 }
 function tick(t){
  if(dead)return;
  const dt=stamp?Math.min(180,t-stamp):0;stamp=t;
  if(auto&&t-genTime>450){
   genTime=t;
   if(gen===state.winners.length)stop();
   else generation(gen+1);
  }else if(playing){
   frac+=n('Rate')*dt*(run.rows.length-1)/12000;
   const i=Math.min(run.rows.length-1,Math.floor(frac+1e-7));
   if(i!==frame){frame=i;draw()}
   if(i===run.rows.length-1)stop();
  }else if(wide&&t-lastMeasure>50){draw();lastMeasure=t}
  raf=requestAnimationFrame(tick);
 }
 $('Home').onclick=()=>wide?globe.home():canvas.home();
 $('Shape').onclick=()=>show(false);$('Orbit').onclick=()=>show(true);
 $('Evolve').onclick=()=>{
  const active=auto;stop();if(active)return;
  auto=true;genTime=performance.now();generation(1);$('Evolve').textContent='Ⅱ 世代を停止';pressed('Evolve',true);
 };
 $('Play').onclick=()=>{
  const active=playing;stop();if(active)return;
  if(frame===run.rows.length-1)seek(0);
  playing=true;pressed('Play',true);$('Play').textContent='Ⅱ';
 };
 $('Gen').oninput=()=>{stop();generation(n('Gen'))};
 $('Pick').onchange=()=>{stop();choose()};
 $('Line').onchange=line;
 for(const id of ['Sign','Stage','Mode','Laps','Case','Ablation'])$(id).onchange=()=>{stop();simulate()};
 $('Seek').oninput=()=>seek(n('Seek'));
 $('Jump').onclick=()=>seek(!orbit?150:Math.ceil((run.first??run.laps)*(run.rows.length-1)/run.laps));
 $('Back').onclick=back;
 $('097').onclick=open097;
 $('Data').onclick=()=>{
  const table=['id,stage,world,mode,sign,condition,ablation,t_s,x_m,y_m,z_m,compare_x_m,compare_y_m,compare_z_m,angle_or_tilt_deg,heat,action,hit_W,abs_W,body_Fx_nN,body_Fy_nN,body_Fz_nN,Tx_nNmm,Ty_nNmm,Tz_nNmm'];
  run.rows.forEach((r,i)=>table.push([chosen.id+1,$('Stage').value,orbit?world:'bench',mode,orbit?n('Sign'):'',orbit?$('Case').value:'',$('TestPanel').hidden?'none':$('Ablation').value,r.t,...r.p,...compare.rows[i].p,r.angle??r.tilt,r.heat,r.action,r.hit,r.abs,...r.force,...r.torque].join(',')));
  download(table.join('\n')+'\n',world+'-'+(chosen.id+1)+'.csv');
 };
 $('Genome').onclick=()=>download(JSON.stringify({world,entry:chosen,mode,seed:state.seed},null,2),'DNA-'+world+'-'+(chosen.id+1)+'.json');
 const pins=[];
 function restorePin(pin){
  stop();const {g,world:w,mode:m}=pin;
  const tmp=S.create({world:w,mode:m,pop:7});
  const trial=S.evaluate(g,tmp);
  tmp.entries=[{id:0,gen:1,g,parents:[],...trial}];tmp.winners=[0];
  examples.pin=tmp;
  if(!$('Line').querySelector('[value=pin]'))$('Line').add(new Option('固定した個体','pin'));
  $('Line').value='pin';line();
 }
 function pinOne(p){
  if(!F.kinds.includes(p.g.kind)||!Array.isArray(p.g.w)||p.g.w.length!==4||!p.g.w.every(Number.isFinite)||
    !Number.isFinite(p.g.tau)||p.g.tau<=0||!Number.isFinite(p.g.horizon)||p.g.horizon<=0||
    !['earth','sun'].includes(p.world))throw Error('個体の形式を確認してください');
  F.build(p.g);
  if(pins.some(o=>JSON.stringify(o)===JSON.stringify(p)))return;
  pins.push(p);
  const b=document.createElement('button');
  b.textContent='★ '+(p.world==='earth'?'地球':'太陽')+' '+F.names[p.g.kind]+' '+pins.length;
  b.onclick=()=>restorePin(p);$('Pins').append(b);
 }
 try{for(const p of JSON.parse(localStorage.getItem(storage+'.pins')||'[]'))pinOne(p)}catch{}
 $('Pin').onclick=()=>{
  pinOne({g:chosen.g,world,mode:state.mode});
  try{localStorage.setItem(storage+'.pins',JSON.stringify(pins))}catch{$('Pin').textContent='一時固定のみ'}
 };
 const message=s=>$('Progress').textContent=s;
 function controls(){
  for(const k of ['Run','Resume','Import'])$(k).disabled=busy;
  $('Resume').disabled=busy||!local;
  $('Save').disabled=!local;$('Stop').disabled=!busy;
 }
 function halt(){
  busy=false;if(worker){worker.terminate();worker=null}
  controls();
 }
 function accept(s){
  local=s;
  try{localStorage.setItem(storage,JSON.stringify(s));storeOK=true}catch{storeOK=false}
  if(s.winners.length&&!$('Line').querySelector('[value=local]'))$('Line').add(new Option('自分の探索','local'));
  controls();
 }
 function openResult(){
  if(local?.winners.length){$('Line').value='local';$('Stage').value='orbit';line()}
 }
 $('New').onclick=()=>{
  $('Queue').hidden=!$('Queue').hidden;
  pressed('New',!$('Queue').hidden);
  if(!busy)message(local?'保存済み '+(local.world==='earth'?'地球':'太陽')+'　'+local.winners.length+'世代　'+local.entries.length+'体':'探索条件を選んで「新規に探索」');
 };
 function start(resume){
  stop();
  if(busy)return;
  if(!resume&&local&&!confirm('自分の探索を入れ替えます。前の系統を残すにはキャンセルして「記録を保存」を押してください。'))return;
  if(!resume&&!$('Seed').checkValidity()){$('Seed').reportValidity();return}
  const s=resume?local:S.create({world:$('World').value,seed:n('Seed'),pop:n('Population'),mutation:n('Mutate'),mode:$('Strategy').value});
  const script=['physics','plate','orbital','sunNav','evoFaces','evoOrbit','evoSearch'].map(k=>document.getElementById(k).textContent).join('\n')+
    '\nonmessage=({data:{s,count}})=>{const target=s.winners.length+count;while(s.winners.length<target){EvoSearch.step(s);const size=s.entries.length;if(size%s.pop===0)postMessage({s,target});else postMessage({size,target})}}';
  const url=URL.createObjectURL(new Blob([script],{type:'text/javascript'}));
  try{worker=new Worker(url)}catch{message('この環境では並列探索を起動できません');return}finally{URL.revokeObjectURL(url)}
  busy=true;controls();message('探索を開始…');
  worker.onmessage=({data:d})=>{
   if(!busy)return;
   if(d.s)accept(d.s);
   const count=d.size||d.s.entries.length,done=count===d.target*s.pop;
   message((done?'完了　':'探索中　')+count+' / '+(d.target*s.pop)+'体　'+(2*count)+'飛行　'+(storeOK?'世代ごとに自動保存':'一時保存のみ・記録を保存してください'));
   if(done){halt();openResult()}
  };
  worker.onerror=e=>{halt();message('探索停止　'+(e.message||'Workerを起動できません'))};
  worker.postMessage({s,count:n('Count')});
 }
 $('Run').onclick=()=>start(false);$('Resume').onclick=()=>start(true);
 $('Stop').onclick=()=>{halt();message('停止　完了した世代まで保存');openResult()};
 $('Save').onclick=()=>download(JSON.stringify(local),'history.json');
 $('Import').onclick=()=>$('File').click();
 $('File').onchange=async()=>{
  const f=$('File').files[0];$('File').value='';if(!f)return;
  try{
   if(f.size>20000000)throw Error();
   const data=JSON.parse(await f.text());if(dead||busy)return;
   if(data.entry){
    const p={g:data.entry.g,world:data.world,mode:data.mode==='material'?'material':'live'};
    pinOne(p);restorePin(p);message('個体を再試験中。固定には ★ を押してください');return;
   }
   S.check(data);
   if(!data.winners.length||data.entries.some(e=>e.life.length!==2||e.gen!==Math.floor(e.id/data.pop)+1))throw Error();
   if(local&&!confirm('保存済みの探索を読み込んだ系統で置き換えますか？'))return;
   accept(data);openResult();message('探索記録を読み込みました。得点は保存値、飛行は再計算。');
  }catch{message('対応する探索記録または個体の JSON を選んでください')}
 };
 controls();stop();line();show(false);raf=requestAnimationFrame(tick);
 return ()=>{dead=true;halt();cancelAnimationFrame(raf);canvas.dispose();globe?.dispose()};
}
