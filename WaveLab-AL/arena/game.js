(()=>{
'use strict';
const $=id=>document.getElementById(id),canvas=$('space'),panel=$('panel'),menu=$('actions'),deck=$('deck');
const M=ArenaModel,world=arenaWorld(canvas),limit=60;
const names=['平面型','集光型','通信型'],pad=n=>String(n).padStart(2,'0'),mm=x=>x.toFixed(2)+' mm';
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const small=()=>innerWidth<=700||innerHeight<580;
const flags={waves:true,paths:true,targets:true,forces:true,grid:true,links:[]};
const levels=M.missions.map(m=>({m,units:[],selected:null,t:0,serial:0,play:false,radio:true,round:0,exchanges:0}));
let board=levels[0],started=false,speed=480,batch=1,armed=null,child=null,worker=null,busy=false,timeout,toastTimer;
const active=()=>board.units.find(u=>u.id===board.selected);
const done=u=>board.t>=Math.min(u.result.time,board.m.duration);
const verdict=u=>!done(u)?'飛行中':u.result.passed?'通過':u.result.reached?'逸脱':'時間切れ';
const lockName=n=>['固定なし','第1層固定','第2層固定','全層固定'][n];
const token='luna-'+Math.random().toString(36).slice(2)+'-';
const key='luna60-arena-v1';
let persist=true,tree=[],cleared=[],cleanInspector=null;
const presets=M.archive.map(a=>({id:'base'+a.missionId,name:'課題 '+pad(a.missionId)+'　'+a.name,h:a.h,locks:0,parent:null,kind:0}));
presets.push({id:'studio',name:'旧設計工房　学習2層',h:StudioWeights,locks:0,parent:null,kind:0});
function toast(s,ms=2800){
 clearTimeout(toastTimer);$('toast').textContent=s;$('toast').hidden=false;
 toastTimer=setTimeout(()=>$('toast').hidden=true,ms);
}
function update(){
 flags.links=board.radio?School.neighbours(board.units):[];
 world.update(board.m,board.units,board.selected,flags);
}
// A generation may be in flight when the user opens an editor. Discard that
// request and recompute on resume so newly locked cells can never be replaced.
function freezeForEdit(){if(busy)cancelWork()}
function hideMenu(){menu.hidden=true}
function leaveInspector(){if(cleanInspector){cleanInspector();cleanInspector=null}}
function close(){leaveInspector();if(panel.open)panel.close();hideMenu()}
function on(id,f){$(id).onclick=f}
function modal(caption,title,html,style=''){
 leaveInspector();freezeForEdit();hideMenu();panel.className=style;
 $('inside').innerHTML='<div class="cap">'+caption+'</div><div class="row"><h1 id="title">'+title+'</h1>'+
 (started||voyage.live?'<button class="quiet quit" id="x" aria-label="閉じる">×</button>':'')+'</div>'+html;
 if(started||voyage.live)on('x',close);
 if(!panel.open)panel.showModal();
 panel.scrollTop=0;
}
panel.oncancel=e=>{e.preventDefault();if(started||voyage.live)close()};
panel.onclick=e=>{if(e.target===panel&&(started||voyage.live))close()};
const row=(k,v)=>'<div class="def"><span>'+k+'</span><b>'+v+'</b></div>';
const btn=(id,label,style='')=>'<button id="'+id+'" class="'+style+'">'+label+'</button>';
function emblem(m){
 const x=[0,58,24,66][m.id],y=[0,13,22,17][m.id],r=14-m.id*2;
 return '<svg viewBox="0 0 88 72" fill="none" stroke="#6293b7"><path d="M1 53L48 31L86 50L39 71ZM20 44L58 62M67 41L21 62" opacity=".55"/>'+
 '<path d="M42 52L'+x+' '+y+'" stroke-dasharray="3 3" stroke="#76f9e4"/><ellipse cx="'+x+'" cy="'+y+'" rx="'+r+'" ry="'+(r*.46)+'" stroke="#65ffdb" stroke-width="2.5"/>'+
 '<path d="M28 52L42 45L56 52L42 59Z" fill="#9ed6ff54" stroke="#9bd8ff"/><path d="M42 66l'+(-.38*m.angle)+' -14" stroke="#85ccff" stroke-width="3"/></svg>';
}
function design(back,seed){
 modal('LUNA 60　/　TETHERS','紐の設計室','<div id="lm"></div>','loom');
 cleanInspector=mountLoom($('lm'),back,seed);
}
function sense(back,view='chain',world='earth',unit=active()){
 sensingLab({modal,back,design,show:showWaves,unit,view,world,attach:f=>cleanInspector=f});
}
function fieldLab(state){
 modal('LUNA 60　/　FIELD RESPONSE','場を読む飛行','<div id="fd"></div>','fdLab');
 const probe=(r,s)=>showWaves({h:r.h},{angle:r.angle,watts:r.watts,initialH:null},()=>fieldLab(s));
 cleanInspector=mountFieldLab($('fd'),{back:environments,probe},state);
}
function navigationLab(){
 modal('LUNA 60　/　NAVIGATION','光で位置を知る','<div id="nv"></div>','nvLab');
 cleanInspector=mountNavigation($('nv'),environments);
}
function open097(back){
 modal('LUNA 60　/　EVOLUTION LAB','太陽周回 #097　自由回転','<div id="sunView"></div>','evLab');
 cleanInspector=mountSunView($('sunView'),back);
}
function environments(){
 modal('LUNA 60　/　WAVE LAB','実験環境を選ぶ',
  '<div class="orbCards"><button id="earthRoute"><i class="orbEarth"></i><span>地球周回<small>高度 550 km</small></span></button><button id="sunRoute"><i class="orbSun"></i><span>太陽周回<small>距離 1 au</small></span></button></div>'+
  '<small>周回環境には、育てた個体や保存した重みを投入できます。</small>'+
  '<button id="sunStart"><svg viewBox="0 0 48 48" fill="none" stroke="#ffcc80" stroke-width="1.5"><circle cx="24" cy="24" r="15" stroke-dasharray="3 4"/><path d="M7 31L24 9L42 30L25 39Z M7 31L26 26L42 30 M24 9L26 26L25 39" stroke="#75efda"/><circle cx="40" cy="14" r="3" fill="#ffcc80"/></svg><span><b>太陽周回 #097　自由回転</b><small>8形態の進化　／　外乱と軌道のずれ</small></span>›</button>'+
  '<button id="evoStart"><svg viewBox="0 0 48 48" fill="none" stroke="#90f6e2" stroke-width="1.5"><path d="M5 28L23 7L43 25L24 41Z M23 7L24 41 M5 28L27 23L43 25 M12 32L23 7L35 32"/><circle cx="23" cy="7" r="3" fill="#ffcb76"/></svg><span><b>Evolution Lab　太陽光で進化</b><small>世代をたどる　／　自動探索・周回試験</small></span>›</button>'+
  '<button id="navStart"><svg viewBox="0 0 48 42" fill="none" stroke="#71edda" stroke-width="1.5"><circle cx="23" cy="20" r="10"/><circle cx="23" cy="20" r="18" stroke-opacity=".4"/><path d="M23 0v14M23 26v16M3 20h14m12 0h15"/><circle cx="32" cy="11" r="3" fill="#ffbe70" stroke="none"/></svg><span><b>光で位置を知る</b><small>明暗・記憶・紐の視差・自然光での周回</small></span>›</button>'+
  '<button id="fieldStart"><i></i><span><b>場を読む飛行</b><small>単体の学習　／　電磁場を見て進み方を変える</small></span>›</button>'+
  '<button id="loomStart"><svg viewBox="0 0 48 40"><path d="M4 11L25 2L44 11L44 29L23 38L4 29ZM4 11L23 20L44 11M23 20V38M4 29L25 20L44 29M25 20V2"/><g fill="#bafff3"><circle cx="4" cy="11" r="2.5"/><circle cx="23" cy="20" r="2.5"/><circle cx="44" cy="11" r="2.5"/><circle cx="23" cy="38" r="2.5"/></g></svg><span><b>紐の設計室</b><small>自由に結ぶ　／　姿勢を変えて周回実験</small></span>›</button>'+
  '<div class="row equal minor">'+btn('stringsStart','紐の群れ')+btn('senseStart','群れの測位')+btn('traceStart','電磁波の痕跡')+'</div>'+
  '<h2>無重力でリングに挑戦</h2><small>真空　／　60 GHz　／　1体につき 2 W</small><div class="list">'+
  levels.map(({m,units})=>'<button data-level="'+m.id+'">'+emblem(m)+'<span><small class="cap">0'+m.id+'　'+['','BASIC','SHIFT','PRECISION'][m.id]+'</small><strong>'+m.name+'</strong><small>入射 '+m.angle+'°　許容 '+m.radius+' mm</small></span><em class="pass">'+
  (cleared.includes(m.id)?'✓ 達成':units.length?units.length+' 体':'挑戦　›')+'</em></button>').join('')+
  '</div><small>姿勢固定の数値実験。制限時間は40分、リングまでの高さは200 mm。入射角は ＋Z から ＋X 方向が正です。</small>','start');
 on('sunStart',()=>open097(environments));
 on('evoStart',()=>{
  modal('LUNA 60　/　SOLAR EVOLUTION','Evolution Lab　太陽光で進化','<div id="evo"></div>','evLab');
  cleanInspector=mountEvolution($('evo'),environments,()=>open097(()=>{environments();$('evoStart').click()}));
 });
 on('navStart',navigationLab);
 on('fieldStart',()=>fieldLab());
 on('loomStart',()=>design(environments));
 on('stringsStart',()=>sense(environments,'bundle'));on('senseStart',()=>sense(environments));on('traceStart',()=>sense(environments,'trace'));
 for(const id of ['earth','sun'])on(id+'Route',()=>voyage.setup(id));
 for(const b of panel.querySelectorAll('[data-level]'))b.onclick=()=>{
  cancelWork();close();disarm();board=levels[+b.dataset.level-1];started=true;
  $('hud').hidden=false;
  const m=board.m;
  $('sector').textContent='LUNA 60　/　'+pad(m.id);
  $('name').textContent=m.name;
  $('objective').textContent='60 GHz　'+m.angle+'°　／　許容 '+m.radius+' mm';
  update();world.home();
  if(!board.units.length)showDeck();
 };
}
function solve(u,h){
 u.h=h.slice();u.result=M.solve(u.h,board.m,u.p);
}
function relaunch(){
 cancelWork();close();disarm();
 board.t=0;board.play=board.units.length>0;
 if(small())hideDeck();
 update();
}
function cancelWork(){
 if(worker){worker.terminate();worker=null}
 clearTimeout(timeout);busy=false;
}
function prepare(){
 return {missionId:board.m.id,radio:board.radio,units:board.units.map(u=>({
  id:u.id,p:u.p,h:u.h,kind:u.kind,locks:u.locks,generation:u.generation,active:u.learning&&!u.result.passed&&u.locks!==3
 }))};
}
function next(){
 const data=prepare(),round=board.round;
 busy=true;
 function commit(changes){
  busy=false;board.round++;
  let adopted=0;
  for(const a of changes){
   const u=board.units.find(o=>o.id===a.id);
   u.generation++;u.trained=true;u.source=a.source;
   if(a.source){adopted++;u.received++}
   solve(u,a.h);u.curve.push(u.result.error);Chronicle.log(u,a);
  }
  board.exchanges+=adopted;board.t=0;
  if(adopted)toast('通信型 '+adopted+' 体が仲間の重みを採用',1600);
  update();
 }
 const fallback=()=>{timeout=setTimeout(()=>commit(School.evolve(data)),0)};
 try{
  if(!worker){
   const js=['physics','plate','model','school'].map(id=>$(id).textContent).join('\n')+
    '\nonmessage=e=>postMessage(School.evolve(e.data));';
   const url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}));
   try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
  }
  const current=worker;
  current.onmessage=e=>{if(current===worker&&board.round===round)commit(e.data)};
  current.onerror=e=>{e.preventDefault();if(current===worker){current.terminate();worker=null;fallback()}};
  current.postMessage(data);
 }catch{fallback()}
}
function learn(all){
 const list=all?board.units:[active()];
 const eligible=list.filter(u=>u&&u.locks!==3);
 if(!eligible.length){close();toast('全層固定です。スキルツリーで固定を変更してください');return}
 for(const u of eligible){u.learning=true;u.until=u.generation+50}
 close();
 if(board.t>=board.m.duration&&!busy){
  if(eligible.every(u=>u.result.passed))relaunch();
  else next();
 }
 board.play=true;
 if(small())hideDeck();
 toast('連続学習　'+eligible.length+' 体　／　1世代に4案ずつ試験',1800);
}
function finish(){
 const candidates=board.units.filter(u=>u.learning);
 for(const u of candidates)if(u.result.passed||u.generation>=u.until)u.learning=false;
 if(candidates.some(u=>u.learning))next();
 else{
  board.play=false;
  if(candidates.length&&!candidates.every(u=>u.result.passed))toast('50世代で区切りました。追加学習や重みの変更ができます');
 }
}
function advance(dt){
 if(!board.play||busy||panel.open||!menu.hidden||!$('sculpt').hidden)return;
 const prev=board.t;
 board.t=Math.min(board.m.duration,board.t+dt*speed);
 const first=board.units.find(u=>u.result.passed&&prev<u.result.time&&done(u));
 if(first&&!board.units.some(u=>u.result.passed&&prev>=u.result.time)){
  if(!active()?.result.passed){board.selected=first.id;update()}
  if(!cleared.includes(board.m.id)){cleared.push(board.m.id);save()}
  toast('リング通過　#'+pad(first.id)+'　誤差 '+mm(first.result.error),2300);
 }
 if(board.t>=board.m.duration)finish();
}
function toggle(){
 freezeForEdit();close();
 if(board.t>=board.m.duration&&!busy&&!board.play)relaunch();
 else board.play=!board.play;
}
function status(){
 const u=active(),n=board.units.length,k=board.units.filter(a=>done(a)&&a.result.passed).length;
 const count=board.units.filter(a=>a.learning).length;
 const learned=board.units.filter(a=>a.generation||a.trained).length;
 const tag=$('tag');tag.hidden=!u||armed!==null;
 $('score').innerHTML='通過 '+k+' / '+n+'<small>'+(count?'学習中 '+count+' 体':n?'未学習 '+(n-learned)+' 体':'個体を投入')+'</small>';
 $('time').hidden=!u;
 $('instruct').textContent=armed!==null?'投入する位置をタップ　×'+batch:!u?'個体をドラッグして投入　／　右上からメニュー':!board.play&&board.t>=board.m.duration?
  k?'個体を選択して重みを保存　／　次のお題へ':'個体を選んで学習　／　右上から全体を学習':count?'':'個体を選択して学習　·　背景をドラッグで回転';
 if(!u)return;
 const p=world.project(M.at(u.result,board.t).p);
 tag.hidden=tag.hidden||p.x==null||p.x<0||p.x>innerWidth||p.y<0||p.y>innerHeight;
 if(!tag.hidden){
  tag.style.left=Math.min(innerWidth-157,Math.max(8,p.x+26))+'px';
  tag.style.top=Math.min(innerHeight-132,Math.max(85,p.y-69))+'px';
  tag.className=done(u)?u.result.passed?'good':'miss':'';
  tag.innerHTML='#'+pad(u.id)+'　'+names[u.kind]+'　G'+u.generation+'<b>'+verdict(u)+(done(u)?'　'+mm(u.result.error):'')+'</b>';
 }
 const t=Math.floor(board.t);
 $('clock').textContent=pad(Math.floor(t/60))+':'+pad(t%60)+' / 40:00';
 $('rate').textContent='×'+speed;
 $('epoch').textContent=busy?'探索中':(board.play?'▶ ':'Ⅱ ')+(count?'学習 ':'試験 ')+'G'+board.round;
 $('time').querySelector('s').style.width=100*board.t/board.m.duration+'%';
}
let last=performance.now();
function frame(now){
 const dt=Math.max(0,Math.min(.25,(now-last)/1000));last=now;
 if(voyage.live)voyage.frame(dt);
 else if($('sculpt').hidden){
  if(started)advance(dt);
  world.frame(board.t);
  if(started)status();
 }
 requestAnimationFrame(frame);
}

