/* Retain actual local proposals, peer adoptions and locks. Never invent a
   provenance for a shape from a legacy save. Stored rows are numeric only. */
const Chronicle=(()=>{
 'use strict';
 const archive=new Map(),fixed=['自由','第1層固定','第2層固定','全層固定'];
 function compress(h){
  const core=h.slice(0,16).concat(h.slice(256,272));
  return h.every((v,i)=>v===core[(i>>8)*16+(i%16)])?core:h.slice();
 }
 const expand=h=>h.length===32?Array.from({length:512},(_,i)=>h[(i>>8)*16+(i%16)]):h.slice();
 function validate(d){
  if(!d)return;
  const {unit,mission,start,events,initial}=d;
  const ok=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
  const val=v=>Number.isFinite(v)&&v>=0&&v<1e6;
  if(!ok(unit,1,1e9)||!ok(mission,1,3)||!val(initial)||!Array.isArray(start)||![32,512].includes(start.length)||
     !School.valid(expand(start))||!Array.isArray(events)||events.length>10000||
     events.some((e,i)=>!Array.isArray(e)||e.length!==6||!val(e[0])||!ok(e[1],0,1e9)||!ok(e[2],0,3)||
       !ok(e[3],0,School.attempts)||!ok(e[4],0,60)||!val(e[5])))throw Error('学習記録を確認してください');
  return Object.freeze({unit,mission,start:Object.freeze(start.slice()),initial,
   events:Object.freeze(events.map(e=>Object.freeze(e.slice())))});
 }
 function begin(u,m){
  u.session={unit:u.id,mission:m.id,start:compress(u.h),initial:u.result.error,events:[]};
 }
 function log(u,a){
  u.session.events.push([u.result.error,a.source||0,u.locks,a.accepted,a.contacts,a.own]);
 }
 function builtin(key){
  if(archive.has(key))return archive.get(key);
  if(key==='studio'){
   const d=StudioTraining;
   archive.set(key,{unit:d.c.seed,mission:0,start:d.h,initial:d.start,
    events:d.history.map(v=>[v,0,0,0,0,v]),legacy:true});
  }else{
   const a=ArenaModel.archive.find(item=>'base'+item.missionId===key);
   if(a){
    const h=ArenaModel.seed(a.seed),m=ArenaModel.missions[a.missionId-1],events=[];
    const run=ArenaModel.train(h,m,a.seed,a.steps,0,0,(_,out,accepted)=>events.push([out.error,0,0,+accepted,0,out.error]));
    if(run.h.every((v,i)=>Math.abs(v-a.h[i])<1e-12))
     archive.set(key,{unit:a.seed,mission:a.missionId,start:h,initial:run.before.error,events,example:true});
   }
  }
  return archive.get(key);
 }
 function trail(u,skills){
  const list=[],visited=new Set(),names=[];
  if(u.session?.events.length)list.push({name:'今回の学習',d:u.session,h:u.h});
  let s=u.session?skills.find(x=>x.id===u.parent):u;
  while(s&&!visited.has(s.id)){
   visited.add(s.id);names.push(s.name);
   const d=s.trace||builtin(s.id);
   if(d&&(!list.length||list.at(-1).d.events.length!==d.events.length||list.at(-1).h.some((x,i)=>x!==s.h[i])))
    list.push({name:s.name,d,h:s.h});
   s=skills.find(a=>a.id===s.parent);
  }
  return {list,names:names.reverse()};
 }
 function original(u,skills){
  const a=trail(u,skills).list[0];
  return a?expand(a.d.start):null;
 }
 function mask(c,h){
  const g=c.getContext('2d');
  for(let l=0;l<2;l++)for(let y=0;y<16;y++)for(let x=0;x<16;x++){
   const v=h[ClayPlate.idx(x,y,l)];
   g.fillStyle='hsl('+(l?39:172)+',80%,'+(v*70+10)+'%)';
   g.fillRect(l*166+x*10,(15-y)*10,9.4,9.4);
  }
 }
 function render(host,u,skills,esc){
  const {list,names}=trail(u,skills);
  const path=names.length?'<p class="route">'+names.map(esc).join('　›　')+'</p>':'';
  if(!list.length){
   host.innerHTML=path+'<p>'+(u.session&&!u.parent?'未学習の初期形状です。個体メニューの「この個体を学習」で探索を開始できます。':'形状は保存されていますが、造形や以前の保存時の学習履歴はありません。')+'</p>';
   return;
  }
  host.innerHTML=path+(list.length>1?'<div class="pills">'+list.map((a,i)=>'<button data-run="'+i+'">'+esc(a.name)+'</button>').join('')+'</div>':'')+'<div class="traceBody"></div>';
  function view(index){
   for(const b of host.querySelectorAll('[data-run]'))b.setAttribute('aria-pressed',+b.dataset.run===index);
   const {d,h}=list[index],m=ArenaModel.missions[d.mission-1],old=expand(d.start);
   const events=d.events,steps=events.length,all=[d.initial,...events.map(e=>e[0])];
   const metric=d.legacy?'評価値':'誤差',fmt=v=>d.legacy?v.toFixed(5):v.toFixed(2)+' mm';
   const units=d.example?'案':'世代',top=Math.max(...all,m?.radius||0,1e-9),low=d.legacy?Math.min(...all)*.98:0;
   const px=i=>10+460*i/Math.max(1,steps),py=v=>130-112*(v-low)/(top-low);
   const description=d.legacy?'旧設計工房で地球周回を想定。各世代 '+StudioTraining.c.pop+' 案を比較し、評価値の小さい形状を保持。':
    '課題0'+m.id+'「'+m.name+'」　入射 '+m.angle+'° ・ 2 W ・ 許容 '+m.radius+' mm<br>'+
    (d.example?'初期シード '+d.unit+' で候補を順に生成。現在の物理モデルで保存形状まで再計算しました。':
     '個体 #'+d.unit+' が毎世代4案の厚みを変え、通過面に届く案を優先し、誤差の小さい形状を選択。受信した案も同じ条件で再試験。');
   const el=host.querySelector('.traceBody');
   el.innerHTML='<p>'+description+'</p><div class="historyMasks"><div><canvas width="326" height="160"></canvas><small>開始時　'+fmt(all[0])+'</small></div><b>→</b><div><canvas width="326" height="160"></canvas><small>'+steps+units+'後　'+fmt(all.at(-1))+'</small></div></div>'+
    '<small>各図の左が第1層、右が第2層。変更したセルは順に '+[0,1].map(l=>h.slice(l*256,l*256+256).filter((v,i)=>v!==old[l*256+i]).length).join(' 個・')+' 個。</small>'+
    '<svg viewBox="0 0 480 140" role="img" aria-label="'+metric+'の変化">'+[18,46,74,102,130].map(y=>'<path d="M10 '+y+'H470" stroke="#aac8e01c"/>').join('')+
    (m?'<path d="M10 '+py(m.radius)+'H470" stroke="#ffbe74" stroke-dasharray="4 4"/>':'')+
    '<polyline points="'+all.map((v,i)=>px(i)+','+py(v)).join(' ')+'" fill="none" stroke="#73f4d9" stroke-width="2.4"/>'+
    events.map((e,i)=>e[1]?'<circle cx="'+px(i+1)+'" cy="'+py(e[0])+'" r="4" fill="#c49cff"/>':'').join('')+
    '<path class="traceMarker" d="M0 5V135" stroke="#fff" opacity=".65"/><circle r="5" fill="#fff" class="traceCursor"/></svg>'+
    '<input class="scrollTrace" type="range" min="0" max="'+steps+'" value="'+steps+'" aria-label="学習履歴">'+
    '<small>緑は'+metric+(m?'、橙は目標':'')+(events.some(e=>e[1])?'、紫は受信した形状の採用':'')+'。スライダーで振り返れます。</small><div class="traceStep"></div>';
   const canvases=el.querySelectorAll('canvas');
   mask(canvases[0],old);mask(canvases[1],h);
   const slider=el.querySelector('input');
   slider.oninput=()=>{
    const i=+slider.value,e=events[i-1],cursor=el.querySelector('.traceCursor');
    el.querySelector('.traceMarker').setAttribute('transform','translate('+px(i)+' 0)');
    cursor.setAttribute('cx',px(i));cursor.setAttribute('cy',py(all[i]));
    el.querySelector('.traceStep').innerHTML='<b>'+(i?i+units+'目':'開始時')+'　'+metric+' '+fmt(all[i])+'</b>'+
     (!i?'':d.legacy?'<small>シード '+d.unit+'　旧設計工房の保存記録</small>':d.example?'<small>'+(e[3]?'この候補を採用':'以前の案を保持')+'</small>':
      '<small>'+fixed[e[2]]+' ・ 自力で '+e[3]+'/4 案を採用 ・ 近隣 '+e[4]+' 体を比較<br>探索シード '+(d.unit+10007*(i-1))+'　'+
      (e[1]?'#'+e[1]+' から受信して採用　'+fmt(e[5])+' → '+fmt(e[0]):e[3]?'自力で更新':'前世代を保持')+'</small>');
   };
   slider.oninput();
  }
  for(const b of host.querySelectorAll('[data-run]'))b.onclick=()=>view(+b.dataset.run);
  view(0);
 }
 return {validate,begin,log,trail,original,render};
})();
