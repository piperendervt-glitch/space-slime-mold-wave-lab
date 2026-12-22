/* Experiment queue and tutorial. Saved versions form a branchable design history. */
function loomTrials(root,api){
 'use strict';
 const jobs=LoomJobs,esc=x=>String(x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const fmt=x=>Number.isFinite(x)?Number(x.toPrecision(3)).toLocaleString('ja',{maximumFractionDigits:5}):'—';
 const area=document.createElement('section'),overlay=document.createElement('div'),fleet=document.createElement('section');
 root.after(area,fleet,overlay);
 area.id='lt';fleet.id='ltFleet';area.hidden=overlay.hidden=fleet.hidden=true;
 const el=id=>area.querySelector('#'+id);
 const stages={basic:'基礎',earth:'地球',sun:'太陽'};
 const selected=()=>jobs.state.designs.filter(i=>i.selected);
 let stage='basic',offGuide=null,offFleet=null,cancelLaunch=null,focus=null,lastLayout='',question=null,closed=false;
 const get=id=>jobs.state.designs.find(i=>i.id===+id);
 const button=(attr,id,text)=>'<button '+attr+'="'+id+'">'+text+'</button>';
 const toggle=(id,t)=>{el(id).textContent=t};
 const status=message=>{el('ltNote').textContent=message};
 const title=(design,version)=>version?'第 '+version+' 版':'初期形状';
 function thumb(d){
  const c=LoomModel.centre(d.points);
  const points=d.points.map(([x,y,z])=>[(x-c[0])*.86+(y-c[1])*.5,(-z+c[2])*.86+(x-c[0])*.25-(y-c[1])*.43]);
  const f=23/Math.max(.000001,...points.map(p=>Math.hypot(...p)));
  const xy=points.map(p=>p.map(v=>+(v*f).toFixed(2)));
  return '<svg viewBox="-28 -28 56 56" aria-hidden="true"><path stroke="currentColor" stroke-width="1.25" fill="none" d="'+
    d.edges.map(([i,j])=>'M'+xy[i].join(' ')+'L'+xy[j].join(' ')).join('')+'"/>'+
    xy.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="'+(d.points.length>40?1.15:1.95)+'" fill="#b6fff2"/>').join('')+'</svg>';
 }
 function history(item){
  return '<select aria-label="投入する版" data-version="'+item.id+'" '+(item.job?'disabled':'')+'>'+
   [null,...item.runs].map((r,i)=>'<option value="'+i+'" '+(i===item.version?'selected':'')+'>'+(!r?'初期形状':'第'+i+'版・'+stages[r.stage])+'</option>').join('')+'</select>';
 }
 function results(item){
  const r=item.runs[item.version-1];
  if(item.job)return '<div class="ltProgress" id="ltStat'+item.id+'"></div><progress max="1" value="0" id="ltBar'+item.id+'"></progress>';
  if(item.error)return '<span class="ltMiss">'+esc(item.error)+'</span>';
  const verdict=(label,v)=>'<span class="'+(v.passed?'ltWin':'ltMiss')+'">'+label+' '+(v.valid===false?'計算条件外':v.passed?'維持':'失敗')+'</span>';
  const marks=Object.entries(item.results).map(([world,v])=>verdict(stages[world]+' 1/12周',v)+(v.full?'　'+verdict('1周',v.full):''));
  return (r?'<b>検証　'+r.before.passed+' → '+r.after.passed+' / '+r.after.total+'</b>':'未学習')+' '+marks.join('　');
 }
 function drawRows(force=false){
  const {designs,capacity,paused,volatile}=jobs.state;
  const token=JSON.stringify(designs.map(x=>[x.id,x.version,x.runs.length,!!x.job,x.selected,x.results,x.error]));
  if(force||lastLayout!==token){
   lastLayout=token;
   if(!get(focus))focus=designs.at(-1)?.id;
   el('ltCards').innerHTML=designs.slice().reverse().map(item=>{
    const d=jobs.current(item);
    return '<article class="'+(item.id===focus?'ltFocus':'')+'" data-row="'+item.id+'"><input type="checkbox" aria-label="選択 '+esc(item.name)+'" data-select="'+item.id+'" '+(item.selected?'checked':'')+'>'+
     '<button class="ltName" data-detail="'+item.id+'">'+thumb(d)+'<span>'+esc(item.name)+'<small>'+d.points.length+' 体 ・ '+d.edges.length+' 区間</small></span></button>'+
     '<div class="ltReport">'+results(item)+'</div><div class="ltActions">'+history(item)+
     button('data-edit',item.id,'編集')+(item.job?button('data-cancel',item.id,'中止'):button('data-remove',item.id,question===item.id?'削除する':'削除'))+'</div></article>';
   }).join('')||'<div class="ltEmpty">設計がまだありません。<br>「現在の形を追加」で始められます。</div>';
   detail();
  }
  let active=0,waiting=0;
  for(const d of designs)if(d.job){
   const j=d.job;
   if(j.state==='active')active++;else waiting++;
   toggle('ltStat'+d.id,(paused?'停止中':j.state==='queued'?'順番待ち':j.completed>=j.settings.trials?'検証中':j.settings.fit?'データ学習中':'探索中')+
    '　'+j.completed+' / '+j.total+(j.best!=null?'　最良 '+fmt(j.best):''));
   el('ltBar'+d.id).value=j.completed/j.total;
  }
  toggle('ltCount',selected().length+' / '+designs.length+' 案を選択');
  toggle('ltState',volatile?'端末保存ができません。記録を書き出してください':paused?'一時停止中':active||waiting?'処理中 '+active+'　待ち '+waiting:'自動保存済み');
  toggle('ltPause',paused?'再開':'一時停止');
  el('ltPause').disabled=!active&&!waiting;
  el('ltTrain').disabled=!selected().some(r=>!r.job);
  el('ltEarth').disabled=el('ltSun').disabled=!selected().length||selected().some(r=>r.job);
  toggle('ltRoomCount',capacity+' 並列まで');
 }
 function modelInfo(r){
  if(!r.fit)return '';
  const f=r.fit,rows=jobs.rows(r);
  return '<div class="ltModel"><strong>試験データで姿勢学習</strong><small>学習の評価は1/12周です。投入後は1周の結果も確認しましょう。</small>'+
   '<div class="ltKpi"><span>今回の試験 <b>'+f.samples.toLocaleString('ja')+' 回</b></span><span>姿勢 <b>'+f.candidates+' 案</b></span><span>予測で選択 <b>'+f.guided+' 案</b></span></div>'+
   '<small>成功 '+f.passed+' 回・失敗 '+(f.samples-f.passed)+' 回を使用。学習済み '+f.priorSamples.toLocaleString('ja')+' 回分を引き継ぎ、累計 '+f.model.samples.toLocaleString('ja')+' 回。独立検証は学習対象外です。</small>'+
   (rows?'<button id="ltSamples">今回の試験データ CSV</button><small>このページを閉じる前に保存してください。モデルは版ごとに自動保存します。</small>':
   '<small>学習モデルは「選択案の学習記録 JSON」に含まれます。個別の試験 CSV は学習したタブでのみ取得できます。</small>')+'</div>';
 }
 function exportSamples(r){
  const rows=jobs.rows(r);if(!rows?.length)return;
  const keys=Object.keys(rows[0]);
  const head=['stage','seed','version',...keys].join(',');
  const lines=rows.map(row=>[r.stage,r.seed,get(focus).version,...keys.map(k=>row[k])].join(','));
  api.download([head,...lines].join('\r\n')+'\r\n','text/csv','LUNA60-Trials-'+focus+'-v'+get(focus).version+'.csv');
 }
 function detail(){
  const item=get(focus),r=item?.runs[item.version-1];
  el('ltDetails').innerHTML=!r?(item?'<strong>'+esc(item.name)+'　初期形状</strong><p>そのまま試すなら「地球へ投入」または「太陽へ投入」。学習は任意です。</p><small>姿勢を探すには「学習開始」。結果は新しい版に保存されます。</small>':'<strong>どの設計から始める？</strong><p>設計室で形を作って「試験に追加」を押してください。</p>'):(
   '<strong>'+esc(item.name)+'　'+title(item,item.version)+'</strong><small>'+stages[r.stage]+' ・ '+(r.fit?'試験データで姿勢学習':r.deform?'姿勢＋形状':'姿勢のみ')+' ・ '+r.trials+' 回 ・ seed '+r.seed+' ・ 元 '+r.parent+' 版</small>'+
   '<div class="ltKpi"><span>独立検証 <b>'+r.before.passed+' → '+r.after.passed+' / '+r.after.total+'</b></span><span>最悪の比率 <b>'+fmt(r.before.worst)+' → '+fmt(r.after.worst)+'</b></span></div>'+
   '<small>初期姿勢（X / −Y / Z）　'+r.beforeDesign.angles.map(a=>fmt(a)+'°').join(' / ')+'　→　'+r.design.angles.map(a=>fmt(a)+'°').join(' / ')+'</small>'+
   '<div class="ltFit">'+spark(r.trail)+'</div><small>探索中の最良比率。小さいほど良く、1以下で両方の基準を満たします。検証で失敗する場合もあります。</small>'+
   '<p>検証中の最大偏差 '+fmt(r.after.maxError)+' m　最大伸び '+fmt(100*r.after.maxStrain)+'%</p>'+
   '<small>'+advice(r)+'</small>'+
   '<div class="ltGroup ltReview"><button id="ltBefore">学習前の力を分析</button><button id="ltAfter">学習後の力を分析</button></div>'+
   '<small>それぞれ独立検証で最も厳しかった条件を再現します。前後で異なる姿勢誤差になる場合があります。</small>'+modelInfo(r));
  if(r){
   el('ltBefore').onclick=()=>review(item,r,false);
   el('ltAfter').onclick=()=>review(item,r,true);
  }
  if(el('ltSamples'))el('ltSamples').onclick=()=>exportSamples(r);
 }
 function advice(r){
  if(r.after.passed===r.after.total)return r.stage==='sun'?'「太陽へ投入」で設計どおりの姿勢も確かめましょう。':'次は「'+(r.stage==='basic'?'地球':'太陽')+'」を選び、同じ版をより厳しい条件で試しましょう。';
  const w=r.after.worstCase;
  const reason=(w.maxError>w.limit?'個体 #'+(w.bead+1)+' の位置ずれ':'')+
     (w.maxStrain>r.limits.strain?(w.maxError>w.limit?'と':'')+'紐の伸び':'');
  return '最も厳しい検証で'+reason+'が超過。'+(r.deform?'「編集」で接続や向きを変え、別案として比較しましょう。':'「姿勢＋形状」で点の配置も探索できます。');
 }
 function spark(history){
  const data=history.map(k=>k.best).filter(Number.isFinite);
  if(!data.length)return '';
  const hi=Math.max(...data,1,.01)*1.08,y=n=>(53-48*n/hi).toFixed(2);
  const line=data.map((v,i)=>(i?'L':'M')+(5+270*i/Math.max(1,data.length-1)).toFixed(2)+' '+y(v)).join(' ');
  return '<svg viewBox="0 0 280 58" role="img" aria-label="学習中の最良値"><path d="M4 '+y(1)+'H276" stroke="#e7b468" stroke-dasharray="4 4"/><path d="'+line+'" stroke="#76fadd" fill="none" stroke-width="2"/></svg>';
 }
 function stageUI(key){
  stage=key;
  for(const b of area.querySelectorAll('[data-stage]'))b.setAttribute('aria-pressed',b.dataset.stage===key);
  const l=LoomSearch.limits(key);
  toggle('ltRule',(key==='sun'?'太陽 1 au':'地球 550 km')+'　姿勢の乱れ ±'+l.angle+'° 以内');
  toggle('ltTarget','全個体の位置偏差を設計半径の '+fmt(l.position*100)+'% 以内、紐の伸びを '+fmt(l.strain*100)+'% 以内に保つ。');
 }
 function update(){
  const {designs,progress,paused}=jobs.state;
  const count=designs.filter(x=>x.job).length;
  const badge=root.querySelector('#lmTrials');
  badge.textContent='試験室 '+(count?(paused?'Ⅱ ':'▶ ')+count:designs.length);
  badge.classList.toggle('lmWorking',!!count);
  root.querySelector('#lmGuide').textContent='ガイド '+progress.filter(Boolean).length+'/6';
  if(!area.hidden)drawRows();
 }
 function add(openRoom){
  try{
   const item=jobs.add(api.get());focus=item.id;question=null;
   if(openRoom)open('basic');else if(area.hidden)api.hint(item.name+' を追加。別の形を作るか「試験室」へ');else drawRows(true);
   status(item.name+' を保存しました。');
  }catch(e){if(area.hidden)api.hint(e.message);else status(e.message)}
 }
 function back(){
  area.hidden=true;root.inert=false;question=null;update();
 }
 function closeFleet(){
  cancelLaunch?.();cancelLaunch=null;
  offFleet?.();offFleet=null;fleet.replaceChildren();fleet.hidden=true;area.inert=false;
  root.inert=!area.hidden;
  if(!area.hidden)drawRows(true);
 }
 function fitNow(design,source=null){
  try{
   // Use an existing matching version when possible, never replace another draft.
   const same=d=>JSON.stringify([d.points,d.edges,d.angles,d.world,d.scale,d.stiffness]);
   const rows=jobs.state.designs;
   const item=(source&&get(source.id)?.version===source.version?get(source.id):null)||
    rows.find(row=>same(jobs.current(row))===same(design))||jobs.add(design);
   for(const row of rows)row.selected=row===item;
   focus=item.id;question=null;jobs.notify();
   open(design.world);el('ltMethod').value='fit';methodDefaults();
   const previous=item.runs[item.version-1];
   if(previous?.fit&&previous.stage===design.world)el('ltSeed').value=String(previous.seed%2147483647+1);
   status(item.name+' のみ選択中。'+(item.job?'すでに試験中です。':'「学習開始」で試験を実行し、新しい版を作ります。'));
   el('ltCards').querySelector('.ltFocus')?.scrollIntoView({block:'nearest'});
   el('ltTrain').scrollIntoView({block:'nearest'});
  }catch(e){if(area.hidden)api.hint(e.message);else status(e.message)}
 }
 function review(item,r,after){
  const design=after?r.design:r.beforeDesign,sample=(after?r.after:r.before).worstCase;
  const name=item.name+' · '+stages[r.stage]+' '+(after?'学習後':'学習前')+'　誤差 '+fmt(sample.angle)+'°';
  const config={sample,radius:r.radius,stage:r.stage};
  deploy(design.world,design,{name,config});
 }
 function deploy(world,draft=null,review=null,solo=null){
  const direct=!!draft,report=area.hidden?api.hint:status;
  try{
   const list=direct?[{id:0,version:0,name:review?.name??'編集中の設計',original:draft}]:solo?[solo]:selected();
   // A full trajectory stores 1,441 snapshots per body. Keep very large
   // batches on the short comparison, then expand each design on demand.
   const sectors=review||list.reduce((n,item)=>n+jobs.current(item).points.length,0)>512?1:12;
   if(list.some(i=>i.job))throw Error('実行中の案を選択から外すか、完了を待ってください。');
   fleet.hidden=false;area.inert=root.inert=true;
   fleet.innerHTML='<div class="ltLaunching"><strong id="ltWork"></strong><button id="ltAbort">取り消す</button></div>';
   fleet.querySelector('#ltAbort').onclick=closeFleet;
   cancelLaunch=jobs.launch(list,world,(n,t)=>fleet.querySelector('#ltWork').textContent=stages[world]+'へ投入中　'+n+' / '+t,(error,entries)=>{
    cancelLaunch=null;
    if(error){closeFleet();report(error);return}
    fleet.replaceChildren();
    if(review){
     const entry=entries[0],sample=LoomForces.inspect(entry,0);
     const wrapper=document.createElement('section'),box=document.createElement('section');
     wrapper.className='lfFleet';fleet.append(wrapper);wrapper.append(box);
     offFleet=mountLoomDiagnosis(box,{entry,frame:(sample.first||sample.peak).frame,speed:1,
      back:closeFleet,backLabel:'‹ 試験室へ',edit:()=>{closeFleet();back();api.edit(draft)}});
     return;
    }
    offFleet=mountLoomFleet(fleet,{world,entries,direct,stepFleet:jobs.stepFleet,back:closeFleet,
     single:i=>{closeFleet();deploy(world,null,null,list[i])},
     edit:entry=>{
     closeFleet();if(!direct){back();api.edit(entry.design)}
    },learn:entry=>{
     closeFleet();fitNow(direct?draft:entry.design,direct?null:entry);
    }});
   },review?.config,sectors);
  }catch(e){closeFleet();report(e.message)}
 }
 function open(key=stage){
  root.inert=true;area.hidden=false;
  stageUI(key);drawRows(true);status(jobs.state.paused?'再開すると保存された設定で未完了の試験を最初から行います。':'選択した全案を処理します。学習中も設計室で次の形を作れます。');
 }
 function hideGuide(){
  offGuide?.();offGuide=null;overlay.replaceChildren();overlay.hidden=true;
  area.inert=false;root.inert=!area.hidden;
 }
 function guide(step){
  const next=jobs.state.progress.findIndex(v=>!v);
  overlay.hidden=false;root.inert=area.inert=true;
  offGuide=mountLoomGuide(overlay,{step:step??(next<0?0:next),progress:jobs.state.progress.slice(),close:hideGuide,go:i=>{
   hideGuide();back();
   if(i===0)api.start();
   if(i===1)api.demo();
   if(i===2)add(true);
   if(i>=3){
    open(['basic','earth','sun'][i-3]);
    if(i===3){el('ltMethod').value='pose';el('ltTrials').value='60';el('ltChecks').value='16';methodHint()}
   }
  }});
 }
 area.innerHTML='<header><button id="ltBack">‹ 設計へ</button><strong>紐の試験室</strong><small id="ltState"></small><button id="ltGuide">ガイド</button></header>'+
  '<div class="ltGrid"><div class="ltList"><div class="ltRow"><strong id="ltCount"></strong><button id="ltSelect">全選択</button><button id="ltNone">解除</button><button id="ltAdd">現在の形を追加</button></div>'+
  '<div id="ltCards"></div><div id="ltDetails"></div></div>'+
  '<div class="ltControls"><div class="ltRow"><strong>01　学習条件</strong><small id="ltRoomCount"></small></div>'+
  '<div class="ltGroup">'+Object.entries(stages).map(([k,v],i)=>button('data-stage',k,(i+1)+' '+v)).join('')+'</div>'+
  '<p id="ltRule"></p><p id="ltTarget"></p>'+
  '<label>学習方法<select id="ltMethod"><option value="pose">姿勢のみ</option><option value="shape">姿勢＋形状</option><option value="fit">試験データで姿勢学習</option></select></label><small id="ltHint"></small>'+
  '<label>1案の試行数<select id="ltTrials">'+[60,300,1200,3000].map(v=>'<option value="'+v+'">'+v.toLocaleString('ja')+' 回</option>').join('')+'</select></label>'+
  '<label>学習前後の検証<select id="ltChecks"><option value="16">各 16 回</option><option value="64">各 64 回</option></select></label>'+
  '<label>乱数シード<input id="ltSeed" type="number" value="603" min="1" max="2147483647"></label>'+
  '<div class="ltGroup"><button class="ok" id="ltTrain">学習開始</button><button id="ltPause">一時停止</button></div>'+
  '<small>検証は試行数に含みません。元の版を残して新しい版に保存します。</small>'+
  '<div class="ltRow"><strong>02　周回のお題</strong></div>'+
  '<div class="ltGroup"><button id="ltEarth">地球へ投入</button><button id="ltSun">太陽へ投入</button></div>'+
  '<small>選んだ版を最大32案、姿勢誤差なしで比較。1/12周の学習判定に続いて1周を観察し、「周回数」でさらに延長できます。合計512体を超える場合は1/12周を比較後、選択案ごとに1周を計算できます。太陽では紐の硬さを 0.1 nN/m に設定します。</small>'+
  '<div class="ltGroup"><button id="ltExport">選択案の学習記録 JSON</button></div></div></div>'+
  '<div id="ltNote" role="status"></div>';
 function methodHint(){
  const n=+el('ltTrials').value;
  const mode=el('ltMethod').value;
  toggle('ltHint',mode==='fit'?
   '形を固定し、'+(n/3).toLocaleString('ja')+' 姿勢を各3回飛ばします。失敗も使って予測し、有望な角度を再び物理計算します。同じ段階の学習済みモデルは引き継ぎます。':
   mode==='shape'?'接続と紐の全長を保ちながら、姿勢と点の配置を少しずつ変えます。':'形を固定し、成績のよい姿勢を元に次の候補を作ります。');
 }
 function methodDefaults(){
  if(el('ltMethod').value==='fit'){el('ltTrials').value='3000';el('ltChecks').value='64'}
  methodHint();
 }
 el('ltMethod').onchange=methodDefaults;el('ltTrials').onchange=methodHint;methodHint();
 const on=(id,fn)=>el(id).onclick=fn;
 on('ltBack',back);on('ltGuide',()=>guide());on('ltAdd',()=>add(false));
 on('ltPause',jobs.pause);on('ltEarth',()=>deploy('earth'));on('ltSun',()=>deploy('sun'));
 on('ltTrain',()=>{
  const seed=+el('ltSeed').value;
  if(!Number.isInteger(seed)||seed<1||seed>2147483647){status('シードは 1 から 2147483647 までの整数です');return}
  try{
   jobs.enqueue(selected(),{stage,seed,trials:+el('ltTrials').value,holdout:+el('ltChecks').value,deform:el('ltMethod').value==='shape',fit:el('ltMethod').value==='fit'});
   if(jobs.state.paused)jobs.pause();
   status('「設計へ」で次の形を作れます。タブを閉じると未完の試験は次回、同じ条件で最初から再計算します。');
  }catch(e){status(e.message)}
 });
 on('ltExport',()=>{
  if(!selected().length){status('書き出す案を選んでください');return}
  api.download(JSON.stringify({schema:'luna60-tether-search-1',designs:selected()},null,2),'application/json','LUNA60-Learning.json');
 });
 for(const id of ['ltSelect','ltNone'])on(id,()=>{for(const d of jobs.state.designs)d.selected=id==='ltSelect';jobs.notify()});
 for(const b of area.querySelectorAll('[data-stage]'))b.onclick=()=>stageUI(b.dataset.stage);
 el('ltCards').onchange=e=>{
  const a=e.target.dataset,item=get(a.select||a.version);if(!item)return;
  if(a.select)item.selected=e.target.checked;
  if(a.version){item.version=+e.target.value;item.results={}}
  focus=item.id;question=null;jobs.notify();drawRows(true);
 };
 el('ltCards').onclick=e=>{
  const b=e.target.closest('button');if(!b)return;
  const a=b.dataset,item=get(a.detail||a.edit||a.cancel||a.remove);if(!item)return;
  if(a.remove&&question===item.id){question=null;jobs.remove(item);return}
  question=a.remove?item.id:null;focus=item.id;
  if(a.edit){back();api.edit(jobs.current(item));return}
  if(a.cancel)jobs.cancel(item);
  drawRows(true);
 };
 const unsubscribe=jobs.subscribe(update);
 root.querySelector('#lmLaunch').onclick=()=>{const d=api.get();deploy(d.world,d)};
 root.querySelector('#lmFit').onclick=()=>fitNow(api.get());
 root.querySelector('#lmQueueAdd').onclick=()=>add(false);
 root.querySelector('#lmTrials').onclick=()=>open();
 root.querySelector('#lmGuide').onclick=()=>guide();
 update();
 return {key(e){
   if(!overlay.hidden){return true}
   if(area.hidden&&fleet.hidden)return false;
   if(e.key==='Escape'){
    if(fleet.querySelector('#ldClose')){e.preventDefault();fleet.querySelector('#ldClose').click();return true}
    if(fleet.querySelector('#lfCompare:not([hidden]),#lfInfo:not([hidden]),#lfLapPrefs:not([hidden]),#lfCalculating:not([hidden])'))return true;
    e.preventDefault();if(!fleet.hidden)closeFleet();else back();
   }
   return true;
  },dispose(){
   if(closed)return;closed=true;unsubscribe();cancelLaunch?.();offFleet?.();offGuide?.();
   overlay.remove();area.remove();fleet.remove();
  }};
}
