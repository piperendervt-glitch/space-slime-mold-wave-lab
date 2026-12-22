const glyphs={nn:'M5 4h4v4H5zM15 10h4v4h-4zM5 16h4v4H5zM9 6l6 6-6 6M7 8v8',compare:'M3 4h7v16H3zM14 4h7v16h-7z',tune:'M3 6h4m4 0h10M3 12h11m4 0h3M3 18h4m4 0h10M7 4h4v4H7zM14 10h4v4h-4zM7 16h4v4H7z',orbit:'M2 18C-1 14 19 1 22 6S5 22 2 18zM20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0z',focus:'M3 9V4h5M16 4h5v5M3 15v5h5M16 20h5v-5M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',eye:'M2 12Q12-3 22 12 12 27 2 12M9 12a3 3 0 1 0 6 0 3 3 0 1 0-6 0',again:'M3 10A9 9 0 1 1 5 18M3 4v6h6',log:'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4',play:'M6 4l13 8-13 8z',pause:'M6 5h3v14H6zM15 5h3v14h-3z'};
function icon(name){return '<svg width="18" height="18" viewBox="0 0 24 24" fill="'+(['play','pause'].includes(name)?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="'+glyphs[name]+'"/></svg>'}
for(let b of document.querySelectorAll('#space [data-g]'))b.innerHTML=icon(b.dataset.g);
function click(id,fn){$(id).onclick=fn}
let toastTimer;
function toast(s){$('sfToast').textContent=s;$('sfToast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('sfToast').hidden=true,3800)}
function snap(){return {c:{...c},h:[...h],locks:[...locks],title,history:[...history],res:sim}}
function seek(t,run=false){
 let room=advance(t);playing=run&&room;dirty=true;
 $('sPlay').innerHTML=icon(playing?'pause':'play');$('sPlay').ariaLabel=playing?'一時停止':'再生'
}
function loadSim(cfg,retain=true,run=false,t=0){
 let s=cfg.res||P.simulate(cfg.c,cfg.h);
 if(s.rows.some(r=>!Number.isFinite(r.speed+r.spin+r.dist+r.alt+r.abs+r.q[0])))throw Error('数値が発散しました。刻みを小さくしてください。');
 if(retain&&sim)A=snap();
 if(window.flight?.studio)window.flight.studio.clearRun();
 c={...cfg.c};h=cfg.h.slice();locks=cfg.locks.slice();history=(cfg.history||[]).slice();title=cfg.title;
 sim=s;env=P.env(c,h);resetTrace();shape();seek(t,run)
}
function preset(id){
 let trained=['heavy','trained','fixed','torque','beam','long'].includes(id);
 let config={...P.defaults,...({heavy:{mass:15},fixed:{free:false},torque:{torque:false},beam:{beam:false},long:{duration:5700},return:{vx:.65,kick:true,dv:-1.4},space:{beam:false},moon:{planet:'moon',alt:100},bennu:{planet:'bennu',alt:.8,au:1.126}}[id]||{})};
 return {c:config,h:trained?[...PRETRAIN.best]:P.make('default'),locks:locks.map(()=>false),title:trained?'学習済み 40 世代':'初期 2 層',history:trained?PRETRAIN.history:[]}
}
function choose(m){
 mode=m;if(m)previousMap=m;
 $('space').classList.toggle('map',!!mode);$('space').classList.toggle('plot',m===3);
 $('mapToggle').querySelector('span').textContent=m?'機体に戻る':'全体マップ';
 ['globalView','closeView','chartView'].forEach((k,j)=>$(k).classList.toggle('sel',m===j+1));dirty=true
}
function draw(){
 dirty=false;advance(time);index=at(time);let v=rows[index],s=sim.stats,done=time>=s.t-1e-7,ok=done?s.ok:v.valid;
 let state=done?(s.impact?'失敗・衝突':s.ok?'成功':'失敗'):v.valid?(v.back?'再進入':'判定中'):'離脱';
 if(!done&&c.goal==='recover')state=v.valid?'復帰・判定中':(v.back?'再離脱':'復帰待ち');
 let col=ok?mint:coral;
 $('sfState').textContent=state;$('sfState').style.color=col;
 $('sfNow').textContent=flightFault?'計算停止':v.alt<=0?'天体に衝突':done?('現在 · '+(v.valid?(v.back?'再進入':'範囲内'):'離脱中')+'　滞在 '+fmt(v.t?v.inside/v.t*100:+v.valid*100,1)+'%'):('判定 '+c.duration+' s');
 $('sfNow').style.color=v.valid?mint:coral;
 $('sfTiny').textContent=done?(fmt(s.t,c.dt<1?1:0)+' s 判定'):'滞在 '+fmt(v.t?v.inside/v.t*100:+v.valid*100,1)+'%';
 $('planetTag').textContent=c.planet.toUpperCase()+'  /  '+title+'  ·  近似';
 $('sfDist').innerHTML=prettyDist(v.dist,v.dist<1?2:1);
 $('sfTol').textContent='目標からの偏差　許容 '+fmt(c.tol,c.tol<1?2:Math.ceil(c.tol)===c.tol?0:1)+' mm';
 $('sfMeter').style.width=Math.min(100,v.dist/c.tol*100)+'%';$('sfMeter').style.background=v.valid?mint:coral;
 $('sfTime').textContent=fmt(v.t,c.dt<1?1:0)+' s';
 $('sTime').value=Math.round(10000*(time-band[0])/(band[1]-band[0]));
 $('sfTelemetry').innerHTML=[['高度',fmt(v.alt/1000,v.alt<10000?3:1),'km'],['軌道速度',fmt(v.speed/1000,v.speed<1000?5:2),'km/s'],['外力',fmt(norm(v.F)*1e9,2),'nN'],[c.free?'角速度':'姿勢固定',fmt(v.spin,3),'°/s']].map(([n,f,u])=>'<div>'+n+'<strong>'+f+' <small>'+u+'</small></strong></div>').join('');
 let predicted=events.find(z=>z[0]>time&&z[0]<=band[1]);
 let first=predicted?(predicted[1]?'再進入':'離脱')+'予測 '+fmt(predicted[0],1)+' s':last.alt<=0&&band[1]>=last.t?'衝突 '+fmt(last.t,1)+' s':'予測 '+fmt(band[1],0)+' s まで';
 $('mapNote').textContent=['','実縮尺・重なる軌道は「偏差を拡大」で確認','目標と共に回る座標系・青い球の内側が許容範囲','縦軸は同時刻の目標位置からの距離'][mode]+'\n'+(done?'判定 '+c.duration+' s　':'条件継続時　')+first;
 if(window.flight?.studio)flight.studio.hud(v,done);
 if(window.flight?.motion)flight.motion.hud(v);
 scene(v);drawMap();strip()
}
function step(now){
 let dt=Math.min(.3,(now-clock)*.001);clock=now;
 if(document.body.classList.contains('inFlight')&&!$('flightDialog').open&&!$('studio').open){
  if(playing&&!document.hidden){
   time+=dt*parseFloat($('sRate').value);dirty=true;
   if(time>=last.t&&held())seek(last.t)
  }
  if(dirty||(!mode&&waveCamera()&&playing))draw()
 }
 requestAnimationFrame(step)
}
click('sPlay',()=>seek(time>=last.t&&held()?0:time,!playing));click('sRestart',()=>seek(0,true));
$('sTime').oninput=e=>seek(band[0]+(band[1]-band[0])*e.target.value/10000);
click('mapToggle',()=>choose(mode?0:previousMap));click('sfMini',e=>choose(e.target.id==='miniPlot'?3:1));
for(let [i,k] of ['globalView','closeView','chartView'].entries())click(k,()=>choose(i+1));
click('homeCam',()=>{poses[mode]=homes[mode].slice();dirty=true});
click('clean',()=>{$('space').classList.add('minimal');if(mode===3)choose(0)});
click('sRestore',()=>{$('space').classList.remove('minimal');dirty=true});
click('goLab',async()=>{await alRecords;if(!window.lab)return;document.body.classList.remove('inFlight');dispatchEvent(new Event('resize'));lab.show(0)});
click('toFlight',()=>{document.body.classList.remove('design');document.body.classList.add('inFlight');resize()});
addEventListener('keydown',e=>{
 if(!document.body.classList.contains('inFlight')||$('flightDialog').open||$('studio').open||/INPUT|SELECT|BUTTON/.test(e.target.tagName)||e.ctrlKey||e.metaKey)return;
 if(e.code==='KeyM')$('mapToggle').click();if(e.code==='Space')$('sPlay').click();if(e.key==='Escape'){$('sRestore').click();choose(0)}
});
window.flight={status:()=>({c,title,time,playing,index,stats:sim.stats,mode,h,locks,band,events,row:rows[at(time)],traceEnd:last.t,traceStart:rows[0].t,flightFault,timeline}),seek:(t,m=mode,az,el,zoom)=>{choose(m);if(az!==undefined)poses[m]=[az,el,zoom];seek(t);draw()},preset:k=>{loadSim(preset(k));draw()}};
loadSim(preset('base'),false,true);let clock=performance.now();requestAnimationFrame(step);