function layout(x,y){
 const pos=world.dropPoint(x,y);
 if(!pos)return [];
 const list=[],cols=batch===1?1:batch===5?3:4,rows=Math.ceil(batch/cols);
 const existing=board.units.map(u=>u.p);
 for(let j=0;j<batch;j++){
  const row=Math.floor(j/cols),columns=Math.min(cols,batch-row*cols);
  const X=pos[0]+72*(j%cols-(columns-1)/2),Y=pos[1]+72*(row-(rows-1)/2);
  for(let i=0;i<500;i++){
   const r=72*Math.ceil(Math.sqrt(i)/2),theta=i*2.399963;
   const p=[X+r*Math.cos(theta),Y+r*Math.sin(theta),0];
   if(existing.some(q=>Math.abs(q[0]-p[0])<54&&Math.abs(q[1]-p[1])<54))continue;
   list.push(p);existing.push(p);break;
  }
 }
 return list;
}
function disarm(){armed=null;canvas.classList.remove('armed');world.preview([])}
function arm(kind){
 close();armed=kind;canvas.classList.add('armed');
 if(small())hideDeck();
}
function drop(x,y,kind){
 const positions=layout(x,y);disarm();
 if(document.elementFromPoint(x,y)!==canvas){toast('3D空間の中にドロップしてください');return}
 if(positions.length!==batch){toast('台が見える角度まで視点を戻してください');return}
 if(batch+board.units.length>limit){toast('上限は60体です。投入数を減らすか個体を回収してください');return}
 for(const p of positions){
  const skill=typeof kind==='object'?kind:null,id=++board.serial;
  const u={id,kind:skill?skill.kind:kind,p,generation:0,source:null,received:0,learning:false,locks:skill?.locks||0,
   parent:skill?.id||null,trained:!!skill};
  solve(u,skill?skill.h:M.seed(id,kind));
  u.initial=u.result.error;u.curve=[u.initial];Chronicle.begin(u,board.m);board.units.push(u);
 }
 board.selected=board.units[board.units.length-batch].id;
 relaunch();world.fit();if(board.units.length>batch)toast(batch+' 体を追加　全員を出発点から再試験',1600);
}
function preview(x,y){world.preview(document.elementFromPoint(x,y)===canvas?layout(x,y):[])}
function detach(){
 if(child&&!child.closed)child.close();
 child=null;
}
function hideDeck(){
 detach();deck.hidden=true;document.body.classList.remove('library');
}
function showDeck(){
 close();disarm();detach();deck.hidden=false;document.body.classList.add('library');
 deck.style.cssText='';arenaDeck(deck,api);
}
function pop(){
 const tab=window.open('','_blank','popup,width=300,height=500');
 if(!tab){toast('別窓がブロックされました。画面内でドラッグできます');return}
 child=tab;deck.hidden=true;document.body.classList.remove('library');
 const d=tab.document;d.title='LUNA 60　個体ライブラリ';d.documentElement.lang='ja';
 const sheet=d.createElement('style');sheet.textContent=$('skin').textContent;d.head.append(sheet);
 d.body.className='popup';arenaDeck(d.body,api);
 tab.addEventListener('pagehide',()=>{if(tab===child)child=null});
}
let nativeDrag=false;
const api={token,count:()=>batch,setCount:n=>{batch=n;disarm()},pop,dock:showDeck,hide:hideDeck,
 arm,drop,preview,clear:()=>world.preview([]),native:v=>{nativeDrag=v;if(!v)world.preview([])},skills:()=>skills(null)};
