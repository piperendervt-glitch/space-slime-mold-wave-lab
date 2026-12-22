/* Instrument concepts for observing a displacement shared by the entire group.
   Each instrument is a separate experiment, never an implicit orbit sensor. */
function sensingLab(config){
 'use strict';
 let {modal,back,show,unit,view='chain',world='earth'}=config;
 const $=id=>document.getElementById(id);
 const names={bundle:'紐の群れ',chain:'紐 1 本',frame:'大きな枠',pin:'回転軸',relay:'波の分岐',trace:'環境の跡'};
 const state={world,length:1e4,count:11,radial:1,phase:1,lineMg:0,angle:45,star:true,index:0,budget:'perLayer',mask:'trained'};
 const k=v=>Number(v.toPrecision(5)).toLocaleString('ja',{maximumFractionDigits:6});
 const sci=v=>v===0?'0':v.toExponential(3).replace('e+','e');
 const m=v=>Math.abs(v)>=1000?k(v/1000)+' km':Math.abs(v)>0&&Math.abs(v)<.001?sci(v)+' m':k(v)+' m';
 const newton=v=>Math.abs(v)>=1e-3?k(v*1e3)+' mN':Math.abs(v)>=1e-6?k(v*1e6)+' µN':Math.abs(v)>=1e-9?k(v*1e9)+' nN':sci(v)+' N';
 const row=(label,val)=>'<div class="def"><span>'+label+'</span><b>'+val+'</b></div>';
 function chrome(tab){
  view=tab;
  if(view==='chain'&&state.count===1)state.count=2;
  modal('LUNA 60　/　SENSING','群れはずれを測れるか',
   '<div class="pills subnav"><button id="senseBack">‹ 戻る</button>'+Object.entries(names).map(([key,v])=>'<button data-sense="'+key+'" aria-pressed="'+(key===view)+'">'+v+'</button>').join('')+'</div><div id="instrument"></div>','relay');
  $('senseBack').onclick=back;
  for(const b of document.querySelectorAll('[data-sense]'))b.onclick=()=>chrome(b.dataset.sense);
  const el=$('instrument');
  if(tab==='bundle'){config.attach(mountStrings(el,state.world,seed=>config.design(()=>chrome('bundle'),seed)));return}
  if(tab==='trace'){TraceLab.mount(el,PassiveStudy);return}
  if(tab==='relay'){optics(el);return}
  const isPin=tab==='pin',earth=state.world==='earth';
  const spans=[1,10,100,1000,10000,1e5,...(earth?[]:[1e6,1e7])];
  if(!spans.includes(state.length))state.length=1e5;
  const select=(prop,title,list)=>'<label>'+title+'<select aria-label="'+title+'" id="s_'+prop+'" data-varname="'+prop+'">'+list.map(([v,t])=>'<option value="'+v+'" '+(state[prop]===v?'selected':'')+'>'+t+'</option>').join('')+'</select></label>';
  const unit=earth?10:1e6;
  el.innerHTML='<div class="sControls">'+
   select('world','中心天体',[['earth','地球 550 km'],['sun','太陽 1 au']])+
   select('length',isPin?'棒の全長':view==='chain'?'紐の全長':'枠の幅',spans.map(x=>[x,m(x)]))+
   select('count',view==='chain'?'連結数':'独立計器数',(view==='chain'?[2,3,5,11,21,51,101]:[1,2,3,5,11,21,51,101]).map(i=>[i,i+(view==='chain'?'体':'組')]))+
   select('radial','半径のずれ',[-1,0,1].map(v=>[v,(v>0?'+':'')+m(v*unit)]))+
   select('phase','全員の進み・遅れ',[-1,0,1].map(v=>[v,(v>0?'+':'')+m(v*unit)]))+
   (isPin?select('angle','軸からの角度',[0,15,30,45,60,75,90].map(x=>[x,x+'°'])):view==='chain'?
    select('lineMg','紐の線密度',[[0,'質量なし'],[.1,'0.1 mg/m'],[1,'1 mg/m'],[10,'10 mg/m']]):'')+
   '</div><div id="senseValues"></div>';
  for(const s of el.querySelectorAll('[data-varname]'))s.onchange=()=>{
   const key=s.dataset.varname;state[key]=key==='world'?s.value:+s.value;
   if(key==='world')chrome(view);else paint();
  };
  function paint(){
   const config={...state,radial:state.radial*unit,phase:state.phase*unit};
   const t=Tether.sample({...config,count:Math.max(2,state.count)}),g=Gradient.sample(config);
   const area=$('senseValues');
   const ok=Math.abs(t.phase)<t.adjacentLimit;
   const thick=15/Math.sqrt(t.count);
   let drawing='';
   const pts=Array.from({length:t.count},(_,i)=>55+i*410/(t.count-1));
   if(view==='chain'){
    drawing=pts.map((x,i)=>'<circle cx="'+x+'" cy="67" r="'+Math.min(6,thick+1)+'" fill="'+(i===0||i===t.count-1?'#ffc674':'#8bf5e1')+'"/>').join('')+
     t.segments.map((s,i)=>'<path d="M'+pts[i]+' 81h'+410/(t.count-1)+'v'+(34*s/t.peak)+'h-'+410/(t.count-1)+'Z" fill="#ebad686b" stroke="#ffc67444"/>').join('')+
     '<path d="M55 67H465" stroke="#bbfff0" stroke-width="1"/><text x="260" y="134">区間ごとの張力　最大 '+newton(t.peak)+'</text>';
   }else if(isPin){
    drawing='<g transform="translate(260 75) rotate('+(-state.angle)+')"><path d="M-54 0H54" stroke="#91d7ff" stroke-width="4"/><circle cx="-54" r="7" fill="#ffc674"/><circle cx="54" r="7" fill="#78f4db"/><circle r="5" fill="#fff"/></g>'+
    '<text x="117" y="111">内側へ傾く重力差</text><text x="408" y="111">角度 '+tFix(state.angle)+'°</text>';
   }else{
    for(let i=0;i<state.count;i++){
     const a=i*2.399963,r=45*Math.sqrt((i+.5)/state.count);
     drawing+='<circle cx="'+(260+r*2.7*Math.cos(a))+'" cy="'+(73+r*Math.sin(a))+'" r="3.6" fill="#ffc674"/>';
    }
    drawing+='<path d="M93 22H427V124H93Z" stroke="#7affde" stroke-width="2" fill="none"/><path d="M260 13V133M58 73H462" stroke-dasharray="4 3" stroke="#94d8ff"/><text x="260" y="141">直交する2方向の測定を比較</text>';
   }
   area.innerHTML='<svg class="tether" viewBox="0 0 520 149" role="img" aria-label="構造の模式図"><g text-anchor="middle" font-size="12" fill="#b9d8ec"><text x="62" y="16">← 天体側</text><text x="452" y="16">外向き →</text><path d="M32 67H488" stroke="#95c9ec55" stroke-dasharray="4 4"/>'+drawing+'</g></svg>'+
   (view==='chain'?
    '<div class="senseCols"><div><h2>張力から半径を推定</h2>'+row('隣同士の距離',m(t.gap))+row('合計質量',k(t.mass*1e3)+' g')+
    row('最大張力の変化',newton(t.signal))+row('基準からの変化',k(t.ppm)+' ppm')+row('半径差の逆算（理想）',m(Math.abs(t.estimate)<1e-4?0:t.estimate))+row('1 ppmの誤差に相当',m(t.errorPerPPM))+
    '<p>天体に近い端は強く引かれ、外側の端と張り合います。全員が同じだけ先に進んでも張力は同じです。</p></div><div><h2>進み・遅れを測れるか</h2>'+
    '<button id="star" aria-pressed="'+state.star+'">外部の既知の波　'+(state.star?'ON':'OFF')+'</button>'+
    (state.star?row('両端の位相差',k(t.phaseDegrees)+'°')+row('両端だけの推定',m(t.wrapped))+row('隣同士の位相差',k(t.adjDegrees)+'°')+
     row('隣と両端で推定',m(t.recovered))+row('一意に読める半幅',m(t.adjacentLimit))+
     '<p class="'+(ok?'pass':'miss')+'">'+(ok?'このずれなら隣同士で周期を識別できます。':'隣同士でも周期を取り違えます。全長を短くするか、個体数を増やしてください。')+'</p>':
     '<p class="miss">外部の方向基準がないため、同じ円軌道を全員が何 m 進んだかは、この測定だけでは決まりません。</p>')+
    '</div></div><small>静止した直線状の相対配置を保つ理想円運動。伸び・揺れ・大気・日射圧は省略。外部波は予定時刻の接線方向に進む既知の60 GHz平面波。紐は正確に半径方向、受信器は完全に同期し、位相雑音なしと仮定。太陽光ではこの位相差を仮定していません。</small>':
    '<h2>'+(isPin?'重力差が回転に与える影響':'枠の端と端で重力差を比較')+'</h2>'+
    (isPin?row('回転トルク',sci(g.torque)+' N·m')+row('角加速度',sci(g.angularAccel)+' rad/s²')+row('半径差による変化',sci(g.angularSignal)+' rad/s²')+row('信号 / 仮定した雑音',k(g.angularSnr))+
     '<p>中央の摩擦ゼロの軸を持つ10 gの棒で近似。長い棒ほど慣性モーメントも大きくなるため、角加速度の変化は長さに比例しません。0°と90°ではトルクが消えます。</p>':
     row('半径方向と直交方向の差',sci(g.contrast)+' m/s²')+row('半径差による変化',sci(g.signal)+' m/s²')+row('信号 / 仮定した雑音',k(g.snr))+
     row('半径のランダム誤差',m(g.sigmaR))+row('共通の10 ppm偏りの影響',m(g.systematicR))+
     '<p>枠の2軸に自由な試験質量を置き、両端の加速度差を測ります。計器を増やすと独立な雑音は減りますが、共通の校正誤差は残ります。点は計器数の模式表示です。</p>')+
    '<small>計器ごとの雑音を10⁻¹³、共通雑音を10⁻¹⁵（'+(isPin?'rad/s²':'m/s²')+'）と仮定。実測値ではありません。全員の進み・遅れを変えても、この相対測定は変わりません。</small>');
   if($('star'))$('star').onclick=()=>{state.star=!state.star;paint()};
  }
  function tFix(x){return Number(x).toFixed(0)}
  paint();
 }
 function optics(el){
  const d=PassiveStudy,{settings:s}=d;
  el.innerHTML='<p>同じ2層の板に異なる方向から60 GHzを照射し、どちらへ強く出るかを観察します。受け取った波の一部を使い、発振器は持ちません。</p>'+
   '<div class="pills">'+s.angles.map((a,i)=>'<button data-port="'+i+'">入射 '+a.toFixed(3)+'°</button>').join('')+'</div>'+
   '<div class="pills"><button data-mask="before">学習前</button><button data-mask="trained">学習後</button>'+(unit?'<button data-mask="unit">選択個体</button>':'')+'</div>'+
   '<div id="rays"></div><div class="row equal">'+
   '<button id="viewRelay" class="ok">波を3Dで見る</button><button id="viewTrace">跡を残す実験</button></div>'+
   '<h2>1・2・4・8層の比較</h2><div class="pills"><button data-budget="perLayer">各層 3.2 mm</button><button data-budget="fixedTotal">起伏の総体積を固定</button></div><div id="layers"></div>'+
   '<small>目標方向への出射電力（2方向の小さい方）。各構成240案×12シードの中央値です。層間距離と層ごとの起伏も条件に応じて変わります。</small>';
  function paint(){
   const angle=s.angles[state.index],h=state.mask==='trained'?d.h:state.mask==='before'?d.initial:unit.h;
   const load=ClayPlate.simulate({h,angle,watts:s.watts});
   const powers=s.receivers.map(v=>load.rays.filter(r=>r.dir.reduce((a,z,k)=>a+z*v[k],0)>=Math.cos(Math.PI*s.halfAngleDeg/180)).reduce((a,r)=>a+r.power,0));
   $('rays').innerHTML=powers.map((v,i)=>'<div class="mBar"><span>出射 '+('AB'[i])+'</span><i><s style="width:'+100*v/load.hit+'%;background:'+(i?'#ffbe75':'#73f4d9')+'"></s></i><b>'+k(v*1000)+' mW</b></div>').join('')+
    '<p>板に届いた '+load.hit.toFixed(3)+' W のうち、各方向の半角4°に出た計算値です。相手が受け取る電力には距離や開口も影響します。既知の二方向を区別できても、自分の位置はこれだけでは決まりません。</p>';
   $('layers').innerHTML=d.layers.filter(r=>r.budget===state.budget).map(r=>'<div class="mBar"><span>'+r.count+' 層</span><i><s style="width:'+r.medianW*100+'%;background:#73f4d9"></s></i><b>'+r.medianW.toFixed(3)+' W</b></div>').join('');
   for(const b of el.querySelectorAll('[data-port],[data-mask],[data-budget]')){
    const p=b.dataset,key=p.port!=null?'index':p.mask?'mask':'budget',v=p.port!=null?+p.port:p.mask||p.budget;
    b.setAttribute('aria-pressed',state[key]===v);b.onclick=()=>{state[key]=v;paint()};
   }
   $('viewRelay').onclick=()=>show({id:'relay',h,kind:0},{angle,watts:2,initialH:state.mask==='trained'?d.initial:null},()=>chrome('relay'));
   $('viewTrace').onclick=()=>chrome('trace');
  }
  paint();
 }
 chrome(view);
}
