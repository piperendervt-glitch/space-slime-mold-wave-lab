(()=>{
'use strict';
const $=id=>document.getElementById(id),on=(id,fn)=>$(id).onclick=fn,show=(id,flag)=>$(id).hidden=!flag;
const {copy,clamp,levels,seeds,tools}=Clay;
const icons={
 undo:'M9 5 3 10l6 5M4 10h10a6 6 0 1 1 0 12h-3',redo:'m15 5 6 5-6 5m5-5H10a6 6 0 1 0 0 12h3',
 history:'M3 4v6h6M3.5 10a9 9 0 1 1 1.6 7M12 7v5l4 2',tune:'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 4h4v4H7zm6 6h4v4h-4zm-5 6h4v4H8z',
 help:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M9 9a3 3 0 1 1 4 3c-1 .5-1 1-1 2m0 3v.2',
 fit:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',mirror:'M12 3v18M3 17l6-10v10Zm18 0L15 7v10Z',
 dice:'M5 3h14q2 0 2 2v14q0 2-2 2H5q-2 0-2-2V5q0-2 2-2ZM7 7v1m10 8v1m-5-5v.3M17 7v1M7 16v1',
 play:'M6 4v16l13-8Z',pause:'M8 5v14M16 5v14',start:'M5 4v16M19 4v16L7 12Z',check:'M19 14a7 7 0 1 1-7-9m-3 6 3 3L22 4',pin:'m14 3 7 7m-9-5 7 7m-6-6-6 5-3 1 8 8 1-3 5-6M3 21l5-5',close:'M6 6l12 12M6 18 18 6',
 drag:'M6 12V8a1.6 1.6 0 0 1 3.2 0v3-6a1.6 1.6 0 0 1 3.2 0v6-5a1.6 1.6 0 0 1 3.2 0v5-3a1.6 1.6 0 0 1 3.2 0v7c0 9-9 9-12 4l-4-5c-1-2 1-3 3-1l2 2',
 pinch:'m3 3 6 6H4m5 0V4m12-1-6 6h5m-5 0V4M3 21l6-6H4m5 0v5m12 1-6-6h5m-5 0v5',
 expand:'M9 9 3 3v5m0-5h5m7 6 6-6v5m0-5h-5M9 15l-6 6v-5m0 5h5m7-6 6 6v-5m0 5h-5',
 smooth:'M2 7q5-5 10 0t10 0M2 13q5-3 10 0t10 0M2 19h20',
 add:'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M7 12h10M12 7v10',erase:'M3 12a9 9 0 1 1 18 0 9 9 0 1 1-18 0M7 12h10',
 rotate:'M17 11a5 5 0 1 1-10 0 5 5 0 1 1 10 0M4 10Q-3 19 12 19T20 9M8 16l4 3-4 3',
 raise:'M3 19c4 0 5-7 9-7s5 7 9 7M12 2v7M8 6l4-4 4 4',
 lower:'M3 13c4 0 5 7 9 7s5-7 9-7M12 2v8M8 6l4 4 4-4',flatten:'M2 19h20M5 13h14l-4-9H9z',
 flag:'M5 22V3q3-2 8 0t8 0v10q-4 2-8 0t-8 0'
};
function icon(id){return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[id]+'"/></svg>'}
document.querySelectorAll('[data-i]').forEach(b=>b.insertAdjacentHTML('afterbegin',icon(b.dataset.i)));
const mark=(id,flag)=>$(id).setAttribute('aria-pressed',String(flag));
const canvas=$('scene'),dialog=$('dialog');
let view;
try{view=clayView(canvas)}catch(e){$('tip').textContent='3D 表示には WebGL 2 が必要です。';throw e}
const defaults={tool:'drag',layer:1,radius:5,strength:.8,depth:false,link:true,path:true,skin:true,mirror:false,repeat:false,arrows:true};
const choices={swarm:{...defaults},plate:{...defaults,tool:'raise',radius:1,strength:.7,repeat:true}};
let mode='swarm',id=0,data=Clay.initial(0),o=choices.swarm,title='はぐれた仲間',result=null,frame=0,running=false;
let history=[],pins={},completed=new Set(),undo=[],redo=[],serial=0,busy=false,job=0,engine,storage=true,version=0,last=null;
let stateKey='luna60.clay.2',noticeTimer,chartFocus=false,stroke=null,points=new Map(),dual=null;
const fmt=(n,k=2)=>Number.isFinite(n)?n.toFixed(k):'—',pad=n=>String(n).padStart(2,'0');
const labels={cross3:'三軸交差',cube:'6面立方体',sw36:'SW36',sw43:'SW43 継承',off:'送信なし'};
const swarm=()=>mode==='swarm';
function notice(msg){$('notice').textContent=msg;show('notice',true);clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>show('notice',false),2800)}
const snap=()=>({mode,id,title,data:copy(data)});
function decoded(x){
 const d=Clay.valid(x.mode,x.data),n=Number.isInteger(x.id)&&Clay.matches(x.id,d)?x.id:-1;
 return {data:d,mode:x.mode,id:n,title:n>=0?levels[n].name:'自由造形'};
}
function persist(){
 if(storage)try{localStorage.setItem(stateKey,JSON.stringify({current:snap(),completed:[...completed],history,pins,serial}))}catch{storage=false}
 $('auto').textContent=storage?'この端末に自動保存　·　直近24案':'この画面の履歴のみ　·　JSONで持ち出せます';
}
function resume(){
 try{
  const x=JSON.parse(localStorage.getItem(stateKey));if(!x)return;
  const a=decoded(x.current);mode=a.mode;id=a.id;data=a.data;title=a.title;o=choices[mode];
  serial=Number.isSafeInteger(x.serial)?x.serial:0;
  completed=new Set(x.completed.filter(n=>Number.isInteger(n)&&levels[n]));
  for(const s of x.history.slice(0,24)){
   const a=decoded(s);if(s.summary&&Number.isInteger(s.num))history.push({...a,summary:s.summary,num:s.num});
  }
  for(const k of ['swarm','plate'])if(x.pins[k]?.mode===k){decoded(x.pins[k]);pins[k]=x.pins[k]}
 }catch{storage=false}
}
function checkpoint(a=snap()){
 undo.push(a);if(undo.length>70)undo.shift();redo=[];syncButtons();
}
function syncButtons(){
 $('undo').disabled=!undo.length;$('redo').disabled=!redo.length;
 $('restore').disabled=!pins[mode];$('pin').disabled=busy||!result;
 $('verify').disabled=busy||!result;$('bake').disabled=busy||!frame;
 $('seek').disabled=$('play').disabled=busy||!result;
}
function setSnap(s,{remember=true,setup=true,track=true}={}){
 if(remember)checkpoint();
 stop();mode=s.mode;data=copy(s.data);id=s.id;title=s.title;o=choices[mode];
 if(setup){view.setup(data);['iso','top','side'].forEach(k=>mark(k,k==='iso'))}
 ui();compute(60,track);
}
function free(){if(id!==-1){id=-1;title='自由造形';notice('自由造形に切り替えました')}objective()}
function mission(n,remember=true){
 const l=levels[n];
 if(!l)return;
 if(l.mode==='swarm')choices.swarm={...defaults};
 else choices.plate={...defaults,tool:'raise',radius:1,strength:.7,repeat:true};
 setSnap({mode:l.mode,id:n,title:l.name,data:Clay.initial(n)},{remember});
 if(l.mode==='plate')camera('top');
}
function tab(k){
 if(mode===k)return;
 const prev=history.find(x=>x.mode===k);
 setSnap(prev||{mode:k,id:-1,title:'自由造形',data:Clay.fresh(k,k==='plate'?'blaze':'cube')});
}
on('swarm',()=>tab('swarm'));on('plate',()=>tab('plate'));
on('undo',()=>{if(undo.length){redo.push(snap());const a=undo.pop();setSnap(a,{remember:false,setup:a.mode!==mode,track:false})}});
on('redo',()=>{if(redo.length){undo.push(snap());const a=redo.pop();setSnap(a,{remember:false,setup:a.mode!==mode,track:false})}});
on('retry',()=>{if(id>=0)mission(id);else{const a=history.filter(x=>x.mode===mode).at(-1);if(a)setSnap(a)}});
function objective(){
 const m=levels[id],a=$('objective').children;
 a[0].textContent=m?'STAGE '+pad(id+1):'FREE';
 a[1].textContent=m?m.name:swarm()?'群れを造形':'位相板を造形';
 a[2].textContent=m?m.tip:swarm()?'24時間、仲間との間隔と通信を守ろう。':(data.target>0?'＋X':'−X')+' へ 0.15 nN 以上の横推力をつくろう。';
 $('levels').innerHTML=icon('flag')+'お題 '+completed.size+'/'+levels.length;
 show('retry',!!m);
}
function symbol(k){
 const shapes={cube:'M10 7 23 2l12 6-13 5zM10 7v10l12 5 13-5V8M22 13v9',plane:'M2 16 31 4l12 5-29 12zM9 19 38 6M11 12l12 5m-2-9 12 5',line:'M3 20 42 4',ring:'M42 12A19 8 0 1 1 4 12a19 8 0 1 1 38 0',scatter:'M3 18 13 3l5 9 8-4 5 12 11-9',cloud:'M3 12 23 2l19 10-19 10zM3 9l20 10 19-10M3 15l20 10 19-10M13 7l20 10M13 17 33 7',
 flat:'M2 15h42m-42 3h42',blaze:'M2 18 13 4v14L24 4v14L35 4v14h9',lens:'M2 18q21-33 42 0z',wave:'M2 12Q7-4 12 12T22 12T32 12T42 12',random:'M2 17h6V4h5v6h6v9h6V6h6v7h7v-3h6'};
 return '<svg aria-hidden="true" viewBox="0 0 46 25"><path d="'+shapes[k]+'"/>'+(k==='ring'&&!swarm()?'<ellipse cx="23" cy="12" rx="12" ry="5"/><ellipse cx="23" cy="12" rx="5" ry="2"/>':'')+'</svg>';
}
function ui(){
 mark('swarm',swarm());mark('plate',!swarm());objective();show('win',false);
 $('tools').replaceChildren();
 for(const [key,name] of Object.entries(tools[mode])){
  const b=document.createElement('button');b.dataset.tool=key;b.title=name;b.innerHTML=icon(key)+'<span>'+name+'</span>';
  b.onclick=()=>{o.tool=key;brushUI()};$('tools').append(b);
 }
 $('seeds').replaceChildren();
 for(const [key,name] of Object.entries(seeds[mode])){
  const b=document.createElement('button');b.dataset.seed=key;b.innerHTML=symbol(key)+name;
  b.onclick=()=>{
   checkpoint();free();
   if(swarm())Object.assign(data,ClaySwarm.seed(key));else data.h=ClayPlate.seed(key).h;
   title=name;view.fit(data);compute();
  };$('seeds').append(b);
 }
 for(const k of ['skin','link','path','depth','verify','player','bake'])show(k,swarm());
 for(const k of ['layer','arrows','mirror','repeat'])show(k,!swarm());
 $('radius').max=swarm()?18:6;brushUI();summary();syncButtons();
}
function brushUI(){
 for(const k of ['skin','link','path','depth','mirror','arrows','repeat'])mark(k,o[k]);
 for(const b of $('tools').children)b.setAttribute('aria-pressed',String(b.dataset.tool===o.tool));
 $('activeTool').textContent=tools[mode][o.tool];mark('layer',!!o.layer);$('layer').textContent=o.layer?'第2層':'第1層';
 $('depth').disabled=o.tool!=='drag';
 $('radius').value=o.radius;$('strength').value=o.strength*100;
 $('radiusVal').textContent=o.radius+(swarm()?' m':' 格');$('strengthVal').textContent=Math.round(o.strength*100)+'%';
 $('radius').disabled=$('strength').disabled=['add','erase','rotate'].includes(o.tool);
 $('tip').textContent=frame?'再生を止めて、現在の配置を使うか初期位置へ。':o.tool==='rotate'?'ドラッグで回転　·　ホイールか2本指で拡大':swarm()?
   ({drag:'個体をドラッグ　·　空白で視点回転',add:'置く場所をタップ　·　画面中央を通る面に追加',erase:'取り外す個体をタップ'}[o.tool]||'押し続けて変形　·　右ドラッグで回転'):
   '板をなぞって造形　·　空白で視点回転';
 canvas.style.cursor=o.tool==='rotate'?'grab':'crosshair';
}
function render(){
 view.render(data,o,result,frame);
 $('tag').textContent=swarm()?data.p.length+' 体　·　'+(frame?fmt(frame/3,1)+' h':(o.skin?'半透明は分布の目安':'機体は拡大表示')):
  (o.layer?'第2層を編集':'第1層を編集・上層非表示')+(o.arrows?'　青 入射　緑 透過　橙 力'+(id===6?' (0°)':''):'');
}
function summary(){
 document.body.classList.toggle('single',!swarm());
 $('summary').textContent=swarm()?labels[data.kind]+'　'+labels[data.policy]+'　'+data.watts+' mW　日照 ×'+data.sun:
  '2層 × 16²　60 GHz　'+data.watts+' W　'+(id===6?'±10° と 0°':data.angle+'°')+'　目標 '+(data.target>0?'＋X':'−X');
}
for(const k of ['skin','link','path','depth','mirror','arrows','repeat'])on(k,()=>{
 o[k]=!o[k];if(k==='repeat'&&o.repeat)o.mirror=false;if(k==='mirror'&&o.mirror)o.repeat=false;
 brushUI();render();
});
on('layer',()=>{o.layer=1-o.layer;brushUI();render()});
for(const k of ['radius','strength'])$(k).oninput=()=>{o[k]=Number($(k).value)/(k==='radius'?1:100);brushUI()};
on('variation',()=>{checkpoint();Clay.vary(data,crypto.getRandomValues(new Uint32Array(1))[0]);compute()});
function camera(k){view.pose(k);for(const a of ['iso','top','side'])mark(a,k===a)}
for(const k of ['iso','top','side'])on(k,()=>camera(k));
on('fit',()=>view.fit(swarm()&&frame?result.frames[frame]:data));
function compact(r){return {passed:r.passed,reason:r.reason,err:r.err,gap:r.gap,rms:r.rms,fx:r.fx,signed:r.signed,h:r.h}}
function numeric(n){return (n>0?'+':'')+fmt(n,3)}
function compare(){
 const a=pins[mode];
 if(!a||!result){$('delta').textContent='今の案を固定すると、次の案との差を表示します。';return}
 const b=a.summary;
 const same=swarm()?['kind','policy','watts','sun'].every(k=>a.data[k]===data[k])&&a.data.p.length===data.p.length&&b.h===result.h:
  ['angle','watts','target'].every(k=>a.data[k]===data[k])&&(a.id===6)===(id===6);
 $('delta').textContent='比較元 '+(b.passed?'成功':'失敗')+' → '+(result.passed?'成功':'失敗')+(same?'':'　条件差あり')+'\n'+
 (swarm()?'間隔誤差 '+numeric(result.err-b.err)+' m　速度差 '+numeric(result.rms-b.rms)+' µm/s':'横推力の差（表示角） '+numeric(result.fx-b.fx)+' nN');
}
on('pin',()=>{if(result){pins[mode]={...snap(),summary:compact(result)};syncButtons();compare();persist();chart();notice('比較元を固定しました')}});
on('restore',()=>{const a=pins[mode];if(a)setSnap(a)});
function chart(){
 const c=$('chart'),w=c.clientWidth,h=c.clientHeight;
 if(!w||!h)return;
 const x=c.getContext('2d');c.width=w*2;c.height=h*2;x.scale(2,2);
 if(!result)return;
 const series=swarm()?result.frames.map(f=>f.err):result.series||result.force;
 const bound=swarm()?1.25:result.goal;
 const max=Math.max(bound*1.5,...series.map(Math.abs))*1.08;
 const Y=v=>swarm()?h-3-(h-9)*v/max:h*.5-(h*.44)*v/max;
 x.setLineDash([3,4]);x.strokeStyle='#f0b06e';x.beginPath();x.moveTo(0,Y(bound*(data.target||1)));x.lineTo(w,Y(bound*(data.target||1)));x.stroke();x.setLineDash([]);
 if(swarm()){
  const X=i=>(w-4)*i/72+2;
  x.beginPath();series.forEach((v,i)=>x.lineTo(X(i),Y(v)));x.strokeStyle='#70ebd0';x.lineWidth=1.65;x.stroke();
  const t=X(frame);x.lineWidth=1;x.strokeStyle='#bbd5ff';x.beginPath();x.moveTo(t,0);x.lineTo(t,h);x.stroke();
  x.fillStyle='white';x.beginPath();x.arc(t,Y(series[frame]),3,0,7);x.fill();
  $('chartName').textContent='間隔のずれ　上限 1.25 m';$('reading').textContent=fmt(series[frame])+' m';
 }else{
  x.fillStyle='#688393';x.fillRect(0,h/2,w,1);
  series.forEach((v,i)=>{
   x.fillStyle=i===0||result.series?'#6ae5c6':'#66a4dd';x.fillRect((i+.23)*w/3,h/2,.54*w/3,Y(v)-h/2);
   x.fillStyle='#edf8ff';x.font='11px Segoe UI';x.textAlign='center';x.fillText((result.series?['−10°','0°','+10°']:['X','Y','Z'])[i]+' '+fmt(v),w*(i+.5)/3,v>0?h/2+14:h/2-6);
  });
  $('chartName').textContent=result.series?'3方向の横推力':'合力の成分';$('reading').textContent='nN';
 }
}
new ResizeObserver(chart).observe($('chart'));
function stats(arr){
 $('stats').innerHTML=arr.map(([text,val,unit])=>'<div><span>'+text+'</span><b>'+val+' <i>'+unit+'</i></b></div>').join('');
}
function end(r,elapsed,track,verified){
 busy=false;result=r;
 if(track||verified){
  last={...snap(),summary:compact(r),num:++serial};history.unshift(last);history=history.slice(0,24);
 }
 const earned=!!r.passed&&id>=0&&Clay.matches(id,data);
 if(earned)completed.add(id);
 objective();summary();show('win',earned);
 $('next').textContent=id===levels.length-1?'お題一覧':'次のお題 →';
 $('verdict').textContent=r.passed?(earned?'クリア':'成功'):'失敗';
 $('verdict').className=r.passed?'pass':'fail';$('reason').textContent=r.reason;
 $('trialID').textContent=swarm()?'24 時間　/　'+r.h+' 秒刻み':'60 GHz　/　固定姿勢';
 $('cost').textContent='演算 '+fmt(elapsed,1)+' ms';
 if(swarm())stats([['最短間隔',fmt(r.gap),'m'],['間隔誤差',fmt(r.err),'m'],['速度差',fmt(r.rms,1),'µm/s']]);
 else stats([[r.series?'最小推力 X':'横推力 X',fmt(r.series?r.signed:r.fx,3),'nN'],['目標',data.target>0?'≥ 0.15':'≤ −0.15','nN'],[r.series?'受光 0°':'受光',fmt(r.hit),'W']]);
 const goals=swarm()?[['距離',r.gap>=2.5],['通信 '+r.connected+'/'+data.p.length,r.connected===data.p.length],['間隔',r.err<=1.25],['速度',r.rms<=30]]:r.series?r.series.map((x,i)=>[[-10,0,10][i]+'°',x>=r.goal]):[];
 $('goals').innerHTML=goals.map(([k,ok])=>'<span class="'+(ok?'pass':'fail')+'">'+(ok?'✓ ':'× ')+k+'</span>').join('');
 $('hint').textContent=verified?verified:(earned?'条件を満たしました。この形をさらに編集できます。':id===0?'右の橙の個体を、緑の群れのすぐ右まで移そう。':id===1?'半径を小さくして、橙の1体を上に引いてみよう。':id===3?'半径 14 m で下段の中央2体を少しずつ寄せよう。':id===6?'第2層を盛っても足りなければ、第1層にも同じ段差をつけよう。':id===2?'上面で中央線から1セル弱だけ右を、縦に4マスなぞろう。':id===4?'上面で中央線から1セル弱だけ左を、縦に4マスなぞろう。':r.hint);
 syncButtons();compare();persist();render();chart();brushUI();$('seek').value=0;$('time').textContent='0 h';
}

function createWorker(){
 const src=$('swarm-core').textContent+'\nself.onmessage=e=>{const {n,d}=e.data,t=performance.now();try{const r=ClaySwarm.simulate(d);self.postMessage({n,r,ms:performance.now()-t})}catch(e){self.postMessage({n,error:e.message})}}';
 const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
 try{engine=new Worker(url);engine.onerror=()=>{engine.terminate();engine=null;if(busy)compute()}}
 catch{engine=null}finally{URL.revokeObjectURL(url)}
}
function compute(h=60,track=true){
 const n=++job,prev=result;busy=true;stop();$('goals').replaceChildren();frame=0;result=null;show('win',false);
 $('verdict').className='';$('verdict').textContent='計算中';$('reason').textContent='';$('hint').textContent='';$('cost').textContent='';$('stats').replaceChildren();
 syncButtons();chart();render();
 const done=(r,ms)=>{
  if(n!==job)return;
  const check=h===30&&prev?(prev.h===30?'30 秒刻みで再計算。':(prev.passed===r.passed?'60秒と30秒で合否一致。':'刻みで合否が変化。要精査。')+' 最短間隔の差 '+fmt(Math.abs(r.gap-prev.gap),4)+' m。'):'';
  end(r,ms,track,check);
 };
 if(engine&&swarm()){
  engine.onmessage=e=>{
   const m=e.data;if(m.n!==job)return;
   if(m.error){busy=false;notice(m.error);return}
   done(m.r,m.ms);
  };
  engine.postMessage({n,d:{...data,h}});
 }else{
  const t=performance.now(),r=swarm()?ClaySwarm.simulate({...data,h}):Clay.optics(data,id);
  done(r,performance.now()-t);
 }
}
on('verify',()=>compute(30,false));
on('next',()=>{if(id>=0&&id<levels.length-1)mission(id+1);else openLevels()});
function stop(){running=false;version++;$('play').innerHTML=icon('play');$('play').ariaLabel='再生'}
function seek(f){
 if(!result?.frames)return;
 frame=clamp(Math.round(f),0,72);$('seek').value=frame;$('time').textContent=fmt(frame/3,1)+' h';
 $('bake').disabled=frame===0;render();chart();brushUI();show('win',frame===0&&result.passed&&id>=0);
}
$('seek').oninput=()=>{stop();seek(+$('seek').value)};
$('chart').onpointerdown=e=>{
 if(swarm()){const b=$('chart').getBoundingClientRect();stop();seek((e.clientX-b.left)/b.width*72)}
};
on('play',()=>{
 if(running){stop();return}
 if(!result?.frames)return;
 if(frame===72)seek(0);
 const start=performance.now(),from=frame,rev=++version;
 running=true;$('play').innerHTML=icon('pause');$('play').ariaLabel='一時停止';
 function advance(t){
  if(!running||version!==rev)return;
  const f=Math.min(72,from+Math.floor((t-start)/100));if(f!==frame)seek(f);
  if(f>=72)stop();else requestAnimationFrame(advance);
 }
 requestAnimationFrame(advance);
});
on('start',()=>{stop();seek(0)});
on('bake',()=>{
 if(frame&&result?.frames){
  const a=result.frames[frame];setSnap({mode,id:-1,title:'途中から',data:Clay.valid(mode,{...data,p:a.p,v:a.v})});
  notice('この時刻の位置と速度を新しい初期値にしました');
 }
});
function moved(){
 ['iso','top','side'].forEach(k=>mark(k,false));
}
function dragDistance(){
 const [a,b]=Array.from(points.values());return Math.max(2,Math.hypot(a.x-b.x,a.y-b.y))
}
function touchEdit(s,t,first=false){
 if(!s.center)return;
 if(s.kind==='plate'){
  const {p}=view.pick(data,o,s.x,s.y);
  if(!p){s.prev=null;return}
  const dx=s.prev?p.distanceTo(s.prev):1;
  if(dx<.012&&!first)return;
  s.edited=view.plate.brush(data,o,p,s.prev)||s.edited;
  s.prev=p;
  view.hover(data,o,p);
 }else{
  const hit=view.ray(s.x,s.y).ray.intersectPlane(s.plane,new T.Vector3());
  if(!hit)return;
  const delta=hit.sub(s.hit);if(o.depth&&o.tool==='drag')delta.set(0,0,(s.sy-s.y)*view.unitsPerPixel());
  const grab=o.tool==='drag';
  const center=grab?s.center:s.center.clone().add(delta);
  const amt=first?.13:Math.min(.24,(t-s.last)/185);
  Clay.stroke(data,grab?s.before.data:copy(data),o,center.toArray(),delta.toArray(),s.i,amt);
  view.hover(data,o,grab?center.clone().add(delta):center);
  s.edited=true;
 }
 s.last=t;
 if(s.edited){
  if(!s.pending){
   s.pending=true;++job;busy=true;$('goals').replaceChildren();show('win',false);$('reason').textContent='離すと試験';$('verdict').className='';
   $('verdict').textContent='造形中';$('stats').replaceChildren();$('hint').textContent='';$('cost').textContent='';
   result=null;syncButtons();chart();
  }
  if(swarm()){
   const a=ClaySwarm.inspect(data);$('hint').textContent='初期の最短間隔 '+fmt(a.gap)+' m　最大通信網 '+a.connected+' / '+data.p.length+' 体';
  }else{
   result=Clay.optics(data,id);$('hint').textContent=(result.series?'最小推力 '+numeric(result.signed):'横推力 '+numeric(result.fx))+' nN　·　受光 '+fmt(result.hit)+' W';
  }
  render();
 }
}
function endStroke(cancel=false){
 const s=stroke;stroke=null;if(!s)return;
 view.hover(data,o,null);
 if(!s.edited)return;
 if(cancel){data=s.before.data;compute(60,false);return}
 if(JSON.stringify(s.before.data)!==JSON.stringify(data)){
  checkpoint(s.before);compute();
 }else if(s.pending)compute(60,false);
}
canvas.oncontextmenu=e=>e.preventDefault();
canvas.onpointerdown=e=>{
 if(e.button>2||dialog.open)return;
 const x=e.clientX,y=e.clientY;
 canvas.setPointerCapture(e.pointerId);points.set(e.pointerId,{x,y});
 if(points.size>1){
  if(points.size===2){endStroke(true);dual=dragDistance()}return;
 }
 stop();const pick=view.pick(data,o,x,y);
 const orbit=e.button!==0||o.tool==='rotate'||e.altKey||frame>0||(!swarm()&&!pick.p)||(swarm()&&o.tool==='drag'&&pick.i===-1);
 if(orbit){stroke={kind:'orbit',x,y};return}
 if(o.tool==='erase'&&pick.i===-1){notice('外す個体を直接タップしてください');return}
 if(['erase','add'].includes(o.tool)){
  if(id>=0){notice('個体数を変えるには「お題」から自由造形へ');return}
  const a=snap();
  try{Clay.move(data,o.tool==='add'?-1:pick.i,pick.hit.toArray());checkpoint(a);compute()}catch(err){notice(err.message)}
  return;
 }
 const s=stroke={kind:mode,x,y,sy:y,center:pick.p,i:pick.i,plane:pick.plane,hit:pick.hit,before:snap(),edited:false,prev:null,last:performance.now()};
 if(o.tool==='drag'){view.hover(data,o,pick.p);if(!swarm())s.prev=pick.p;return}
 touchEdit(s,s.last,true);
 if(swarm()){
  const dab=t=>{if(stroke!==s)return;touchEdit(s,t);requestAnimationFrame(dab)};
  requestAnimationFrame(dab);
 }
};
canvas.onpointermove=e=>{
 const x=e.clientX,y=e.clientY;
 if(!points.has(e.pointerId)){
  if(!stroke&&e.pointerType==='mouse'&&frame===0&&o.tool!=='rotate'){
   const q=view.pick(data,o,x,y);
   view.hover(data,o,swarm()&&q.i<0&&['drag','erase'].includes(o.tool)?null:q.p);
  }
  return;
 }
 const old=points.get(e.pointerId);points.set(e.pointerId,{x,y});
 if(dual!==null){
  if(points.size===2){
   const next=dragDistance();view.zoom(next/dual);dual=next;
   view.rotate((x-old.x)*.5,(y-old.y)*.5);moved();
  }
  return;
 }
 if(!stroke)return;
 stroke.x=x;stroke.y=y;
 if(stroke.kind==='orbit'){view.rotate(x-old.x,y-old.y);moved()}
 else if(!swarm()||o.tool==='drag')touchEdit(stroke,performance.now());
};
function release(e){
 if(!points.has(e.pointerId))return;
 points.delete(e.pointerId);if(!points.size)dual=null;
 endStroke(e.type==='pointercancel');
}
for(const name of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(name,release);
canvas.onpointerleave=()=>{if(!stroke)view.hover(data,o,null)};
canvas.onwheel=e=>{e.preventDefault();view.zoom(Math.exp(-e.deltaY*.0012))};
function openPanel(heading,body){
 stop();$('dialog').querySelector('h2').textContent=heading;$('modal').innerHTML=body;
 dialog.showModal();dialog.scrollTop=0;
}
function openLevels(){
 openPanel('お題　'+completed.size+' / '+levels.length,'<p>お題を選んで、手で形を変えてください。どこからでも始められます。</p><div class="flex"><button id="freeS">群れを自由造形</button><button id="freeP">個体を自由造形</button></div>'+
 levels.map((m,k)=>'<button class="challenge" data-level="'+k+'"><strong>'+pad(k+1)+'</strong><span>'+m.name+'</span><small>'+(m.mode==='plate'?'個体':'群れ')+'　'+(completed.has(k)?'✓ 達成':'挑戦 ›')+'</small></button>').join(''));
 $('modal').querySelectorAll('[data-level]').forEach(b=>b.onclick=()=>{dialog.close();mission(+b.dataset.level)});
 for(const [key,md] of [['freeS','swarm'],['freeP','plate']])on(key,()=>{
  dialog.close();setSnap({mode:md,id:-1,data:md===mode?data:Clay.fresh(md,md==='plate'?'blaze':'cube'),title:'自由造形'});
 });
}
on('levels',openLevels);
on('settings',()=>{
 const select=(key,label,keys)=>'<label>'+label+'<select id="cfg_'+key+'">'+keys.map(k=>'<option value="'+k+'" '+(String(data[key])===String(k)?'selected':'')+'>'+(labels[k]||(+k>0?'右 ＋X':'左 −X'))+'</option>').join('')+'</select></label>';
 const number=(key,label,min,max,step)=>'<label>'+label+'<input type="number" id="cfg_'+key+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+data[key]+'" required></label>';
 openPanel('実験条件',(id>=0?'<p>変更を適用すると、形を保って自由造形に移ります。元に戻すとお題を再開できます。</p>':'')+
 (swarm()?
 select('kind','個体の構造',['cross3','cube'])+select('policy','近隣との制御',['sw36','sw43','off'])+number('watts','1体の送信電力（mW）',0,2,'any')+number('sun','日照倍率（1 で 1,361 W/m²）',0,2,'any')+
 '<button id="quiet">全員の初速をゼロにする</button><h3>24時間の合格条件</h3>全期間で最短 2.5 m 以上。最後の 2 時間は全機が連結し、各機の最近接距離が 6 ± 1.25 m、速度差 RMS が 30 µm/s 以下。':
 select('target','目標の方向',[1,-1])+number('angle','入射角（−60° 〜 60°）',-60,60,'any')+number('watts','ビーム電力（W）',0,5,'any')+
 '<h3>横推力の合格条件</h3>固定姿勢で選んだ方向へ 0.15 nN 以上。入射は 0° で ＋Z、正の角度で ＋X に傾きます。')+
 '<button id="apply" class="primary">条件を適用して再試験</button>');
 let quiet=false;
 if(swarm())on('quiet',()=>{quiet=!quiet;mark('quiet',quiet)});
 on('apply',()=>{
  const a=copy(data);
  for(const field of $('modal').querySelectorAll('input,select')){
   if(!field.reportValidity())return;
   const k=field.id.slice(4);a[k]=typeof data[k]==='number'?+field.value:field.value;
  }
  if(quiet)a.v=a.p.map(()=>[0,0,0]);
  dialog.close();
  if(JSON.stringify(a)!==JSON.stringify(data))setSnap({mode,id:-1,title:'条件変更',data:Clay.valid(mode,a)},{setup:false});
 });
});
on('help',()=>{
 openPanel('遊び方と計算の範囲','<h3>形を変えて試す</h3><p>お題を選んで、画面の形をなぞります。手を離すたびに再試験します。空白または右ボタンで回転、ホイールや2本指で拡大。Ctrl＋Z で1手戻す、Ctrl＋Y でやり直す。形の素や条件変更で自由造形に切り替わります。</p>'+
 '<h3>群れを動かす</h3><p>「つかむ」で1体を引くと半径内の仲間もついてきます。「Z 方向」を選ぶと上下だけ移動。「寄せる」「広げる」「ならす」は押し続けてください。自由造形で2〜64体に増減できます。半透明の面は分布の目安です。橙は接近または通信孤立。機体は拡大しています。</p>'+
 '<p>＋Z の平行太陽光と機間重力を受ける正対固定モデル。基準光圧とともに加速する座標で24時間分を計算。全期間 2.5 m 以上、最後の2時間は全機連結、最近接 6±1.25 m、速度差 RMS 30 µm/s 以下で成功。画面の間隔誤差・速度差は終盤の最大値。再生中は視点操作、途中の配置と速度を次の試験に利用できます。閾値付近は30秒刻みでも確認してください。</p>'+
 '<h3>個体を彫る</h3><p>16×16 の位相板を2層編集。第1層を選ぶと第2層を隠します。計算には両方を使用。反復は 4×4 の一筆を全タイルに繰り返し、対称は X 方向に鏡写し。青は入射、緑は主な透過、橙は合力。各矢印の長さは模式表示です。</p>'+
 '<p>60 GHz の薄い位相板と回折の近似計算です。目標は横推力 0.15 nN。群れの太陽光モデルと独立しており、彫った板を搭載して飛ぶ試験は含みません。</p>'+
 '<h3>試した案を残す</h3>履歴には直近24案を保存。比較元はモードごとに1案。編集を続けても達成記録は残ります。ブラウザーの保存領域が使えない場合は履歴から JSON で持ち出せます。');
});
function download(name,content){
 const url=URL.createObjectURL(new Blob([content],{type:'application/json'})),a=document.createElement('a');
 a.download=name;a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
on('historyOpen',()=>{
 openPanel('履歴と保存','<div class="flex"><button id="save">今の案を保存</button><button id="load">読込</button><button id="record">計算記録</button></div><p>JSON ファイルで別の端末にも移せます。「使う」で当時の案を再計算します。</p><div id="entries"></div>');
 on('save',()=>download('LUNA60-shape.json',JSON.stringify({format:'clay-1',...snap()})));
 on('load',()=>$('loadFile').click());$('record').disabled=!result;
 on('record',()=>download('LUNA60-run.json',JSON.stringify({format:'clay-1',...snap(),result})));
 for(const a of history){
  const div=document.createElement('div');div.className='entry';
  const label=document.createElement('div'),small=document.createElement('span');
  const b=document.createElement('button'),pin=document.createElement('button');
  label.textContent='#'+a.num+'　'+(a.mode==='swarm'?'群れ '+a.data.p.length+' 体':'個体')+'　'+(a.summary.passed?'成功':'失敗');
  label.className=a.summary.passed?'pass':'fail';
  small.textContent=a.mode==='swarm'?labels[a.data.policy]+'　最短 '+fmt(a.summary.gap)+' m　'+a.summary.h+' s':numeric(a.summary.fx)+' nN　'+a.data.angle+'°';
  label.append(small);b.textContent='使う';pin.textContent='比較元';
  b.onclick=()=>{dialog.close();setSnap(a)};
  pin.onclick=()=>{pins[a.mode]=a;compare();syncButtons();persist();pin.textContent='固定済み'};
  div.append(label,pin,b);$('entries').append(div);
 }
});
$('loadFile').onchange=async e=>{
 const file=e.target.files[0];e.target.value='';if(!file)return;
 try{
  if(file.size>8e6)throw Error('ファイルが大きすぎます');
  const raw=JSON.parse(await file.text());if(raw.format!=='clay-1')throw Error('形式が違います');
  const a=decoded(raw);dialog.close();setSnap(a);
 }catch(e){dialog.close();notice('読み込めません。造形ラボの JSON を選んでください')}
};
window.addEventListener('keydown',e=>{
 if(dialog.open||points.size||e.target.matches('input,select'))return;
 const k=e.key.toLowerCase();
 if(e.ctrlKey||e.metaKey){
  if(k==='z'||k==='y'){e.preventDefault();$(k==='y'||e.shiftKey?'redo':'undo').click()}
 }else if(k===' '&&swarm()&&e.target.tagName!=='BUTTON'){e.preventDefault();$('play').click()}
 else if(k==='1'||k==='2'||k==='3')camera(['iso','top','side'][+k-1]);
});
window.clay={state:()=>({mode,tool:o.tool,id,busy,result,data,history,frame,completed:[...completed]}),project:p=>view.project(p)};
resume();createWorker();view.setup(data);ui();compute(60,!history.length);if(!swarm()&&id>=0)camera('top');
})();
