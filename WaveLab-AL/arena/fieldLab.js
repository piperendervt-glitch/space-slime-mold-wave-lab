/* Independent optical experiment. Reconstruct the field for the displayed
   sample, and retain trained readouts only for this visit. */
function mountFieldLab(host,api,restored){
 'use strict';
 const {back,probe}=api,state=restored||{};
 const F=FieldFlight,{bank,dt,steps}=F,models=state.models||new Map();
 let id=state.id||'lens',policy=state.policy||'fixed',scenario=state.scenario||'vary',seed=state.seed??603,
  k=state.k||0,playing=false,mode=state.mode||'intensity',phase=0,last=0,clock=0,request=0,active=true;
 let run,base,meter,prev='';
 const $=key=>host.querySelector('#fd'+key);
 const f=(v,n=2)=>v==null?'—':v.toFixed(n).replace(/^-(0(?:\.0+)?)$/,'$1');
 const options=obj=>Object.entries(obj).map(([v,s])=>'<option value="'+v+'">'+s+'</option>').join('');
 host.innerHTML=`
 <div class="fdControls">
  <button id="fdBack">‹ 戻る</button>
  <label>第1層<select aria-label="第1層の形態" id="fdDesign">${options(Object.fromEntries(bank.designs.map(d=>[d.id,d.name])))}</select></label>
  <label>照射条件<select aria-label="照射条件" id="fdScenario">${options(F.scenarios)}</select></label>
  <button id="fdNext">別の試験</button>
  <button class="ok" id="fdTrain">場を学習する</button>
 </div>
 <div class="fdMain">
  <div class="fdScene">
   <canvas id="fdCanvas" aria-label="2層を通る電磁場。ドラッグで回転、ピンチで拡大"></canvas>
   <div class="fdHud"><b>60 GHz　<span id="fdInput"></span></b><small>姿勢固定 ・ 無重力</small></div>
   <div class="fdTools"><select aria-label="電場の表示" id="fdMode"><option value="intensity">電場強度</option><option value="wave">波の位相</option><option value="sensors">受光面</option></select><button id="fdReset" aria-label="視点を戻す">↺</button></div>
   <div class="fdLegend" id="fdLegend"></div>
   <div class="fdSymbols"><span>↗ 入射</span>　<span>↗ 合力</span>　Z ×4.57</div>
   <button id="fdProbe">内部をスローで見る　›</button>
  </div>
  <div class="fdTimeline">
   <button id="fdPlay" class="ok" aria-label="飛行を再生"></button><output id="fdTime"></output>
   <input id="fdSeek" aria-label="飛行時刻" type="range" min="0" max="${steps}" value="0">
   <select id="fdRate" aria-label="飛行速度"><option value="30">30×</option><option value="90" selected>90×</option><option value="180">180×</option></select>
  </div>
  <section class="fdSide">
   <div class="fdLine"><b>飛行中の判断</b><select aria-label="制御方法" id="fdPolicy"></select></div>
   <div class="fdReadout">
    <div class="fdPixels" id="fdPixels" aria-label="現在の16区画の検出強度">${'<i></i>'.repeat(16)}</div>
    <div><small>入射角の推定</small><b id="fdEstimate"></b></div><em>›</em>
    <div><small>第2層の設定</small><b id="fdAction"></b></div><em>›</em>
    <div><small>合力 X</small><b id="fdForce"></b></div>
   </div>
   <div id="fdWhy"></div>
   <div class="fdLine"><b>横ずれ X <strong id="fdX"></strong></b><span id="fdStatus"></span></div>
   <div id="fdPlot"></div>
   <div class="fdKeys">━ 選択中　<span>╌ 平坦固定</span>　±5 mm 以内</div>
   <div id="fdScore"></div>
   <div class="fdLine"><small id="fdSeed"></small><button id="fdCSV">記録 CSV</button></div>
  </section>
 </div>
 <details id="fdBench"><summary>7形態の成績を見る　各100試験</summary>
 <div id="fdResults"></div>
 <p>同じ照射順・ノイズで各方式を比較しました。表の数値は100試験中の達成数です。衝撃は左右50試験ずつ。形態名を押すと、その形態で現在の試験を開けます。</p></details>
 <details id="fdInfo"><summary>何を学習する？　実験条件と限界</summary>
 <p>まず「場を学習する」で13種類の既知の角度を使い、16区画の強度分布から入射角と各設定の横力を推定する重みを学習します。第1層は選んだ形に固定。探索形は事前に厚みを調整済みです。「別の試験」で照射順とノイズを変更できます。</p>
 <p>未知の角度と電力に150秒ごとに切り替わる中央追尾ビームを使います。10 g の単体が30分間、横ずれ X を ±5 mm 以内に保ち、Z 方向へ 50 mm 以上進めば達成です。Y は記録のみ。向きは外部で支え、並進だけを計算しています。地球や太陽を周回する試験とは条件が異なります。</p>
 <p>「場のみ」は推定した力から速度と位置を積算し、15秒ごとに第2層を選びます。「場＋測位」では現在の位置と速度を追加。「既知の力＋測位」は全候補の実際の力も与えた比較です。場が同じなら、外から受けた衝撃を電場だけでは識別できません。</p>
 <p>「最良固定」は訓練時の横力の二乗平均で選んだ固定設定です。第2層の＋X・−X表記は第1層が平板で正面から入射した場合の向きです。実際の力は「合力 X」で確認できます。立体表示では厚み方向を4.57倍に拡大し、矢印は実際の向きで表します。受光面はノイズを加える前の強度、判断欄は測定値です。</p>
 <p>場はスカラー波近似、力は回折の運動量収支から別に計算します。強度は2 W基準の相対値。受光は理想的な読取りを仮定します。第2層は7通りの位相分布を瞬時に切り替えられるという仮説で、切替・演算の消費電力や過渡応答は未評価です。学習した重みはこの画面内でのみ使用します。</p></details>`;
 const vol=fieldVolume($('Canvas'));
 function bench(){
  const counts=FieldCounts[scenario],cols=['fixed','best','sense','aid','oracle'];
  $('Results').innerHTML='<b>'+F.scenarios[scenario]+'</b><table><thead><tr><th>第1層</th><th>平坦<br>固定</th><th>最良<br>固定</th><th>場<br>のみ</th><th>場＋<br>測位</th><th>既知の力<br>＋測位</th></tr></thead><tbody>'+
   bank.designs.map(d=>'<tr><th><button data-design="'+d.id+'" aria-pressed="'+(d.id===id)+'">'+d.name+'</button></th>'+
     cols.map(c=>'<td style="--p:'+counts[d.id][c]+'%">'+counts[d.id][c]+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
  for(const button of host.querySelectorAll('[data-design]'))button.onclick=()=>{
   $('Design').value=button.dataset.design;$('Design').onchange({target:$('Design')});
   $('Bench').open=false;host.closest('dialog').scrollTop=0;
  };
 }
 $('Design').value=id;$('Scenario').value=scenario;$('Mode').value=mode;
 function displayMode(){
  vol.mode(mode);
  $('Legend').innerHTML=mode==='wave'?'<span>−</span><i class="fdSigned"></i><span>＋</span> 電場':
   '<span>0</span><i></i><span>2+</span> |E|²';
 }
 function pause(play=false){
  playing=play;clock=0;
  $('Play').textContent=play?'Ⅱ':k===steps?'↻':'▶';
  $('Play').setAttribute('aria-pressed',String(play));
  $('Play').setAttribute('aria-label',play?'一時停止':k===steps?'最初から再生':'飛行を再生');
 }
 function plot(){
  const bound=Math.max(base.max,run.max,F.limit)*1.16;
  const x=i=>9+322*i/steps,y=a=>60-48*a/bound;
  const path=r=>r.rows.map((s,i)=>x(i)+','+y(s.p[0])).join(' ');
  $('Plot').innerHTML=`<svg viewBox="0 0 340 126" role="img" aria-label="選択した制御と平坦固定のX位置、全30分の計算結果">
   <rect x="9" y="${y(5)}" width="322" height="${y(-5)-y(5)}" fill="#48ffcb0d"/>
   <path d="M9 ${y(5)}H331M9 ${y(-5)}H331" stroke="#69d6bba1" stroke-dasharray="3 4"/>
   <path d="M9 60H331M89 12V108M170 12V108M251 12V108" stroke="#93c9f32b"/>
   ${scenario==='shock'?'<path d="M170 12V108" stroke="#ff9580" stroke-dasharray="2 4"/><text x="176" y="12" fill="#ff9580">衝撃</text>':''}
   <polyline points="${path(base)}" stroke="#ffc674" stroke-dasharray="5 3" fill="none" stroke-width="1.6"/>
   <polyline points="${path(run)}" stroke="#69f4db" fill="none" stroke-width="2"/>
   <line id="fdMark" y1="11" y2="110" stroke="#e2f1ff82"/><circle id="fdNow" r="3.5" fill="#6bfbd8" stroke="white"/>
   <g fill="#aec7db"><text x="8" y="10">±${f(bound,1)} mm</text><text x="8" y="124">0</text><text x="170" y="124" text-anchor="middle">15</text><text x="331" y="124" text-anchor="end">30 分</text></g></svg>`;
  meter=()=>{const a=x(k);$('Mark').setAttribute('x1',a);$('Mark').setAttribute('x2',a);
    $('Now').setAttribute('cx',a);$('Now').setAttribute('cy',y(run.rows[k].p[0]))};
 }
 function update(){
  const r=run.rows[k],tag=[id,r.angle,r.watts,r.action].join(':');
  if(prev!==tag){
   vol.set({h:F.shape(id,r.action),angle:r.angle,watts:r.watts,force:r.f});prev=tag;
  }
  host.dataset.tick=k;
  const trained=models.has(id),predict=policy==='sense'||policy==='aid';
  $('Time').textContent=Math.floor(r.t/60)+':'+String(r.t%60).padStart(2,'0');
  $('Seek').value=k;$('Input').textContent=r.angle+'°　'+r.watts+' W';
  for(let i=0;i<16;i++){
   const e=$('Pixels').children[i],s=r.sensors[(3-(i>>2))*4+(i&3)];
   e.style.background='hsl('+(218-158*Math.min(1,s))+' 82% '+(20+40*Math.min(1,s))+'%)';e.title=f(s,3);
  }
  $('Estimate').textContent=predict&&r.estimate!=null?f(r.estimate,1)+'°':'—';
  $('Action').textContent=bank.actions[r.action].name;
  $('Force').textContent=f(r.f[0],3)+' nN';
  $('Why').textContent=!trained?'「場を学習する」で16区画の強度と横力の関係を学びます。':
    policy==='fixed'?'第2層を平坦に固定。照射が変わっても設定は同じです。':
    policy==='best'?'訓練時に横力の二乗平均が最小だった設定を保ちます。':
    policy==='oracle'?'実際の候補の力と位置・速度を与えた比較です。':
    (scenario==='delay'?'15秒前の読取。':'')+(policy==='aid'?'測位した X ':'推定した X ')+f(r.xHat)+' mm　→　必要な横力 '+f(r.request,2)+' nN';
  $('X').textContent=f(r.p[0])+' mm';
  const inside=Math.abs(r.p[0])<=F.limit;
  $('Status').textContent=k===steps?(run.passed?'達成':'未達成'):!inside?'許容外':run.firstExit&&r.t>=run.firstExit?'再進入':'許容内';
  $('Status').className=(k===steps?run.passed:inside)?'pass':'miss';
  meter();
 }
 function reset(){
  pause();const trained=models.has(id);
  if(!trained)policy='fixed';
  $('Policy').innerHTML=options(trained?F.labels:{fixed:F.labels.fixed});$('Policy').value=policy;
  $('Train').textContent=trained?'再学習':'場を学習する';$('Train').dataset.trained=String(trained);
  const spec={id,scenario,seed,model:models.get(id)};
  base=F.fly({...spec,policy:'fixed'});run=policy==='fixed'?base:F.fly({...spec,policy});
  $('Score').innerHTML='<small>全30分の最大 |X|　平坦固定 → 選択中</small><b>'+f(base.max)+' → '+f(run.max)+' mm</b><span class="'+(run.passed?'pass':'miss')+'">'+(run.passed?'達成':'未達成')+'</span><small>終点 Y '+f(run.p[1])+' mm　Z '+f(run.p[2],1)+' mm　切替 '+run.switches+' 回</small>';
  $('Seed').textContent='試験 '+seed+'　'+(trained?'学習 13角度':'未学習')+'　1体';
  plot();update();bench();
 }
 $('Train').onclick=()=>{models.set(id,F.train(id));policy='sense';reset()};
 $('Next').onclick=()=>{seed++;k=0;reset()};
 $('Design').onchange=e=>{id=e.target.value;policy=models.has(id)?'sense':'fixed';reset()};
 $('Scenario').onchange=e=>{scenario=e.target.value;k=0;reset()};
 $('Policy').onchange=e=>{policy=e.target.value;reset()};
 $('Mode').onchange=e=>{mode=e.target.value;displayMode()};
 $('Reset').onclick=()=>vol.home();
 $('Play').onclick=()=>{if(k===steps){k=0;update()}pause(!playing)};
 $('Seek').oninput=e=>{k=+e.target.value;pause();update()};
 $('Back').onclick=back;
 $('Probe').onclick=()=>{const r=run.rows[k];probe({h:F.shape(id,r.action),angle:r.angle,watts:r.watts},{models,id,policy,scenario,seed,k,mode})};
 $('CSV').onclick=()=>{
  const lines=['shape,policy,scenario,seed,time_s,x_mm,y_mm,z_mm,vx_mm_s,vy_mm_s,vz_mm_s,angle_deg,watts,estimate_deg,action,fx_nN,fy_nN,fz_nN,hit_W,absorbed_W,'+Array.from({length:16},(_,i)=>'s'+i).join(',')];
  for(const r of run.rows)lines.push([id,policy,scenario,seed,r.t,...r.p,...r.v,r.angle,r.watts,
   ['aid','sense'].includes(policy)?r.estimate:'',r.action,...r.f,r.hit,r.abs,...r.sensors].join(','));
  const a=document.createElement('a');a.download='Field-'+id+'-'+policy+'-'+scenario+'-'+seed+'.csv';
  a.href=URL.createObjectURL(new Blob([lines.join('\n')+'\n'],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000);
 };
 function frame(now){
  if(!active)return;
  const elapsed=last?Math.min(.25,(now-last)/1000):0;last=now;
  if(playing){
   clock+=elapsed*Number($('Rate').value);
   if(clock>=dt){k=Math.min(steps,k+Math.floor(clock/dt));clock%=dt;update();if(k===steps)pause()}
  }
  phase=(phase+elapsed*.25)%1;
  vol.draw(phase);request=requestAnimationFrame(frame);
 }
 reset();displayMode();request=requestAnimationFrame(frame);
 return ()=>{active=false;cancelAnimationFrame(request);vol.dispose()};
}
