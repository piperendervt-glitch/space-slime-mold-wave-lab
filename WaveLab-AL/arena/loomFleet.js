/* Compare independent LoomPhysics runs on the same reference circle.
   Only the overview inserts evenly spaced phases to avoid overlap. */
function mountLoomFleet(root,input){
 'use strict';
 let runs=input.entries;
 const canExpand=!!runs[0].checkpoint,series={limit:1};
 // Release references to the original trajectories when the next lap is ready.
 input={...input,entries:null};
 let dispose;
 function open(full,initial={}){
  dispose?.();
  const entries=full||!canExpand?runs:runs.map(e=>({...e,score:e.checkpoint.score,
   result:{...e.checkpoint.meta,frames:e.result.frames.slice(0,121)}}));
  dispose=renderLoomRange(root,{...input,entries,full,canExpand,initial,switchRange:open,series,
   advance:(next,state)=>{runs=next;open(true,state)}});
 }
 open(canExpand);
 return ()=>dispose?.();
}
function renderLoomRange(root,input){
 'use strict';
 const {world,entries,back,edit,full,initial,series}=input;
 const lap=full?entries[0].result.lap||1:1;
 const horizon=lap>1?'第'+lap+'周':full?'1周':'1/12周',playbackMs=full?60000:20000;
 const sun=world==='sun',n=entries.length,limit=LoomSearch.limits(world);
 const sample=entries[0].result,end=sample.frames.length-1;
 const tau=Math.PI*2,mint='#65f4d7',blue='#8bbfff',gold='#ffc275',bad='#ff896e';
 const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
 const label=v=>String(v+1).padStart(2,'0');
 const compact=v=>+v.toPrecision(3);
 const length=v=>v<1e-6?'0 m':v>=1000?compact(v/1000)+' km':v>=1||!v?compact(v)+' m':compact(v*1000)+' mm';
 const pct=v=>v>1&&compact(v*100)===100?'>100%':compact(100*v)+'%';
 const time=t=>sun?(t/86400).toFixed(2)+' 日':t.toFixed(1)+' 秒';
 // Share event times with the vector inspector. The orange curve is the
 // maximum within each saved interval, not a running historical maximum.
 const curves=entries.map(entry=>{
  const r=entry.result,report=LoomForces.summary(entry);
  let worst=0,strain=0;
  const series=report.events.map((event,j)=>{
   worst=Math.max(worst,event.distance);
   strain=j===end?r.maxStrain:Math.max(strain,event.strain);
   return {delta:event.distance,worst,strain,positionRatio:event.positionRatio,
    strainRatio:event.strainRatio,inside:event.ratio<=1};
  });
  const peak=Math.max(1.24,...series.map(s=>Math.max(s.positionRatio,s.strainRatio)))*1.1;
  return {valid:report.valid,series,peak,failedAt:report.first?.frame??Infinity,
   peakAt:report.peakPosition.frame,returnAt:report.reentry?.frame??Infinity,
   tolerance:report.limit,span:Math.max(r.maxRadius*2.27,1e-6)};
 });
 root.innerHTML='<section class="lfFleet">'+
  '<div class="lfHeader"><button id="lfBack">'+(input.direct?'‹ 設計へ':'‹ 戻る')+'</button><strong>'+(input.direct?'周回試験':'一斉周回')+'</strong><span class="lfWorld">'+(sun?'太陽　1 au':'地球　高度 550 km')+'</span>'+
   '<span class="lfRun">配置の維持　／　'+horizon+'</span><button id="lfLaps" aria-haspopup="dialog" aria-expanded="false" aria-controls="lfLapPrefs">周回数</button><button id="lfDiagnose" aria-haspopup="dialog">力の分析</button><button id="lfHelp" aria-expanded="false">判定条件</button></div>'+
  '<div class="lfBody"><div class="lfLeft"><div class="lfStage">'+
   '<canvas id="lfOrbit" aria-label="周回中の設計を選択。ドラッグで視点変更"></canvas>'+
   '<button id="lfCount" aria-haspopup="dialog" aria-controls="lfCompare"></button><button id="lfHome" aria-label="全体図の視点を戻す">⟲</button>'+
   '<div class="lfFootnote"><b id="lfHistory">基準円軌道</b>　<span>機体を拡大・表示位置を分散</span></div></div>'+
   '<div class="lfTimeline"><div class="lfLive"><div id="lfModes" role="group" aria-label="判定期間">'+
    '<button id="lfShort" aria-pressed="'+!full+'">1/12周</button><button id="lfFull" aria-pressed="'+full+'">'+(input.canExpand?'1周':'この案で1周')+'</button></div>'+
    '<span id="lfLive"></span><span class="lfPassive">自動修正なし</span></div>'+
    '<div id="lfMoments" aria-label="記録時点へ移動"><button id="lfCheckpoint">短期判定</button>'+
    '<button id="lfBreach">初超過</button><button id="lfPeak">ずれ最大</button><button id="lfReturn">再進入</button></div></div></div>'+
   '<div class="lfInspector">'+
    '<div class="lfChooser"><button id="lfPrev" aria-label="前の設計">‹</button><select id="lfPick" aria-label="周回設計"></select>'+
    '<button id="lfNext" aria-label="次の設計">›</button><button id="lfEdit">編集へ</button></div>'+
    '<div class="lfModelBox"><canvas id="lfModel" aria-label="選択中の設計の3D表示"></canvas>'+
     '<div id="lfMeta"></div><button id="lfFit" aria-label="機体の視点を戻す">⟲</button><div id="lfScale"></div></div>'+
    '<div class="lfResults"><div class="lfState"><b id="lfStatus"></b><span id="lfReason"></span></div>'+
     '<div class="lfNumbers"><div>最大位置ずれ<span id="lfPosition"></span><small id="lfBound"></small></div>'+
     '<div>最大伸び率<span id="lfStrain"></span><small id="lfStretch"></small></div></div>'+
     '<div class="lfKey"><span>現在の位置ずれ</span><span>区間伸び率</span><span>許容値</span></div>'+
     '<canvas id="lfChart" aria-label="許容値を100%とした位置ずれと各記録区間の最大伸び率の推移"></canvas></div></div></div>'+
  '<div class="lfControls"><button id="lfPlay"></button><button id="lfReset" aria-label="最初に戻す">↶</button>'+
   '<span id="lfTime"></span><input type="range" min="0" max="'+end+'" value="0" step="1" aria-label="周回時刻" id="lfScrub">'+
   '<span id="lfEnd">'+time(sample.frames[end].time)+'</span><select id="lfSpeed" aria-label="再生倍率"><option value=".25">¼×</option><option value=".5">½×</option><option value="1" selected>1×</option><option value="2">2×</option><option value="4">4×</option></select></div>'+
  '<div id="lfCompare" role="dialog" aria-label="設計の比較" hidden><div><div class="lfState"><strong>全案を比べる</strong><button id="lfDone">閉じる</button></div>'+
   '<p id="lfAt"></p><div class="lfCompareRow"><span>設計</span><span>位置ずれ</span><span>伸び率</span><span>判定</span></div><div id="lfRows"></div>'+
   '<p>表示は各案の許容値に対する最大値です。100% を超えると失敗します。行を押すとその設計を表示します。</p></div></div>'+
  '<div id="lfInfo" role="dialog" aria-label="判定条件" hidden><div><strong>何を比べる？</strong><p>設計した姿勢で投入し、全設計を同じ時刻で再生します。軌道と一緒に回る座標で、全個体が初期の位置をどの程度保つかを比べます。</p>'+
   '<p>① 最大位置ずれが初期半径の '+pct(limit.position)+' 以下<br>② 紐の最大伸び率が '+pct(limit.strain)+' 以下</p>'+
   '<p>両方を '+time(sample.duration)+'（'+(full?'1周':'1/12周')+'）保てば成功です。学習で試すのは最初の1/12周です。再進入しても途中の超過は残ります。位置は '+(end+1)+' 時点、伸び率は積分の各ステップで調べます。失敗時刻は最初の超過を含む保存時点です。違反後も再生は続きます。近似範囲・高度・数値精度（投入時からのエネルギー相対誤差 0.01% 以下）の検査に通らない案は「計算条件外」とし、成功や失敗に数えません。</p>'+
   '<p>軌道の全体図では機体を拡大し、開始角を '+compact(360/n)+'° ずつずらします。形状は軌道面に投影したものです。機体同士の力や衝突は計算しません。</p>'+
   '<p>円軌道の近くでの Hill 近似。重心の初期位置と速度は基準軌道上にそろえます。姿勢誤差や光圧は加えません。軌道そのものの修正能力は判定しません。</p>'+
   '<p>グラフの青は各時点で最もずれた個体の距離、橙は直前の記録からの最大伸び率です。上の数値は表示区間の開始からの最大値です。山を越えてずれが減っても、自然な相対運動で起こります。質点同士のすり抜け、紐の絡みや破断は判定に含みません。</p>'+
   '<p>3D 表示の橙色はその時点で相対的に強い張力を示します。背景のドラッグで視点を回転できます。1× で全区間を '+playbackMs/1000+' 秒間再生します。</p>'+
   '<p>周回を続けると、位置・速度・紐の自然長・初期の目標位置をそのまま引き継ぎます。数値・グラフ・比較は表示中の周に限ります。経過時間は投入からの通算です。</p>'+
   '<button id="lfClose">閉じる</button></div></div>'+
  '<div id="lfLapPrefs" role="dialog" aria-labelledby="lfLapTitle" hidden><form>'+
   '<div class="lfState"><strong id="lfLapTitle">周回数</strong><button type="button" id="lfCloseLaps">閉じる</button></div>'+
   '<p id="lfLapNow"></p><label id="lfTarget">投入からの総周回数 <input type="number" min="1" step="1" inputmode="numeric" id="lfLapLimit"> 周</label>'+
   '<label><input id="lfContinuous" type="checkbox"> 連続　停止するまで次の周へ進む</label>'+
   '<p>許容範囲を離れても計算を続けます。グラフと成績は各周で更新。詳細な記録を再生できるのは現在の周だけです。</p>'+
   '<small id="lfLapMessage" role="status"></small>'+
   '<button id="lfApplyLaps" type="submit">設定して再生</button>'+
   '<div class="lfExtra"><button id="lfNextLap" type="button">次の周へ</button><button id="lfRestart" type="button">最初から再試験</button></div>'+
   '<small>「次の周へ」は表示中の周の終点から開始。「最初から再試験」は第1周からやり直します。学習済みの版には影響しません。</small></form></div>'+
  '<div id="lfCalculating" hidden role="dialog" aria-label="次の周を計算中"><div><p id="lfLapProgress"></p><button id="lfLapCancel">取り消す</button></div></div></section>';
 const excluded=curves.filter(c=>!c.valid).length;
 const $=id=>root.querySelector('#lf'+id),map=$('Orbit'),chart=$('Chart'),pick=$('Pick');
 const dom=root.firstElementChild;
 const viewer=loomView($('Model'),{});
 const camera=initial.camera||{yaw:0,tilt:.81};
 let index=initial.index||0,frame=Math.min(end,initial.frame||0),playhead=frame,
  playing=initial.playing??true,disposed=false,raf=0,then=0,held=null;
 const spots=[],stage=document.createElement('canvas');
 const globe=makeGlobe();
 let width=0,height=0,ratio=1,cx,cy,rx,ry,zoom=1;
 for(const [i,e] of entries.entries())pick.add(new Option(label(i)+'　'+e.name,i));
 pick.value=index;
 $('Speed').value=initial.speed||'1';
 $('Laps').hidden=!full;
 if(lap>1){
  $('Short').hidden=true;
  $('Full').textContent='第'+lap+'周';
  $('Reset').setAttribute('aria-label','この周の開始時刻へ戻す');
 }
 $('Prev').disabled=$('Next').disabled=n<2;
 function duration(long){
  if(long===full)return;
  if(long&&!input.canExpand){input.single(index);return}
  input.switchRange(long,{frame,index,speed:$('Speed').value,playing:long&&frame===end||playing&&(long||frame<120)});
 }
 $('Short').onclick=()=>duration(false);
 $('Full').onclick=()=>duration(true);
 const jumps={Checkpoint:()=>120,Breach:c=>c.failedAt,Peak:c=>c.peakAt,Return:c=>c.returnAt};
 const titles={Checkpoint:'短期判定',Breach:'初超過',Peak:'ずれ最大',Return:'再進入'};
 for(const [k,locate] of Object.entries(jumps))$(k).onclick=()=>seek(locate(curves[index]));
 $('Stretch').textContent='許容 '+pct(limit.strain);
 function status(i){return !curves[i].valid?'計算条件外':curves[i].failedAt<=frame?'失敗':frame===end?'成功':'判定中'}
 function overall(i){
  const h=entries[i].history;
  return '通算　'+(h?.invalid||!curves[i].valid?'条件外あり':h?.failed||curves[i].failedAt<=frame?'超過あり':'超過なし');
 }
 function paint(){
  if(disposed)return;
  const e=entries[index],c=curves[index],f=e.result.frames[frame],s=c.series[frame],state=status(index);
  const failed=curves.filter(v=>v.failedAt<=frame).length,passed=frame===end?n-failed-excluded:0;
  Object.assign(map.dataset,{frame,selected:index,failed,passed,excluded,lap});
  if(lap>1){
   const sum=overall(index);
   $('History').textContent=sum;
   $('History').style.color=sum.includes('条件外')?gold:sum.includes('超過あり')?bad:mint;
  }
  const key=[failed,passed,frame===end].join(',');
  if($('Count').dataset.key!==key){
   $('Count').dataset.key=key;
   $('Count').innerHTML='<b>'+n+' 案</b><span>'+ (frame===end?'成功 '+passed:'判定中 '+(n-failed-excluded))+'</span><span>失敗 '+failed+'</span>'+(excluded?'<span>条件外 '+excluded+'</span>':'')+'<small>比較 ↗</small>';
   for(const [i,e] of entries.entries())pick.options[i].text=label(i)+'　'+e.name+'　'+status(i);
  }
  $('Time').textContent=time(f.time);
  $('Scrub').value=frame;
  $('Scrub').setAttribute('aria-valuetext',time(f.time));
  $('Status').textContent=state==='成功'?(full?lap>1?'この周は成功':'1周維持':'短期合格'):state==='失敗'&&s.inside?'再進入・失敗':state;
  $('Diagnose').textContent=state==='失敗'?'失敗の原因':'力の分析';
  $('Diagnose').classList.toggle('lfFailed',state==='失敗');
  $('Status').style.color=!c.valid?gold:state==='失敗'?bad:mint;
  const prev=c.series[Math.max(0,frame-1)].delta;
  const trend=frame===0?(lap>1?'継続':'開始'):frame===c.peakAt&&frame<end?'ずれ最大':Math.abs(prev-s.delta)<1e-7?'横ばい':prev<s.delta?'↗ 拡大中':'↘ 縮小中';
  const outcome=!c.valid?'参考値':!s.inside?'許容外':state==='失敗'?'再進入':'許容内';
  $('Live').textContent='現在 '+length(s.delta)+'　'+outcome+'　'+trend;
  $('Live').style.color=!c.valid?gold:s.inside?mint:bad;
  for(const [k,locate] of Object.entries(jumps)){
   const target=locate(c),button=$(k);
   button.hidden=!Number.isFinite(target)||k==='Checkpoint'&&(!full||lap>1);
   if(button.hidden)continue;
   if(button.dataset.jump!==String(target)||button.dataset.entry!==String(index)){
    button.dataset.jump=target;button.dataset.entry=index;
    const verdict=e.checkpoint?.score;
    const title=k==='Checkpoint'?('1/12周 '+(!verdict?.valid?'条件外':verdict.passed?'合格':'失敗')):titles[k];
    button.innerHTML=title+'<span>'+time(e.result.frames[target].time)+'</span>';
   }
   button.setAttribute('aria-pressed',String(target===frame));
  }
  const first=c.series[c.failedAt];
  const warning=e.result.energyDrift>1e-4?'エネルギー誤差 '+pct(e.result.energyDrift)+'（上限 0.01%）':'近似範囲・軌道・数値精度を確認';
  $('Reason').textContent=!c.valid?warning:state==='失敗'?(first.positionRatio>1?first.strainRatio>1?'位置・伸び率超過':'位置ずれ超過':'伸び率超過')+'　'+time(e.result.frames[c.failedAt].time)+' 時点':
    frame===end?(full?'この周は配置を維持':'「1周」で続きを再生'):horizon+'　配置の維持';
  $('Position').textContent=length(s.worst);
  $('Position').style.color=s.worst>c.tolerance?bad:blue;
  $('Strain').textContent=pct(s.strain);
  $('Strain').style.color=s.strain>limit.strain?bad:gold;
  $('Bound').textContent='許容 '+length(c.tolerance);
  $('Meta').textContent=label(index)+'　'+f.points.length+' 体　'+e.design.edges.length+' 区間';
  $('Scale').textContent='1 目盛 '+length(e.design.scale);
  viewer.update({points:f.points,edges:e.design.edges,playback:true,tool:'orbit',plane:'xz',grid:e.design.scale,span:c.span,tensions:f.tensions});
  paintMap();paintChart();
 }
 function choose(i){
  index=(n+i)%n;pick.value=index;
  viewer.view('reset');paint();
 }
 function refresh(){
  $('Play').textContent=playing?'Ⅱ':'▶';
  $('Play').setAttribute('aria-label',playing?'一時停止':'再生');
  cancelAnimationFrame(raf);then=0;
  if(playing)raf=requestAnimationFrame(tick);
 }
 function tick(now){
  if(disposed||!playing)return;
  if(then)playhead=Math.min(end,playhead+(now-then)*end*Number($('Speed').value)/playbackMs);
  then=now;
  const f=Math.floor(playhead);
  if(f!==frame){frame=f;paint()}
  if(frame===end){
   playing=false;refresh();
   if(full&&series.limit>lap)advance();
  }else raf=requestAnimationFrame(tick);
 }
 function seek(i){
  playing=false;playhead=frame=clamp(i,0,end);refresh();paint();
 }
 function play(){
  if(!playing&&frame===end){
   if(full&&series.limit>lap){advance();return}
   seek(0);
  }
  playing=!playing;refresh();
 }
 $('Prev').onclick=()=>choose(index-1);$('Next').onclick=()=>choose(index+1);
 pick.onchange=()=>choose(+pick.value);
 $('Edit').onclick=()=>edit(entries[index]);$('Back').onclick=()=>back();
 $('Fit').onclick=()=>viewer.view('reset');
 $('Home').onclick=()=>{camera.yaw=0;camera.tilt=.81;layout()};
 $('Play').onclick=play;$('Reset').onclick=()=>seek(0);
 $('Scrub').oninput=e=>seek(+e.target.value);
 let disposeDetail=null;
 $('Diagnose').onclick=()=>{
  if(disposeDetail)return;
  playing=false;refresh();
  const container=document.createElement('section');
  const siblings=Array.from(dom.children);
  for(const c of siblings)c.inert=true;
  dom.append(container);
  disposeDetail=mountLoomDiagnosis(container,{
   entry:entries[index],frame,speed:$('Speed').value,
   edit:()=>edit(entries[index]),learn:input.learn?()=>input.learn(entries[index]):null,
   back:(at,speed)=>{
    disposeDetail();disposeDetail=null;
    for(const c of siblings)c.inert=false;
    $('Speed').value=speed;seek(at);$('Diagnose').focus();
   }
  });
 };
 function compare(){
  $('At').textContent=(lap>1?'第'+lap+'周　':'')+time(sample.frames[frame].time)+' までの最大値　／　許容値を 100% として比較';
  const rows=$('Rows');rows.replaceChildren();
  for(const [i,e] of entries.entries()){
   const c=curves[i],s=c.series[frame];
   const row=document.createElement('button');row.className='lfCompareRow';
   row.setAttribute('aria-pressed',String(i===index));
   const values=[label(i)+'　'+e.name+(lap>1?'　'+overall(i):''),pct(s.worst/c.tolerance),pct(s.strain/limit.strain),status(i)];
   for(const [j,v] of values.entries()){
    const cell=document.createElement('span');cell.textContent=v;row.append(cell);
    if(j===1||j===2){
     cell.style.color=(j===1?s.worst>c.tolerance:s.strain>limit.strain)?bad:j===1?blue:gold;
    }else if(j===3)cell.style.color=!c.valid?gold:c.failedAt<=frame?bad:mint;
   }
   row.onclick=()=>{choose(i);help(false,'Compare')};rows.append(row);
  }
  help(true,'Compare');rows.scrollTop=0;
 }
 $('Count').onclick=compare;
 $('Done').onclick=()=>help(false,'Compare');
 $('Compare').onclick=e=>{if(e.target===$('Compare'))help(false,'Compare')};
 let resume=false;
 function help(show,pane='Info'){
  if(show){resume=playing;playing=false;refresh()}
  $(pane).hidden=!show;
  for(const child of dom.children)if(child!==$(pane))child.inert=show;
  const opener=pane==='Info'?$('Help'):pane==='LapPrefs'?$('Laps'):$('Count');
  opener.setAttribute('aria-expanded',String(show));
  if(show)$(pane==='Info'?'Close':pane==='LapPrefs'?'CloseLaps':'Done').focus();
  else{opener.focus();if(resume){playing=true;refresh()}}
 }
 $('Help').onclick=()=>help(true);$('Close').onclick=()=>help(false);
 $('Info').onclick=e=>{if(e.target===$('Info'))help(false)};
 let cancelLap=null;
 function labelLaps(){
  const target=series.limit===Infinity?'∞':String(series.limit);
  $('Laps').textContent='周回数 '+lap+'/'+target;
  $('Laps').title='第'+lap+'周　'+(target==='∞'?'連続再生':'合計 '+target+' 周');
  map.dataset.limit=target;
 }
 labelLaps();
 function setInput(){ $('LapLimit').disabled=$('Continuous').checked }
 function prefs(error=''){
  $('LapNow').textContent='第'+lap+'周　'+time(sample.frames[frame].time)+'　'+overall(index);
  $('Continuous').checked=series.limit===Infinity;
  $('LapLimit').value=series.limit===Infinity?lap:series.limit;
  $('LapMessage').textContent=error;setInput();help(true,'LapPrefs');
 }
 $('Laps').onclick=()=>prefs();
 $('Continuous').onchange=setInput;
 $('CloseLaps').onclick=()=>help(false,'LapPrefs');
 $('LapPrefs').onclick=e=>{if(e.target===$('LapPrefs'))help(false,'LapPrefs')};
 function apply(mode){
  const target=$('Continuous').checked?Infinity:$('LapLimit').valueAsNumber;
  if(target!==Infinity&&(!Number.isSafeInteger(target)||target<1)){
   $('LapMessage').textContent='1 以上の整数で指定してください。';return;
  }
  if(mode==='apply'&&target<lap){
   $('LapMessage').textContent='現在は第'+lap+'周です。周回数を戻すには最初から再試験してください。';return;
  }
  if(mode==='apply'&&target===lap&&frame===end){
   $('LapMessage').textContent='指定の周回数に到達しました。続きを見るには総周回数を増やしてください。';return;
  }
  series.limit=mode==='next'?Math.max(lap+1,target):target;
  labelLaps();resume=false;help(false,'LapPrefs');
  if(mode==='restart'||mode==='next'||frame===end)advance(mode==='restart');
  else{playing=true;refresh()}
 }
 $('LapPrefs').querySelector('form').onsubmit=e=>{e.preventDefault();apply('apply')};
 $('NextLap').onclick=()=>apply('next');
 $('Restart').onclick=()=>apply('restart');
 function advance(restart=false){
  if(cancelLap||disposed)return;
  playing=false;refresh();
  const nextLap=restart?1:lap+1;
  function busy(value){
   $('Calculating').hidden=!value;
   for(const child of dom.children)if(child!==$('Calculating'))child.inert=value;
   if(value)$('LapCancel').focus();else $('Laps').focus();
  }
  busy(true);
  const update=(n,total)=>{$('LapProgress').textContent='第'+nextLap+'周を計算中　'+n+' / '+total};
  function done(error,next){
   if(disposed)return;
   cancelLap=null;
   if(error){busy(false);prefs(error);return}
   input.advance(next,{index,speed:$('Speed').value,camera,playing:true});
  }
  $('LapCancel').onclick=()=>{cancelLap?.();cancelLap=null;busy(false)};
  try{cancelLap=input.stepFleet(entries,restart,update,done)}
  catch(e){done(e.message)}
 }
 dom.onkeydown=e=>{
  if(e.key!=='Escape')return;
  for(const key of ['Info','Compare','LapPrefs','Calculating'])if(!$(key).hidden){
   e.preventDefault();e.stopPropagation();
   if(key==='Calculating')$('LapCancel').click();else help(false,key);
   break;
  }
 };
 function cursor(e,canvas){
  const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top];
 }
 map.onpointerdown=e=>{
  if(e.button!==0||held)return;
  const [x,y]=cursor(e,map);
  held={id:e.pointerId,x,y,...camera,drag:false};
  map.setPointerCapture(e.pointerId);
 };
 function nearest(x,y){
  let found=-1,best=clamp(zoom*1.36,16,36);
  for(const [i,pos] of spots.entries()){
   const d=Math.hypot(pos[0]-x,pos[1]-y);
   if(d<best){found=i;best=d}
  }
  return found;
 }
 map.onpointermove=e=>{
  const [x,y]=cursor(e,map);
  if(!held){map.style.cursor=nearest(x,y)>=0?'pointer':'grab';return}
  if(e.pointerId!==held.id)return;
  const dx=x-held.x,dy=y-held.y;
  if(!held.drag&&Math.hypot(dx,dy)<5)return;
  held.drag=true;map.style.cursor='grabbing';
  camera.yaw=held.yaw+dx*.008;camera.tilt=clamp(held.tilt+dy*.004,.46,1);
  paintMap();
 };
 map.onpointerup=e=>{
  if(held?.id!==e.pointerId)return;
  if(!held.drag){
   const target=nearest(...cursor(e,map));if(target>=0)choose(target);
  }
  held=null;map.style.cursor='grab';
 };
 map.onpointercancel=map.onlostpointercapture=e=>{if(held?.id===e.pointerId)held=null};
 chart.onpointerdown=e=>{
  chart.setPointerCapture(e.pointerId);
  chart.onpointermove=v=>seek(Math.round(end*clamp((cursor(v,chart)[0]-5)/(chart.clientWidth-10),0,1)));
  chart.onpointermove(e);
 };
 chart.onlostpointercapture=()=>{chart.onpointermove=null};

 function fitCanvas(cv,w,h){
  cv.width=Math.max(1,Math.round(w*ratio));cv.height=Math.max(1,Math.round(h*ratio));
  const c=cv.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);return c;
 }
 function layout(){
  if(disposed)return;
  width=map.clientWidth;height=map.clientHeight;
  if(!width||!height)return;
  ratio=Math.min(2,devicePixelRatio||1,Math.sqrt(2400000/(width*height)));
  fitCanvas(map,width,height);
  fitCanvas(chart,chart.clientWidth,chart.clientHeight);
  const c=fitCanvas(stage,width,height);
  cx=width/2;cy=height/2+5;
  const pad=clamp(Math.min(width,height)*.085,18,64);
  const maxY=Math.max(22,height*.5-pad-24),maxX=Math.max(22,width*.5-pad);
  rx=Math.min(maxX,maxY/.81);
  const radial=c.createRadialGradient(cx,cy,0,cx,cy,Math.hypot(cx,cy));
  radial.addColorStop(0,sun?'#2d2020':'#102c47');radial.addColorStop(.53,'#07162a');radial.addColorStop(1,'#030914');
  c.fillStyle=radial;c.fillRect(0,0,width,height);
  let rng=89741;
  const rnd=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  for(let k=0;k<width*height/410;k++){
   const x=rnd()*width,y=rnd()*height,f=rnd()**4;
   c.fillStyle='rgba(186,216,255,'+(.1+.7*f)+')';c.fillRect(x,y,.8+f,.8+f);
   if(f>.94){c.fillStyle='#8fbfff36';c.fillRect(x-1,y,4,1);c.fillRect(x,y-1,1,4)}
  }
  paintMap();paintChart();
 }
 function paintMap(){
  if(!width||!height)return;
  const c=map.getContext('2d');
  c.drawImage(stage,0,0,width,height);
  const maxY=Math.max(22,height*.5-clamp(Math.min(width,height)*.085,18,64)-24);
  ry=Math.min(rx*camera.tilt,maxY);
  const a=Math.min(rx,maxY/camera.tilt),b=ry;
  zoom=clamp(Math.min(a*.088,b*2.34/n),4.4,29);
  const phase=(sample.frames[frame].time-sample.frames[0].time)*sample.n,start=.21+camera.yaw;
  function arc(s,lo,hi,color,w=1,dash=[]){
   c.beginPath();c.ellipse(cx,cy,a*s,b*s,0,-hi,-lo);
   c.strokeStyle=color;c.lineWidth=w;c.setLineDash(dash);c.stroke();c.setLineDash([]);
  }
  for(const v of [.42,.64,.82,1.16,1.38])arc(v,0,tau,'#7db2e219',1,[2,4]);
  for(let i=0;i<72;i++){
   const t=i*tau/72,x=a*Math.cos(t),y=-b*Math.sin(t);
   c.beginPath();c.moveTo(cx+x*.974,cy+y*.974);
   c.lineTo(cx+x*(i%6?1.025:1.052),cy+y*(i%6?1.025:1.052));
   c.strokeStyle=i%6?'#80ade642':'#8ecff8a1';c.lineWidth=1;c.stroke();
  }
  arc(1,0,tau,'#80b7f073',1.2);
  const size=Math.min(a,b)*.76;
  c.drawImage(globe,cx-size,cy-size,2*size,2*size);
  // This is a view of the rotating Hill basis, not a perturbed central
  // orbit. The center of mass of each independent design starts at zero.
  for(let k=0;k<=n;k++){
   const i=k===n?index:k;if(k===index)continue;
   const selected=i===index,t=start+tau*i/n+phase;
   const x=Math.cos(t),y=Math.sin(t),px=cx+a*x,py=cy-b*y;
   const color=!curves[i].valid?gold:status(i)==='失敗'?bad:frame===end?mint:selected?mint:blue;
   spots[i]=[px,py];
   c.globalAlpha=selected?1:.63;
   arc(1,t-Math.min(phase,.85*tau/n),t,color,selected?3:1.7);
   c.globalAlpha=1;
   if(selected){
    arc(1,start+tau*i/n,t,color,1.1,[3,4]);
    c.save();c.fillStyle=color;c.globalAlpha=.1;
    c.beginPath();c.arc(px,py,zoom*1.67,0,tau);c.fill();c.restore();
   }
   const r=zoom*(selected?1.14:1);
   c.fillStyle='#071523';c.beginPath();c.arc(px,py,r*1.14,0,tau);
   c.fill();c.strokeStyle=color;c.lineWidth=selected?2:1.1;c.stroke();
   const {design:d,result}=entries[i],pts=result.frames[frame].points;
   const mag=r*.89/Math.max(.000001,result.maxRadius);
   // Orthographic projection onto XZ, foreshortened vertically by tilt.
   const proj=pts.map(([u,v,w])=>[px+mag*(-u*y+w*x),py-mag*(u*x+w*y)*b/a]);
   c.beginPath();
   for(const [j,h] of d.edges){c.moveTo(...proj[j]);c.lineTo(...proj[h])}
   c.lineWidth=selected?1.45:1;c.strokeStyle=color;c.stroke();
   c.fillStyle=selected?'#ecfffd':color;
   const bead=clamp(r*.125,.85,2.45);
   c.beginPath();
   for(const [u,v] of proj){c.moveTo(u+bead,v);c.arc(u,v,bead,0,tau)}
   c.fill();
   const gap=clamp(r*1.34+11,18,56);
   if(selected||n<=7||b*tau/n>51){
    let lx=clamp(px+x*gap,11,width-11),ly=clamp(py-y*gap,14,height-15);
    if(Math.hypot(lx-px,ly-py)<r*1.14+9){lx=px-x*gap;ly=py+y*gap}
    c.font=(selected?'bold 13':'600 11')+'px Segoe UI,sans-serif';c.textAlign='center';c.textBaseline='middle';
    c.lineWidth=4;c.strokeStyle='#061523';c.strokeText(label(i),lx,ly);c.fillStyle=color;c.fillText(label(i),lx,ly);
   }
  }
 }
 function paintChart(){
  const ctx=chart.getContext('2d'),w=chart.clientWidth,h=chart.clientHeight;
  if(!w||!h)return;
  const {series,peak,failedAt,returnAt,peakAt}=curves[index];
  const base=h-(h>54?17:6),x=i=>5+(w-10)*i/end,y=v=>base-(base-6)*v/peak;
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle='#55d7b00d';ctx.fillRect(5,y(1),w-10,base-y(1));
  if(h>54){
   ctx.fillStyle='#9dbbd2';ctx.font='10px Segoe UI,sans-serif';
   for(const [i,title] of [[0,lap>1?lap-1+'周':'0'],[end/2,lap>1?lap-.5+'周':full?'1/2周':'1/24周'],[end,lap>1?lap+'周':horizon]]){
    ctx.textAlign=i===0?'left':i===end?'right':'center';
    ctx.fillText(title,x(i),h-2);
   }
  }
  for(const [i,color] of [[full?120:Infinity,'#cbdede66'],[failedAt,bad],[returnAt,mint]]){
   if(!Number.isFinite(i))continue;
   ctx.beginPath();ctx.moveTo(x(i),3);ctx.lineTo(x(i),base);
   ctx.strokeStyle=color;ctx.setLineDash([2,4]);ctx.stroke();ctx.setLineDash([]);
  }
  ctx.strokeStyle='#cbdede80';ctx.setLineDash([4,4]);ctx.beginPath();ctx.moveTo(5,y(1));ctx.lineTo(w-5,y(1));ctx.stroke();ctx.setLineDash([]);
  for(const [key,color] of [['positionRatio',blue],['strainRatio',gold]]){
   const draw=(lo,hi,alpha)=>{
    ctx.globalAlpha=alpha;ctx.beginPath();
    for(let j=lo;j<=hi;j++)ctx.lineTo(x(j),y(series[j][key]));
    ctx.lineWidth=1.9;ctx.strokeStyle=color;ctx.stroke();
   };
   draw(0,frame,1);draw(frame,end,.48);ctx.globalAlpha=1;
   ctx.fillStyle=color;ctx.beginPath();ctx.arc(x(frame),y(series[frame][key]),3.4,0,tau);ctx.fill();
  }
  ctx.beginPath();ctx.arc(x(peakAt),y(series[peakAt].positionRatio),3,0,tau);
  ctx.strokeStyle=blue;ctx.lineWidth=1.5;ctx.stroke();
  ctx.beginPath();ctx.moveTo(x(frame),0);ctx.lineTo(x(frame),base);ctx.lineWidth=1;ctx.strokeStyle='#d5ffff99';ctx.stroke();
 }
 // A static, schematic sphere and emissive atmosphere generated offline,
 // independent from the simulation. Coastlines are approximate.
 function makeGlobe(){
  const cv=document.createElement('canvas');cv.width=cv.height=640;
  const c=cv.getContext('2d'),g=c.createRadialGradient(320,320,160,320,320,320);
  for(const [i,color] of (sun?['#fff8b3','#ff9b33a0','#ff701228','#ff630000']:['#c1f5ff','#4596ff5b','#3d7fff11','#308aff00']).entries())g.addColorStop([0,.1,.46,1][i],color);
  c.fillStyle=g;c.fillRect(0,0,640,640);
  const r=170,img=c.getImageData(150,150,340,340);
  const coords=[[-17,15,-9,30,12,37,31,31,44,11,51,12,40,-4,33,-24,19,-35,13,-18,8,4,-9,4],[-10,36,-8,44,8,54,21,69,41,67,69,73,90,72,111,77,146,70,155,64,136,49,128,36,106,20,103,9,94,24,76,8,68,24,55,24,45,35,30,42,20,39,1,44],[112,-22,119,-17,138,-13,143,-11,155,-24,145,-38,118,-34],[45,30,56,24,48,15,43,14,36,29],[131,32,139,40,142,43,144,38,135,33],[95,5,116,-5,128,-9,111,-9]];
  const land=document.createElement('canvas');land.width=720;land.height=360;
  const l=land.getContext('2d');l.setTransform(2,0,0,-2,360,180);
  for(const xy of coords){l.beginPath();for(let j=0;j<xy.length;j+=2)l.lineTo(xy[j],xy[j+1]);l.fill()}
  const mask=l.getImageData(0,0,720,360).data,noise=new Float32Array(65536);
  let seed=733;
  for(let j=0;j<noise.length;j++)noise[j]=((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function cloud(x,y){
   const i=Math.floor(x),k=Math.floor(y);
   let p=x-i,q=y-k;p=p*p*(3-2*p);q=q*q*(3-2*q);
   const a=(k&255)*256,b=((k+1)&255)*256,u=i&255,v=(i+1)&255;
   return (1-q)*((1-p)*noise[a+u]+p*noise[a+v])+q*((1-p)*noise[b+u]+p*noise[b+v]);
  }
  for(let j=0;j<340;j++)for(let i=0;i<340;i++){
   const x=(i-r)/r,y=(j-r)/r,z2=1-x*x-y*y;
   if(z2<0)continue;
   const z=Math.sqrt(z2),p=Math.atan2(x,z),q=Math.asin(y);
   const a=cloud(11*p,11*q),b=cloud(p*43+2*a,q*48+a),d=cloud(p*144+b,q*137),e=cloud(p*297,q*281);
   const limb=(1-z)**3;
   let col;
   if(sun){
    const fire=.23*a+.29*b+.31*d+.17*e;
    col=[252+10*d,47+248*fire+65*limb,12+156*fire**2+71*limb];
   }else{
    const u=clamp(Math.floor(505+114.6*p+(a+b-1)*8),0,719);
    const v=clamp(Math.floor(155+114.6*q+(b+d-1)*7),0,359);
    const ground=mask[4*(u+v*720)+3]>100;
    const day=clamp(.44*z-.65*x-.42*y+.18,0,1),f=.12+.88*day;
    const cover=clamp((.24*a+.44*b+.19*d+.13*e-.43)*2.8,0,.99);
    const base=ground?[45+95*b,91+72*d,77+46*a]:[9+16*d,44+42*b,94+67*b];
    col=base.map((k,h)=>((k*(1-cover)+235*cover)*f+[5,14,27][h]+[105,174,242][h]*limb*(.48+.52*day)));
   }
   img.data.set([...col,255],(340*j+i)*4);
  }
  c.putImageData(img,150,150);return cv;
 }
 const observer=new ResizeObserver(layout);
 observer.observe(map);observer.observe(chart);
 layout();paint();refresh();
 return ()=>{
  if(disposed)return;
  disposed=true;cancelAnimationFrame(raf);observer.disconnect();
  cancelLap?.();disposeDetail?.();dom.remove();viewer.dispose();
 };
}
