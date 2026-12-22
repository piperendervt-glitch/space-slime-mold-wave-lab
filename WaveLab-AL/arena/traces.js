/* Asynchronous thermoreflective trace. An intentionally hypothetical
   material model, separate from the passive optical solver and orbit runs. */
const TraceLab=(()=>{
'use strict';
const assumptions=Object.freeze({
 capacity:.5, conductance:.005, capture:.125, absorb:.60,
 cold:.25, slope:.020, collect:.10, pulseS:.05, thresholdW:2e-6
});
const modes=Object.freeze(['thermal','absent','erase','fixed']);
const defaults=Object.freeze({writeS:60,waitS:60,probeMW:2,mode:'thermal'});
const {capacity:C,conductance:G,capture,absorb,cold,slope,collect,pulseS,thresholdW}=assumptions;

// Exact end and interval-average temperature rise for C dT/dt = P − K T.
// The average is needed for heat loss and for back-action of the read pulse.
function step(start,P,K,seconds){
 const x=K*seconds/C,d=-Math.expm1(-x),delta=P/K-start;
 const f=x<.001?x*(.5+x*(-1/6+x*(1/24-x/120))):1-d/x;
 const mean=start+delta*f;
 return {end:start*(1-d)+(P/K)*d,mean,bathJ:G*seconds*mean};
}
function patch(watts,{writeS,waitS,probeMW,mode}){
 const present=mode!=='absent',gain=mode==='fixed'?0:slope;
 const inJ=watts*writeS,accepted=present?watts*capture:0;
 const probeW=probeMW*.001/2,readJ=probeW*pulseS;
 const write=step(0,accepted*absorb,G,writeS);
 const eraseJ=mode==='erase'?C*write.end:0;
 const cool=step(mode==='erase'?0:write.end,0,G,waitS);
 // Distinct read band: opaque surface, R(T)=cold+gain*T. Bounds on the
 // illumination keep R between 0.25 and 0.85 without clipping temperatures.
 const P=present?probeW:0;
 const read=step(cool.end,P*(1-cold),G+P*gain,pulseS);
 const reflectance=present?cold+gain*read.mean:0;
 const readReflectedW=P*reflectance,receivedW=readReflectedW*collect;
 const writeAbsorbedJ=accepted*absorb*writeS,readAbsorbedJ=(P-readReflectedW)*pulseS;
 const bathJ=write.bathJ+eraseJ+cool.bathJ+read.bathJ,storedJ=C*read.end;
 // Count every exit independently. The receiver takes only part of the
 // reflected pulse. The rest escapes with the uncollected write-band field.
 const escapeJ=(watts-accepted)*writeS+accepted*(1-absorb)*writeS+
               (probeW-P)*pulseS+readReflectedW*(1-collect)*pulseS;
 const receivedJ=receivedW*pulseS;
 const inputJ=inJ+readJ,residualJ=inputJ-escapeJ-receivedJ-bathJ-storedJ;
 return {watts,accepted,writeK:write.end,beforeK:cool.end,afterK:read.end,
  reflectance,receivedW,inputJ,writeAbsorbedJ,readAbsorbedJ,escapeJ,
  receivedJ,bathJ,eraseJ,storedJ,residualJ};
}
function simulate({aW,bW,writeS=defaults.writeS,waitS=defaults.waitS,probeMW=defaults.probeMW,mode=defaults.mode}){
 if(!modes.includes(mode)||![aW,bW,writeS,waitS,probeMW].every(Number.isFinite)||
    aW<0||bW<0||aW+bW>2||writeS<0||writeS>300||waitS<0||waitS>1200||probeMW<0||probeMW>4)
  throw new RangeError('方向別電力、時間、読取電力または対照条件が範囲外です。');
 const options={writeS,waitS,probeMW,mode},A=patch(aW,options),B=patch(bW,options);
 const differenceW=A.receivedW-B.receivedW;
 const decision=differenceW>=thresholdW?'A':differenceW<=-thresholdW?'B':'none';
 const energy={};
 for(const k of ['inputJ','escapeJ','receivedJ','bathJ','eraseJ','storedJ','residualJ'])energy[k]=A[k]+B[k];
 return {A,B,differenceW,decision,energy};
}

function mount(host,passiveJSON){
 const samples=passiveJSON.results.slice(0,2);
 if(samples.length!==2)throw Error('受動実験の2条件が必要です。');
 for(const s of samples)simulate(s);
 let choice=0;
 const opts={...defaults};
 const number=(x,n=2)=>x.toFixed(n);
 const label=['温度で変化','物質なし','書込直後に消去','反射率一定'];
 const controls=[['writeS','書き込み',300,5,'s'],['waitS','待ち時間',600,5,'s'],['probeMW','読取電力',4,.25,'mW']];
 const buttons=(values,prop)=>values.map((v,k)=>'<button type="button" data-'+prop+'="'+k+'">'+v+'</button>').join('');
 host.innerHTML=`<style>
 .traceMemory{font-size:13px;line-height:1.52;--blue:#88ccff;--hot:#ffb863;--mint:#73efd9}
 .traceMemory .trModes{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin:9px 0}
 .traceMemory .trPair{grid-template-columns:repeat(2,minmax(0,1fr))}
 .traceMemory button{padding:7px 3px;font-size:12px;min-height:36px}
 .traceMemory .trRoute{padding:10px 12px;background:radial-gradient(ellipse at 40% 5%,#20568055,transparent 68%),#040e19;border:1px solid #9dd5ff33;border-radius:13px}
 .traceMemory .trCols{display:grid;grid-template-columns:1fr 1.12fr 1fr;gap:8px;text-align:center;align-items:center;margin:6px 0}
 .traceMemory .trCols>span{min-width:0}
 .traceMemory .trCols small{font-size:11px}
 .traceMemory .trCell{border-radius:9px;border:1px solid #b3dcff45;background:#90ccf211;line-height:1.5;padding:7px 1px}
 .traceMemory .trHeat{position:relative;overflow:hidden;box-shadow:0 0 12px #26598520 inset;color:#ffe3a1}
 .traceMemory .trHeat:before{content:"";position:absolute;inset:0 auto 0 0;width:var(--fill);background:linear-gradient(95deg,#ff824528,#ffb35655);pointer-events:none}
 .traceMemory .trCell b{font-size:14px;white-space:nowrap}
 .traceMemory .trResult{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:4px;margin-top:9px}
 .traceMemory .trResult strong{font-size:17px}
 .traceMemory label{display:grid;grid-template-columns:6em minmax(0,1fr) 5.4em;align-items:center;gap:10px;padding:3px 0}
 .traceMemory input[type=range]{min-width:0;width:100%;height:24px;margin:0;cursor:pointer}
 .traceMemory output{text-align:right;color:var(--mint)}
 .traceMemory details{border-top:1px solid #91bed638;margin-top:8px;padding-top:8px;user-select:text}
 .traceMemory summary{cursor:pointer;color:#b0d2eb}
 .traceMemory .trGraph{width:100%;display:block;height:52px;margin:8px 0 2px}
 .traceMemory .trFoot{display:flex;justify-content:space-between;gap:5px;color:#adc7dd;font-size:11px}
 .traceMemory .trNums{font-size:12px;line-height:1.8;color:#d0eaea}
 @media(max-width:590px){
  .traceMemory .trModes{grid-template-columns:repeat(2,minmax(0,1fr))}
  .traceMemory .trRoute{padding:7px}
  .traceMemory .trCols{gap:4px;font-size:11px}
  .traceMemory .trCell b{font-size:11px}
  .traceMemory .trCols small{font-size:10px}
  .traceMemory label{gap:5px;font-size:12px}
 }
 </style>
 <section class="traceMemory">
 <small>先行個体が熱の跡を残して去ります。後続個体は弱い探査光を A と B に半分ずつ当て、戻りの強い方を選びます。</small>
 <div class="trModes trPair">${buttons(samples.map(s=>'入射 '+(s.angle>0?'+':'')+number(s.angle)+'°'),'angle')}</div>
 <div class="trRoute">
 <div class="trCols"><span>① 書き込み<small>出射電力</small></span><span>② 先行個体なし<small>読取直前の温度差</small></span><span>③ 読み取り<small>受信電力</small></span></div>
 <div data-values></div>
 <div class="trResult" role="status" aria-live="polite"></div>
 <svg class="trGraph" role="img" aria-label="待ち時間と受信電力差の絶対値。点線は検出しきい値" viewBox="0 0 500 55" preserveAspectRatio="none"></svg>
 <div class="trFoot"><span>0 s</span><span>受信差の絶対値　┄ 2 µW</span><span>600 s</span></div>
 </div>
 <div class="trModes">${buttons(label,'case')}</div>
 ${controls.map(([key,title,max,step])=>'<label><span>'+title+'</span><input data-var="'+key+'" type="range" min="0" max="'+max+'" step="'+step+'" value="'+opts[key]+'"><output></output></label>').join('')}
 <small data-caption></small>
 <details><summary>仮定とエネルギー収支</summary>
 <p>60 GHz の出射のうち A・B 各方向の電力を使い、その 12.5% が各面に届き、60% を熱に変えると仮定。熱容量 0.5 J/K、熱コンダクタンス 0.005 W/K、時定数 100 秒です。</p>
 <p>別の帯域で 50 ms 照射し、反射の 10% を受信。反射率は 25% から温度上昇 1 K ごとに 2 ポイント増えます。読取時の発熱も含め、受信差が 2 µW 未満なら選びません。</p>
 <div class="trNums"></div>
 <small>入力の範囲は A・B への出射と探査光です。外部への散逸、受信、熱浴への放熱、面の蓄熱に分けています。反射の温度依存は仮説で、実測値ではありません。</small>
 </details></section>`;
 const get=s=>host.querySelector(s);
 const angles=host.querySelectorAll('[data-angle]'),cases=host.querySelectorAll('[data-case]');
 const inputs=host.querySelectorAll('[data-var]');
 function paint(){
  const input={...samples[choice],...opts},r=simulate(input);
  angles.forEach((b,i)=>b.setAttribute('aria-pressed',i===choice));
  cases.forEach((b,i)=>b.setAttribute('aria-pressed',modes[i]===opts.mode));
  inputs.forEach((el,i)=>el.nextElementSibling.textContent=el.value+' '+controls[i][4]);
  const absent=opts.mode==='absent',ok=r.decision!=='none';
  get('[data-values]').innerHTML=['A','B'].map(key=>{
   const t=r[key],level=Math.min(100,t.beforeK*10);
   return `<div class="trCols">
    <span class="trCell" style="color:var(--blue)">${key}　<b>${number(t.watts*1000,1)}</b><small>mW</small></span>
    <span class="trCell trHeat" style="--fill:${level}%"><b>${absent?'面なし':'+'+number(t.beforeK,3)+' K'}</b><small>${absent?'—':'反射 '+number(100*t.reflectance,1)+'%'}</small></span>
    <span class="trCell" style="color:${key===r.decision?'var(--mint)':'inherit'}"><b>${number(t.receivedW*1e6)}</b><small>µW</small></span></div>`;
  }).join('');
  get('.trResult').innerHTML='<strong style="color:var(--'+(ok?'mint':'hot')+')">'+(ok?r.decision+' を選択':'識別できず')+
   '</strong><span>A − B　'+(r.differenceW>0?'+':'')+number(r.differenceW*1e6)+' µW</span>';
  // The differential is exactly exponential because both patches use the
  // same linear thermal and read response. Tick values are recomputed.
  const zero=Math.abs(simulate({...input,waitS:0}).differenceW);
  const y=v=>51-47*v/Math.max(zero,thresholdW*1.4);
  const graph=Array.from({length:121},(_,i)=>(i?'L':'M')+(i*500/120)+','+y(zero*Math.exp(-5*i*G/C))).join(' ');
  const x=opts.waitS*500/600,at=y(Math.abs(r.differenceW)),edge=y(thresholdW);
  get('.trGraph').innerHTML=`<path d="${graph} V51 H0Z" fill="#56f3d012"/>
   <path d="M0 ${edge} H500" stroke="#ffbf6c" stroke-dasharray="6 6"/>
   <path d="${graph}" fill="none" stroke="#6befda" stroke-width="2"/>
   <path d="M${x} 0 V54" stroke="#beefff" opacity=".66"/>
   <circle cx="${x}" cy="${at}" r="4" fill="#beffed"/>`;
  get('[data-caption]').textContent=({
   thermal:'仮想材料の計算です。待つほど跡が薄れます。外部の面と読取光が必要です。',
   absent:'周囲に物質がないため、書き込みも読み取りもできません。',
   erase:'先行個体が去る時に熱をすべて熱浴へ移し、温度差を消します。',
   fixed:'熱は残りますが、反射率が両方とも 25% で差が伝わりません。'
  })[opts.mode];
  const e=r.energy;
  get('.trNums').innerHTML='入力 '+number(e.inputJ,6)+' J　／　外部へ '+number(e.escapeJ,6)+' J<br>'+
   '熱浴 '+number(e.bathJ,6)+' J　／　読取後の蓄熱 '+number(e.storedJ,6)+' J<br>'+
   '受信 '+number(e.receivedJ*1e6,3)+' µJ　／　収支残差 '+e.residualJ.toExponential(1)+' J';
  return r;
 }
 angles.forEach((b,i)=>b.onclick=()=>{choice=i;paint()});
 cases.forEach((b,i)=>b.onclick=()=>{opts.mode=modes[i];paint()});
 inputs.forEach(el=>el.oninput=()=>{opts[el.dataset.var]=el.valueAsNumber;paint()});
 return paint();
}
return {mount,simulate,defaults,assumptions,modes};
})();
if(typeof module!=='undefined')module.exports=TraceLab;
