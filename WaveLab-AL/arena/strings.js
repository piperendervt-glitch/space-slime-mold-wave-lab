/* Local, co-rotating 3D orthographic view. The orbital plane is flat.
   No cross-links are drawn between strings except the two ranging paths. */
function mountStrings(root,world,design){
 'use strict';
 const $=id=>root.querySelector('#'+id);
 const num=v=>Number(v.toPrecision(4)).toLocaleString('ja',{maximumFractionDigits:8});
 const metres=v=>Math.abs(v)>=1000?num(v/1000)+' km':Math.abs(v)>=1||!v?num(v)+' m':Math.abs(v)>=.001?num(v*1000)+' mm':num(v*1e6)+' µm';
 const force=v=>Math.abs(v)>=.001?num(v*1e3)+' mN':Math.abs(v)>=1e-6?num(v*1e6)+' µN':Math.abs(v)>=1e-9?num(v*1e9)+' nN':!v?'0 N':Number((v*1e12).toPrecision(4))+' pN';
 const row=(k,v)=>'<div class="def"><span>'+k+'</span><b>'+v+'</b></div>';
 const field=(k,label)=>'<label>'+label+'<select id="s'+k+'"></select></label>';
 const choose=(id,values,v,label=num)=>{$('s'+id).innerHTML=values.map(x=>'<option value="'+x+'" '+(x===v?'selected':'')+'>'+label(x)+'</option>').join('')};
 root.innerHTML='<div class="stringBox"><canvas id="stringField" aria-label="半径方向に張った独立した紐の配置。ドラッグで回転、ホイールで拡大"></canvas>'+
  '<div class="stringCap"><b id="strN"></b><span id="strW"></span></div>'+
  '<div class="stringTools"><button id="strReset">視点を戻す</button><button id="strFit" aria-pressed="false">間隔を調整表示</button></div></div>'+
  '<div class="strMode"><button id="strDrift" aria-pressed="false">交互に半径を変える</button><div id="strClock" hidden><button id="strPlay">▶</button><input id="strTime" type="range" min="0" max="1000" step="1" value="0" aria-label="周回時刻"><span id="strNow"></span></div></div>'+
  '<div class="strLead" id="strStatic"><div>半径誤差の標準偏差<b id="strErr"></b></div><div>1本に対する精度比<b id="strGain"></b></div><div>共通ずれ 10 ppm<b id="strBias"></b></div></div>'+
  '<div class="strLead" id="strMotion" hidden><div>1・2本目の距離<b id="strRange"></b></div><div>初期との差<b id="strDelta"></b></div><div>進行方向のずれ<b id="strSlip"></b></div></div>'+
  '<div class="sControls strControls">'+field('World','中心天体')+field('Strands','紐の本数')+field('Count','1本の個体数')+field('Length','紐の全長')+field('Spacing','隣の紐との間隔')+field('Line','紐の線密度')+field('Radial','<span id="strRadialLabel">半径のずれ</span>')+field('Phase','進行方向のずれ')+'</div>'+
  '<button id="strDesign" style="width:100%;margin-top:10px">この配列を紐の設計室で編集　›</button><small id="strDesignHint"></small><div id="strRead"></div>';
 choose('World',['earth','sun'],world,x=>x==='earth'?'地球 550 km':'太陽 1 au');
 choose('Strands',[1,2,4,8,16,32,64],16,x=>x+' 本');
 choose('Count',[2,3,5,11,21,51,101],11,x=>x+' 体');
 choose('Line',[0,.1,1,10,100],1,x=>x+' mg/m');
 function preset(){
  const earth=$('sWorld').value==='earth',u=earth?10:1e6;
  const lengths=[10,100,1000,1e4,1e5,...earth?[]:[1e6,1e7,1e8,1e9]];
  choose('Length',lengths,earth?1e4:1e6,metres);
  choose('Spacing',lengths,earth?1e3:1e5,metres);
  for(const id of ['Radial','Phase'])choose(id,[-10*u,-u,0,u,10*u],u,x=>(x>0?'+':'')+metres(x));
 }
 const cv=$('stringField'),ctx=cv.getContext('2d');
 let yaw=-.23,pitch=.56,zoom=1,fit=false,s,ref=null,fraction=0,anim=0;
 function render(){
  const w=cv.clientWidth,h=cv.clientHeight,d=Math.min(3,window.devicePixelRatio||1);
  if(!s||!w||!h)return;
  if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
  ctx.setTransform(d,0,0,d,0,0);
  ctx.clearRect(0,0,w,h);
  for(let i=1;i<170;i++){
   ctx.fillStyle='rgba(157,212,255,'+(.14+i%7*.07)+')';
   ctx.fillRect((i*671.823)%w,(i*i*473.7)%h,i%8?1:1.45,1);
  }
  const slip=ref?(s.omega-ref.omega)*ref.period:0;
  const W=ref?(s.span/s.reference+Math.abs(slip))*Math.max(s.radius,ref.radius):s.span*s.radius/s.reference,H=s.length+(ref?Math.abs(s.radial):0);
  const Lx=fit&&W?1.25*H:W;
  const ca=Math.cos(yaw),sa=Math.sin(yaw),cb=Math.cos(pitch),sb=Math.sin(pitch);
  const scale=zoom*Math.min((w-38)/(Lx*Math.abs(ca)+H*Math.abs(sa)||H),(h-79)/((H*Math.abs(ca)+Lx*Math.abs(sa))*Math.abs(cb)||H));
  function screen(x,y,z){
   return [w/2+scale*(x*ca-z*sa),h/2+scale*(y*sb-(x*sa+z*ca)*cb)];
  }
  const pt=(p,offset)=>{
   const sign=p.index%2?1:-1;
   const a=p.arc/s.reference+sign*.5*fraction*slip;
   if(ref){
    const r=(p.index%2?s.radius:ref.radius)+offset;
    return screen(r*Math.sin(a),0,offset+sign*.5*s.radial-2*r*Math.sin(a/2)**2);
   }
   return screen(fit&&W?p.arc*Lx/s.span:(s.radius+offset)*Math.sin(a),0,fit?offset:offset*Math.cos(a)-2*s.radius*Math.sin(a/2)**2);
  };
  function line(a,b,col,size){
   ctx.strokeStyle=col;ctx.lineWidth=size;ctx.beginPath();ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke();
  }
  const mid=Math.floor((s.strands-1)/2),edge=H*.5;
  const A=s.positions[ref?0:mid],B=s.positions[(ref?0:mid)+1];
  ctx.setLineDash([4,5]);
  if(!ref&&s.strands>1){
   for(const x of [-edge,0,edge]){
    for(let i=1;i<s.strands;i++)line(pt(s.positions[i-1],x),pt(s.positions[i],x),'#6696c658',.8);
   }
  }
  ctx.setLineDash([]);
  const rad=Math.max(.8,Math.min(3.5,H*scale/(s.count-1)*.26,(Lx||H)*scale/s.strands*.26));
  for(const p of s.positions){
   const focus=ref?p.index%2:p===A||p===B;
   line(pt(p,-edge),pt(p,edge),focus?'#ffd294':'#66dccba6',focus?1.4:.85);
   ctx.fillStyle=focus?'#ffdb9a':'#6debdc';
   ctx.beginPath();
   for(let i=0;i<s.count;i++){
    const [x,y]=pt(p,H*(i/(s.count-1)-.5)),r=rad+(i===0||i===s.count-1 ? .7 : 0);
    ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,Math.PI*2);
   }
   ctx.fill();
  }
  if(B){
   ctx.setLineDash([3,2]);
   for(const x of ref?[0]:[-edge,edge])line(pt(A,x),pt(B,x),'#ffd481',2);
   ctx.setLineDash([]);
  }
  ctx.fillStyle='#a9cde1';ctx.font='11px "Segoe UI", sans-serif';
  ctx.fillText(fit?'模式配置':'同一縮尺',11,h-14);
 }
 function stop(){
  cancelAnimationFrame(anim);anim=0;$('strPlay').textContent='▶';
 }
 function seek(t){
  fraction=t;
  const slip=(s.omega-ref.omega)*ref.period*t;
  const chord=a=>Math.hypot(s.radial,2*Math.sqrt(s.radius*ref.radius)*Math.sin((s.spacing/s.reference+a)/2));
  const current=chord(slip);
  $('strTime').value=Math.round(t*1000);
  $('strNow').textContent=(t*100).toFixed(1)+'%';
  $('strRange').textContent=metres(current);
  $('strDelta').textContent=metres(current-chord(0));
  $('strSlip').textContent=metres(slip*s.reference);
  render();
 }
 $('strTime').oninput=()=>{stop();seek(+$('strTime').value/1000)};
 $('strPlay').onclick=()=>{
  if(anim){stop();return}
  const start=performance.now()-(fraction>=1?0:fraction)*15000;
  $('strPlay').textContent='Ⅱ';
  function step(now){
   seek(Math.max(0,Math.min(1,(now-start)/15000)));
   if(fraction>=1)stop();else anim=requestAnimationFrame(step);
  }
  anim=requestAnimationFrame(step);
 };
 $('strDrift').onclick=()=>{
  $('strDrift').setAttribute('aria-pressed',String(!ref));
  zoom=1;fraction=0;change();
 };
 function change(){
  stop();
  const get=k=>+$('s'+k).value;
  s=Bundle.sample({world:$('sWorld').value,length:get('Length'),spacing:get('Spacing'),strands:get('Strands'),count:get('Count'),lineMg:get('Line'),radial:get('Radial'),phase:get('Phase')});
  const scale=Math.max(s.span,s.length)/6;
  const dense=Math.min(s.strands>1?s.spacing:Infinity,s.length/(s.count-1))<scale*1.1e-5;
  const large=s.totalCount>LoomModel.nodeLimit;
  $('strDesign').disabled=large||dense||scale>1e6;
  $('strDesignHint').textContent=large?'自由編集は合計256体まで。本数か個体数を減らしてください。':
   dense||scale>1e6?'配列の幅・全長を6,000 km以下にして、個体間隔を広げてください。':
   '基準の配置を読み込み、静止から開始します。紐の質量と周回速度差は引き継ぎません。';
  $('strDrift').disabled=$('sSpacing').disabled=s.strands===1;
  if(s.strands===1)$('strDrift').setAttribute('aria-pressed','false');
  ref=$('strDrift').getAttribute('aria-pressed')==='true'?Bundle.sample({...s,radial:0}):null;
  $('strRadialLabel').textContent=ref?'偶数番の半径差':'半径のずれ';
  $('strMotion').hidden=$('strClock').hidden=!ref;
  $('strStatic').hidden=$('strFit').hidden=!!ref;
  if(ref)fit=false;
  $('strFit').setAttribute('aria-pressed',fit);
  $('strN').textContent=s.strands+' 本 × '+s.count+' 体　計 '+num(s.totalCount)+' 体';
  $('strW').textContent='群れの幅 '+metres(s.span)+'　総質量 '+num(s.mass)+' kg';
  if(ref){
   $('strW').textContent='基準周期 '+(ref.period<86400?num(ref.period/60)+' 分':num(ref.period/86400)+' 日');
   $('strRead').innerHTML='<p>緑の奇数番は基準円、橙の偶数番は半径を '+metres(s.radial)+' 変えた円を独立に周回。1・2本目の中心間を点線で示します。再生で基準の1周を追えます。</p>'+
    row('初期の間隔（基準円の弧長）',metres(s.spacing))+row('個体間の距離',metres(s.length/(s.count-1)))+
    row('奇数番の最大張力',force(ref.peak))+row('偶数番の最大張力',force(s.peak))+row('総質量',num(s.mass)+' kg')+
    '<p>半径が大きいほど公転は遅く、間隔が変わります。進行方向のずれは初期配置に対する角度の変化を基準円上で換算。全体の進み・遅れはこの相対表示では区別できません。各紐は直線を保つ定常解。交差しても衝突や絡み合いは計算しません。</p>';
   seek(fraction);return;
  }
  $('strErr').textContent=metres(s.sigmaR);
  $('strGain').textContent='× '+s.gain.toFixed(2);
  $('strBias').textContent=metres(s.systematicR);
  const g=s.geometry;
  $('strRead').innerHTML='<p>各紐は独立して同じ円軌道を周回。個体は各 10 g。橙は測定対象、点線は距離の目安です。'+
   (s.span&&(s.span>s.length*6||s.length>s.span*6)?' 幅と長さの差が大きいときは「間隔を調整表示」で広げて確認できます。':'')+'</p>'+
   '<div class="senseCols"><div><h2>張力から半径を測る</h2>'+
   row('個体間の距離',metres(s.length/(s.count-1)))+row('最大張力 / 本',force(s.peak))+row('基準からの変化',force(s.signal))+
   row('理想値から推定したずれ',metres(s.estimate))+row('1 本の標準偏差',metres(s.sigmaSingle))+row('信号 / 雑音',num(s.snr))+
   '</div><div><h2>隣り合う紐で測る</h2>'+(g?row('外端間',metres(g.outer))+row('内端間',metres(g.inner))+row('外端と内端の差',metres(g.diff))+
   row('角度未知の標準偏差',g.resolved?metres(g.sigmaR):'分解能不足')+row('角度既知の標準偏差',metres(g.knownAngleSigma)):'<p>2 本以上にすると端点間の距離を比較できます。</p>')+
   row('全員の進行方向のずれ','判別不能')+'</div></div>'+
   '<p>全員が進行方向に '+metres(s.phase)+' ずれても、張力と仲間同士の距離は同じです。外部の方角を使う比較は「紐 1 本」へ。</p>'+
   '<details><summary>精度の仮定と限界</summary><p>まっすぐ張った紐を半径方向に配置した定常解。幅と間隔は基準円上の弧長。各紐の張力計の独立雑音 1 pN、共通雑音 0.01 pN を仮定し、平均値の誤差を半径に換算。共通の感度ずれ +10 ppm の影響は別枠の絶対値です。平均には測定値の共有が必要です。</p>'+
   '<p>端点測距は隣の 1 組のみ、独立雑音 1 µm。両方が同じ半径・既知の長さで鉛直にそろうと仮定。角度既知は紐間の中心角が正確に分かる場合です。たるみ・伸縮・制御・通信・軌道の安定性は未検証です。</p></details>';
  render();
 }
 $('strDesign').onclick=()=>{
  const draft=LoomModel.shape('blank',s.world);
  draft.name='custom';draft.scale=Math.max(s.span,s.length)/6;
  for(const p of s.positions){
   const theta=p.arc/s.reference;
   for(let i=0;i<s.count;i++){
    const z=s.length*(i/(s.count-1)-.5);
    const k=draft.points.push([(s.radius+z)*Math.sin(theta)/draft.scale,0,(z*Math.cos(theta)-2*s.radius*Math.sin(theta/2)**2)/draft.scale])-1;
    if(i)draft.edges.push([k-1,k]);
   }
  }
  design(draft);
 };
 preset();change();
 for(const select of root.querySelectorAll('select'))select.onchange=()=>{if(select.id==='sWorld')preset();change()};
 $('strFit').onclick=()=>{fit=!fit;$('strFit').setAttribute('aria-pressed',fit);zoom=1;render()};
 $('strReset').onclick=()=>{yaw=-.23;pitch=.56;zoom=1;render()};
 const pointers=new Map();
 const dist=()=>{const [a,b]=pointers.values();return Math.hypot(a.x-b.x,a.y-b.y)};
 const magnify=f=>{zoom=Math.max(.25,Math.min(20,zoom*f))};
 cv.onpointerdown=e=>{cv.setPointerCapture(e.pointerId);pointers.set(e.pointerId,e)};
 cv.onpointermove=e=>{
  const old=pointers.get(e.pointerId);
  if(!old)return;
  const length=pointers.size===2?dist():0;pointers.set(e.pointerId,e);
  if(length)magnify(dist()/length);
  else{yaw+=(e.clientX-old.clientX)*.009;pitch=Math.max(-1.48,Math.min(1.48,pitch+(e.clientY-old.clientY)*.01))}
  render();
 };
 cv.onlostpointercapture=cv.onpointerup=cv.onpointercancel=e=>pointers.delete(e.pointerId);
 cv.onwheel=e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.001));render()};
 const ob=new ResizeObserver(render);ob.observe(cv);
 return ()=>{stop();ob.disconnect()};
}
