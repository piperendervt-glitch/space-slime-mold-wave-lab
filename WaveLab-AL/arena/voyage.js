/* Orbit game. The laboratory and each launch keep separate states. All
   numerical readouts and plots are taken from the returned trajectory. */
function createVoyage(api){
 'use strict';
 const $=id=>document.getElementById(id),stage=$('voyage'),panel=$('panel');
 const {modal,close,escape:esc}=api;
 const name=w=>w==='earth'?'地球周回':'太陽周回';
 const num=i=>String(i).padStart(2,'0');
 const on=(id,f)=>$(id).onclick=f;
 const action=(id,text,cls='')=>'<button id="'+id+'" class="'+cls+'">'+text+'</button>';
 const signed=v=>(v>0?'+':'')+v;
 const metric=v=>Math.abs(v)>=1e6?(v/1e6).toLocaleString('ja',{maximumFractionDigits:2})+' km':
  Math.abs(v)>=1e3?(v/1e3).toFixed(2)+' m':v.toFixed(2)+' mm';
 const angle=v=>signed(v)+'°';
 const pad=(v,n=2)=>v.toLocaleString('ja',{minimumFractionDigits:n,maximumFractionDigits:n});
 const nf=x=>x.map(n=>signed(+n.toFixed(3))).join(' / ');
 const txt=(id,v)=>{if($(id).textContent!==String(v))$(id).textContent=v};
 const time=(t,w)=>w==='earth'?(t/60).toFixed(1)+' 分':(t/86400).toFixed(1)+' 日';
 const mag=x=>Math.hypot(...x);
 let renderer=null,data=null,opts=null,passengers=[],groups=[],stream=null,pending=false;
 let recent=[],history=[],waiting=false,flightError='';
 let playing=false,pos=0,rate=1,mode='orbit',focus=0,last='',from=null,earlier=null;
 const live=()=>!stage.hidden;
 const host=()=>api.board();
 const idx=()=>Math.min(data.rows.length-1,Math.round(pos));
 const frameNow=()=>data.rows[idx()];
 const current=()=>frameNow().units[focus];
 const report=()=>data.summary[focus];
 const card=()=>passengers[focus];
 const unitName=u=>u.name||('#'+num(u.id)+'　'+['平面型','集光型','通信型'][u.kind]+'　G'+u.generation);
 const input=u=>({id:u.id,h:u.h.slice(),kind:u.kind});
 function rangePicker(laps,minimum=1){
  return '<div class="odRange"><label for="odLaps">総周回数</label>'+
   '<div class="odPresets">'+[1,10,100,0].map(n=>'<button data-laps="'+n+'" aria-pressed="'+(n===laps)+'" '+(n&&n<minimum?'disabled':'')+'>'+(n?n+'周':'連続')+'</button>').join('')+'</div>'+
   '<input type="number" id="odLaps" min="'+minimum+'" step="1" inputmode="numeric" placeholder="∞" aria-label="総周回数を入力" value="'+(laps||'')+'"></div>'+
   '<small id="odSpan" aria-live="polite"></small>';
 }
 function bindRange(cfg,minimum=1){
  const el=$('odLaps'),buttons=[...panel.querySelectorAll('[data-laps]')];
  function sync(){
   const count=el.value===''?0:Number(el.value);
   const ok=!el.validity.badInput&&(el.value===''||Number.isSafeInteger(count)&&count>=minimum);
   el.setCustomValidity(ok?'':'総周回数は '+minimum+' 以上の整数を入力してください。');
   if(ok)cfg.laps=count;
   for(const b of buttons)b.setAttribute('aria-pressed',ok&&Number(b.dataset.laps)===count);
   txt('odSpan',!ok?el.validationMessage:count?'第'+count+'周の終点まで。途中で離脱しても続けます。':'空欄で連続。離脱しても止まらず、次の周へ進みます。');
   const save=$('odApply')||$('launch');
   if(save)save.disabled=!ok;
  }
  el.oninput=sync;
  for(const b of buttons)b.onclick=()=>{el.value=Number(b.dataset.laps)||'';sync()};
  sync();
 }
 function options(initial){
  groups=[];
  function add(title,units,duplicate=false){
   groups.push({title,units,duplicate});
  }
  if(initial)add('選択中　'+unitName(initial),[initial],true);
  for(const b of [host(),...api.levels.filter(a=>a!==host())]){
   if(!b.units.length)continue;
   const tag='課題0'+b.m.id+'　';
   for(let j=0;j<b.units.length;j+=12){
    const set=b.units.slice(j,j+12);
    add(tag+(b.units.length>12?'組 '+(1+j/12)+' ・ ':'')+set.length+'体をそのまま',set);
   }
   for(const u of b.units)add(tag+unitName(u),[u],true);
  }
  const catalog=api.allSkills();
  for(const s of catalog.slice(4).reverse())add('自作　'+s.name,[s],true);
  add('実験済み3種　課題01〜03',catalog.slice(0,3));
  for(const s of catalog.slice(0,4))add('保存済み　'+s.name,[s],true);
 }
 function setup(w='earth',initial=null){
  if(pending)return;
  if(!live())options(initial);
  let cfg=live()?{...opts}:{world:w,beam:false,radio:true,sensors:true,sign:1,group:0,copies:4,laps:0};
  function render(){
   const source=groups[cfg.group],m=cfg.world,dup=source.duplicate,earth=m==='earth';
   const planet=(key,text,detail)=>'<button data-planet="'+key+'" aria-pressed="'+(m===key)+'"><i class="'+(key==='earth'?'orbEarth':'orbSun')+'"></i><span>'+text+'<small>'+detail+'</small></span></button>';
   const toggle=(field,yes,no)=>'<div class="pills">'+[true,false].map(v=>'<button data-check="'+field+'" value="'+v+'" aria-pressed="'+(cfg[field]===v)+'">'+(v?yes:no)+'</button>').join('')+'</div>';
   modal('LUNA 60　/　ORBIT','周回環境に投入',
    '<div class="orbCards">'+planet('earth','地球周回','550 km ・ 約96分')+planet('sun','太陽周回','1 au ・ 約365日')+'</div>'+
    '<label class="pickModel">投入する個体<select id="manifest">'+groups.map((g,i)=>'<option value="'+i+'" '+(cfg.group===i?'selected':'')+'>'+esc(g.title)+'</option>').join('')+'</select></label>'+
    (dup?'<div class="pills">'+[1,2,4,8,12].map(n=>'<button data-copy="'+n+'" aria-pressed="'+(cfg.copies===n)+'">'+n+'体</button>').join('')+'</div>':'')+
    '<small>'+(dup?'同じ重みを複製。':'各個体の重みを維持。')+'投入順で交互に測位役と受信役を割り当てます。各機に周回試験用の通信・姿勢制御を仮定します。</small>'+
    '<h2>外部からの照射</h2>'+toggle('beam','日光 ＋ 60 GHz','太陽光のみ')+
    '<small>'+(cfg.beam?'1体ごとに2 Wの追尾照射。保存した512セルから電波の回折を再計算します。':'自然光は共通の平板特性で計算します。60 GHz用の重みの効果を見るには追尾照射を選んでください。')+'</small>'+
    '<div class="orbitOptions"><div><h2>絶対測位</h2>'+toggle('sensors','あり','なし')+'</div><div><h2>近隣通信</h2>'+toggle('radio','ON','OFF')+'</div></div>'+
    '<div class="launchDirection">進行方向の初速ずれ <select id="sign">'+[1,-1].map(s=>'<option value="'+s+'" '+(cfg.sign===s?'selected':'')+'>'+signed(s*(earth?1:400))+' mm/s</option>').join('')+'</select></div>'+
    rangePicker(cfg.laps)+
    '<p class="minor">基準軌道上の目標から '+(earth?'20 m':'10,000 km')+' 以内を保てるか、姿勢固定と比較します。周回数は基準軌道の周期で数えます。</p>'+
    '<div class="row equal">'+action('goBack',live()?'再生に戻る':'環境選択へ')+action('launch','軌道に投入　→','ok')+'</div>','setup');
   for(const b of panel.querySelectorAll('[data-planet]'))b.onclick=()=>{cfg.world=b.dataset.planet;render()};
   for(const b of panel.querySelectorAll('[data-check]'))b.onclick=()=>{cfg[b.dataset.check]=b.value==='true';render()};
   for(const b of panel.querySelectorAll('[data-copy]'))b.onclick=()=>{cfg.copies=+b.dataset.copy;render()};
   $('manifest').onchange=e=>{cfg.group=+e.target.value;render()};
   $('sign').onchange=e=>cfg.sign=+e.target.value;
   on('goBack',()=>live()?close():api.environments());
   bindRange(cfg);
   on('launch',()=>{if($('odLaps').reportValidity())launch(cfg)});
  }
  render();
 }
 function stopWorker(){stream?.stop();stream=null;waiting=false;recent=[];history=[];flightError=''}
 function leave(){
  stopWorker();close();pending=false;playing=false;stage.hidden=true;
  if(renderer){renderer.dispose();renderer=null}
  data=earlier=null;passengers=[];stage.replaceChildren();api.end();
 }
 function launch(cfg){
  stopWorker();api.begin();opts={...cfg};
  const group=groups[cfg.group];
  passengers=(group.duplicate?Array(cfg.copies).fill(group.units[0]):group.units).map((s,i)=>{
   const origin=Chronicle.original(s,api.allSkills());
   return {...s,id:typeof s.id==='number'&&!group.duplicate?s.id:i+1,h:s.h.slice(),sourceUnit:s,original:origin,description:unitName(s)};
  });
  const units=passengers.map(input);
  const q={world:cfg.world,radio:cfg.radio,beam:cfg.beam,sensors:cfg.sensors,sign:cfg.sign,units};
  const before=cfg.beam&&passengers.some(u=>u.original&&u.original.some((v,j)=>v!==u.h[j]))?
   units.map((u,i)=>({...u,h:passengers[i].original||u.h})):null;
  if(renderer){renderer.dispose();renderer=null}
  stage.hidden=false;pending=true;data=null;earlier=null;playing=false;pos=0;mode='orbit';focus=0;last='';
  stage.innerHTML='<div class="preflight"><i class="'+(cfg.world==='sun'?'orbSun':'orbEarth')+'"></i><b>'+name(cfg.world)+'を計算中</b><small>'+units.length+'体　／　姿勢選択と固定の比較</small>'+action('abort','戻る')+'</div>';
  on('abort',leave);
  stream=voyageStream(q,before,packet=>{
   pending=false;playing=true;
   remember(packet);build();prime();
  },error=>{
   if(pending){
    pending=false;
    stage.querySelector('.preflight b').textContent='計算を完了できませんでした';
    stage.querySelector('.preflight small').textContent=error;
   }else flightError=error;
  });
 }
 function remember(packet){
  data=packet.now;earlier=packet.prior;
  recent.push(packet);
  if(recent.length>3)recent.shift();
  history.push({lap:data.lap,summary:data.summary});
  if(history.length>128)history.shift();
 }
 function runningOn(){return opts.laps===0||data.lap<opts.laps}
 function prime(){
  if(runningOn()&&recent.at(-1).now===data)stream.request(recent.at(-1));
 }
 function switchLap(next,play){
  if(next.now.lap>recent.at(-1).now.lap)remember(next);
  else{data=next.now;earlier=next.prior}
  waiting=false;pos=0;playing=play;last='';
  renderer.update(data,recent.find(p=>p.now.lap===data.lap-1)?.now);
  select(focus);prime();
 }
 function advance(){
  const next=recent.find(p=>p.now.lap===data.lap+1)||stream.take();
  if(next){switchLap(next,true);return}
  if(flightError){
   waiting=false;playing=false;
   if(!panel.open)modal('ORBIT','次の周を計算できませんでした','<p>'+esc(flightError)+'</p><small>最後に計算できた周までの記録を残しています。</small>');
  }else{
   waiting=true;prime();
  }
  last='';
 }
 function continueFlight(){
  if(!runningOn())opts.laps=data.lap+1;
  pos=data.rows.length-1;playing=true;advance();
 }
 function lapDialog(){
  const cfg={laps:opts.laps},u=data.cumulative[focus];
  const rows=history.map(h=>h.summary[focus]),m=Math.max(data.tolerance,...rows.map(s=>Math.max(s.max,s.baseMax)))*1.08;
  const x=i=>8+i*360/Math.max(1,rows.length-1),y=v=>98-90*v/m;
  const lines=[['max','#71f5d8'],['baseMax','#ffc674']].map(([k,color])=>{
   const xy=rows.map((s,i)=>x(i)+','+y(s[k])).join(' ');
   return '<polyline fill="none" stroke="'+color+'" stroke-width="2" points="'+xy+'"/>'+
    rows.map((s,i)=>'<circle fill="'+color+'" cx="'+x(i)+'" cy="'+y(s[k])+'" r="'+(history[i].lap===data.lap?4:1.7)+'"/>').join('');
  }).join('');
  modal('ORBIT　/　FLIGHT TIME','周回数と記録',
   rangePicker(cfg.laps,data.lap)+
   '<div class="row equal odSave">'+action('odApply','この飛行に適用','ok')+action('odKeep','戻る')+'</div>'+
   '<h2>#'+num(card().id)+'　周ごとの最大偏差</h2>'+
   '<div class="odHistory"><small><span class="pass">━ 姿勢選択</span>　<span class="miss">━ 固定</span>　┈ 許容 '+metric(data.tolerance)+'</small>'+
   '<svg viewBox="0 0 376 108" role="img" aria-label="各周の最大偏差の推移">'+
   '<path d="M8 98H368 M8 53H368 M8 8H368" stroke="#7ca8c936"/>'+
   '<path d="M8 '+y(data.tolerance)+'H368" stroke="#b9d1ee" stroke-dasharray="3 4"/>'+lines+'</svg>'+
   '<small>第'+history[0].lap+'〜'+history.at(-1).lap+'周　／　縦軸 0 〜 '+metric(m)+'</small></div>'+
   div('第'+data.lap+'周末までの最大偏差',metric(u.max))+
   div('初めて離脱を記録',u.firstExit==null?'なし':time(u.firstExit,data.world))+
   '<h2>記録した周を開く</h2><div class="pills">'+recent.map(p=>'<button data-review-lap="'+p.now.lap+'" aria-pressed="'+(p.now===data)+'">第'+p.now.lap+'周</button>').join('')+'</div>'+
   '<small>基準軌道の周期で数えます。再生バーは表示中の1周分、時刻は投入からの通算です。詳細は直近3周、グラフは直近128周を保持します。投入し直すと記録が切り替わります。</small>','setup');
  bindRange(cfg,data.lap);
  on('odKeep',close);
  on('odApply',()=>{
   if(!$('odLaps').reportValidity())return;
   opts.laps=cfg.laps;close();last='';
   if(pos===data.rows.length-1&&runningOn())continueFlight();
   else{prime();draw()}
  });
  for(const el of panel.querySelectorAll('[data-review-lap]'))el.onclick=()=>{
   const packet=recent.find(p=>p.now.lap===+el.dataset.reviewLap);
   close();switchLap(packet,false);
  };
 }
 function build(){
  const isEarth=data.world==='earth',N=data.rows.length-1;
  stage.innerHTML='<canvas id="odSky" aria-label="周回環境の3Dビュー"></canvas><div class="odShade"></div>'+
   '<div class="odTop">'+action('odExit','‹　戻る')+'<div class="odSwitch">'+action('odGlobe','全軌道')+action('odLocal','群れ')+'</div>'+action('odSetup','投入条件')+'</div>'+
   '<div class="odTitle"><div class="cap">'+(isEarth?'EARTH　/　550 KM':'SUN　/　1 AU')+'</div><b>'+name(data.world)+'</b><small>'+(opts.beam?'日光 ＋ 60 GHz':'太陽光のみ')+'　'+(opts.sensors?'測位あり':'測位なし')+'　通信 '+(opts.radio?'ON':'OFF')+'</small><span id="odLive"></span><div class="odLapControls"><button id="odLap" title="周回数・履歴" aria-haspopup="dialog"></button><button id="odNext" title="次の周へ">次周 ›</button></div></div>'+
   '<div class="odCard"><div class="odSelect"><select id="odSelect" aria-label="注目個体">'+passengers.map((u,i)=>'<option value="'+i+'">#'+num(u.id)+' '+(i%2?'受信役':'測位役')+'</option>').join('')+'</select><span id="odVerdict"></span></div>'+
   '<div id="odValue"></div><small id="odFixed"></small><div id="odPlot"></div><small id="odSignal"></small><b id="odAct"></b>'+
   '<div class="odBtns">'+action('odWhy','個体の詳細　›','ok')+action('odReport','成績')+'</div></div>'+
   '<div class="odFoot"><div class="odLegend" id="odLegend"></div><div class="odPlayer">'+action('odPlay','Ⅱ')+'<span id="odTime"></span><input type="range" id="odSeek" aria-label="周回時刻" min="0" max="'+N+'" value="0" step="1"><select id="odRate" aria-label="再生速度">'+[.25,.5,1,2,4,8,32,128].map(k=>'<option '+(k===rate?'selected':'')+' value="'+k+'">×'+k+'</option>').join('')+'</select>'+action('odHome','⟲')+'</div></div>';
  renderer=cosmos($('odSky'));renderer.update(data);
  on('odExit',leave);on('odSetup',()=>setup());on('odWhy',diagnose);on('odReport',reports);
  on('odGlobe',()=>setView('orbit'));on('odLocal',()=>setView('swarm'));
  on('odLap',lapDialog);on('odNext',continueFlight);
  on('odPlay',toggle);on('odHome',()=>renderer.home());
  $('odSelect').onchange=e=>select(+e.target.value);
  const seek=$('odSeek');
  const pauseSeek=()=>{playing=waiting=false;last='';draw()};
  seek.onpointerdown=pauseSeek;
  seek.onkeydown=e=>{if(/^(Home|End|Arrow(Left|Up|Right|Down)|Page(Up|Down))$/.test(e.key))pauseSeek()};
  seek.oninput=e=>{pos=+e.target.value;pauseSeek()};
  $('odRate').onchange=e=>rate=+e.target.value;
  let press;
  const sky=$('odSky');
  sky.addEventListener('pointerdown',e=>press=[e.clientX,e.clientY]);
  sky.addEventListener('pointerup',e=>{
   if(!press||Math.hypot(e.clientX-press[0],e.clientY-press[1])>6||e.button!==0)return;
   const id=renderer.pick(e.clientX,e.clientY),k=passengers.findIndex(u=>u.id===id);
   if(k>=0){select(k);diagnose()}
  });
  sky.oncontextmenu=e=>{e.preventDefault();const id=renderer.pick(e.clientX,e.clientY),k=passengers.findIndex(u=>u.id===id);if(k>=0)select(k);diagnose()};
  setView('orbit');select(0);draw();
 }
 function select(k){
  focus=k;last='';$('odSelect').value=k;
  $('odPlot').innerHTML=plot(k,'cursorNow');
  $('odPlot').onclick=e=>{if(!e.currentTarget.contains(e.target))return;playing=waiting=false;pos=pickStep(e);draw()};
  draw();
 }
 function setView(m){
  mode=m;last='';
  $('odGlobe').setAttribute('aria-pressed',mode==='orbit');$('odLocal').setAttribute('aria-pressed',mode==='swarm');renderer.home();
 }
 function toggle(){
  if(waiting){waiting=playing=false}
  else if(idx()===data.rows.length-1){continueFlight();return}
  else playing=!playing;
  last='';draw();
 }
 function pickStep(e){
  const r=e.currentTarget.getBoundingClientRect();
  return Math.max(0,Math.min(data.rows.length-1,Math.round((e.clientX-r.left)/r.width*(data.rows.length-1))));
 }
 function plot(k,marker){
  const s=data.summary[k],max=Math.max(s.max,s.baseMax,data.tolerance)*1.06;
  const Y=v=>80-74*v/max,X=i=>320*i/(data.rows.length-1);
  const points=key=>data.rows.map((r,i)=>X(i).toFixed(2)+','+Y(r.units[k][key]).toFixed(2)).join(' ');
  let shade='',start=null;
  data.rows.forEach((r,i)=>{
   if(r.units[k].shade&&start===null)start=i;
   if((!r.units[k].shade||i===data.rows.length-1)&&start!==null){
    shade+='<rect x="'+X(start)+'" y="2" width="'+(X(i)-X(start))+'" height="78" fill="#819ac534"/>';start=null;
   }
  });
  return '<svg role="img" aria-label="1周分の目標からの距離" viewBox="0 0 320 88" preserveAspectRatio="none">'+shade+
   '<path d="M0 80H320M0 42H320M0 4H320" stroke="#b8ddee20"/><path d="M0 '+Y(data.tolerance)+'H320" stroke="#b5cefc" stroke-dasharray="2 4"/>'+
   '<polyline fill="none" stroke="#ffc674" stroke-width="1.7" stroke-dasharray="5 4" points="'+points('baseError')+'"/>'+
   '<polyline fill="none" stroke="#73f4d9" stroke-width="2" points="'+points('error')+'"/>'+
   '<g id="'+marker+'"><path d="M0 -90V90" stroke="#fff" opacity=".5"/><circle r="3.4" fill="white"/></g></svg>';
 }
 function moveMarker(id,k,i){
  const s=data.summary[k],max=Math.max(s.max,s.baseMax,data.tolerance)*1.06;
  $(id).setAttribute('transform','translate('+320*i/(data.rows.length-1)+' '+(80-74*data.rows[i].units[k].error/max)+')');
 }
 function draw(){
  const i=idx(),u=current(),render=renderer.frame(i,u.id,mode)||{};
  if(last===i+':'+playing)return;
  last=i+':'+playing;
  const scale=render.factor||renderer.factor;
  const inZone=u.error<=data.tolerance;
  const active=frameNow().units.filter(v=>v.error<=data.tolerance).length;
  txt('odTime',time(frameNow().t,data.world));$('odSeek').value=i;
  const end=i===data.rows.length-1;
  txt('odPlay',waiting?'…':!playing&&end?'▶|':playing?'Ⅱ':'▶');
  $('odPlay').setAttribute('aria-label',playing?'一時停止':end?'次の周を再生':'再生');
  txt('odLap',data.lap+' / '+(opts.laps||'∞')+' 周　⌄');
  txt('odNext',waiting?'計算中…':runningOn()?'次周 ›':'＋1周');
  $('odNext').disabled=waiting;
  $('odTime').title='通算 '+time(frameNow().t,data.world);
  $('odSeek').setAttribute('aria-valuetext','第'+data.lap+'周　通算 '+time(frameNow().t,data.world));
  txt('odLive','圏内 '+active+' / '+passengers.length+'　'+(u.shade?'日陰':'日照'));
  const exited=data.cumulative[focus].firstExit;
  txt('odVerdict',!inZone?'離脱':exited!=null&&exited<=frameNow().t?'再進入':'圏内');
  $('odVerdict').className=inZone?'pass':'miss';
  txt('odValue',metric(u.error));txt('odFixed','固定 '+metric(u.baseError)+'　許容 '+metric(data.tolerance));
  moveMarker('cursorNow',focus,i);
  txt('odSignal',u.observed?u.received?'#'+num(u.source)+' から受信 ・ '+metric(u.received.distance):'自機で位置と速度を測定':'測位情報なし');
  txt('odAct',u.decision+'　'+angle(u.angle));
  $('odLegend').innerHTML=mode==='orbit'?'<span class="pass">━ 姿勢選択</span>　<span class="miss">┄ 姿勢固定</span>　┈ 基準軌道<br>偏差 ×'+(Number.isFinite(scale)?pad(scale,0):'自動')+(data.lap>1?'　薄線は前周':'')+'　天体と個体は模式寸法':
   '金 測位役　青 受信役　紫 通信　橙 光と電波の力<br>個体は拡大表示'+(renderer.localScale?'　1目盛 '+metric(renderer.localScale):'');
 }
 function frame(dt){
  if(!data||pending||panel.open)return;
  if(playing){
   if(!waiting)pos=Math.min(data.rows.length-1,pos+dt*rate*(data.rows.length-1)/36);
   if(pos>=data.rows.length-1){
    if(runningOn())advance();
    else{waiting=playing=false;last=''}
   }
  }
  draw();
 }
 function key(e){
  if(e.key==='Escape')leave();
  if(!data||e.target.closest('select,input,button'))return;
  if(e.code==='Space'){e.preventDefault();toggle()}
 }

 function div(a,b){return '<div class="def"><span>'+a+'</span><b>'+b+'</b></div>'}
 function sensors(u){
  const packet=u.broadcast||u.received;
  const dest=frameNow().units.filter(a=>a.received?.id===u.id).map(a=>'#'+num(a.id));
  const sender=u.scout?'#'+num(u.id):u.received?'#'+num(u.received.id):'未受信';
  const recv=u.scout?dest.join('・')||'採用なし':'#'+num(u.id);
  const reason=!opts.sensors?'測位を切ったため、全員が同じだけずれても相対距離からは判別できません。':
   !opts.radio?'通信が切れています。測位役だけが自分の軌道を推定できます。':
   '受信範囲内に使える測位役がいません。目標からのずれを取得できず、基準姿勢を維持します。';
  if(!packet)return '<p>'+reason+'</p>'+div('通信半径（仮定）',metric(data.range));
  const f=packet.error/data.tolerance;
  return '<div class="transmit"><b>'+sender+' 測位役</b><i></i><b>'+recv+'</b></div>'+
   '<div class="def"><span>送信時刻 '+time(packet.t,data.world)+'</span><span class="'+(packet.inside?'pass':'miss')+'">'+(packet.inside?'許容内':'圏外')+'　許容の '+pad(f*100,1)+'%</span></div>'+
   '<div class="marginTrack"><i style="width:'+Math.min(100,80*f)+'%"></i></div>'+
   div('送信者と目標点の距離',metric(packet.error))+div('送信者と理想円軌道の最短距離',metric(packet.trackError))+
   div('位置差 X / Y / Z',packet.p.map(metric).join(' ／ '))+
   div('速度差（mm/s）',nf(packet.v))+
   (u.received?div('相手との距離',metric(packet.distance))+
    '<p>受信した相手の位置を自分の座標系に直し、測った相対位置を引くと、自分の目標からのずれが分かります。速度も同様に求めます。</p>'+
    div('自分の位置差 X / Y / Z',u.p.map(metric).join(' ／ ')):
    '<p>通信半径 '+metric(data.range)+' に放送。受信役が採用した経路を紫の線で示します。複数の相手が見えると最も近い測位役を選びます。</p>')+
   '<small>目標点はこの時刻にいるべき場所。理想円軌道上でも、前後に遅れれば目標点から離れます。通信範囲は仮定で、遅延・雑音・送信電力は未計算です。</small>';
 }
 function arrows(u){
  const cx=166,cy=101;
  const deg=u.angle*Math.PI/180,n=[Math.sin(deg),0,Math.cos(deg)];
  const sunlight=u.sunDir.map(x=>x*u.light),incoming=sunlight.map((x,i)=>(x+u.beamDir[i]*u.hit)*1e9/299792458);
  const outgoing=incoming.map((x,i)=>x-u.force[i]),peak=Math.max(1e-9,mag(incoming),mag(outgoing),mag(u.force));
  const color=['#73c7ff','#6af4d8','#ffb05f','#ffffff'];
  const markers=color.map((c,i)=>'<marker id="hd'+i+'" markerWidth="5" markerHeight="5" refX="4" refY="2.5" orient="auto"><path d="M0 0L5 2.5L0 5Z" fill="'+c+'"/></marker>').join('');
  function arrow(a,k,tail,shift=0){
   const s=(k===3?56/Math.max(1e-12,mag(a)):76/peak),x=a[0]*s,y=-a[2]*s;
   if(Math.hypot(x,y)<.25)return '';
   return '<line x1="'+(cx-(tail?x:0)+shift)+'" y1="'+(cy-(tail?y:0))+'" x2="'+(cx+(tail?0:x)+shift)+'" y2="'+(cy+(tail?0:y))+'" stroke="'+color[k]+'" stroke-width="'+(k===3?1.6:2.6)+'" marker-end="url(#hd'+k+')"/>';
  }
  return '<svg class="photon" viewBox="0 0 332 202" role="img" aria-label="光子の運動量流と力の軌道面への投影"><defs>'+markers+'</defs>'+
   '<g stroke="#5aa1c735" stroke-dasharray="4 4"><path d="M16 101H316M166 10V190"/><circle cx="166" cy="101" r="65" fill="none"/></g>'+
   '<g font-size="10" fill="#9fb8cf"><text x="180" y="14">外向き +Z</text><text x="263" y="94">進行 +X</text><text x="12" y="20">姿勢 '+angle(u.angle)+'</text><text x="12" y="190">軌道面 XZ</text></g>'+
   '<g transform="translate(166 101) rotate('+u.angle+')"><rect x="-46" y="-4" width="92" height="8" fill="#d7b16b" rx="2"/><path d="M-46 5H46" stroke="#61bfe3" stroke-width="3"/><path d="M0 0V-34" stroke="#ddce98" stroke-dasharray="2 3"/></g>'+
   arrow(incoming,0,true)+arrow(outgoing,1,false,-3)+arrow(u.force,2,false,3)+arrow(u.v,3,false,0)+'<circle cx="166" cy="101" r="3" fill="#fff"/></svg>'+
   '<div class="legendGrid"><span style="color:'+color[0]+'">↗ 入射 '+pad(mag(incoming),3)+'</span><span class="pass">↗ 出射 '+pad(mag(outgoing),3)+'</span><span class="miss">↗ 合力 '+pad(mag(u.force),3)+' nN</span><span>↗ 相対速度 '+pad(mag(u.v),3)+' mm/s</span></div>'+
   '<small>青と緑は運動量流の合計（nN）。青 − 緑 が橙の力。白の速度は別倍率。各値は3次元の大きさです。</small>';
 }
 function compare(s){
  const delta=s.baseMax-s.max;
  const result=(Math.abs(delta)<1e-4?'変化なし':metric(Math.abs(delta))+(delta>0?' 改善':' 悪化'));
  const bar=(label,v,c)=>'<div class="mBar"><span>'+label+'</span><i><s style="width:'+v*100/Math.max(1,s.max,s.baseMax,data.tolerance)+'%;background:'+c+'"></s></i><b>'+metric(v)+'</b></div>';
  return '<div class="def"><span>1周の最大偏差</span><b>'+result+'</b></div>'+
   bar('姿勢選択',s.max,'#73f4d9')+bar('姿勢固定',s.baseMax,'#ffc674')+bar('許容',data.tolerance,'#a4c0e4');
 }
 function scores(u){
  if(!u.scores)return '<p>'+(u.observed?'日陰で受光がなく、姿勢を変えても光圧は生じません。':'自分のずれが分からないので、姿勢候補を評価できません。')+'</p>';
  const min=Math.min(...u.scores),max=Math.max(...u.scores);
  const order=data.angles.map((a,i)=>[a,u.scores[i]]).sort((a,b)=>a[0]-b[0]);
  return '<p>今の姿勢を '+pad(data.step,1)+' 秒だけ続け、その後は重力で飛んだ場合の '+time(data.horizon,data.world)+' 後のずれを各候補で近似。最も小さい案を採用します。</p>'+
   '<div class="scoreBars">'+order.map(([a,s])=>'<div class="'+(a===u.angle?'chosen':'')+'"><b>'+angle(a)+'</b><i><s style="height:'+(4+92*(s-min)/Math.max(1e-8,max-min))+'%"></s></i></div>').join('')+'</div>'+
   '<small>棒は最良案からの追加偏差。低いほど良く、緑が採用案です。</small>'+
   div('最良案の予測偏差',metric(min))+div('姿勢0°との差',metric(u.scores[0]-min))+
   '<small>実際の飛行では毎回選び直します。短期の比較で有利でも1周の成功は保証されません。</small>';
 }
 function diagnose(){
  const a=card(),s=report(),shape=a.sourceUnit;
  modal('ORBIT　/　第'+data.lap+'周　/　#'+num(a.id),'個体の詳細',
   '<div class="detailLead">'+esc(a.description)+'　・　'+(current().scout?'測位役':'受信役')+'</div>'+
   '<div class="row equal minor">'+action('beamDetail',opts.beam?'電磁波・入射角':'60 GHzで別試験')+action('timelineDetail','学習の経緯')+action('radioDetail','送受信')+'</div>'+
   '<div class="scrub"><span id="decisionTime"></span><input id="odDetailSeek" aria-label="判断の時刻" type="range" min="0" max="'+(data.rows.length-1)+'" value="'+idx()+'"></div>'+
   '<div id="moment"></div><div id="historyPanel">'+compare(s)+
   '<div id="odTrace">'+plot(focus,'cursorPast')+'</div>'+
   '<small>緑は選択した姿勢、橙は0°固定、点線は許容。横軸は第'+data.lap+'周。網掛けは日陰です。</small>'+
   (earlier&&a.original?div('学習前の重みでの最大偏差',metric(earlier[focus].max))+
   '<small>学習前の記録がある全員を同時に戻し、同じ条件で再計算した群れと比較しています。</small>':
   '<small>'+(opts.beam?'この群れには比較できる異なる学習前形状がありません。':'自然光は共通の光学特性で計算。60 GHzの重みは力に使っていません。')+'</small>')+'</div>'+
   '<details><summary>物理モデルと限界</summary><p>太陽・地球のいずれか一つを中心にニュートン重力と光圧を計算。姿勢は理想的な装置が瞬時に変更し、並進への追加力はゼロと仮定します。大気抵抗、姿勢変更のエネルギー、送受信の電力や遅延、機体間の遮蔽・重力は省略しています。</p><p>太陽光は平板の吸収42%、鏡面反射28%、直進透過30%。自然光では厚みを無視した板を最大89°まで傾けられる仮定が結果に影響します。人工照射は各機2 Wの60 GHzで、入射方向は外向き。電波を使うときの姿勢候補は ±60° 以内です。測位と判断は外付けの理想モデルです。</p></details>','diagnostic');
  function refresh(){
   const u=current(),lit=u.light+u.hit>0;
   const toNext=Math.min(idx()+1,data.rows.length-1);
   const next=data.rows[toNext].units[focus];
   const dx=next.error-u.error;
   const speed=data.radius*2*Math.PI/data.period;
   const observation=!u.observed?'測位なし':u.received?'#'+num(u.source)+' を受信':'自機で測位';
   txt('decisionTime',time(frameNow().t,data.world));
   $('moment').innerHTML='<div class="thinking"><span>'+observation+'</span>→<span>'+(u.shade?'日陰':'日照')+' '+pad(u.light,2)+' W</span>→<b>'+angle(u.angle)+'</b></div>'+
    '<div class="diagnosisCols"><div>'+arrows(u)+
    '<h2>どちらに押される？</h2>'+
    div('日光 / 電波',pad(mag(u.sunForce),3)+' / '+pad(mag(u.beamForce),3)+' nN')+
    div('合力 XYZ（nN）',nf(u.force))+div('目標の周回速度',pad(speed/1000,3)+' km/s')+
    '<p>'+(lit?'光と電波が出ていく向きが変わると反作用が生じます。進行方向の力は '+signed(+u.force[0].toFixed(4))+' nN。速度が少しずつ変わり、重力のもとで通る位置や到着時刻が変化します。':'この時刻は入射がなく、重力だけで自由落下中です。')+'</p></div>'+
    '<div><h2>なぜこの姿勢？</h2><b class="pass">'+u.decision+'　'+angle(u.angle)+'</b>'+scores(u)+
    div('現在の目標点との差',metric(u.error))+div('理想円軌道との差',metric(u.trackError))+
    (idx()===toNext?'<small>この周の終点です。位置と速度を保って次の周に進みます。</small>':div('次の時刻までの変化',metric(Math.abs(dx))+(dx>0?' 拡大':' 縮小')))+'</div></div>'+
    '<details id="signals"><summary>群れの送受信　'+observation+'</summary>'+sensors(u)+
    '<div class="row equal minor">'+action('useTether','紐・枠で測れるか')+action('useTrace','環境に記録')+'</div></details>';
   on('useTether',()=>api.sense(diagnose,'chain',data.world,a));on('useTrace',()=>api.sense(diagnose,'trace',data.world,a));
   moveMarker('cursorPast',focus,idx());
  }
  function scrub(i){
   const open=$('signals')?.open;
   playing=waiting=false;pos=i;last='';$('odDetailSeek').value=i;draw();refresh();if(open)$('signals').open=true;
  }
  $('odDetailSeek').oninput=e=>scrub(+e.target.value);
  on('odTrace',e=>scrub(pickStep(e)));
  on('beamDetail',()=>api.showWaves(a,{angle:opts.beam?-current().angle:0,watts:2},diagnose));
  on('timelineDetail',()=>api.showLog(shape,diagnose));
  on('radioDetail',()=>{const d=$('signals');d.open=true;d.scrollIntoView({block:'center'})});
  refresh();
 }
 function reports(){
  const rows=data.summary;
  const n=rows.filter(s=>s.passed).length,b=rows.filter(s=>s.basePassed).length;
  modal('ORBIT　/　RESULTS','第'+data.lap+'周の成績',
   '<p>全721時点で各自の目標点から '+metric(data.tolerance)+' 以内なら達成。途中で離脱した後も飛行を追えます。</p>'+
   div('この周の達成　選択 / 固定',n+'体 / '+b+'体')+
   div('通算で維持　選択 / 固定',data.cumulative.filter(s=>s.passed).length+'体 / '+data.cumulative.filter(s=>s.basePassed).length+'体')+
   '<small>表示中の周の終点までの計算結果です。再進入しても過去の離脱は残ります。</small>'+
   '<div class="results list">'+rows.map((s,i)=>'<button data-od="'+i+'"><span>#'+num(s.id)+'　'+(i%2?'受信役':'測位役')+'<small>圏内 '+pad(s.inside*100,1)+'%　最大 '+metric(s.max)+'</small></span><em class="'+(s.passed?'pass':'miss')+'">'+(s.passed?'達成':'離脱')+'<br>固定 '+metric(s.baseMax)+'</em></button>').join('')+'</div>'+
   '<small>選択すると姿勢の決め方と送受信の内容を確認できます。通信は各機に追加した理想モデルです。</small>'+
   '<div class="row equal minor">'+action('odCSV','この周の CSV')+action('relaunch','条件を変更')+'</div>');
  for(const b of panel.querySelectorAll('[data-od]'))b.onclick=()=>{select(+b.dataset.od);diagnose()};
  on('relaunch',()=>setup());on('odCSV',csv);
 }
 function csv(){
  const lines=['world,beam,radio,sensors,delta_v_mmps,time_s,id,scout,source,angle_deg,solar_W,beam_hit_W,error_mm,track_error_mm,baseline_error_mm,tol_mm,dx_mm,dy_mm,dz_mm,vx_mmps,vy_mmps,vz_mmps,fx_nN,fy_nN,fz_nN,sender_error_mm,sender_track_mm,lap'];
  for(const r of data.rows)for(const u of r.units){
   const packet=u.broadcast||u.received;
   lines.push([data.world,+opts.beam,+opts.radio,+opts.sensors,data.deltaV,r.t,u.id,+u.scout,u.source??'',u.angle,u.light,u.hit,u.error,u.trackError,u.baseError,data.tolerance,...u.p,...u.v,...u.force,packet?.error??'',packet?.trackError??'',data.lap].join(','));
  }
  const a=document.createElement('a');a.download='LUNA60-'+data.world+(data.lap>1?'-lap'+data.lap:'')+'.csv';
  a.href=URL.createObjectURL(new Blob([lines.join('\r\n')+'\r\n'],{type:'text/csv'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
 }
 return {setup,frame,key,get live(){return live()},state:()=>({data,opts,earlier,passengers,mode,focus,pos,playing,waiting,cached:recent.length,history:history.length})};
}
