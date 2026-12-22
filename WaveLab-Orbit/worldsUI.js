/* All rows use the same current mechanical/optical conditions and independent
   ideal circles. Never include the post-test forecast in the judgment. */
function worldsPanel(){
 start('天体ごとの飛行比較');
 const base=snap(),worlds=['earth','moon','mars','bennu','jupiter','europa','sun'];
 let key=base.c.planet,beam=base.c.beam,revision=0;
 const AUkm=149597870.7,solarAU=key==='sun'?(base.c.alt+P.planets.sun.R/1000)/AUkm:1;
 const distances=[.5,1,2];
 if(!distances.some(x=>Math.abs(x-solarAU)<1e-7))distances.push(solarAU);
 let answers={};
 const gap=n=>n>99999||n>0&&n<.001?n.toExponential(2):n>0&&n<.1?n.toPrecision(3):fmt(n,n>=1000?0:n>=100?1:n>=1?2:3);
 const duration=n=>n>86400?fmt(n/86400,2)+' 日':n>=3600?fmt(n/3600,2)+' h':fmt(n/60,1)+' 分';
 const errorDist=n=>(n<1e-6?'≈0':gap(n))+' mm';
 tabs.innerHTML='<div id="wuOptions"><div class="wuSwitch">'+btn('wuNatural','太陽光のみ')+btn('wuBeam','太陽光 ＋ 人工ビーム')+'</div>'+
  '<label>機体<select id="wuShape"><option value="current">現在の形状</option><option value="before">学習前</option><option value="after">40 世代後</option></select></label>'+
  '<label>太陽周回<select id="wuAU">'+distances.sort((a,b)=>a-b).map(x=>'<option value="'+x+'" '+(Math.abs(x-solarAU)<1e-7?'selected':'')+'>'+Number(x.toPrecision(6))+' au</option>').join('')+'</select></label></div>';
 body.innerHTML='<p id="wuNote"></p><div id="wuList"><div class="wuRow wuLabels"><span>周回先</span><span>日射<br>W/m²</span><span>光の力<br>nN</span><span>食<br>%</span><span>最大偏差<br>mm</span><span>判定</span></div>'+
  worlds.map(k=>'<button type="button" class="wuRow" id="wu_'+k+'" data-world="'+k+'"></button>').join('')+'</div>'+
  '<p>日射は影の外で光に垂直な面の値。「光の力」は投影面積と食を考慮した太陽光による力の大きさの時間平均です。食は計算時間に占める影の割合です。</p>'+
  '<p>各天体の基準高度・太陽距離を使用。太陽光 ON、気体抵抗 OFF。姿勢・外乱・質量・材料などの条件は共通です。人工ビームは目標に追従する外部照射を仮定します。</p>';
 foot.innerHTML='<div id="wuFooter"><div id="wuSelection"></div><div id="wuLearn"></div><div id="wuActions">'+btn('wuDetail','詳細設定')+btn('wuApply','この天体で飛行','primary')+'</div></div>';
 const list=$('wuList');
 body.scrollTop=0;
 function cfg(k){
  let d=P.world(k,base.c);d.solar=true;d.beam=beam;
  if(k==='sun'){d.au=Number($('wuAU').value);d.alt=d.au*AUkm-P.planets.sun.R/1000}
  let selection=$('wuShape').value;
  if(selection==='current')return {...base,c:d,res:null};
  let after=selection==='after';
  return {c:d,h:after?BENCH.best:BENCH.h,title:after?'学習済み 40 世代':'初期 2 層',locks:Array(512).fill(false),history:after?BENCH.history:[]}
 }
 function evaluate(k){
  const flight=cfg(k),d=flight.c,res=P.simulate(d,flight.h),r=res.rows;
  let shadow=0,force=0;
  for(let i=1;i<r.length;i++){
   const a=r[i-1],b=r[i],w=.5*(b.t-a.t);
   shadow+=w*(Number(a.shade)+Number(b.shade));force+=w*(P.len(a.Fsolar)+P.len(b.Fsolar))
  }
  const end=res.stats.t;
  return {s:res.stats,flux:d.irr/(d.au*d.au),solarN:1e9*(end?force/end:P.len(r[0].Fsolar)),shadowPct:100*(end?shadow/end:Number(r[0].shade))}
 }
 function selected(){
  let pl=P.planets[key],d=cfg(key).c,R=pl.R+d.alt*1000,g=d.gravity?d.gravScale*pl.mu/(R*R):0;
  let small=key==='sun'?Number(d.au.toPrecision(6))+' au':'高度 '+d.alt+' km';
  let t=answers[key];
  for(let k of worlds)$('wu_'+k).setAttribute('aria-pressed',String(k===key));
  $('wuSelection').innerHTML='<b>'+pl.name+'</b>　'+small+'　目標周期 '+duration(TAU*Math.sqrt(R**3/pl.mu))+'　重力 '+gap(g)+' m/s²<small>'+pl.info+'</small>';
  $('wuLearn').textContent=t?.message||'計算中…';
  $('wuApply').disabled=!t?.s;
  $('wuDetail').disabled=$('wuShape').value!=='current';
  $('wuDetail').title=$('wuDetail').disabled?'詳細設定は現在の形状で開けます':'天体条件をさらに調整';
  if(!t?.s)return;
  if(!t.pre){
   t.pre=P.simulate(d,BENCH.h,{fast:true}).stats;
   t.post=P.simulate(d,BENCH.best,{fast:true}).stats;
  }
  let delta=t.post.max-t.pre.max;
  let msg=t.pre.impact||t.post.impact?'衝突による途中終了あり':Math.abs(delta)<1e-6?'変化なし':delta>0?'偏差が増加':'偏差が減少';
  $('wuLearn').innerHTML='最大偏差　学習前 '+errorDist(t.pre.max)+' → 40 世代後 '+errorDist(t.post.max)+'　<span style="color:'+(delta>1e-6?coral:mint)+'">'+msg+'</span>';
 }
 function refresh(){
  const token=++revision;
  answers={};
  $('wuNatural').classList.toggle('sel',!beam);$('wuBeam').classList.toggle('sel',beam);
  $('wuNote').textContent=base.c.duration+' s・許容 '+base.c.tol+' mm・食 '+(base.c.eclipse?'ON':'OFF')+'・'+(beam?base.c.ghz+' GHz / '+base.c.watts+' W':'照射設備なし')+'　行を選択して比較';
  for(let k of worlds){
   let b=$('wu_'+k);b.innerHTML='<span>'+P.planets[k].name+'</span><span>…</span>';
   b.onclick=()=>{key=k;selected()}
  }
  selected();
  // Batch one body per frame so a long test stays cancellable on a phone.
  let order=[key,...worlds.filter(k=>k!==key)];
  function next(){
   if(token!==revision||!dialog.open||!list.isConnected)return;
   const k=order.shift(),b=$('wu_'+k);
   try{
    const row=evaluate(k);answers[k]=row;
    b.innerHTML='<span>'+P.planets[k].name+'</span><span>'+gap(row.flux)+'</span><span>'+gap(row.solarN)+'</span><span>'+fmt(row.shadowPct,1)+'</span><span>'+(row.s.max<1e-6?'≈0':gap(row.s.max))+'</span>'+result(row.s)
   }catch(e){
    answers[k]={message:e.message};b.innerHTML='<span>'+P.planets[k].name+'</span><span>計算不可</span>'
   }
   if(k===key)selected();
   if(order.length)requestAnimationFrame(next)
  }
  requestAnimationFrame(next)
 }
 click('wuNatural',()=>{beam=false;refresh()});
 click('wuBeam',()=>{beam=true;refresh()});
 $('wuAU').onchange=()=>{key='sun';refresh()};$('wuShape').onchange=refresh;
 click('wuApply',()=>{const x=cfg(key);loadSim(x,true,true);closePanel()});
 click('wuDetail',()=>{const d=cfg(key).c;settings();draft=d;section(0)});
 refresh()
}
window.flight.openWorlds=worldsPanel;click('worldOpen',worldsPanel);
