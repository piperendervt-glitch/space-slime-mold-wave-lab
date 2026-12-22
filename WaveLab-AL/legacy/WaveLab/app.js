(()=>{
'use strict';
const $=id=>document.getElementById(id), all=q=>[...document.querySelectorAll(q)], TAU=Math.PI*2, clamp=(n,a,b)=>Math.max(a,Math.min(b,n)), pct=x=>(100*x).toFixed(2)+'%', esc=s=>String(s).replace(/[<>&"]/g,'');
const icons={
 sliders:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h4m4 0h10M11 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M17 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 down:'M6 9l6 6 6-6',next:'M9 5l7 7-7 7',close:'M5 5l14 14M19 5L5 19',undo:'M9 5l-6 6 6 6M4 11h10q7 0 7 8',redo:'M15 5l6 6-6 6m5-6H10q-7 0-7 8',save:'M4 14v6h16v-6M12 3v12m-5-5 5 5 5-5',help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 5 2q-2 1-2 3m0 3v.2',
 cube:'M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10',side:'M3 15h18v4H3zM3 11h18M8 6h8',top:'M4 4h16v16H4zM4 12h16M12 4v16',
 orbit:'M4 9C-3 18 24 20 22 11q-.3-2-4-3M6 9l-3-1 1-4M15 11a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
 play:'M6 4l13 8-13 8z',pause:'M6 4h3v16H6zM15 4h3v16h-3z',stop:'M6 6h12v12H6z',
 wave:'M1 12h3l3-7 5 15 5-17 3 9h3',slice:'M3 6l14-4v16L3 22zM2 12h20M20 9l2 3-2 3',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 target:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0M12 1v4M12 19v4M1 12h4M19 12h4',
 plus:'M4 12h16M12 4v16',ban:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M6 6l12 12',eraser:'M3 13l10-10 8 8-9 9H9zM8 8l8 8M12 20h10',clear:'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
 shuffle:'M3 6h2c7 0 7 12 14 12h2m-3-3 3 3-3 3M3 18h2q3 0 5-4M14 9q2-3 5-3h2m-3-3 3 3-3 3',
 spark:'M10 4l2.2 7L19 13l-6.8 2-2.2 7-2.2-7L1 13l6.8-2zM19 1v7M15.5 4.5h7',
 compare:'M12 2v20M8 5H3v14h5M16 5h5v14h-5'
};
const icon=k=>'<svg class="svg" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="'+icons[k]+'"/></svg>';
all('[data-i]').forEach(i=>i.innerHTML=icon(i.dataset.i));
for(const b of all('button[title]'))b.setAttribute('aria-label',b.title);
const active=(k,x)=>all('[data-'+k+']').forEach(b=>{let yes=b.dataset[k]===String(x);b.classList.toggle('active',yes);b.setAttribute('aria-pressed',String(yes))});
let timer;
function note(s){$('notify').hidden=false;$('notify').textContent=s;clearTimeout(timer);timer=setTimeout(()=>$('notify').hidden=true,2800)}
const tasks=[
 {name:'一点に集める',task:'focus',layers:0,desc:'入力 2 から中央 B へ 4% 以上届ける'},
 {name:'二つに分ける',task:'split',layers:1,desc:'入力 2 から A・C へ各 2% 以上届ける'},
 {name:'三方向に振り分ける',task:'route',layers:2,desc:'入力 1・2・3 を A・B・C に各 2% 以上振り分ける'},
 {name:'自由設計',task:'custom',layers:0,desc:'届けたい場所と避けたい場所を描く'},
 {name:'変える場所を選ぶ',task:'limited',layers:0,desc:'560 セル以内の変更で B に 1.65% 届ける'}];
const initialMask=new WavePhysics().mask;
function changedCells(m){return m.mask.reduce((n,v,i)=>n+(Math.abs(v-initialMask[i])>1e-10?1:0),0)}
let scene,sim=new WavePhysics(),run,channel=1,tab='goal',brush='add',sb='pin',plane=0,mode='field',before=null,preview=false,trial='both',N=24;
let hints=false,gradCache=null;
let undo=[],redo=[],running=false,count=0,serial=0,drag=null,phase=0,playing=true,rate=1,turn=false,prevT=0;
try{scene=createScene($('viewer'))}catch(e){$('fail').hidden=false;console.error(e)}
const current=()=>preview?before.sim:sim, calc=()=>preview?before.run:run;
const snapshot=()=>({model:sim.dump(),input:channel,train:trial,iterations:N});
const axes=()=>[(plane===0?sim.mask:sim.phases[plane-1]),(plane===0?sim.locks:sim.phaseLocks[plane-1])];
function limitHistory(){if(undo.length>26)undo.shift();$('undo').disabled=!undo.length||running;$('redo').disabled=!redo.length||running}
function remember(){undo.push(snapshot());redo=[];before=null;preview=false;limitHistory()}
function restore(obj){
 const p=new WavePhysics(obj.model);
 if(!['em','sound'].includes(p.config.mode)||!tasks.some(t=>t.task===p.config.task)||p.config.gap<4||p.config.gap>25||p.config.distance<6||p.config.distance>60||p.config.freq<32||p.config.freq>75)throw Error('invalid model');
 stop();sim=p;trial=['both','mask','layers'].includes(obj.train)?obj.train:'both';N=[1,8,15,24,48,96].includes(obj.iterations)?obj.iterations:24;channel=[0,1,2].includes(obj.input)?obj.input:1;
 before=null;preview=false;sync();refresh()
}
function historyStep(a,b){if(running||!a.length)return;b.push(snapshot());restore(a.pop());limitHistory()}
$('undo').onclick=()=>historyStep(undo,redo);$('redo').onclick=()=>historyStep(redo,undo);
function measure(model,r){
 let hit=0,bad=0,total=r.total,w=model.weights[r.input],dot=0,mass=0;
 for(let k=0;k<4096;k++){const v=r.rx.re[k]**2+r.rx.im[k]**2;if(w[k]>0){hit+=v;dot+=Math.sqrt(w[k]*v);mass+=w[k]}else if(w[k]<0)bad+=v}
 return {hit,bad,total,overlap:hit*mass>0?dot*dot/(hit*mass):0}
}
function mission(state){
 const m=state.config.task,j=tasks.findIndex(t=>t.task===m),r=calc().results;
 let ratio=0;
 if(m==='limited'){
  const used=changedCells(state);
  ratio=used<=560?r[1].powers[1]/.0165:0
 }
 if(m==='focus')ratio=r[1].powers[1]/.04;
 if(m==='split')ratio=Math.min(r[1].powers[0],r[1].powers[2])/.02;
 if(m==='route')ratio=Math.min(...r.map((r,i)=>r.powers[i]===Math.max(...r.powers)?r.powers[i]/.02:0));
 $('missionNum').textContent=j===3?'＋':'0'+(j===4?4:j+1);$('missionName').textContent=tasks[j].name;
 $('objective').textContent=j===4?('変更 '+changedCells(state)+' / 560 セル　B に 1.65% 以上'):j===3?(state.active.map(i=>i+1).join('・')+' 番入力　'+(state.config.match?'形を再現':'面内に集光')):tasks[j].desc;
 $('bar').parentElement.hidden=j===3;$('bar').style.width=clamp(ratio*100,0,100)+'%';
 $('pass').hidden=ratio<1||preview||running;
 $('pass').textContent=j===4?'✓ 達成　自由設計へ →':'✓ 達成　次の課題へ →';
 $('pass').onclick=()=>startTask(j===2?4:j===4?3:j+1);
}
function report(){
 const state=current(),c=state.config,e=calc(),m=measure(state,e.results[channel]);
 const grouped=state.active.length>1, shaped=c.match&&c.task==='custom';
 $('modelLabel').textContent=c.freq+(c.mode==='em'?' GHz':' kHz')+'　'+(c.layers?'回折 '+c.layers+' 層':'単板');
 $('component').textContent=c.mode==='em'?'電場の実部':'音圧の実部';
 $('scale').textContent='λ '+state.lambda.toFixed(2)+' mm   /   z '+state.zRx+' mm';
 $('steps').textContent=state.iteration+' 回'+(running?'｜残り '+count:'');
 $('scoreName').textContent=grouped?'平均評価':shaped?'形状評価':c.task==='split'?'分岐評価':c.task==='custom'?'目標内 − 回避域':'目標内';
 $('score').textContent=pct(e.score);
 let diff=before?(run.score-before.run.score)*100:0;
 $('delta').textContent=before?(preview?'設計前を表示中':('設計前 '+pct(before.run.score)+'　'+(diff>=0?'+':'')+diff.toFixed(2)+' pt')):(grouped?'選択入力の目標内 '+pct(m.hit):'受信面全体 '+pct(m.total)+'　回避域 '+pct(m.bad));
 $('compare').disabled=!before||running;$('compare').classList.toggle('active',preview);
 $('compare').innerHTML=icon('compare')+(preview?'設計後へ':before?'設計前へ':'比較');
 $('train').disabled=preview;$('train').classList.toggle('stop',running);
 $('train').innerHTML=running?icon('stop')+'停止':icon('spark')+'自動設計';
 mission(state);limitHistory();active('in',channel);
 all('[data-in]').forEach((b,i)=>b.classList.toggle('assigned',state.active.includes(i)&&state.weights[i].some(x=>x>0)));
}
const cv=$('map'),ctx=cv.getContext('2d'),tmp=document.createElement('canvas');tmp.width=tmp.height=64;
function paintMap(){
 const state=current(),res=calc().results[channel],w=state.weights[channel],f=res.rx;
 const isGoal=tab==='goal',a=plane?state.phases[plane-1]:state.mask,l=plane?state.phaseLocks[plane-1]:state.locks;
 let grad=null,quant=1;
 if(!isGoal&&hints){
  if(!gradCache)gradCache=state.gradient();
  grad=plane?gradCache.phases[plane-1]:gradCache.mask;
  const good=Float64Array.from(grad,(v,i)=>!plane&&(a[i]>=1&&v>0||a[i]<=0&&v<0)?0:v);
  grad=good;quant=Math.max(1e-20,good.map(Math.abs).sort()[4054]);
 }
 const tc=tmp.getContext('2d'),im=tc.createImageData(64,64),d=im.data;
 for(let k=0;k<4096;k++){
  let j=((63-(k>>6))*64+(k&63))*4,v=a[k],col;
  if(isGoal){
   let r=Math.hypot(f.re[k],f.im[k]),t=Math.sqrt(Math.min(1,r/.044));
   col=[6+17*t+55*t**2+185*t**5,12+48*t+520*t**2,23+174*t+400*t**2];
  }else col=plane?[88+65*Math.cos(v),136+90*Math.cos(v+1.7),193+60*Math.cos(v+3)]:[9+171*v,17+177*v,26+187*v];
  if(grad){
   const strength=Math.sqrt(Math.min(1,Math.abs(grad[k])/quant));
   const hot=grad[k]>0?[68,255,200]:[234,116,255];
   col=hot.map((v,i)=>Math.min(255,8+col[i]*.12+strength*v));
  }
  d[j]=col[0];d[j+1]=col[1];d[j+2]=col[2];d[j+3]=255;
 }
 tc.putImageData(im,0,0);ctx.imageSmoothingEnabled=isGoal;ctx.imageSmoothingQuality='high';ctx.drawImage(tmp,0,0,640,640);
 ctx.lineWidth=1.25;
 for(let i=1;i<8;i++){ctx.strokeStyle=i===4?'#bedaff42':'#a9c5ec20';ctx.beginPath();ctx.moveTo(80*i,0);ctx.lineTo(80*i,640);ctx.moveTo(0,80*i);ctx.lineTo(640,80*i);ctx.stroke()}
 if(isGoal&&state.config.task!=='custom'){
  state.detectors.forEach(({x,y,r},i)=>{
   ctx.beginPath();ctx.setLineDash([7,7]);ctx.strokeStyle='#bbdafa92';ctx.lineWidth=2;ctx.arc(320+12.5*x,320-12.5*y,r*12.5,0,TAU);ctx.stroke();ctx.setLineDash([]);
   ctx.font='600 28px Consolas';ctx.fillStyle='#d4e5f9';ctx.fillText('ABC'[i],413,330-y*12.5);
  });
 }
 const vals=isGoal?w:l;
 for(const sign of isGoal?[1,-1]:[1]){
   const inside=i=>vals[i]*sign>0,stroke=!isGoal?'#ffbf5f':sign>0?'#6dffe2':'#ff8269';
   ctx.fillStyle=!isGoal?(hints?'#ffac471e':'#ffac4799'):sign>0?'#29f5bb35':'#ff503951';ctx.beginPath();
   for(let i=0;i<4096;i++)if(inside(i)){
    let x=(i%64)*10,y=(63-(i>>6))*10;
    ctx.fillRect(x,y,10,10);
    if(x===0||!inside(i-1)){ctx.moveTo(x,y);ctx.lineTo(x,y+10)}
    if(x===630||!inside(i+1)){ctx.moveTo(x+10,y);ctx.lineTo(x+10,y+10)}
    if(y===630||!inside(i-64)){ctx.moveTo(x,y+10);ctx.lineTo(x+10,y+10)}
    if(y===0||!inside(i+64)){ctx.moveTo(x,y);ctx.lineTo(x+10,y)}
   }
   ctx.lineWidth=isGoal?3.6:2;ctx.lineJoin='round';ctx.strokeStyle=stroke;ctx.stroke();
 }
 if(!isGoal&&hints){
  $('mapHint').innerHTML='<span class="teal">＋ 増やす</span><span style="color:#ee94ff">− 減らす</span>';
  return
 }
 if(!isGoal&&state.config.task==='limited'){
  let p=l.reduce((n,v,i)=>n+(!v||Math.abs(a[i]-initialMask[i])>1e-10?1:0),0);
  $('mapHint').textContent='変更候補 '+p+' / 560';return
 }
 $('mapHint').innerHTML=isGoal?'<span class="grad"></span>受信強度　'+(state.active.includes(channel)&&w.some(x=>x>0)?'':'目標なし'):'<span style="color:#ffbf5f">■</span>固定 '+l.reduce((x,v)=>x+v,0)+' / 4096';
}
function refresh(recompute=true,geometry=true){
 gradCache=null;
 if(recompute)run=sim.evaluate();
 paintMap();report();scene?.update(current(),calc().results[channel],geometry)
}
function sync(){
 const goal=tab==='goal';
 if(plane>sim.phases.length)plane=0;
 $('plane').innerHTML=['グレーティング',...sim.phases.map((_,i)=>'位相層 '+(i+1))].map((t,i)=>'<option value="'+i+'">'+t+'</option>').join('');
 $('plane').value=plane;$('plane').hidden=goal;$('inName').hidden=$('inputs').hidden=!goal;
 $('mapTitle').hidden=!goal;$('influence').hidden=goal;
 $('influence').classList.toggle('active',hints);$('influence').setAttribute('aria-pressed',String(hints));$('clear').querySelector('span').textContent=goal?'全消去':'全固定解除';
 $('clear').title=goal?'表示中の入力の目標を全て消去':'編集面の固定をすべて解除';
 $('goalTools').hidden=$('strategy').hidden=!goal;$('shapeTools').hidden=$('generate').hidden=goal;
 $('pattern').value=sim.config.pattern;$('pattern').disabled=!!plane;$('policy').value=sim.config.match?'match':'integral';
 $('policy').disabled=sim.config.task==='split';$('policy').options[0].textContent=sim.config.task==='split'?'均等に二分する':'範囲内に集める';
 all('[data-bs]').forEach((b,i)=>{if(i<2)b.textContent=(plane?['π','0']:['凸','平'])[i]+'＋固定'});
 active('tab',tab);active('br',brush);active('bs',sb);brushSize();
}
function setTab(t){
 tab=t;sync();paintMap();
 if(t==='shape'&&mode!=='solid')setMode('solid');
 if(t==='goal'&&mode==='solid')setMode('field')
}
function selectIn(i){channel=i;refresh(false,false)}
const bind=(k,fn)=>all('[data-'+k+']').forEach(b=>b.onclick=()=>fn(b.dataset[k]));
bind('in',x=>selectIn(+x));bind('tab',setTab);bind('br',x=>{brush=x;active('br',x)});bind('bs',x=>{sb=x;active('bs',x)});
$('plane').onchange=e=>{plane=+e.target.value;sync();paintMap()};
function brushSize(){
 const v=+$('radius').value;$('radiusVal').textContent=(v*.8).toFixed(1)+' mm';
 $('brush').style.width=$('brush').style.height=(v*100/64)+'%';
}
$('radius').oninput=brushSize;
$('influence').onclick=()=>{
 hints=!hints;gradCache=null;sync();paintMap();
 if(hints)note('明るいほど効果が大きい予測です。緑は増加、紫は減少');
};
function custom(){
 sim.config.task='custom';sim.config.match=$('policy').value==='match';
 sim.active=[0,1,2].filter(i=>sim.weights[i].some(v=>v!==0));if(!sim.active.length)sim.active=[channel];
}
function edit(){
 stop();if(preview){note('「設計後へ」で比較を終了してください');return false}
 remember();sim.iteration=0;return true
}
function cursor(e){
 const b=cv.getBoundingClientRect(),x=(e.clientX-b.left)/b.width,y=(e.clientY-b.top)/b.height;
 Object.assign($('brush').style,{left:100*x+'%',top:100*y+'%',display:'block',borderColor:tab==='shape'?'#ffd292':brush==='minus'?'#ff816b':brush==='add'?'#67ffe0':'white'});
 return [x*64,(1-y)*64];
}
function stamp(x,y){
 const r=Number($('radius').value)*.5,[a,l]=axes();
 let x0=clamp(Math.round(x-.5),0,63),y0=clamp(Math.round(y-.5),0,63);
 for(let j=Math.max(0,Math.floor(y-r));j<Math.min(64,y+r);j++)for(let i=Math.max(0,Math.floor(x-r));i<Math.min(64,x+r);i++){
  if((i+.5-x)**2+(j+.5-y)**2>r*r&&(i!==x0||j!==y0))continue;
  const k=j*64+i;
  if(tab==='goal')sim.weights[channel][k]=brush==='add'?1:brush==='minus'?-1:0;
  else{
   if(sb==='high'||sb==='low')a[k]=sb==='high'?(plane?Math.PI:1):0;
   l[k]=+(sb!=='release');
  }
 }
}
function draw(e){
 let [x,y]=cursor(e);if(!drag||drag.id!==e.pointerId)return;
 const n=Math.max(1,Math.ceil(Math.hypot(x-drag.x,y-drag.y)*1.7));
 for(let i=1;i<=n;i++)stamp(drag.x+(x-drag.x)*i/n,drag.y+(y-drag.y)*i/n);
 Object.assign(drag,{x,y});if(tab==='goal'){custom();scene?.updateGoal(sim.weights[channel])}
 paintMap();
}
cv.onpointerdown=e=>{if(drag||!edit())return;e.preventDefault();cv.setPointerCapture(e.pointerId);let [x,y]=cursor(e);drag={id:e.pointerId,x,y};draw(e)};
cv.onpointermove=draw;cv.onpointerleave=()=>{if(!drag)$('brush').style.display='none'};
cv.onlostpointercapture=cv.onpointercancel=cv.onpointerup=e=>{if(!drag||drag.id!==e.pointerId)return;drag=null;$('brush').style.display='none';sync();refresh(true,tab==='shape')};
$('policy').onchange=()=>{if(!edit()){sync();return}custom();sync();refresh(true,false)};
$('clear').onclick=()=>{if(!edit())return;if(tab==='goal'){sim.weights[channel].fill(0);custom()}else axes()[1].fill(0);sync();refresh()};
$('seed').onclick=()=>{
 if(!edit())return;
 sim.config.seed=(sim.config.seed+1)>>>0;
 if(!plane){sim.config.pattern=$('pattern').value;sim.config.input=channel;}
 const next=new WavePhysics(sim.config),[a,locked]=axes(),b=plane?next.phases[plane-1]:next.mask;
 for(let i=0;i<a.length;i++)if(!locked[i])a[i]=b[i];
 refresh();note('固定を保持して再生成　Seed '+sim.config.seed);
};
function stop(){
 if(!running)return;
 running=false;serial++;refresh(false);note('設計を停止しました')
}
function optimize(){
 if(running){stop();return}
 if(preview)return;
 if(!sim.active.some(i=>sim.weights[i].some(x=>x>0))){note('「届ける」で受信面に目標を描いてください');return}
 if(trial==='layers'&&!sim.phases.length){note('設定から回折層を追加してください');return}
 if(sim.config.task==='limited'){
  const planned=sim.locks.reduce((s,k,i)=>s+(!k||Math.abs(sim.mask[i]-initialMask[i])>1e-10?1:0),0);
  if(planned>560){note('変更候補が '+planned+' セルあります。560 以下に絞ってください');return}
 }
 const canTrain=(trial!=='layers'&&sim.locks.some(x=>!x))||(trial!=='mask'&&sim.phaseLocks.some(l=>l.some(x=>!x)));
 if(!canTrain){note('更新できる場所がありません。固定を解除してください');return}
 remember();before={sim:new WavePhysics(sim.dump()),run};count=N;running=true;report();let key=++serial;
 const next=()=>{
  if(!running||key!==serial)return;
  const n=Math.min(count,sim.active.length>1?1:2),t=sim.iteration;
  sim.step(n,trial!=='layers',trial!=='mask');let steps=sim.iteration-t;
  count-=steps;running=count>0&&steps===n;
  run=sim.evaluate();gradCache=null;
  if(!running||count%4===0||sim.iteration===n)refresh(false);
  else {report();paintMap()}
  if(running)requestAnimationFrame(next);
  else note(steps<n?'改善が止まりました':'自動設計が完了しました');
 };requestAnimationFrame(next)
}
$('train').onclick=optimize;
$('compare').onclick=()=>{if(!before||running)return;preview=!preview;refresh(false);note(preview?'設計前を表示中':'設計後を表示中')};
function startTask(i){
 if(i<0||i>=tasks.length)return;
 stop();remember();const p=tasks[i];channel=1;plane=0;trial='both';brush='add';hints=false;sb=i===4?'release':'pin';
 sim=new WavePhysics({task:p.task,layers:p.layers,mode:i===4?'em':sim.config.mode,freq:i===4?60:sim.config.freq,match:i===3});
 if(i===3)sim.weights[1].fill(0);
 if(i===4){sim.locks.fill(1);$('radius').value=26}
 $('dialog').close();tab='goal';sync();refresh();setMode('field');view('home');
 if(i===3)note('受信面に光らせたい形を描いてください');
 if(i===4){setTab('shape');note('「解除」で 1 か所を選び、自動設計を試しましょう')}
}
function view(x){scene?.view(x);turn=false;$('orbit').classList.remove('active');active('view',x)}
bind('view',view);$('orbit').onclick=()=>{turn=!turn;scene?.spin(turn);$('orbit').classList.toggle('active',turn);active('view','')};
$('viewer').addEventListener('manual',()=>{turn=false;$('orbit').classList.remove('active')});
$('viewer').addEventListener('pointerdown',()=>active('view',''));
function setMode(m){
 let old=mode;mode=m;scene?.mode(m);active('mode',m);$('sliceBar').hidden=m!=='slice';$('key').hidden=m==='solid';
 if(old==='solid'&&mode!=='solid')scene?.update(current(),calc().results[channel],false);
 if(m==='slice')view('side');if(old==='slice'&&m!=='slice')view('home')
}
bind('mode',setMode);
$('slice').oninput=()=>{const v=+$('slice').value;scene?.slice(v);$('sy').textContent=v.toFixed(1)+' mm'};$('slice').value=0;$('slice').oninput();
$('play').onclick=()=>{playing=!playing;$('play').innerHTML=icon(playing?'pause':'play')};
$('speed').onclick=()=>{rate=rate===1?2:rate===2?4:rate===4?.25:rate===.25?.5:1;$('speed').textContent=rate+'×'};
function loop(t){
 let dt=Math.min(.1,(t-prevT)*.001);prevT=t;
 // Two bright bands per period. Limit strobing when fast playback drops frames.
 if(playing)phase=(phase+TAU*Math.min(.18,dt*.72*rate))%TAU;
 if(!$('beLab').open)scene?.render(phase,dt);requestAnimationFrame(loop)
}
document.onkeydown=e=>{
 if($('rcLab').open||$('beLab').open)return;
 if($('dialog').open||/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return;
 if(e.ctrlKey||e.metaKey){if(['z','y'].includes(e.key.toLowerCase())){e.preventDefault();$(e.key.toLowerCase()==='y'||e.shiftKey?'redo':'undo').click()}return}
 if(e.code==='Space'&&e.target.tagName!=='BUTTON'){e.preventDefault();$('play').click()}
 if(e.key==='Home')view('home');if('123'.includes(e.key)&&e.key.length===1)selectIn(+e.key-1)
};
const dlg=$('dialog');
function open(title,html){
 $('dtitle').textContent=title;$('body').innerHTML=html;
 if(!dlg.open)dlg.showModal();dlg.scrollTop=0
}
$('close').onclick=()=>dlg.close();dlg.addEventListener('click',e=>{if(e.target===dlg){let b=dlg.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dlg.close()}});
$('choose').onclick=()=>{
 const desc=['単板で集光する','位相層 1 枚で均等に分ける','位相層 2 枚で入力を識別する','白紙から自分の目標を作る','60 GHz の単板で、変更を許す場所を自分で選ぶ'];
 open('課題を選ぶ',[0,1,2,4,3].map(i=>{let t=tasks[i];return '<button class="block" data-mission="'+i+'"><strong>'+(i===3?'＋':'0'+(i===4?4:i+1))+'</strong><span>'+t.name+'<small>'+desc[i]+'</small></span></button>'}).join('')+
 '<h3>自由設計のお手本</h3><button class="block" id="ring"><strong>◎</strong><span>中心を暗くして輪を描く<small>円環に届け、中心を避ける。描いた形に近づけます。</small></span></button><small>課題を選ぶと初期構造に戻ります。編集前には矢印で戻せます。</small>');
 bind('mission',x=>startTask(+x));
 $('ring').onclick=()=>{startTask(3);let w=sim.weights[1];for(let i=0;i<4096;i++){let r=Math.hypot(i%64-31.5,(i>>6)-31.5)*.8;w[i]=Math.abs(r-13)<=3?1:r<7?-.75:0}custom();refresh();note('円環の内側は回避域です。自動設計で試せます')}
};
function select(id,text,items,def){
 return '<label>'+text+'<select id="'+id+'">'+items.map(it=>{let [val,name]=Array.isArray(it)?it:[it,it];return '<option value="'+val+'" '+(String(val)===String(def)?'selected':'')+'>'+name+'</option>'}).join('')+'</select></label>'
}
$('setup').onclick=()=>{
 stop();const c=sim.config;
 open('実験条件',select('medium','波の種類と周波数',[[55,'電磁波　55 GHz'],[60,'電磁波　60 GHz'],[65,'電磁波　65 GHz'],[40,'音波　40 kHz 相似モデル']],c.freq)+
 select('nl','回折型ニューラルネットワーク',[[0,'単板のみ'],[1,'位相層 1 枚'],[2,'位相層 2 枚'],[3,'位相層 3 枚']],c.layers)+
 select('gap','位相層の間隔',[8,12,16,20].map(v=>[v,v+' mm']),c.gap)+
 select('distance','最終面から受信面まで',[16,20,24,28,32,36,40,48].map(v=>[v,v+' mm']),c.distance)+
 '<hr>'+select('vary','自動設計で変える部分',[['both','格子と全位相層'],['mask','格子だけ'],['layers','位相層だけ']],trial)+
 select('budget','1 回の操作で進める反復数',[1,8,15,24,48,96],N)+
 '<small>既存の目標、格子、残す層の設定と固定を引き継ぎます。新しい層の初期値はシードで決まります。音波は音速 343 m/s と仮定した比較用です。</small><button id="apply" class="full primary">適用して再計算</button>');
 $('apply').onclick=()=>{
  const layers=+$('nl').value,freq=+$('medium').value,change=$('vary').value;
  if(!layers&&change==='layers'){$('vary').value='both';$('vary').focus();return}
  const cfg={...sim.dump(),layers,freq,mode:freq===40?'sound':'em',distance:+$('distance').value,gap:+$('gap').value};
  const same=['layers','freq','distance','gap'].every(k=>cfg[k]===sim.config[k]);
  if(!same){cfg.iteration=0;if(cfg.task==='limited')cfg.task='custom'}
  remember();trial=change;N=+$('budget').value;sim=new WavePhysics(cfg);sync();refresh();dlg.close();note('設定を反映しました')
 };
 $('nl').onchange=()=>{const on=+$('nl').value>0;$('gap').disabled=!on;$('vary').options[2].disabled=!on;if(!on&&$('vary').value==='layers')$('vary').value='both'};$('nl').onchange()
};
function binaryResult(m){
 let bin=new WavePhysics(m.dump());
 for(let i=0;i<4096;i++)bin.mask[i]=+(bin.mask[i]>.5);
 return bin.evaluate();
}
function resultsTable(m,e){
 return '<table><thead><tr><th>入力</th><th>目標内</th><th>回避域</th><th>面全体</th><th>形の一致</th></tr></thead><tbody>'+e.results.map((r,i)=>{
  const a=measure(m,r);return '<tr><td>'+(m.active.includes(i)?'● ':'　')+(i+1)+'</td><td class="hit">'+pct(a.hit)+'</td><td>'+pct(a.bad)+'</td><td>'+pct(a.total)+'</td><td>'+(a.hit>0?pct(a.overlap):'—')+'</td></tr>'
 }).join('')+'</tbody></table>'
}
$('details').onclick=()=>{
 stop();
 const m=current(),e=calc(),bin=binaryResult(m),c=m.config;
 let ports='<table><thead><tr><th>入力</th><th>A</th><th>B</th><th>C</th></tr></thead><tbody>'+e.results.map((r,i)=>'<tr><td>'+(i+1)+'</td>'+r.powers.map((v,k)=>'<td class="'+(k===r.powers.indexOf(Math.max(...r.powers))?'hit':'')+'">'+pct(v)+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
 open('受信面の計算結果'+(preview?' ・ 設計前':''),'<p>各入力を個別に 100% に規格化し、強度 |u|² を領域ごとに合計しました。● は設計対象です。</p>'+resultsTable(m,e)+'<small>「形の一致」は目標内の振幅分布を規格化して比較した重なりの二乗です。暗くても形が合えば高くなるため、目標内の強度と一緒に確認してください。</small>'+ 
 '<h3>各受信ポートへの到達量</h3>'+ports+'<small>上から C、B、A。半径 5.6 mm の円で、最も大きい値を強調しています。</small>'+
 (before?'<h3>同じ条件での比較</h3><p>設計前 '+pct(before.run.score)+'　→　設計後 '+pct(run.score)+'</p>'+resultsTable(preview?sim:before.sim,preview?run:before.run)+'<small>上の比較表は'+(preview?'設計後':'設計前')+'の値です。</small>':'')+
 '<h3>立体化したときの近似</h3><p>連続格子の評価 <b>'+pct(e.score)+'</b>　→　二値格子の評価 <b>'+pct(bin.score)+'</b></p><small>散乱振幅が 0.5 を超えるセルだけを 1 として再計算した参考値です。実材の散乱や STL の補間形状は未計算です。</small>'+
 '<hr><small>'+esc(c.freq)+(c.mode==='em'?' GHz':' kHz')+'　λ '+m.lambda.toFixed(3)+' mm　'+c.layers+' 層　z '+m.zRx+' mm　Seed '+c.seed+'<br>簡略スカラー回折モデル。物理的な結合効率は未測定です。</small>')
};
function save(name,blob){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
function summary(m,e){
 return {score:e.score,receivers:e.results.map(r=>({input:r.input,ports:r.powers,...measure(m,r)}))};
}
$('files').onclick=()=>{
 stop();let m=current(),e=calc();
 open('実験の保存・読込','<p>現在の表示'+(preview?'（設計前）':'')+'を保存します。ファイルの処理は端末内で完結します。</p>'+
 '<button class="block" id="jsonOut">'+icon('save')+'<span>実験を保存　JSON<small>目標、格子、各層、固定範囲、条件と結果</small></span></button>'+
 '<button class="block" id="jsonIn">'+icon('undo')+'<span>実験を開く　JSON<small>保存した実験を再計算して編集</small></span></button>'+
 '<button class="block" id="csvOut">'+icon('save')+'<span>受信面の強度　CSV<small>入力 1〜3 のセル座標、複素振幅、強度、目標</small></span></button>'+
 '<button class="block" id="stlOut">'+icon('cube')+'<span>格子板の形状　STL<small>51.2 mm 角、基板 1.6 mm、段差 0.8 mm</small></span></button>'+
 '<small>STL は格子だけを二値化した形状確認用です。導波路や位相層は含みません。最小線幅と実材料の特性は未検証です。</small>');
 const base='LUNA60-'+m.config.task+'-'+m.iteration;
 $('jsonIn').onclick=()=>$('file').click();
 $('jsonOut').onclick=()=>{
  const obj={format:'LUNA60-WaveLab-1',...snapshot(),model:m.dump(),summary:summary(m,e),binary:summary(m,binaryResult(m)),units:'mm; EM GHz; sound kHz; phase rad; normalized scalar intensity',n:64,dx:.8};
  if(before)obj.comparison={before:summary(before.sim,before.run),after:summary(sim,run)};
  save(base+'.json',new Blob([JSON.stringify(obj)],{type:'application/json'}));dlg.close()
 };
 $('csvOut').onclick=()=>{
  const lines=['input,x_mm,y_mm,z_mm,re,im,intensity,weight'];
  e.results.forEach((r,j)=>{for(let k=0;k<4096;k++){let a=r.rx.re[k],b=r.rx.im[k];lines.push([j+1,((k%64-31.5)*.8).toFixed(1),(((k>>6)-31.5)*.8).toFixed(1),m.zRx,a,b,a*a+b*b,m.weights[j][k]].join(','))}});
  save(base+'.csv',new Blob([lines.join('\r\n')],{type:'text/csv'}));dlg.close()
 };
 $('stlOut').onclick=()=>{save(base+'.stl',new Blob([WaveMesh.stl(m.mask,64,51.2,.8,.5,1.6)],{type:'model/stl'}));dlg.close()}
};
$('file').onchange=async()=>{
 const f=$('file').files[0];if(!f)return;
 try{
  if(f.size>3e6)throw Error();
  const data=JSON.parse(await f.text());if(data.format!=='LUNA60-WaveLab-1'||!data.model?.mask||!data.model.weights)throw Error();
  const prior=snapshot();restore(data);undo.push(prior);redo=[];limitHistory();note('実験を復元して再計算しました');
 }catch(e){note('読み込めません。Wave Lab の JSON を選んでください')}
 $('file').value='';dlg.close()
};
$('help').onclick=()=>open('遊び方と計算の範囲',`
 <p><b>まず「自動設計」を押してください。</b> 波が中央に集まったら「設計前へ」で比較します。左上の課題名から自由設計や、輪を描く例を開けます。</p>
 <h3>1　届いてほしい形を描く</h3>
 <p>受信面の水色の輪郭に届け、朱色の領域を避けます。濃紺から白への変化が計算した受信強度です。消しゴムは指定を外します。目標を描き変えると自由設計に移ります。</p>
 <p>「範囲内に集める」は領域内の強度の合計を、「描いた形に近づける」は目標と計算振幅の重なりの二乗を大きくします。どちらも回避域の強度を差し引きます。回避は減点で、完全な遮断は保証しません。</p>
 <h3>2　一つの構造に複数の応答を持たせる</h3>
 <p>入力 1〜3 ごとに目標を描きます。緑の点は正の目標のある入力です。設計対象の平均評価を高めるために、共通の格子と位相層を同時に更新します。入力は個別に送信します。番号キーでも切り替えられます。</p>
 <h3>3　残したい部分を固定する</h3>
 <p>「構造を編集」で面を選び、橙色に塗った場所を固定します。凸／平や π／0 は値を変更して固定します。左上の周波数ボタンで位相層を 0〜3 枚追加できます。回折と位相変調は線形で、受信時に強度を計算します。</p>
 <p>「変化の予測」を押すと、現在の目標に対して振幅または位相を少し増やすとよい場所を緑で、減らすとよい場所を紫で示します。明るさは評価の勾配の大きさで、固定を外した場合の予測も含みます。一度に大きく変えたときの改善は保証されません。</p>
 <p>課題 04 は最初に全セルを固定します。「解除」で少数のセルだけを自動設計に使い、入力側と反対側のどちらを変えると効果的か試してください。変更枠は初期構造との差で数えます。物理条件を変更すると自由設計に移ります。</p>
 <h3>4　波を観察する</h3>
 <p>ドラッグで回転、ホイールやピンチで拡大、右ドラッグか 2 本指で移動。赤と青は複素振幅の実部の正負です。明るさは見やすく調整し、位相は 1× で毎秒 0.72 周期に減速し、低速な端末ではコマ間の位相変化を制限します。矢印は導波路の入力方向と受信面への軸を示します。波の到達時間は表していません。</p>
 <h3>計算モデル</h3>
 <p>64 × 64 セル、間隔 0.8 mm。仮定した導波波面に連続散乱振幅を掛け、角スペクトル法で上方へ伝搬させます。格子の厚み、実材料の屈折率、偏波、反射、エバネッセント波を解く 3 次元 Maxwell 解析は行いません。</p>
 <p>波の分布を随伴法で逆伝搬し、各セルを更新します。立体波は縦断面付近を強調します。波の定量比較には受信面の数値と CSV を使ってください。立体の凹凸は振幅 0.5 を境に生成した表示用形状です。音波との比較は同じ格子に対する波長の効果に限ります。</p>
 <small>参考研究　Piggott ほか (2014) DOI 10.1038/srep07210<br>Lin ほか (2018) DOI 10.1126/science.aat8084</small>`);

let directions=true;
$('rcDirectory').onclick=()=>{
 directions=!directions;scene?.direction(directions);
 $('rcDirectory').classList.toggle('active',directions);$('rcDirectory').setAttribute('aria-pressed',String(directions))
};
const sharedLabAPI={
 get(){stop();return {model:current().dump(),channel,mode,directions,turn,playing}},
 scene,save,play:on=>{if(playing!==on)$('play').click()},
 apply(model,input){
  remember();sim=new WavePhysics(model);channel=input;trial=sim.phases.length?'layers':'both';
  plane=0;tab='shape';sync();setMode('field');refresh();note('設計を反映しました。元に戻すこともできます')
 },
 restore(){scene?.mode(mode);scene?.direction(directions);scene?.spin(turn);refresh(false)}
};
installRecoilLab(sharedLabAPI);
installExternalLab(sharedLabAPI);
sync();refresh();view('home');requestAnimationFrame(loop);
if(location.hash==='#external'||document.body.hasAttribute('data-external'))$('beOpen').click();
})();
