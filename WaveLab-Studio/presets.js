/* Replay the original assessment interval. The forecast beyond it is never scored here. */
;(()=>{
const labels={
 before:['学習前','初期の 2 層構造'],
 after:['学習後','40 世代・シード 603'],
 reentry:['離脱と再進入','初速差 +0.65 mm/s、300 s で外乱'],
 long:['長時間飛行','学習後の判定を 5,700 s に延長'],
 fixed:['姿勢固定','外部拘束で回転を停止'],
 noPressureTorque:['外力トルクなし','重力勾配のみ回転に反映'],
 noGG:['重力勾配トルクなし','天体の重力は維持'],
 beamOff:['人工ビーム停止','太陽光のみ照射'],
 solarOff:['太陽放射圧なし','60 GHz のビームのみ照射'],
 broad:['照射範囲を拡大','ビーム強度の標準偏差 30 mm'],
 flat:['平板','両層の起伏をゼロに設定'],
 dense:['大気抵抗あり','仮定した密度 10⁻¹² kg/m³'],
 rollPlus:['初期姿勢を変更','X 軸の回転角を 4° から 7° に変更'],
 heavyBefore:['15 g・学習前','質量を 10 g から 15 g に変更'],
 heavyAfter:['15 g・学習後','10 g で学習した形状を使用'],
 coast:['重力のみ','光圧・ビーム・抵抗なしの対照試験'],
 fine:['時間刻み 0.5 s','積分精度の比較'],
 tiny:['時間刻み 0.25 s','積分精度の比較']
};
// Supplemental mass runs with the same two structures as the original bench.
const heavy={
 heavyBefore:{max:147.41158785431463,rms:67.51435655028128},
 heavyAfter:{max:105.56672275303141,rms:50.35344799445092}
};
function builtIn(key){
 const record=BENCH.cases[key],trained=!['before','heavyBefore','reentry','flat'].includes(key);
 const [title,detail]=labels[key];
 const cfg={c:{...P.defaults,...BENCH.c,...(record?record.set:{mass:15})},title,
   h:key==='flat'?P.make('flat'):trained?BENCH.best:BENCH.h,locks:Array(512).fill(false),
   history:trained?BENCH.history:[]};
 return {key,title,detail,cfg,trained,stats:record?record.stats:{...heavy[key],ok:true,first:null,back:0,stay:100,t:900,impact:false}};
}
const archive=Object.keys(labels).map(builtIn),storageKey='LUNA60.orbit.trials.v1';
const safeName=t=>typeof t==='string'&&t.length>0&&t.length<=28&&!/[<>&"'\u0000-\u001f]/.test(t);
let mine=[],canStore=true;
try{
 const saved=JSON.parse(localStorage.getItem(storageKey)||'[]');
 if(!Array.isArray(saved))throw Error();
 for(const row of saved.slice(0,24)){
  const {key,title,cfg,stats}=row;
  if(!/^mine\d+$/.test(key)||!safeName(title)||!cfg?.c||!Object.hasOwn(P.planets,cfg.c.planet)
    ||typeof stats?.ok!=='boolean'||![cfg.c.tol,cfg.c.duration,cfg.c.mass,stats.max,stats.stay].every(Number.isFinite)
    ||!(stats.first===null||Number.isFinite(stats.first)))throw Error();
  mine.push({key,title,cfg,stats,custom:true})
 }
}catch(e){canStore=false}
function persist(){
 if(canStore)try{localStorage.setItem(storageKey,JSON.stringify(mine))}catch(e){canStore=false}
}
function keep(){
 let label=$('prName').value.trim()||('記録 '+(mine.length+1));
 if(!safeName(label))return note('名前を変更してください。記号 < > & や引用符は使えません。');
 if(mine.length>=24)return note('保存できるのは 24 件までです。先に不要な記録を削除してください。');
 const cfg=cleanSnapshot(snap()),s=P.simulate(cfg.c,cfg.h).stats;
 cfg.title=label;
 const row={key:'mine'+Date.now(),title:label,cfg,custom:true,
  stats:{ok:s.ok,first:s.first,back:s.back,max:s.max,rms:s.rms,stay:s.stay,t:s.t,impact:s.impact}};
 mine.unshift(row);persist();openPresets('mine',row.key)
}
function note(s){$('prHint').textContent=s}
function mm(v){return (v>0&&v<.0001?v.toExponential(2):fmt(v,2))+' mm'}
function first(s){return s.first===null?'離脱なし':'離脱 '+Number(s.first.toFixed(3))+' s'}
function readout(s){
 return result(s)+'　'+mm(s.max)+'　'+first(s)
}
function select(row){
 const item=$('preset_'+row.key);
 for(const b of body.querySelectorAll('.prRow'))b.setAttribute('aria-pressed',String(b===item));
 const clear=row.custom?btn('presetDelete','削除'):'';
 foot.innerHTML='<div class="prFoot"><div class="prTitle" id="prTitle"></div><div id="prStats" aria-live="polite"></div><div id="prActions">'+clear+btn('presetCompare','現在と比較')+btn('presetRun','飛行を開始','primary')+'</div></div>';
 if(row.custom)click('presetDelete',()=>{
  $('presetDelete').textContent='削除を確定';
  click('presetDelete',()=>{mine=mine.filter(x=>x.key!==row.key);persist();openPresets('mine')})
 });
 try{
  // Validate imported and locally saved inputs again before integrating.
  const candidate=readShape(row.cfg,view),d=candidate.c,s=candidate.res.stats;
  const criterion=d.strict?'全時間':'終了時かつ '+d.minStay+'% 以上';
  $('prTitle').textContent=row.title+'　'+P.planets[d.planet].name+'・'+d.mass+' g・'+d.duration+' s・'+criterion+' '+d.tol+' mm 以内';
  const reason=s.impact?'天体に衝突':s.ok?'許容条件を満たしました':d.strict?'許容範囲を超過':!candidate.res.rows.at(-1).valid?'終了時に範囲外':'滞在率が不足';
  const mismatch=s.ok!==row.stats.ok||Math.abs(s.max-row.stats.max)>.001||s.first!==row.stats.first;
  $('prStats').innerHTML='<div><span>記録値</span>'+readout(row.stats)+'</div><div><span>再計算</span>'+readout(s)+'</div><small>'+(mismatch?'記録との差あり　':'')+reason+'　滞在 '+fmt(s.stay,1)+'%'+(s.back?'・再進入 '+s.back+' 回':'')+'</small>';
  if(row.key==='after'&&!row.custom){
   $('prActions').insertAdjacentHTML('afterbegin',btn('presetWave','586秒の波','sel'));
   click('presetWave',()=>{loadSim(candidate,true,false,586);choose(0);draw();flight.motion.open(4)})
  }
  click('presetRun',()=>{loadSim(candidate,true,true);closePanel()});
  click('presetCompare',()=>{loadSim(candidate,true,false);comparison()})
 }catch(e){
  $('prStats').textContent='再計算できません。'+e.message;
  $('presetRun').disabled=$('presetCompare').disabled=true
 }
}
// Keep the host flight paused behind the presets dialog and dispose of
// the large standalone canvas/document when the user returns to flight.
function openStudy(contents,title){
 const layer=document.createElement('dialog');
 layer.id='prSunModal';
 layer.setAttribute('aria-label',title);
 const close=document.createElement('button');
 close.type='button';close.textContent='‹　飛行プリセットに戻る';
 close.onclick=()=>layer.close();
 const frame=document.createElement('iframe');
 frame.title=title;
 frame.srcdoc=contents;
 layer.append(close,frame);
 layer.onclose=()=>layer.remove();
 document.body.append(layer);layer.showModal()
}
function openPresets(filter='all',key=null){
 start('飛行プリセット');
 const filters={all:['全試験',archive],pass:['成功',archive.filter(r=>r.stats.ok)],fail:['失敗',archive.filter(r=>!r.stats.ok)],mine:['保存分',mine]};
 tabs.innerHTML=Object.entries(filters).map(([k,[name,list]])=>btn('pr_'+k,name+' '+list.length,k===filter?'sel':'')).join('');
 for(const k in filters)click('pr_'+k,()=>openPresets(k));
 let list=filters[filter][1],local=filter==='mine';
 body.innerHTML='<div id="prHead">'+(local?'<div class="prSave"><input type="text" maxlength="28" id="prName" placeholder="記録名" aria-label="記録名">'+btn('presetSave','今の飛行を保存')+'</div>':'')+
  '<p id="prHint"></p></div><div class="prList" id="prList"></div>';
 note(local?(canStore?'このブラウザーに条件と形状を保存します。別の端末に移すには「記録」から JSON を保存してください。':'ブラウザー保存が使えません。新しい記録はこの画面を閉じると消えます。JSON でも保存してください。'):'地球高度 550 km・許容 150 mm。判定時間内の最大偏差と初回離脱を表示します。飛行条件を選ぶと再計算します。');
 if(filter==='all'){
  for(const [study,body,title] of [
   ['Solar',SOLAR_STUDY,'太陽光だけの軌道実験　AL9〜14'],
   ['Nursery',NURSERY_STUDY,'物理人工生命の培養実験　AL15〜32'],
   ['Swarm',SWARM_STUDY,'群体実験　SW01〜10'],
   ['Formation',FORMATION_STUDY,'群体の育成と太陽周回　SW11〜16'],
   ['Volume',VOLUME_STUDY,'3D 群体実験　SW17〜21'],
   ['Spatial',SPATIAL_STUDY,'群体と星の実験室　SW22〜28'],
   ['Assembly',ASSEMBLY_STUDY,'複合個体の光圧実験　SW29'],
   ['Compact',COMPACT_STUDY,'小型機の学習と群れ　SW30〜36'],
   ['Adaptive',ADAPTIVE_STUDY,'環境に応じて変わる群れ　SW37〜44'],
   ['Clay',CLAY_STUDY,'造形ラボ　7つのお題と自由造形'],
   ['Arena',ARENA_STUDY,'光の実験場　個体の投入・学習とスキルツリー']
  ]){
   const id=study==='Solar'?'prSunlight':'pr'+study;
   $('prHead').insertAdjacentHTML('afterbegin',btn(id,title+'　↗'));
   click(id,async()=>{
    const trigger=$(id);
    trigger.disabled=true;
    try{
     const bytes=Uint8Array.from(atob(body),c=>c.charCodeAt(0));
     const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
     let contents=await new Response(stream).text();
     if(contents.includes('/*LUNA_CORE_')){
      const src=document.getElementById('studioRuntime').textContent;
      const core=src.split('/*LUNA_SHARED_START*/')[1].split('/*LUNA_SHARED_END*/')[0];
      contents=contents.replace('/*LUNA_CORE_RAW*/',()=>core).replace('/*LUNA_CORE_TRIM*/',()=>core.replace(/[ \t]+$/gm,''));
     }
     if(trigger.isConnected&&$('flightDialog').open&&!$('prSunModal'))openStudy(contents,title)
    }catch{
     trigger.textContent='展開できません。LUNA60-'+study+'.html を直接開いてください'
    }finally{trigger.disabled=false}
   });
  }
 }
 if(local)click('presetSave',keep);
 for(const row of list){
  const b=document.createElement('button'),s=row.stats,d=row.cfg.c;
  b.id='preset_'+row.key;b.className='prRow';b.type='button';
  b.innerHTML='<span class="prName"><b></b><small></small></span><span class="prNumbers"><b>'+mm(s.max)+'</b><small>'+first(s)+'</small></span><strong class="'+(s.ok?'prYes':'prNo')+'">'+(s.ok?'成功':'失敗')+'</strong>';
  b.querySelector('b').textContent=row.title;
  b.querySelector('small').textContent=local?P.planets[d.planet].name+'・'+d.duration+' s・'+d.tol+' mm':row.detail;
  b.onclick=()=>select(row);$('prList').append(b)
 }
 if(!local){
  body.insertAdjacentHTML('beforeend','<p>この一覧は軌道の近似計算です。既存の推力・熱・群体などの試験は、それぞれの評価指標を実験室で確認できます。</p>'+btn('presetLab','実験室を開く'));
  click('presetLab',()=>{closePanel();$('goLab').click()})
 }
 if(list.length)select(list.find(r=>r.key===key)||list[0]);
 else foot.innerHTML='<small>今の飛行を保存すると、ここで呼び出せます。</small>';
 body.scrollTop=0
}
click('arenaOpen',()=>{openPresets();$('prArena').click()});
click('clayOpen',()=>{openPresets();$('prClay').click()});
window.flight.openPresets=()=>openPresets();click('presetOpen',window.flight.openPresets);
})();
