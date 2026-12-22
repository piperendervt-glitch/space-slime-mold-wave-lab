/* Inspect the accepted trajectory in its local rotating frame. Arrows are
   scaled by the largest vector of that type over the whole replay. */
function mountLoomDiagnosis(root,input){
 'use strict';
 const {entry,back,edit,learn}=input,{design,result:r}=entry;
 const end=r.frames.length-1,sun=r.world==='sun';
 const full=r.duration>=r.period*(1-1e-9),playbackMs=full?60000:20000;
 const time=t=>sun?(t/86400).toFixed(2)+' 日':t.toFixed(1)+' 秒';
 const num=x=>+x.toPrecision(4);
 const length=v=>v>=1000?num(v/1000)+' km':v>=1||!v?num(v)+' m':num(v*1000)+' mm';
 const speed=v=>v>=1||!v?num(v)+' m/s':num(v*1000)+' mm/s';
 const force=v=>!v?'0 N':v>=1?num(v)+' N':v>=1e-3?num(v*1e3)+' mN':v>=1e-6?num(v*1e6)+' µN':v>=1e-9?num(v*1e9)+' nN':num(v*1e12)+' pN';
 const norm=v=>Math.hypot(...v),percent=v=>num(100*v)+'%',unit=i=>'#'+(i+1);
 const fmt=(k,x)=>(x<0?'−':'')+(k==='velocity'?speed:k==='displacement'?length:force)(Math.abs(x));
 const layers={
  net:['回転系の合力','#64ffda','重力差・遠心力・コリオリ力・張力のベクトル和'],
  tidal:['重力差＋遠心力','#ffbe6f','軌道面に近づく Y 成分と、半径方向に離れる Z 成分'],
  coriolis:['コリオリ力','#c5a9ff','軌道と共に回る座標で、相対速度に直交する見かけの力'],
  tension:['張力の合計','#7ac3ff','張った紐が個体を引く力のベクトル和'],
  velocity:['相対速度','#fcf5af','軌道と共に回る座標での速度'],
  displacement:['位置ずれ','#ff9179','目標から現在位置へのずれ。矢印は個体を始点にして拡大表示'],
  gravity:['重力差','#ffbc8b','基準点と個体の重力の差を一次近似'],
  centrifugal:['遠心力の差','#ff9fbd','基準点に対する遠心力の差']
 };
 const keys=Object.keys(layers),barKeys=keys.slice(0,4);
 const maxima=Object.fromEntries(keys.map(k=>[k,0]));
 let at=input.frame??0,report=LoomForces.inspect(entry,at),mode='net',running=false;
 const {first,peak,peakPosition,reentry,limit,strainLimit,valid}=report,alert=first||peak;
 let bead=alert.unit,dead=false,raf=0,then=null,playhead=at;
 const wire=alert.kind!=='position'&&alert.edge>=0?alert.edge:-1;
 // Keep physical vector lengths comparable across time without caching all
 // per-body detail in memory. Only this selected design is inspected.
 for(let t=0;t<=end;t++){
  const sample=LoomForces.inspect(entry,t);
  for(const u of sample.units)for(const k of keys)maxima[k]=Math.max(maxima[k],norm(u[k]));
 }
 const $=id=>root.querySelector('#ld'+id);
 root.classList.add('lfFleet');root.id='ld';root.setAttribute('role','dialog');root.setAttribute('aria-modal','true');
 root.setAttribute('aria-label','個体ごとの力と位置ずれ');
 root.innerHTML='<div class="ldTop"><button id="ldClose">‹ 周回へ</button><strong>力の分析</strong><span id="ldName"></span>'+
  '<button id="ldEdit">編集へ</button><button id="ldLearn">この形で学習</button></div>'+
  '<div class="ldBody"><section class="ldView"><canvas id="ldCanvas" aria-label="個体を押して力を確認。ドラッグで回転"></canvas><canvas id="ldOverlay" aria-hidden="true"></canvas>'+
   '<div class="ldTools"><select id="ldLayer" aria-label="表示するベクトル"></select><div>'+
   ['iso','xy','xz','yz'].map((cam,i)=>'<button data-ld-camera="'+cam+'">'+['斜め','XY','XZ','YZ'][i]+'</button>').join('')+'</div></div>'+
   '<div class="ldKey"><b id="ldSpan">'+(full?'第'+(r.lap||1)+'周':'1/12周')+'・自動修正なし</b><b id="ldVector"></b><span>破線は目標位置</span><span id="ldScale"></span></div></section>'+
   '<section class="ldPanel"><div class="ldEvent"><div class="ldRow"><strong id="ldVerdict"></strong><button id="ldJump"></button></div>'+
    '<p id="ldCause"></p><small id="ldWhy"></small>'+
    '<div id="ldEvents" hidden><button id="ldShort">1/12周</button><button id="ldPeak">最大ずれ</button><button id="ldReturn">再進入</button></div>'+
    '<div id="ldNow" hidden></div></div>'+
    '<div class="ldMeasurement"><div class="ldRow"><select id="ldBead" aria-label="分析する個体"></select><span id="ldTaut"></span></div>'+
     '<div class="ldStats"><div>位置ずれ<b id="ldDistance"></b></div><div>相対速度<b id="ldVelocity"></b></div></div>'+
     '<div id="ldBars">'+barKeys.map(k=>'<button data-ld-force="'+k+'"><span>'+layers[k][0]+'</span><i><i></i></i><b></b></button>').join('')+'</div>'+
     '<div class="ldXYZ"><div class="ldRow"><b id="ldWhich"></b><b id="ldTotal"></b></div><div id="ldAxes"></div><small id="ldNote"></small></div>'+
     '<p id="ldState"></p><small>重心を基準円軌道に置いた相対運動の計算です。自律的な推力や軌道修正は含みません。</small></div></section></div>'+
   '<div class="ldPlayback"><button id="ldPlay"></button><button id="ldStart" aria-label="最初へ">↶</button>'+
    '<span id="ldTime"></span><div class="ldSeek"><input id="ldScrub" aria-label="分析時刻" type="range" min="0" max="'+end+'" step="1"><i id="ldMark"></i></div>'+
    '<span id="ldEnd">'+time(r.frames[end].time)+'</span><select id="ldSpeed" aria-label="再生倍率"></select></div>';
 $('Close').textContent=input.backLabel||'‹ 周回へ';
 $('Name').textContent=(sun?'太陽':'地球')+'　/　'+entry.name;
 const listing=[...root.querySelectorAll('[data-ld-force]')];
 for(const b of listing){
  b.style.setProperty('--ld-hue',layers[b.dataset.ldForce][1]);
  b.onclick=()=>setMode(b.dataset.ldForce);
 }
 for(const k of keys)$('Layer').add(new Option(layers[k][0],k));
 for(let i=0;i<design.points.length;i++)$('Bead').add(new Option('個体 '+unit(i),i));
 // Preserve the fleet selector's fractional values on return, including ¼×.
 for(const v of ['.25','.5','1','2','4'])$('Speed').add(new Option((+v)+'×',v));
 $('Speed').value=[...$('Speed').options].find(o=>+o.value===+input.speed)?.value||'1';
 $('Learn').hidden=!learn;$('Edit').hidden=!edit;
 const target=entry.targets??r.frames[0].points;
 const axes=['X','Y','Z'];
 function explain(){
  const probe=LoomForces.inspect(entry,alert.frame),u=probe.units[alert.unit];
  const edge=probe.edges[wire],section=edge?unit(edge.a)+'–'+unit(edge.b):'';
  const pos=alert.kind!=='strain'?'個体 '+unit(alert.unit)+' のずれ '+length(alert.distance)+'（許容 '+length(limit)+'）':'';
  const stretch=edge?'区間 '+section+' の伸び '+percent(alert.strain)+'（許容 '+percent(strainLimit)+'）':'';
  $('Verdict').textContent=!valid?'計算条件外':first?'最初の超過　'+time(alert.time):(r.lap>1?'この周は基準内':'全区間で基準内');
  $('Verdict').style.color=!valid?'#ffbe6f':first?'#ff947c':'#64f4d7';
  $('Cause').textContent=[pos,stretch].filter(Boolean).join('　');
  let why='';
  if(!valid){
   const issues=[];
   if(r.minAltitude<=0)issues.push('天体表面に到達');
   if(r.extentRatio>.01)issues.push('相対距離が軌道半径の1%を超過');
   if(r.energyDrift>1e-4)issues.push('エネルギー誤差 '+percent(r.energyDrift)+' が許容0.01%を超過');
   if(r.fastSpring)issues.push('太陽用の紐の硬さを超過');
   why=(issues.join('、')||'計算条件を超過')+'。運動は参考表示です。';
  }
  else if(edge)why='赤い区間の両端が自然長より離れました。伸びはこの保存区間内の最大値です。';
  else{
   const k=u.displacement.reduce((best,x,i)=>Math.abs(x)>Math.abs(u.displacement[best])?i:best,0);
   const axis=(u.displacement[k]<0?'−':'+')+axes[k];
   why=u.distance?'ずれの主成分は '+axis+'。':'目標位置を保っています。';
   if(k===1&&u.tidal[1]*u.displacement[1]>0)why+='重力差で軌道面側へ移動。';
   if(k===2&&u.tidal[2]*u.displacement[2]>0)why+='重力差と遠心力の差が半径方向に作用。';
   if(k===0&&u.distance)why+='進行方向の合力はコリオリ力と紐の張力で決まります。';
   if(u.net[k]*u.displacement[k]<0&&u.velocity[k]*u.displacement[k]>0)why+='合力は '+axes[k]+' 方向のずれを抑えていますが、速度はまだ逆向きです。';
   if(!u.taut)why+=u.connected?'この時刻、紐は引いていません。':'この個体には紐がありません。';
  }
  $('Why').textContent=why;
  $('Jump').textContent=first?'初超過へ':'最大比へ';
  $('Mark').style.left=(100*alert.frame/end)+'%';
  $('Mark').style.color=!valid?'#ffbe6f':first?'#ff947c':'#64f4d7';
  $('Events').hidden=$('Now').hidden=!full;
  $('Short').hidden=r.lap>1;
  $('Return').hidden=!reentry;
  $('Peak').title='全個体の位置ずれが最大になる記録　'+time(peakPosition.time);
  if(reentry)$('Return').title='最初の超過後に全体が許容内に戻った記録　'+time(reentry.time);
 }
 function showUnit(i){
  bead=i;paint();
 }
 function setMode(k){
  mode=k;$('Layer').value=k;
  root.style.setProperty('--ld-vector',layers[mode][1]);paint();
 }
 const view=loomView($('Canvas'),{inspect:showUnit,overlay});
 const span=Math.max(1e-6,r.maxRadius*2.85);
 function paint(){
  report=LoomForces.inspect(entry,at);
  const u=report.units[bead],f=r.frames[at];
  root.dataset.frame=at;root.dataset.bead=bead;
  $('Time').textContent=time(f.time);$('Scrub').value=at;
  $('Scrub').setAttribute('aria-valuetext',time(f.time));
  $('Bead').value=bead;
  $('Distance').textContent=length(u.distance);$('Distance').style.color=u.distance>limit?'#ff927e':'#d9edff';
  $('Velocity').textContent=speed(u.speed);
  $('Taut').textContent='張力あり　'+u.taut+' / '+u.connected+' 本';
  if(full){
   const c=report.current,outside=c.ratio>1;
   const status=!valid?'参考値':outside?'許容外':first&&at>first.frame?'許容内に復帰・試験は失敗':'許容内';
   $('Now').textContent='現在の最大ずれ '+length(c.distance)+'　'+status;
   $('Now').style.color=!valid?'#ffbe6f':outside?'#ff947c':'#64f4d7';
  }
  const largest=Math.max(...barKeys.map(k=>norm(u[k])));
  for(const b of listing){
   const k=b.dataset.ldForce,v=norm(u[k]);
   b.setAttribute('aria-pressed',String(k===mode));
   b.querySelector('i i').style.width=(largest?100*v/largest:0)+'%';
   b.querySelector('b').textContent=force(v);
  }
  $('Which').textContent=layers[mode][0];
  $('Total').textContent=fmt(mode,norm(u[mode]));
  $('Axes').innerHTML=axes.map((x,i)=>'<div>'+x+'<b>'+fmt(mode,u[mode][i])+'</b></div>').join('');
  $('Note').textContent=layers[mode][2];
  $('State').textContent=u.distance>limit?'現在、許容距離を '+length(u.distance-limit)+' 超過。':
   '許容距離まで '+length(limit-u.distance)+'。';
  if(u.distance&&u.driftRate)$('State').textContent+='目標に対して '+speed(Math.abs(u.driftRate))+' で'+(u.driftRate>0?'離れています。':'戻っています。');
  $('Vector').textContent='↗ '+layers[mode][0];
  $('Scale').textContent=maxima[mode]?'全時刻で同一倍率':'すべてゼロ';
  view.update({points:f.points,edges:design.edges,playback:true,tool:'orbit',grid:design.scale,plane:'xz',span,
   selected:bead,tensions:f.tensions,highlight:wire,accels:report.units.map(x=>x[mode]),vectorMax:maxima[mode],vectorColor:layers[mode][1]});
 }

 function overlay({width:w,height:h,dpi,locations,point,size,vector}){
  const cv=$('Overlay'),ctx=cv.getContext('2d');
  cv.width=Math.max(1,Math.round(w*dpi));cv.height=Math.max(1,Math.round(h*dpi));
  ctx.setTransform(dpi,0,0,dpi,0,0);
  const ghost=target.map(point),tiny=w<520||h<380;
  ctx.setLineDash([4,5]);ctx.lineWidth=1.2;ctx.strokeStyle='#c7d3ed73';
  ctx.beginPath();
  for(const [a,b] of design.edges){ctx.moveTo(...ghost[a]);ctx.lineTo(...ghost[b])}
  ctx.stroke();ctx.setLineDash([]);
  for(const [x,y] of ghost){
   ctx.strokeStyle='#b6cdec9c';ctx.beginPath();ctx.arc(x,y,4,0,Math.PI*2);ctx.stroke();
  }
  // The fine coral track follows the selected bead from its target.
  ctx.strokeStyle='#ff927d';ctx.lineWidth=2;ctx.beginPath();ctx.moveTo(...ghost[bead]);
  for(let f=0;f<=at;f++)ctx.lineTo(...point(r.frames[f].points[bead]));
  ctx.stroke();
  const labels=locations.length<=(tiny?8:20)?locations.map((_,i)=>i).filter(i=>i!==bead):[];
  labels.push(bead);
  ctx.textBaseline='middle';ctx.font='600 '+(tiny?11:13)+'px "Segoe UI",sans-serif';
  for(const i of labels){
   const [a,b]=locations[i],active=i===bead;
   if(a<0||a>w||b<0||b>h)continue;
   const name=unit(i),L=ctx.measureText(name).width+10;
   const [vx,vy]=vector(report.units[i][mode]);
   const left=a>w-L-14||(a>L+14&&vx>0),below=b<29||(b<h-29&&vy<0);
   const x0=a+(left?-L-12:11),y0=b+(below?18:-18);
   ctx.fillStyle=active?'#ffce83':'#051628cd';
   ctx.beginPath();ctx.roundRect(x0,y0-9,L,18,4);ctx.fill();
   ctx.fillStyle=active?'#25170c':'#c6d5ee';ctx.fillText(name,x0+5,y0);
  }
  if(maxima[mode]){
   const bar=Math.min(76,size*.85),y=h-(tiny?56:75),x=w-18;
   ctx.strokeStyle=layers[mode][1];ctx.lineWidth=1.5;ctx.beginPath();
   ctx.moveTo(x-bar,y);ctx.lineTo(x,y);
   for(const a of [x-bar,x]){ctx.moveTo(a,y-3);ctx.lineTo(a,y+3)}
   ctx.stroke();ctx.textAlign='right';ctx.fillStyle=layers[mode][1];
   ctx.fillText(fmt(mode,maxima[mode]*bar/size),x,y-12);
  }
 }
 function refresh(){
  $('Play').textContent=running?'Ⅱ':'▶';
  $('Play').setAttribute('aria-label',running?'一時停止':'再生');
  cancelAnimationFrame(raf);then=null;
  if(running)raf=requestAnimationFrame(tick);
 }
 function tick(now){
  if(dead||!running)return;
  if(then!==null)playhead=Math.min(end,playhead+(now-then)*end*Number($('Speed').value)/playbackMs);
  then=now;
  if(Math.floor(playhead)!==at){at=Math.floor(playhead);paint()}
  if(at===end){running=false;refresh()}else raf=requestAnimationFrame(tick);
 }
 function seek(k){at=playhead=k;running=false;refresh();paint()}
 $('Play').onclick=()=>{if(at===end)seek(0);running=!running;refresh()};
 $('Scrub').oninput=e=>seek(+e.target.value);
 $('Start').onclick=()=>seek(0);
 $('Jump').onclick=()=>{bead=alert.unit;seek(alert.frame)};
 $('Short').onclick=()=>seek(Math.round(end*r.period/(12*r.duration)));
 $('Peak').onclick=()=>{bead=peakPosition.worstUnit;seek(peakPosition.frame)};
 $('Return').onclick=()=>{if(reentry)seek(reentry.frame)};
 $('Bead').onchange=e=>showUnit(+e.target.value);
 $('Layer').onchange=e=>setMode(e.target.value);
 $('Edit').onclick=edit;$('Learn').onclick=learn;
 $('Close').onclick=()=>back(at,$('Speed').value);
 for(const b of root.querySelectorAll('[data-ld-camera]'))b.onclick=()=>view.view(b.dataset.ldCamera);
 explain();setMode(mode);refresh();$('Close').focus({preventScroll:true});
 return ()=>{dead=true;cancelAnimationFrame(raf);root.remove();view.dispose()};
}
