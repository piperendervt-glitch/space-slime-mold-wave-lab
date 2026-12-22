// A read-only snapshot inspector. Scrubbing is local until the user chooses a 3D or playback action.
flight.motion=(()=>{
 const sky='#80ceff',gold='#ffcd75',cyan='#69f3ff',pink='#c2a4ff',red='#ff886b',green='#75f2cf',grey='#90a9c2';
 const names=['進む向き','力の内訳','予測実験','計算方法','波の流れ'], dims=['X 進行','Y 面外','Z 外向き'], planes=[[0,2],[0,1],[1,2]];
 const num=(n,p=2)=>Math.abs(n)>=1e5||(Math.abs(n)>0&&Math.abs(n)<10**-p)?n.toExponential(2):Number(n.toFixed(p)).toFixed(p);
 const sign=(n,p=3)=>(n>0?'+':'')+num(n,p);
 const sec=t=>Number(t.toFixed(3))+' 秒';
 const mm=x=>Math.abs(x)>=1e6?num(x/1e6,2)+' km':Math.abs(x)>=1e4?num(x/1000,2)+' m':num(x,2)+' mm';
 const speed=v=>Math.abs(v)>=1e3?num(v/1000,3)+' m/s':num(v,3)+' mm/s';
 const mag=v=>Math.hypot(...v);
 const plus=(u,v)=>u.map((x,i)=>x+v[i]);
 const dot=(u,v)=>u.reduce((s,x,i)=>s+x*v[i],0);
 const state=r=>r===null?'目標と一致':Math.abs(r)<1e-8?'距離は一定の瞬間':r<0?'接近中':'離れています';
 const color=r=>r===null||Math.abs(r)<1e-8?sky:r<0?green:gold;
 const tag=(col,text)=>'<span class="moTag" style="--ink:'+col+'">'+text+'</span>';
 const stat=(label,value,col='#eef8ff')=>'<div><small>'+label+'</small><b style="color:'+col+'">'+value+'</b></div>';
 const box=(a,b)=>'<div class="moStats">'+a+b+'</div>';
 const pill=(id,label,on)=>'<button id="'+id+'" aria-pressed="'+!!on+'" class="'+(on?'sel':'')+'">'+label+'</button>';
 const line=(a,b,col,w=1,dash='')=>'<line x1="'+a[0]+'" y1="'+a[1]+'" x2="'+b[0]+'" y2="'+b[1]+'" stroke="'+col+'" stroke-width="'+w+'" stroke-dasharray="'+dash+'"/>';
 const circle=(p,r,col,fill='none',w=1,style='')=>'<circle cx="'+p[0]+'" cy="'+p[1]+'" r="'+r+'" fill="'+fill+'" stroke="'+col+'" stroke-width="'+w+'" '+style+'/>';
 const label=(x,y,txt,col=grey,align='start')=>'<text x="'+x+'" y="'+y+'" fill="'+col+'" text-anchor="'+align+'">'+txt+'</text>';
 const arrow=(a,b,col,width=2.6)=>{
  const d=[b[0]-a[0],b[1]-a[1]],l=mag(d);
  if(l<.5)return '';
  const angle=Math.atan2(d[1],d[0])*180/Math.PI,tip=Math.min(10,l*.48);
  return '<g transform="translate('+a.join(' ')+') rotate('+angle+')">'+line([0,0],[l-.6*tip,0],col,width)+
   '<path transform="translate('+l+' 0) scale('+tip+')" d="M0 0L-1 -.46L-.8 0L-1 .46Z" fill="'+col+'"/></g>'
 };
 const graphic=(markup,alt)=>'<svg viewBox="0 0 348 198" role="img" aria-label="'+alt+'">'+markup+'</svg>';
 let page=0,cursor=0,initial=0,plane=0,range=120,variant='noBeam',forecast=null,response=null;
 const row=()=>rows[cursor];
 function hud(v){
  const rate=v.dist>0?dot(v.d,v.v)*1e6/v.dist:null;
  const el=$('moTrend'),text=rate===null?'目標と一致':Math.abs(rate)<1e-8?'距離変化 0':rate<0?'↘ 接近中':'↗ 離れる';
  if(el.textContent!==text){el.textContent=text;el.style.color=color(rate)}
  $('motionOpen').title='移動の理由を調べる　'+(rate===null?'目標と一致':'距離の変化 '+sign(rate)+' mm/s')
 }
 function open(onPage=0){
  page=onPage;cursor=initial=at(time);forecast=null;response=null;
  const m=MotionCore.sample(env,row());
  const weights=[0,1,2].map(i=>[m.relative,m.offset,m.force].reduce((s,q)=>s+Math.abs(q[i])/(mag(q)||1),0));
  plane=[1,2,0].indexOf(weights.indexOf(Math.min(...weights)));
  variant=c.beam?'noBeam':c.solar?'noSun':'dark';
  FlowView.stop();FlowView.reset(row());
  start('移動ベクトルを読む');
  tabs.innerHTML=[4,0,1,2,3].map(i=>pill('moPage'+i,names[i],page===i)).join('');
  names.forEach((v,i)=>click('moPage'+i,()=>show(i)));
  body.innerHTML='<section id="moShell"><div id="moCard"></div><div id="moExtra"></div></section>';
  foot.innerHTML='<div class="moClock">'+btn('moBack','−')+'<input id="moSeek" type="range" step="1" min="0" max="'+(rows.length-1)+'" value="'+cursor+'" aria-label="調べる時刻">'+btn('moAhead','＋')+'<output id="moTime"></output></div>'+
    '<div class="moNav">'+btn('moReset','元の時刻')+btn('moEvent','次の変化')+btn('moPlay','ここから再生','primary')+'</div>';
  for(let [id,d] of [['moBack',-1],['moAhead',1]]){
   $(id).ariaLabel=d<0?'1ステップ前':'1ステップ先';click(id,()=>move(cursor+d))
  }
  $('moSeek').oninput=e=>move(+e.target.value);
  click('moReset',()=>move(initial));
  click('moPlay',()=>{const v=row();seek(v.t,true);closePanel()});
  show(page);
 }
 function move(i,stream=false){
  if(!stream)FlowView.stop();
  cursor=clamp(i,0,rows.length-1);forecast=null;response=null;render();
 }
 function show(i){
  FlowView.stop();
  page=i;
  names.forEach((_,j)=>{let b=$('moPage'+j);b.classList.toggle('sel',page===j);b.setAttribute('aria-pressed',String(page===j))});
  render();body.scrollTop=0
 }
 function to3D(kind){
  let t=row().t;
  seek(t,false);flight.vectors({kind,frame:kind==='actual'?'inertial':'orbit',axes:true});closePanel();
  toast((kind==='actual'?'公転速度 · 慣性系':kind==='velocity'?'目標との速度差 · 軌道系':'太陽光と人工波の力 · 軌道系')+'　｜　再生で続行')
 }
 function top(m){
  const sun=row().shade?'食の中':row().sun>0?'日照あり':'日射なし';
  return '<div class="moMeta"><span>'+env.planet.name+'周回　/　'+sec(row().t)+'</span><span>'+sun+'　·　'+(row().beam>0?'人工波あり':'人工波なし')+'</span></div>'
 }
 function render(){
  const v=row(),m=MotionCore.sample(env,v);
  $('moTime').textContent=sec(v.t);$('moSeek').value=cursor;$('moSeek').setAttribute('aria-valuetext',sec(v.t));
  $('moBack').disabled=!cursor;$('moAhead').disabled=cursor===rows.length-1;
  $('moReset').disabled=cursor===initial;
  const ev=events.find(x=>x[0]>v.t+1e-7&&x[0]<=last.t);
  let eventAt=ev?.[0],what=ev?(ev[1]?'再進入':'離脱'):'';
  if(c.kick&&c.kickTime>v.t&&c.kickTime<=last.t&&(!ev||c.kickTime<eventAt)){eventAt=c.kickTime;what='外乱'}
  if(!what&&v.t<c.duration&&c.duration<=last.t){eventAt=c.duration;what='判定'}
  $('moEvent').disabled=!what;$('moEvent').textContent=what?what+'へ':'次の変化なし';
  click('moEvent',()=>{if(what)move(at(eventAt))});
  $('moPlay').disabled=v.alt<=0||cursor===rows.length-1&&held();
  if(page!==4)$('moExtra').innerHTML='';
  if(page<2)diagram(m);
  if(page===2)compare(m);
  if(page===3)explain(m);
  if(page===4)FlowView.compose({r:v,m,cursor,jump:i=>move(i,true),compare:k=>{variant=k;response=null;show(2)},top,tag,box,stat,num,btn,pill});
 }
 function details(title,content){
  return '<details><summary>'+title+'</summary>'+content+'</details>'
 }
 function components(arr,unit){
  return '<table class="moTable"><thead><tr><th>'+unit+'</th><th>X 進行</th><th>Y 面外</th><th>Z 外向き</th></tr></thead><tbody>'+arr.map(([n,a])=>'<tr><td>'+n+'</td>'+a.map(x=>'<td>'+sign(x)+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
 }
 function diagram(m){
  const force=page===1,[i,j]=planes[plane],O=[174,99],g=green;
  const proj=(a,k)=>[a[i]*k,-a[j]*k];
  let svg='';
  for(const r of [26,52,78])svg+=circle(O,r,'#294157');
  svg+=line([16,99],[330,99],'#3d556a',1,'4 4')+line([174,10],[174,188],'#3d556a',1,'4 4')+
   label(336,91,'+'+dims[i],grey,'end')+label(181,16,'+'+dims[j]);
  let caption,heading,note,stats,tables,lead;
  if(!force){
   const r=Math.max(.000001,m.distance),length=76/Math.max(1.4*r,Math.min(c.tol,r*3.2)),rad=c.tol*length;
   const q=plus(O,proj(m.offset,length)),tip=plus(q,proj(m.relative,36/(m.relativeSpeed||1)));
   const t=m.rate;
   if(rad>=1&&rad<94)svg+=circle(O,rad,'#739cb9','#70a4ff0a',1.2,'stroke-dasharray="3 4"');
   svg+=line(O,q,green,1.6,'3 3')+circle(O,7,green,'#082428',1.4)+circle(O,2,green,green)+
    arrow(q,tip,cyan,2.9)+circle(q,6,'#071825',sky,2)+circle(q,9,sky,'none',1);
   caption=tag(g,'目標点')+tag(sky,'機体')+tag(cyan,'速度差 →');
   heading=t===null?'目標と同じ位置です':Math.abs(t)<1e-8?'今の距離変化はゼロです':t<0?'目標に近づいています':'目標から離れています';
   lead=t===null?'この瞬間は距離がゼロです。速度差が残っていれば、この先で位置がずれます。':
    '目標まで '+mm(m.distance)+'。'+(Math.abs(t)<1e-8?'今の速度差は距離を変えません。':'今は '+speed(Math.abs(t))+(t<0?' で縮んでいます。':' で広がっています。'));
   stats=box(stat('公転速度',num(m.speed/1000,5)+' km/s',sky),stat('目標との速度差',speed(m.relativeSpeed),cyan));
   note='水色の矢印は機体の速度から目標の速度を引いた向きです。初速と力から計算しています。'+
    (mag(proj(m.relative,1))<.1*m.relativeSpeed?'この面には速度差がほとんど映りません。別の面を選んでください。':'');
   tables=details('位置と速度を3方向に分ける',components([['位置差',m.offset]],'mm')+components([['速度差',m.relative]],'mm/s')+
    '<p>3次元の距離変化 ＝ 位置差と速度差の内積 ÷ 距離。'+(t===null?'一致時は向きが定まらないため計算しません。':'現在 '+sign(t)+' mm/s。')+' 回転する目標に対して、慣性速度同士の差を今の軸に投影します。</p>');
  }else{
   const s=80/Math.max(mag(m.solar),mag(m.beam),mag(m.force),mag(m.drag),1e-14);
   const sun=plus(O,proj(m.solar,s)),beam=plus(O,proj(m.beam,s)),sum=plus(O,proj(m.force,s)),light=plus(sun,proj(m.beam,s));
   svg+=line(sun,light,cyan,1.2,'3 3')+line(beam,light,gold,1.2,'3 3')+
    arrow(O,sun,gold,2.4)+arrow(O,beam,cyan,2.4)+arrow(light,sum,pink,2.2)+arrow(O,sum,red,2.6)+circle(O,3,'#eef6ff','#eef6ff');
   caption=tag(gold,'太陽光')+tag(cyan,'人工波')+(c.drag?tag(pink,'抵抗'):'')+tag(red,'合力');
   const k=m.angle,illum=mag(plus(m.solar,m.beam));
   heading=k===null?mag(m.force)<1e-14?'光・電波・抵抗の合力はゼロ':mag(m.beam)?'人工波が機体を押しています':mag(m.solar)?'太陽光が機体を押しています':'気体抵抗が働いています':
    k>90?'二つの力は一部を打ち消します':k<90?'二つの力は強め合います':'二つの力は直角です';
   lead=(k===null?'':('なす角 '+num(k,1)+'°。'))+'太陽光 '+num(mag(m.solar),3)+' nN と人工波 '+num(mag(m.beam),3)+' nN の合力は '+num(illum,3)+' nN。';
   stats=box(stat('合力（中心重力を除く）',num(mag(m.force),3)+' nN',red),stat('合力 ÷ '+num(c.mass,2)+' g',num(mag(m.force)/c.mass,3)+' µm/s²',pink));
   note='波が格子を通るとき、波の運動量の変化と逆向きに機体が力を受けます。赤い矢印は速度を変える力です。'+(c.drag?'気体抵抗を含みます。':'');
   tables=details('重力も含めて加速度を確かめる',components([['太陽光',m.solar],['人工波',m.beam],['気体抵抗',m.drag],['合力',m.force]],'nN')+
    components([['合力 ÷ 質量',m.force.map(x=>x/c.mass)],['重力差',m.gravity],['加速度差',m.accel]],'µm/s²')+'<p>目標の重力加速度を差し引いて表示。機体が受ける中心重力の大きさは '+num(mag(m.gravityActual)*1e-6,5)+' m/s² です。</p>');
  }
  const controls='<div class="moSelect">'+planes.map(([a,b],ix)=>pill('moPlane'+ix,'XYZ'[a]+'–'+'XYZ'[b],plane===ix)).join('')+'</div>';
  $('moCard').innerHTML=top(m)+'<div class="moSplit"><div class="moVisual"><div class="moSketch">'+graphic(svg,'軌道座標での'+names[page]+'の投影図')+controls+'</div><div class="moLegend">'+caption+'</div></div>'+
    '<div class="moRead"><h3>'+heading+'</h3><p class="moLead">'+lead+'</p>'+stats+'<p>'+note+'</p>'+
    '<div class="moActions">'+(force?btn('moForce3','力を3Dで見る')+btn('moToTest','照射を切って比較 ›','sel'):btn('moOrbit3','公転速度を3Dで')+btn('moRel3','速度差を3Dで','sel'))+'</div></div></div>';
  $('moExtra').innerHTML='<p class="moHint">軌道系の平面図。'+(force?'矢印は同じ倍率で、重なる場合があります。':'矢印は方向用に拡大。位置と速度は別の縮尺です。')+'数値は3次元です。</p>'+tables;
  planes.forEach((_,ix)=>click('moPlane'+ix,()=>{plane=ix;render();$('moPlane'+ix).focus({preventScroll:true})}));
  if(force){click('moForce3',()=>to3D('light'));click('moToTest',()=>show(2))}
  else{click('moOrbit3',()=>to3D('actual'));click('moRel3',()=>to3D('velocity'))}
 }
 function plot(a,b,t0){
  const left=16,right=332,base=167,max=Math.max(.000001,...[a,b].map(s=>s.rows.reduce((p,q)=>Math.max(p,q.dist),0)));
  const limit=c.tol<=max*1.3?Math.max(c.tol,max)*1.1:max*1.09;
  const X=t=>left+(right-left)*(t-t0)/range,Y=d=>base-135*d/limit;
  function series(s,col,dashed){
   let n=s.rows.length-1,stride=Math.max(1,Math.ceil(n/540));
   let pts=[];
   for(let i=0;i<n;i+=stride){const p=s.rows[i];pts.push(X(p.t)+','+Y(p.dist))}
   pts.push(X(s.end.t)+','+Y(s.end.dist));
   return '<polyline points="'+pts.join(' ')+'" stroke="'+col+'" stroke-width="2.5" fill="none" stroke-dasharray="'+(dashed?'6 4':'')+'"/>'+
    circle([X(s.end.t),Y(s.end.dist)],dashed?4:3,col,dashed?'#081521':col,1.8);
  }
  let grid='';
  for(let i=0;i<=4;i++){
   const x=left+(right-left)*i/4,y=base-i*135/4;
   grid+=line([x,32],[x,base],'#21374b')+line([left,y],[right,y],'#21374b')
  }
  const tol=c.tol<=limit?line([left,Y(c.tol)],[right,Y(c.tol)],'#f09c8c',1.3,'3 4'):'';
  return graphic(grid+label(left,19,'偏差　0 〜 '+mm(limit))+label(right,19,'許容 '+mm(c.tol)+(tol?'':' ↑'),red,'end')+
    tol+series(a,green,false)+series(b,gold,true)+label(left,186,sec(t0))+label(right,186,sec(t0+range),grey,'end'),
    '時間ごとの目標点との距離。実線は現在の条件、破線は選択した条件です。')
 }
 function compare(m){
  const t=row().t,variants={noBeam:'人工波を切る',noSun:'日射を切る',dark:'両方を切る'};
  const question='今から'+variants[variant]+'と、'+range+'秒後の偏差は？';
  const toggles='<div class="moChoices">'+Object.entries(variants).map(([k,s])=>pill('mo_'+k,s,k===variant)).join('')+'</div>'+
   '<div class="moChoices">'+[30,120,450].map(d=>pill('moH'+d,d+' 秒後',range===d)).join('')+'</div>';
  let result;
  if(row().alt<=0){
   $('moCard').innerHTML=top(m)+'<h3>天体に衝突しました</h3><p>下のスライダーで衝突より前の時刻に戻ると、別の条件を試せます。</p>';return
  }
  if(response===null){
   result='<div class="moAsk"><small>予想してみよう</small><h3>'+question+'</h3><p>元の設定を続けた場合と比べます。現在の偏差は '+mm(m.distance)+' です。</p>'+
    '<div class="moChoices">'+btn('moNear','小さくなる')+btn('moEven','ほぼ同じ')+btn('moFar','大きくなる')+'</div>'+btn('moSkip','予想せずに結果を見る ›','moLink')+'</div>'
  }else{
   try{
    forecast??=MotionForecast.run(c,h,row(),range);
    const a=forecast.current,b=forecast[variant],x=a.end,y=b.end,delta=y.dist-x.dist;
    const crash=a.impact||b.impact,answer=Math.abs(delta)<.01?0:Math.sign(delta);
    const resultTitle=crash?'衝突で比較を終了':answer===0?'偏差はほぼ同じ':mm(Math.abs(delta))+(answer<0?' 小さくなります':' 大きくなります');
    const mark=crash||response===9?'':response===answer?'正解　·　':'予想と違いました　·　';
    const event=s=>{
     const z=s.rows.find(q=>q.valid!==s.rows[0].valid);
     return s.impact?'衝突 '+sec(s.end.t):z?(z.valid?'範囲に入る ':'離脱 ')+sec(z.t):s.end.valid?'範囲内を維持':'範囲外のまま'
    };
    const key=variant==='noBeam'?'人工波 OFF':variant==='noSun'?'日射 OFF':'両方 OFF';
    const summary=(s,col,name)=>'<div>'+tag(col,name)+'<b>'+mm(s.end.dist)+'</b><small>'+event(s)+'</small></div>';
    result='<div class="moSplit"><div class="moVisual"><div class="moSketch">'+plot(a,b,t)+'</div><div class="moLegend">'+tag(green,'実線　元の条件')+tag(gold,'破線　'+key)+'</div></div>'+
     '<div class="moRead"><small class="moAnswer">'+mark+(crash?'各計算の終了時':sec(x.t)+' の偏差')+'</small><h3>'+resultTitle+'</h3><div class="moStats">'+summary(a,green,'元の条件')+summary(b,gold,key)+'</div>'+
     '<p>'+(crash?'衝突の時刻で各曲線を打ち切ります。':answer===0?'差は 0.01 mm 未満です。照射がすでに切れている場合や、光が届かない場合もあります。':'ここまでに得た速度と姿勢は残ります。照射を切る時刻を変えて、違いを確かめましょう。')+'</p>'+btn('moAgain','もう一度予想する','moLink')+'</div></div>';
   }catch(e){response=null;result='<p class="warn">予測を続けられません。予測時間を短くするか、積分の時間刻みを見直してください。</p>'}
  }
  $('moCard').innerHTML=top(m)+toggles+result;
  $('moExtra').innerHTML='<p class="moHint">今の位置・速度・姿勢から再計算します。元の飛行や合否には影響しません。差が 0.01 mm 未満なら「ほぼ同じ」です。</p>';
  for(const k in variants)click('mo_'+k,()=>{variant=k;response=null;render()});
  for(let d of [30,120,450])click('moH'+d,()=>{range=d;response=null;forecast=null;render()});
  for(const [id,k] of [['moNear',-1],['moEven',0],['moFar',1],['moSkip',9],['moAgain',null]])if($(id))click(id,()=>{response=k;render();body.scrollTop=0})
 }
 function explain(m){
  const v=row(),prev=cursor>0?rows[cursor-1]:null;
  const step=prev?v.t-prev.t:0;
  const diff=prev?v.v.map((x,k)=>(x-prev.v[k])*1000):null;
  const kick=prev&&v.hit&&!prev.hit;
  const info=(ix,title,main,description)=>'<div class="moHow"><i>'+ix+'</i><div><small>'+title+'</small><b>'+main+'</b><p>'+description+'</p></div></div>';
  const change=prev?'直前の '+sec(step)+' で速度差ベクトルが変わった量は '+speed(mag(diff))+'。'+(kick?'この区間には指定した外乱も含みます。':''):
    'この時刻より前の記録がありません。＋で次の計算点へ進めます。';
  $('moCard').innerHTML=top(m)+'<h3>なぜ移動の向きが分かる？</h3>'+
   '<p class="moLead">画面の矢印はシミュレーターの計算値です。機体が自分の位置や速度を測るセンサーは、このモデルにはありません。</p>'+
   info('1','最初の速度を決める','目標の公転速度　'+num(env.n*env.r/1000,5)+' km/s','中心天体の重力と軌道半径から円軌道の速さを求め、開始時の速度差を加えます。初期の速度差は '+speed(Math.hypot(c.vx,c.vy,c.vz))+' です。')+
   info('2','力で速度が変わる','加速度の差　'+num(mag(m.accel),3)+' µm/s²','外力を質量で割り、機体と目標に働く重力の差を加えます。区間の中点で加速度を計算し、経過時間を掛けて速度差を更新します。'+change)+
   info('3','同じ時刻の目標と比べる','速度差　'+speed(m.relativeSpeed),'公転速度は天体から見た機体の速度。速度差はその速度から目標の速度を引いたベクトルです。目標との距離は '+mm(m.distance)+' です。')+
   '<div class="moInsight"><b>機体は何に反応する？</b><p>波の当たる場所や角度が変わると、格子での回折や散乱も変わり、力とトルクが生じます。'+(c.beam?'この試験では外部送信機が目標点を追います。':'人工波は停止中です。工房の凹凸はこのモデルの太陽光圧には影響しません。')+'目標との距離を機体へ制御信号として渡していません。</p></div>';
  $('moExtra').innerHTML=details('速度の引き算を数値で見る',components([['機体',m.actual],['目標',m.reference]],'m/s')+components([['速度差',m.relative]],'mm/s')+'<p>どちらも同じ時刻の軌道系に投影しています。表示を丸める前の値で速度差を計算します。</p>')
 }
 click('motionOpen',()=>open());
 click('flowOpen',()=>open(4));
 return {open,hud,phase:FlowView.expose}
})();