canvas.ondragover=e=>{if(nativeDrag){e.preventDefault();e.dataTransfer.dropEffect='copy';preview(e.clientX,e.clientY)}};
canvas.ondragleave=api.clear;
canvas.ondrop=e=>{
 e.preventDefault();const s=e.dataTransfer.getData('text/plain');api.native(false);
 if(s.startsWith(token)&&/^[012]$/.test(s.slice(token.length)))drop(e.clientX,e.clientY,+s.slice(-1));
};
window.addEventListener('pagehide',()=>{detach();cancelWork()});
window.addEventListener('resize',()=>{deck.style.cssText='';hideMenu()});

// An immutable preset can have several children. Applying one copies its two
// masks and lock bits into a fresh trial, without editing the parent record.
const allSkills=()=>presets.concat(tree);
function save(){
 try{localStorage.setItem(key,JSON.stringify({tree,cleared}));persist=true}
 catch{persist=false;toast('ブラウザ保存が使えません。JSONで書き出してください')}
}
function normalize(a,id,parent){
 if(!School.valid(a.h)||typeof a.name!=='string'||![0,1,2,3].includes(a.locks)||![0,1,2].includes(a.kind))throw Error('対応する重みではありません');
 const trace=Chronicle.validate(a.trace);
 return Object.freeze({id,parent,...(trace?{trace}:{}),h:Object.freeze(a.h.slice()),kind:a.kind,name:a.name.trim().slice(0,28)||'自作',locks:a.locks});
}
function parseTree(entries,prior=[]){
 if(!Array.isArray(entries)||entries.length+prior.length>96)throw Error('自作プリセットは96件までです');
 const ids=new Map(presets.map(a=>[a.id,a.id]));
 return entries.map((a,i)=>{
  if(typeof a.id!=='string'||ids.has(a.id)||a.parent!==null&&!ids.has(a.parent))throw Error('分岐情報が不正です');
  const id='user'+(i+1+prior.length);
  ids.set(a.id,id);return normalize(a,id,ids.get(a.parent)||null);
 });
}
try{
 const stored=JSON.parse(localStorage.getItem(key));
 if(stored){tree=parseTree(stored.tree);cleared=stored.cleared.filter(n=>[1,2,3].includes(n))}
}catch{persist=false}
function record(a,parent){
 if(tree.length>=96)throw Error('保存上限です。ツリーを書き出してから確認してください');
 const trace=a.session?.events.length?a.session:undefined;
 const entry=normalize({...a,trace},'user'+(tree.length+1),parent);
 tree.push(entry);save();return entry;
}
function download(){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify({format:'luna-skills-1',tree})],{type:'application/json'}));
 a.download='LUNA60-skills.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
}
function apply(u,s){
 u.parent=s.id;u.locks=s.locks;u.trained=true;u.learning=false;u.generation=0;u.source=null;
 solve(u,s.h);u.received=0;u.curve=[u.result.error];Chronicle.begin(u,board.m);board.selected=u.id;
 relaunch();toast('#'+pad(u.id)+' に「'+s.name+'」を適用');
}
function locks(n){
 return '<div class="pills">'+['固定なし','第1層','第2層','両方'].map((label,i)=>'<button data-lock="'+i+'" aria-pressed="'+(n===i)+'">'+label+'</button>').join('')+'</div>';
}
function skills(u,selected=u?.parent||presets[0].id){
 const nodes=allSkills(),current=nodes.find(a=>a.id===selected)||nodes[0];
 const r=M.solve(current.h,board.m);
 const branches=parent=>nodes.filter(a=>a.parent===parent).map(a=>'<div class="branch"><button data-skill="'+a.id+'" aria-pressed="'+(a===current)+'"><span>'+escape(a.name)+'</span><small>'+lockName(a.locks)+'</small></button>'+branches(a.id)+'</div>').join('');
 modal('LUNA 60　/　SKILLS','スキルツリー',
  '<p>'+(u?'#'+pad(u.id)+' '+names[u.kind]+' に適用します。個体の通信機能はそのままです。':'保存した個体を選び、次に投入位置をタップします。')+'</p>'+
  '<div class="tree">'+branches(null)+'</div><div class="gene"><canvas id="map" width="220" height="108"></canvas><span><b>'+escape(current.name)+'</b><small>'+lockName(current.locks)+'　／　'+names[current.kind]+'</small>'+
  '<span class="'+(r.passed?'pass':'miss')+'">予測 '+(r.passed?'通過':'失敗')+'　'+mm(r.error)+'</span></span></div>'+
  '<div class="row equal">'+btn('apply',u?'この個体に適用':'空間に投入 ×'+batch,'ok')+btn('fork','枝を作る')+'</div>'+
  '<div class="row equal minor">'+btn('skillLog','学習の経緯')+btn('skillFlight','周回環境に投入')+'</div>'+
  (u?'<div class="row equal">'+btn('saveAs','今の個体を保存・固定')+'</div>':'')+
  '<hr><div class="row equal minor">'+btn('import','JSON 読込')+btn('export','ツリーを書出')+btn('edit','自由造形')+'</div><small class="storage">'+
  (persist?'自作 '+tree.length+' / 96 件　このブラウザに自動保存':'一時保存中。書き出して保管してください。')+'</small>');
 for(const b of panel.querySelectorAll('[data-skill]'))b.onclick=()=>skills(u,b.dataset.skill);
 panel.querySelector('[data-skill][aria-pressed=true]').scrollIntoView({block:'nearest'});
 drawMasks(current.h);
 on('apply',()=>u?apply(u,current):arm(current));
 on('fork',()=>editSkill(current,u,false));
 on('skillLog',()=>showLog(current,()=>skills(u,selected)));
 on('skillFlight',()=>voyage.setup('earth',current));
 if(u)on('saveAs',()=>editSkill(u,u,true));
 on('edit',sculpt);
 on('export',download);
 on('import',()=>{
  const f=$('file');f.value='';f.onchange=async()=>{
   if(!f.files.length)return;
   try{
    if(f.files[0].size>8000000)throw Error('最大8 MBです');
    const a=JSON.parse(await f.files[0].text());
    let id;
    if(a.format==='clay-1'&&a.mode==='plate'){
     id=record({name:'造形ラボ '+(tree.length+1),h:a.data.h,kind:0,locks:0},null).id;
    }else if(a.format==='luna-skills-1'){
     const added=parseTree(a.tree,tree);
     tree=tree.concat(added);save();id=added.at(-1)?.id;
    }else throw Error('造形ラボの個体、またはツリーのJSONを選んでください');
    skills(u,id);
   }catch(e){panel.querySelector('.storage').textContent='読込失敗　'+e.message}
  };f.click();
 });
}
function drawMasks(h){
 const c=$('map').getContext('2d');
 for(let l=0;l<2;l++)for(let y=0;y<16;y++)for(let x=0;x<16;x++){
  const v=h[ClayPlate.idx(x,y,l)];
  c.fillStyle='hsl('+(l?39:173)+',75%,'+(v*68+10)+'%)';
  c.fillRect(4+112*l+x*6,98-y*6,5.6,5.6);
 }
}
function editSkill(src,u,live){
 const parent=live?u.parent:src.id,old=allSkills().find(a=>a.id===parent);
 const name=live?names[u.kind]+' #'+pad(u.id)+' G'+u.generation:src.name.slice(0,20)+'・分岐';
 let mask=src.locks;
 modal('SKILLS　/　NEW BRANCH',live?'現在の重みを保存':'派生プリセットを作る',
  '<p>親　'+escape(old?.name||'新規')+'<br>親の重みを保存したまま、次の学習で固定する層を選べます。</p>'+
  '<label>プリセット名<input id="skillname" maxlength="28" value="'+escape(name)+'"></label>'+
  '<div class="gene"><canvas id="map" width="220" height="108"></canvas><small>左が第1層、右が第2層。<br>明るい箇所ほど厚いセルです。</small></div>'+
  '<h2>学習・受信で固定する層</h2>'+locks(mask)+'<small>両方を固定すると再現専用になります。別の重みを明示的に適用すると固定設定も置き換わります。</small>'+
  '<div class="row equal">'+btn('cancelSave','戻る')+btn('keep',live?'保存して設定':'枝を保存','ok')+'</div><p id="error"></p>');
 drawMasks(src.h);
 for(const b of panel.querySelectorAll('[data-lock]'))b.onclick=()=>{
  mask=+b.dataset.lock;for(const other of panel.querySelectorAll('[data-lock]'))other.setAttribute('aria-pressed',other===b);
 };
 on('cancelSave',()=>skills(u,parent));
 on('keep',()=>{
  try{
   if(live)freezeForEdit();
   const entry=record({...src,name:$('skillname').value,locks:mask},parent);
   if(live){u.parent=entry.id;u.locks=mask;if(mask===3)u.learning=false}
   skills(u,entry.id);
  }catch(e){$('error').textContent=e.message}
 });
}

async function sculpt(){
 close();hideDeck();$('sculpt').hidden=false;
 let f=$('sculpt').querySelector('iframe');
 if(f)return;
 $('take').disabled=true;
 try{
  const bytes=Uint8Array.from(atob(sculptSource),c=>c.charCodeAt(0));
  let src=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'))).text();
  for(const k of ['three','physics','plate'])src=src.replace('__'+k.toUpperCase()+'__',()=>$(k).textContent);
  f=document.createElement('iframe');f.title='造形ラボ';f.onload=()=>{const w=f.contentWindow;if(w.clay?.state().mode==='swarm')w.document.getElementById('plate').click();$('take').disabled=false};
  f.srcdoc=src;$('sculpt').append(f);
 }catch{$('sculpt').hidden=true;toast('造形ラボの個体JSONから読み込んでください')}
}
on('back',()=>{$('sculpt').hidden=true});
on('take',()=>{
 const win=$('sculpt').querySelector('iframe').contentWindow,s=win.clay.state();
 if(s.mode!=='plate'){win.document.getElementById('plate').click();$('take').textContent='この個体を取り込む';return}
 $('sculpt').hidden=true;
 try{
  const a=record({name:'造形 '+(tree.length+1),h:s.data.h,kind:0,locks:0},null);
  skills(null,a.id);
 }catch(e){toast(e.message)}
});
function speedDialog(){
 modal('PLAYBACK　/　40 MIN','時間の速さ',
  '<p>計算上の40分を、現在の倍率で約 '+(2400/speed).toFixed(1)+' 秒で再生します。倍率は判定に影響しません。</p>'+
  '<div class="pills">'+[1,60,240,480,1200,2400,4800].map(v=>'<button data-speed="'+v+'" aria-pressed="'+(v===speed)+'">×'+v+'</button>').join('')+'</div>'+
  '<div class="row equal">'+btn('again','最初から')+btn('toggle',board.play?'一時停止':'再生','ok')+'</div>');
 for(const b of panel.querySelectorAll('[data-speed]'))b.onclick=()=>{speed=+b.dataset.speed;close()};
 on('again',relaunch);on('toggle',toggle);
}
function chart(u){
 const data=u.curve,radius=board.m.radius,top=Math.max(radius,...data);
 const X=i=>8+344*i/Math.max(1,data.length-1),Y=error=>85-76*error/top;
 const coords=data.map((v,i)=>X(i)+','+Y(v)).join(' ');
 return '<h2>学習ごとの誤差</h2><svg viewBox="0 0 360 92" width="100%" role="img" aria-label="重みを適用してからの世代別誤差">'+
  '<rect x="8" y="'+Y(radius)+'" width="344" height="'+(85-Y(radius))+'" fill="#79ffe217"/>'+
  '<path d="M8 '+Y(radius)+'h344" stroke="#ffc674" stroke-dasharray="5 4"/>'+
  '<polyline points="'+coords+'" fill="none" stroke="#73f4d9" stroke-width="2.4"/>'+
  '<circle cx="'+X(data.length-1)+'" cy="'+Y(data.at(-1))+'" r="3" fill="#73f4d9"/></svg>'+
  row('G0　'+mm(data[0]),'G'+u.generation+'　'+mm(data.at(-1)))+
  '<small>橙の線は許容 '+radius+' mm。学習を続けるとグラフが伸びます。重みを適用するとG0から再比較します。</small>';
}
function details(u){
 const r=u.result,l=r.load;
 modal('SPECIMEN　/　'+pad(u.id),names[u.kind]+'　'+verdict(u),
  '<div class="row equal minor">'+btn('optical','波と力を3Dで見る','ok')+btn('history','学習の経緯')+'</div>'+
  '<div class="row equal minor">'+btn('toOrbit','この個体を周回環境に投入　↗')+'</div>'+
  '<p>重みが電磁波の出射方向を変え、入射と出射の運動量の差が個体に働きます。</p>'+
  row('入射 / 吸収',l.hit.toFixed(3)+' / '+l.abs.toFixed(3)+' W')+
  row('透過 / 反射',l.out.toFixed(3)+' / '+l.reflect.toFixed(3)+' W')+
  row('未解像の散乱',l.scatter.toFixed(3)+' W')+
  row('力 XYZ（nN）',l.force.map(x=>x.toFixed(3)).join(' ／ '))+
  row('目標 XYZ（mm）',board.m.target.join(' ／ '))+
  row('通過面での偏差（予測）',r.reached?mm(r.error):'時間内に未到達')+
  row('投入時の偏差',mm(u.initial))+row('探索した候補',u.generation*School.attempts+' 案')+
  row('重みの親',escape(allSkills().find(a=>a.id===u.parent)?.name||'初期状態'))+
  row('固定',lockName(u.locks))+(u.kind===2?row('仲間の重みを採用',u.received+' 回'+(u.source?'　直近 #'+u.source:'')):'')+
  '<div class="row equal">'+btn('genes','スキルツリー')+btn('study','個体を学習','ok')+'</div>'+chart(u));
 on('genes',()=>skills(u));on('study',()=>learn(false));
 on('history',()=>showLog(u,()=>details(u)));
 on('optical',()=>showWaves(u,{mission:board.m,t:board.t,angle:board.m.angle,watts:board.m.watts},()=>details(u)));
 on('toOrbit',()=>voyage.setup('earth',u));
}
function showLog(u,back){
 modal('LUNA 60　/　LEARNING','学習の経緯','<button id="logBack" class="minor">‹　戻る</button><div id="trace"></div>','journal');
 on('logBack',back);
 Chronicle.render($('trace'),u,allSkills(),escape);
}
function showWaves(u,opts,back){
 modal('LUNA 60　/　DIFFRACTION','電磁波が力に変わるまで',
  '<button id="waveBack" class="minor">‹　戻る</button><div id="waveInspector"></div>','inspector');
 on('waveBack',back);
 cleanInspector=inspectWaves($('waveInspector'),{h:u.h,id:u.id,initialH:Chronicle.original(u.sourceUnit||u,allSkills()),...opts});
}
function results(){
 const winners=board.units.filter(u=>u.result.passed&&done(u)),unique=new Set(winners.map(u=>JSON.stringify(u.h)));
 modal('TRIAL　/　G'+board.round,'個体の記録',
  row('今回の通過',winners.length+' / '+board.units.length+' 体')+row('通過した重みの種類',unique.size+' 種')+
  row('通信による採用（累計）',board.exchanges+' 回')+
  '<div class="results list">'+board.units.slice().sort((a,b)=>a.result.error-b.result.error).map(u=>
   '<button data-unit="'+u.id+'"><span>#'+pad(u.id)+'　'+names[u.kind]+'<small>G'+u.generation+' ・ '+lockName(u.locks)+'</small></span><em class="'+(done(u)?u.result.passed?'pass':'miss':'')+'">'+
   verdict(u)+'<br>'+(done(u)?'':'予測 ')+mm(u.result.error)+'</em></button>').join('')+'</div>'+
  '<small>個体を選ぶと詳細と重みを確認できます。同じ重みの複製も通過数に含みます。</small>');
 for(const b of panel.querySelectorAll('[data-unit]'))b.onclick=()=>{board.selected=+b.dataset.unit;update();details(active())};
}
function settings(){
 const options={waves:'入射波',paths:'軌跡',targets:'リング',forces:'力',grid:'格子'};
 modal('LAB　/　OPTIONS','表示と実験条件','<div class="pills">'+Object.entries(options).map(([k,v])=>'<button data-flag="'+k+'" aria-pressed="'+flags[k]+'">'+v+'</button>').join('')+
  '</div><div class="row equal">'+btn('radio','通信型の共有　'+(board.radio?'ON':'OFF'))+btn('resetView','視点を戻す')+'</div>'+
  '<h2>何を計算している？</h2><p>10 g、姿勢固定の2層位相板を静止状態から照射。青は入射方向の模式図、橙は力、破線は目標と予測です。リング判定は重心で行います。各個体は独立した照射試験で、遮蔽や衝突は含みません。</p>'+
  '<h2>何を学習している？</h2><p>1世代ごとに4案を計算し、通過面での誤差が小さい厚み分布で再試験します。通過した個体は保存用に学習を止めます。50世代で再開を選べます。個体の追加や重みの適用で全員が再出発します。</p>'+
  '<p>紫の通信型だけが出発面で106 mm以内の仲間と候補を交換します。固定層を守って再評価し、改善した場合に採用します。通信は論理モデルです。電波の伝搬や製造過程は含みません。</p>'+
  '<small>ドラッグで回転、Shift＋ドラッグで移動、ホイールかピンチで拡大。右クリック・長押しで操作。Space で再生、L で個体ライブラリ。</small>');
 for(const b of panel.querySelectorAll('[data-flag]'))b.onclick=()=>{
  const k=b.dataset.flag;flags[k]=!flags[k];b.setAttribute('aria-pressed',flags[k]);update();
 };
 on('radio',()=>{board.radio=!board.radio;update();settings()});
 on('resetView',()=>{world.home();close()});
}
function context(x,y,id=null){
 if(!started||panel.open||!$('sculpt').hidden)return;
 freezeForEdit();disarm();
 if(id!==null){board.selected=id;update()}
 const u=active(),n=board.units.length;
 const entries=[];
 const item=(key,label,f,note='',primary=false)=>entries.push({key,label,f,note,primary});
 if(u){
  item('learn',u.learning?'この個体の学習を停止':'この個体を学習',()=>{if(u.learning)u.learning=false;else learn(false)},'G'+u.generation,id!==null);
  item('skills','重みを適用・スキルツリー',()=>skills(u));
  item('saveSkill','今の重みを保存・固定',()=>editSkill(u,u,true));
  item('details','個体の詳細',()=>details(u),'#'+pad(u.id));
  item('focus','個体を追う',()=>world.focus(u.id));
  entries.push(null);
 }
 item('orbital','地球・太陽周回に投入',()=>voyage.setup('earth'),'↗');
 item('loomOpen','紐の設計室',()=>design(close));
 item('sense','群れの測位・受動通信',()=>sense(close));
 item('openDeck','個体ライブラリ',showDeck,'L',!u);
 if(n){
  item('learnAll','全個体を学習',()=>learn(true),n+' 体',id===null);
  if(board.units.some(o=>o.learning))item('pauseAll','全員の学習を停止',()=>board.units.forEach(o=>o.learning=false));
  item('speed','時間の速さ',speedDialog,'×'+speed);
  item('play',board.play?'一時停止':board.t>=board.m.duration?'再試験':'再生',toggle,'Space');
  item('results','個体の記録',results);
  item('fit','全体を表示',()=>world.home());
 }else item('skills','スキルツリー',()=>skills(null));
 item('missions','実験環境を選ぶ',environments);
 item('settings','表示・通信と遊び方',settings);
 item('sculptOpen','造形ラボを開く',sculpt);
 if(u){
  entries.push(null);
  item('remove','この個体を回収',()=>{
   board.units=board.units.filter(o=>o!==u);board.selected=board.units[0]?.id??null;
   if(board.units.length)relaunch();else reset();
  },'#'+pad(u.id));
  if(n>1)item('clear','全個体を回収',()=>{
   modal('RESET','この環境を空にしますか','<p>未保存の個体を回収し、試験を最初から始めます。保存済みのツリーと達成記録は残ります。</p><div class="row equal">'+btn('no','戻る')+btn('yes','回収する','ok')+'</div>');
   on('no',close);on('yes',reset);
  });
 }
 menu.innerHTML=(u?'<div class="sub pass">#'+pad(u.id)+'　'+names[u.kind]+'　／　'+verdict(u)+'</div>':'')+
  entries.map(a=>a?'<button id="'+a.key+'" class="'+(a.primary?'primary':'')+'"><span>'+a.label+'</span><span>'+a.note+'</span></button>':'<hr>').join('');
 for(const a of entries)if(a)on(a.key,()=>{hideMenu();a.f()});
 menu.hidden=false;menu.scrollTop=0;
 menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-10))+'px';
 menu.style.top=Math.max(8,Math.min(y,innerHeight-menu.offsetHeight-10))+'px';
}
function reset(){
 cancelWork();const i=board.m.id-1;
 board=levels[i]={m:board.m,units:[],selected:null,t:0,serial:0,play:false,radio:board.radio,round:0,exchanges:0};
 showDeck();world.home();update();
}
function mainMenu(){if(!menu.hidden)hideMenu();else context(innerWidth,65)}
on('menu',mainMenu);on('time',speedDialog);
document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target)&&!$('menu').contains(e.target)&&e.target!==canvas)hideMenu()},true);
let pointer=null,longpress;
canvas.addEventListener('pointerdown',e=>{
 if(!menu.hidden){hideMenu();pointer=null;return}
 clearTimeout(longpress);if(pointer||e.button!==0){pointer=null;return}
 const x=e.clientX,y=e.clientY;
 pointer={x,y,id:e.pointerId,pick:world.pick(x,y)};
 if(e.pointerType==='touch')longpress=setTimeout(()=>{if(pointer){context(x,y,pointer.pick);pointer=null}},550);
});
canvas.addEventListener('pointermove',e=>{
 if(pointer&&Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>6){pointer=null;clearTimeout(longpress)}
 if(armed!==null&&!pointer)preview(e.clientX,e.clientY);
});
canvas.addEventListener('pointerup',e=>{
 clearTimeout(longpress);
 if(!pointer||pointer.id!==e.pointerId)return;
 const {x,y,pick}=pointer;pointer=null;
 if(armed!==null)drop(x,y,armed);
 else if(pick!=null)context(x,y,pick);
 else if(deck.hidden&&!board.units.length)showDeck();
});
canvas.addEventListener('pointercancel',()=>{clearTimeout(longpress);pointer=null});
canvas.oncontextmenu=e=>{e.preventDefault();pointer=null;context(e.clientX,e.clientY,world.pick(e.clientX,e.clientY))};
window.addEventListener('keydown',e=>{
 if(voyage.live){if(!panel.open)voyage.key(e);return}
 if(panel.open||!started||!$('sculpt').hidden||e.ctrlKey||e.metaKey||e.altKey||e.repeat)return;
 if(e.key==='Escape'){if(armed!==null)disarm();else mainMenu()}
 if(e.key.toLowerCase()==='l')showDeck();
 if(e.code==='Space'&&board.units.length){e.preventDefault();toggle()}
});
const voyage=createVoyage({modal,close,showLog,showWaves,sense,escape,allSkills,board:()=>board,levels,started:()=>started,
 begin:()=>{cancelWork();close();disarm();hideDeck();$('hud').hidden=true;$('toast').hidden=true},
 end:()=>{if(started){$('hud').hidden=false;if(!board.units.length)showDeck()}else environments()},
 environments});
window.arena={voyage,state:()=>({board,speed,batch,tree,busy,cleared,armed}),project:p=>world.project(p)};
update();environments();requestAnimationFrame(frame);
})();
