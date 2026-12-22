// Workshop state is independent of playback. The same 512 physical heights
// and per-cell locks are passed through bench, optimizer and free flight.
;(()=>{
const S=StudioCore,dg=$('studio'),panel=$('sdPanel'),storage='LUNA60.studio.v1',types={neural:'回折NN',input:'入力格子',output:'出力格子',lens:'レンズ',flat:'平板'};
const copy=x=>JSON.parse(JSON.stringify(x)),safe=s=>typeof s==='string'&&s.trim()&&s.length<=24&&!/[<>&"'\x00-\x1f]/.test(s);
const button=(id,t,css='')=>'<button id="'+id+'" class="'+css+'">'+t+'</button>',fmm=v=>v==null?'—':fmt(v,2)+' mm',seconds=x=>x==null?'なし':fmt(x,1)+' s';
const mission=k=>S.missions.find(m=>m.id===k);
const keys=['beam','watts','ghz','sigma','bx','by','tilt','beamAz','solar','sunEl','sunAz','roll','pitch','yaw','blink','cycle','move','duty'];
let tabID=0,project,book=[],prior=[],selected=5,level=1,cell=5,tool='neural',stamp={dir:0,period:4,fill:.5,depth:1,phase:0,seed:603},explode=true,isolate=false,showWave=true,bench=null,previewT=0,active=null,trial=null,job=null,phase=null,storeOK=true,runIndex=0,calc,checked;
const shapeState=()=>({h:[...project.h],locks:[...project.locks],roles:[...project.roles],history:[...project.history]});
const offset=()=>level*256+selected*16;
const tag=(i=selected)=>'ABCD'[i%4]+(1+(i>>2));
function base(id='recover'){
 let cfg={...P.defaults,...mission(id).params};
 return {name:'LUNA-01',id,c:cfg,lab:{...cfg},h:P.make('default'),locks:Array(512).fill(false),roles:Array(32).fill('neural'),history:[]}
}
function validateProject(q){
 if(!q||!safe(q.name)||!(mission(q.id)||q.id==='custom')||!Array.isArray(q.roles)||q.roles.length!==32||!q.roles.every(k=>Object.hasOwn(types,k)||k==='custom'))throw Error('設計名またはブロックが無効です。');
 if(!q.lab||!q.c)throw Error('試験条件がありません。');
 const core=readShape({...q,title:q.name},view);
 const lab={...core.c};for(let k of keys)lab[k]=q.lab[k];validate(lab);
 return {name:q.name,id:q.id,c:core.c,lab,h:core.h,locks:core.locks,history:core.history,roles:[...q.roles]}
}
function restore(o){
 if(o?.version!=='LUNA60-Studio-1'||!Array.isArray(o.book)||o.book.length>12)throw Error('工房で保存した JSON を選択してください。');
 const q=validateProject(o.project),b=o.book.map(item=>{
  let v=validateProject(item.design);
  if(!Number.isSafeInteger(item.num)||item.num<1)throw Error('試行番号の形式が無効です。');
  return {num:item.num,design:v,judgment:evaluate(v).j}
 });
 project=q;book=b;runIndex=Math.max(0,...book.map(b=>b.num));prior=[];trial=null
}
function saveObject(){return {version:'LUNA60-Studio-1',project,book}}
function persist(){try{localStorage.setItem(storage,JSON.stringify(saveObject()));storeOK=true}catch{storeOK=false}}
function msg(t,bad=false){$('sdMsg').textContent=t+(!storeOK?'　端末保存不可。JSON 保存を利用してください。':'');$('sdMsg').style.color=bad?'#ff9983':''}
function stop(){if(job){job.terminate();job=null;trial=null}}
function label(){return mission(project.id)?.name||'自由試験'}
function modeLine(q=project){
 let z=q.c;
 return z.goal==='recover'?'最後の '+z.recoverHold+' 秒を '+z.tol+' mm 以内に維持':z.strict?'全 '+z.duration+' 秒を '+z.tol+' mm 以内に維持':'半径 '+z.tol+' mm 内に '+z.minStay+'% 以上滞在し範囲内で終了'
}
function note(){msg([tag()+'　'+(level?'上層':'下層')+'　固定 '+project.locks.filter(Boolean).length+' / 512 セル', '試験台では機体を静止させ、入射と出射を計算します。',modeLine(),modeLine(),'直近12回を記録。選んだ形状・学習条件・照射設定を復元できます。'][tabID])}
function evaluate(q,heights=q.h,z=q.c){
 let res=P.simulate(z,heights);if(!Number.isFinite(res.stats.max+res.stats.score))throw Error('計算が発散しました。条件を確認してください。');
 let j=S.judge(null,res,z);
 return {res,j}
}
function invalidate(){trial=null;checked=null}
function beforeEdit(){
 prior.push(shapeState());if(prior.length>40)prior.shift();project.history=[];invalidate()
}
function benchUpdate(){
 if(!bench)return;
 // To keep the bench fixed, set COM position to zero relative to the beam
 // axis, remove gravity/drag and prevent celestial occultation.
 const z={...project.c,...(tabID<2?project.lab:{}),side:project.c.side,n:project.c.n,depth:project.c.depth,gap:project.c.gap,reflect:project.c.reflect,sAbs:project.c.sAbs,eff:project.c.eff,refl:project.c.refl,absorb:project.c.absorb,gravity:false,drag:false,gg:false,eclipse:false};
 const e=P.env(z,project.h),{q}=P.initial(z),zero=[0,0,0],a=P.loads(e,tabID<2?previewT:0,zero,zero,q,zero,true);
 const turn=x=>P.rot(q,x);
 const row={q,sun:a.S,beam:a.B,sunDir:a.sunDir,beamDir:a.beamDir,Fsolar:turn(a.solarForce),Fbeam:turn(a.beamForce),F:a.world,center:a.center,shade:false,irradiance:a.irradiance,abs:a.abs,t:previewT};
 calc={row,orders:a.rays,spot:a.spot,tor:a.tor,sca:a.scattered};
 bench.update({c:z,h:project.h,locks:project.locks,tile:selected,cell,layer:level,explode,isolate,showWave,row,rays:a.rays,spot:a.spot});
 $('sdViewTag').textContent=(tabID<2?'照射台':'投入条件・静止試験')+'　/　'+(z.beam?z.ghz+' GHz':'人工波 OFF')+(z.solar?' ＋ 太陽光':'');
 $('sdMeters').innerHTML=[['受光・受電 W',a.B+a.S,'#f2ce87'],['Fx　nN',a.world[0]*1e9,'#80eddb'],['Fy　nN',a.world[1]*1e9,'#93cbff'],['Fz　nN',a.world[2]*1e9,'#ff9d7d']].map(([s,v,k])=>'<div><small>'+s+'</small><b style="color:'+k+'">'+(v>0&&k!=='#f2ce87'?'+':'')+fmt(v,Math.abs(v)>99?1:3)+'</b></div>').join('');
 for(let [k,b] of [['sdExplode',explode],['sdSolo',isolate],['sdWave',showWave]])$(k).classList.toggle('sel',b);
 if(tabID===1&&$('sdSpot'))spotPlot()
}
const configBar=(k,l,obj,min,max,step=1,unit='')=>'<label class="sdBar">'+l+'<input type="range" id="sd_'+k+'" min="'+min+'" max="'+max+'" step="'+step+'" value="'+obj[k]+'"><output id="sdv_'+k+'" data-unit="'+unit+'">'+obj[k]+unit+'</output></label>';
const toggle=(id,s,v)=>'<label class="sdToggle"><input type="checkbox" id="'+id+'" '+(v?'checked':'')+'>'+s+'</label>';
function bindBars(obj,doit){
 for(let node of panel.querySelectorAll('input[type=range]')){
  let k=node.id.slice(3);node.oninput=()=>{let v=$('sdv_'+k);obj[k]=+node.value;v.textContent=node.value+v.dataset.unit;doit(k)};
  node.onchange=()=>persist()
 }
}
function pattern(k=tool,extra=0){return S.pattern(k,{...stamp,seed:stamp.seed+extra,levels:project.c.levels})}
function writeTile(l,i,k,recipe,locked){
 let off=l*256+i*16;
 for(let j=0;j<16;j++){project.h[off+j]=recipe[j];project.locks[off+j]=locked}
 project.roles[l*16+i]=k
}
function stampOne(all=false){
 beforeEdit();for(let j=0;j<16;j++)if(all||j===selected)writeTile(level,j,tool,pattern(tool,all?j:0),tool!=='neural');
 refresh(true);msg((all?'選択層':tag())+' に '+types[tool]+' を配置。'+(tool==='neural'?'学習対象です。':'学習時は高さを固定します。'))
}
function paired(){
 beforeEdit();
 for(let i=0;i<16;i++){
  let lower=(i%4+(i>>2))%2===0,dir=i%4<2?0:180;
  let opt={dir,period:4,depth:.875,levels:project.c.levels,seed:603+i};
  // Two screens on the optical path. Alternate grating-to-network and
  // network-to-grating tiles. Do not assume a third layer or cross-tile routing.
  writeTile(lower?0:1,i,lower?'input':'output',S.pattern(lower?'input':'output',opt),true);
  writeTile(lower?1:0,i,'neural',S.pattern('neural',opt),false)
 }
 selected=5;level=1;tool='neural';refresh();msg('入力格子 → NN と NN → 出力格子を交互に配置。格子256セルを固定しました。')
}
function color(v,l){return 'hsl('+(l?38:174)+',58%,'+(12+v*60)+'%)'}
function paintTile(g,x,y,w,h,i,k,z,active=false){
 const off=k*256+i*16;
 for(let j=0;j<16;j++){g.fillStyle=color(z?z[j]:project.h[off+j],k);g.fillRect(x+j%4*w/4,y+(3-(j>>2))*h/4,w/4-1.5,h/4-1.5)}
 if(z)return;
 let pinned=project.locks.slice(off,off+16).filter(Boolean).length;
 if(pinned){g.fillStyle=pinned===16?'#ff936d':'#ffdf88';g.beginPath();g.moveTo(x+w-18,y);g.lineTo(x+w,y);g.lineTo(x+w,y+18);g.fill()}
 if(active){g.strokeStyle='#ffffff';g.lineWidth=5;g.strokeRect(x-2,y-2,w+2,h+2)}
}
function boards(){
 for(let l=0;l<2;l++){
  let cv=$('sdBoard'+l),g=cv.getContext('2d');g.clearRect(0,0,400,320);
  for(let i=0;i<16;i++)paintTile(g,i%4*100+5,(3-(i>>2))*80+5,90,70,i,l,null,level===l&&i===selected);
  cv.onclick=e=>{let b=cv.getBoundingClientRect(),x=clamp(Math.floor(4*(e.clientX-b.left)/b.width),0,3),y=clamp(Math.floor(4*(e.clientY-b.top)/b.height),0,3);level=l;pickTile(x+4*(3-y),cell);e.stopPropagation()};
  click('sdLayer'+l,()=>{level=l;refresh(true)})
 }
 palette()
}
function palette(){
 for(let k of Object.keys(types)){
  let g=$('sdIcon'+k).getContext('2d');g.clearRect(0,0,80,64);paintTile(g,0,0,80,64,0,level,pattern(k));
  $('sdTool'+k).classList.toggle('sel',k===tool)
 }
}
function pickTile(i,j){
 if(job||!Number.isInteger(i)||i<0||i>15)return;
 selected=i;cell=j??cell;
 if(tabID===0)refresh(true);else benchUpdate()
}
function designPage(){
 const k=offset(),pinned=project.locks.slice(k,k+16).every(Boolean),role=types[project.roles[16*level+selected]]||'個別編集';
 panel.innerHTML='<div class="sdBetween"><div class="sdFlex">'+button('sdPair','格子＋NN の見本')+button('sdBasic','初期2層')+'</div>'+button('sdUndo','↶ 戻す')+'</div>'+
 '<div class="sdBoards">'+[0,1].map(i=>'<button id="sdLayer'+i+'" class="sdBoard '+(level===i?'sel':'')+'"><span>'+(i?'上層 ・ 出射側':'下層 ・ 入射側')+'</span><canvas width="400" height="320" id="sdBoard'+i+'"></canvas></button>').join('')+'</div>'+
 '<div class="sdBetween"><b>'+(level?'上層':'下層')+'　'+tag()+'　'+role+'</b>'+button('sdPin',pinned?'固定を解除':'ブロックを固定')+'</div>'+
 '<div class="sdPalette">'+Object.entries(types).map(([k,v])=>button('sdTool'+k,'<canvas width="80" height="64" id="sdIcon'+k+'"></canvas>'+v)).join('')+'</div>'+
 '<div class="sdFlex">'+button('sdPlace','ここに配置','sdPrimary')+button('sdFill','この層に一括配置')+button('sdRoll','乱数を更新')+'</div>'+
 '<div id="sdBrush"></div><h3>セルの高さを直接編集</h3><div class="sdCells"><div class="sdCellGrid">'+Array.from({length:16},(_,n)=>{let j=n%4+4*(3-(n>>2));return '<button class="'+(cell===j?'sel ':'')+(project.locks[k+j]?'lock':'')+'" id="sdCell'+j+'" style="background:'+color(project.h[k+j],level)+'">'+fmt(project.h[k+j]*project.c.depth,1)+'</button>'}).join('')+'</div><div><small>高さ mm</small><b id="sdHeightLabel" style="display:block">'+fmt(project.h[k+cell]*project.c.depth,2)+'</b><input id="sdHeight" type="range" min="0" max="'+(project.c.levels-1)+'" step="1" value="'+Math.round(project.h[k+cell]*(project.c.levels-1))+'">'+toggle('sdCellLock','セルを固定',project.locks[k+cell])+'</div></div>'+
 '<div class="sdSub sdFlex">'+button('sdFlightShape','飛行中の機体を取込')+button('sdFlat','平板から作る')+'</div><p>白枠が編集位置、橙の角が固定セルを含むブロックです。固定は学習時に有効。格子は凹凸のある薄い位相板として計算します。各ブロックで向かい合う2層が結合します。隣のブロックへ伝わる波や導波路結合は含みません。</p>';
 boards();brush();
 click('sdPair',paired);
 function loadBody(data,roleName){beforeEdit();project.h=data;project.locks=Array(512).fill(false);project.roles=Array(32).fill(roleName);refresh()}
 click('sdBasic',()=>loadBody(P.make('default'),'neural'));click('sdFlat',()=>loadBody(P.make('flat'),'flat'));
 click('sdFlightShape',()=>{loadBody(h.slice(),'custom');project.locks=locks.slice();for(let key of ['side','mass','depth','n','gap','levels','thick','eff','refl','absorb','comX','comY','comZ'])project.c[key]=c[key];project.lab={...project.c};refresh()});
 click('sdUndo',()=>{if(prior.length){Object.assign(project,prior.pop());invalidate();refresh(true)}});$('sdUndo').disabled=!prior.length;
 click('sdPin',()=>{beforeEdit();project.locks.fill(!pinned,k,k+16);refresh(true)});
 for(let kind of Object.keys(types))click('sdTool'+kind,()=>{tool=kind;palette();brush();msg('ブラシを選択。配置ボタンで書き込みます。')});
 click('sdPlace',()=>stampOne());click('sdFill',()=>stampOne(true));click('sdRoll',()=>{stamp.seed++;tool='neural';palette();brush()});
 for(let j=0;j<16;j++)click('sdCell'+j,()=>{cell=j;refresh(true)});
 $('sdCellLock').onchange=e=>{beforeEdit();project.locks[k+cell]=e.target.checked;refresh(true)};
 let edit=false;
 $('sdHeight').oninput=e=>{if(!edit){beforeEdit();edit=true}
  let t=+e.target.value/(project.c.levels-1);project.h[k+cell]=t;project.roles[16*level+selected]='custom';project.locks[k+cell]=true;
  $('sdCellLock').checked=true;$('sdHeightLabel').textContent=fmt(t*project.c.depth,2);let sel=$('sdCell'+cell);sel.textContent=fmt(t*project.c.depth,1);sel.classList.add('lock');sel.style.background=color(t,level);
  $('sdUndo').disabled=false;boards();benchUpdate();note()
 };
 $('sdHeight').onchange=()=>{edit=false;refresh(true)}
}
function brush(){
 let b=(k,l,min,max,step,u='')=>configBar(k,l,stamp,min,max,step,u);
 $('sdBrush').innerHTML=(['input','output'].includes(tool)?b('dir','格子の方向',0,345,15,'°')+b('period','周期 / セル',1,8,.25)+b('phase','位相オフセット',0,1,.0625):'')+(tool==='input'?b('fill','溝の比率',0,1,.05):'')+(tool==='lens'?b('period','直径 / セル',1,8,.25):'')+(tool!=='flat'?b('depth','高さの割合',0,1,.025):'')+
 '<small>'+({input:'二値格子',output:'階段状のブレーズ格子',neural:'高さを学習できる16セル　シード '+stamp.seed,lens:'放物面状の位相板',flat:'起伏なし'})[tool]+'　·　セル幅 '+fmt(project.c.side/16,2)+' mm</small>';
 for(let el of $('sdBrush').querySelectorAll('input'))el.oninput=()=>{let k=el.id.slice(3),out=$('sdv_'+k);stamp[k]=+el.value;out.textContent=el.value+out.dataset.unit;palette()}
}


function spotPlot(){
 let cv=$('sdSpot'),g=cv.getContext('2d'),z=project.lab,a=calc.row;
 let m=Math.max(42,z.side*.72,Math.abs(z.bx)+z.move,Math.abs(z.by)),k=100/m;
 g.fillStyle='#05121e';g.fillRect(0,0,570,224);
 g.save();g.translate(133,112);
 for(let i=-5;i<=5;i++){line(g,[[i*20,-100],[i*20,100]],'#7195b333');line(g,[[-100,i*20],[100,i*20]],'#7195b333')}
 let x=a.center[0]*1e3*k,y=-a.center[1]*1e3*k,r=Math.max(3,z.sigma*k*2.5);
 let grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,'#b5faffcc');grad.addColorStop(.35,'#2994f572');grad.addColorStop(1,'#006cff00');
 g.beginPath();g.rect(-100,-100,200,200);g.clip();if(a.beam>0)dot(g,[x,y],grad,r);
 let size=z.side*k;g.strokeStyle='#85edd5';g.lineWidth=2;g.strokeRect(-size/2,-size/2,size,size);
 dot(g,[x,y],coral,6);g.restore();
 const legends=[['電波入射',fmt(a.beam,3)+' W'],['日射入射',fmt(a.sun,3)+' W'],['吸収',fmt(a.abs,3)+' W'],['トルク',fmt(norm(calc.tor)*1e12,2)+' pN·m']];
 for(let i=0;i<legends.length;i++){words(g,legends[i][0],265,45+i*44,'#b2c8da',18);words(g,legends[i][1],552,45+i*44,i===0?mint:'#eaf7ff',20,'right')}
 $('sdSpectrum').textContent='真空波長 '+fmt(299.792458/z.ghz,3)+' mm　伝搬する出射方向 '+calc.orders.filter(o=>o.power>1e-10).length+' 本';
}
function labPage(){
 let z=project.lab;z.previewT=previewT;
 let b=(k,l,min,max,step,u)=>configBar(k,l,z,min,max,step,u);
 panel.innerHTML='<div class="sdBetween"><b>照射位置をドラッグ</b>'+button('sdSync','投入条件に反映','sdPrimary')+'</div><p>静止試験 · XY 平面の照射中心と板の外形。入力変更で推力も更新します。</p><canvas id="sdSpot" width="570" height="224"></canvas><p id="sdSpectrum"></p>'+
 '<div class="sdBetween">'+toggle('sdBeam','人工波',z.beam)+toggle('sdSolar','太陽光',z.solar)+toggle('sdBlink','点滅',z.blink)+button('sdRevert','投入値に戻す')+'</div>'+
 b('ghz','周波数',5,300,1,' GHz')+b('watts','送信電力',0,100,.1,' W')+b('sigma','ビーム幅 σ',2,Math.max(100,z.sigma),.5,' mm')+b('tilt','入射傾斜',0,180,1,'°')+b('beamAz','入射方位',-360,360,1,'°')+
 b('bx','中心 X',-Math.max(100,Math.abs(z.bx)),Math.max(100,Math.abs(z.bx)),.1,' mm')+b('by','中心 Y',-Math.max(100,Math.abs(z.by)),Math.max(100,Math.abs(z.by)),.1,' mm')+
 '<details><summary>移動・点滅と試験時刻</summary>'+b('move','X 振幅',0,1000,1,' mm')+b('cycle','周期',2,Math.max(z.cycle,1200),1,' s')+b('duty','点灯率',0,100,1,'%')+b('previewT','試験時刻',0,Math.max(1200,z.cycle),1,' s')+'</details>'+
 '<details><summary>姿勢・太陽方向</summary>'+b('roll','ロール',-180,180,1,'°')+b('pitch','ピッチ',-180,180,1,'°')+b('yaw','ヨー',-180,180,1,'°')+(z.planet==='sun'?'<p>太陽周回では太陽方向を位置から求めます。</p>':b('sunEl','太陽仰角',-90,90,1,'°')+b('sunAz','太陽方位',-360,360,1,'°'))+'</details>'+
 '<p>水色は人工波、金は太陽光、朱は合力です。赤青の波面は伝搬を低速で示す模式図です。試験台は天体の影と軌道のずれを除外します。「投入条件に反映」で照射と初期姿勢を学習・試験にも使用します。</p>';
 for(let k of ['beam','solar','blink'])$('sd'+k[0].toUpperCase()+k.slice(1)).onchange=e=>{z[k]=e.target.checked;benchUpdate();persist();msg('試験台のみ変更中。「投入条件に反映」で軌道条件を変更します。')};
 bindBars(z,key=>{if(key==='previewT')previewT=z.previewT;benchUpdate();msg('試験台のみ変更中。「投入条件に反映」で軌道条件を変更します。')});
 click('sdSync',()=>{for(let k of keys)project.c[k]=z[k];invalidate();persist();msg('照射と初期姿勢を反映。投入時刻は 0 秒です。')});
 click('sdRevert',()=>{project.lab={...project.c};previewT=0;refresh()});
 let canvas=$('sdSpot'),extent;
 canvas.onpointerdown=e=>{
  let r=canvas.getBoundingClientRect(),x=(e.clientX-r.left)/r.width*570;
  if(x>246)return;
  canvas.setPointerCapture(e.pointerId);extent=Math.max(42,z.side*.72,Math.abs(z.bx)+z.move,Math.abs(z.by));drag(e)
 };
 function drag(e){
  if(!canvas.hasPointerCapture(e.pointerId))return;
  let r=canvas.getBoundingClientRect();
  for(let [key,num] of [['bx',((e.clientX-r.left)/r.width*570-133)*extent*.01],['by',(112-(e.clientY-r.top)/r.height*224)*extent*.01]]){
   let bar=$('sd_'+key);bar.value=clamp(num,-extent,extent);bar.oninput()
  }
 }
 canvas.onpointermove=drag;canvas.onlostpointercapture=()=>persist()
}
function goalBox(){
 let z=project.c,m=mission(project.id);
 return '<div class="sdBetween"><b>試験課題</b><select id="sdMission">'+S.missions.map(v=>'<option value="'+v.id+'">'+v.name+'</option>').join('')+'<option value="custom">飛行中の条件</option></select></div>'+
 '<div class="sdRule"><b>'+modeLine()+'</b><p>'+(m?m.hint:'飛行画面の詳細設定で条件を変更し、再度取り込めます。')+'</p></div>'+
 '<small>'+P.planets[z.planet].name+'　'+z.alt+' km　／　'+z.duration+' s　／　'+(z.beam?z.ghz+' GHz・'+z.watts+' W':'人工波 OFF')+'　／　太陽光 '+(z.solar?'ON':'OFF')+'</small>'+
 (keys.some(k=>project.lab[k]!==z[k])?'<p class="sdWarn">試験台に未反映の変更があります。ここでは投入条件を使用します。</p>':'')+
 '<p>課題の切替で照射・姿勢・軌道を課題の初期値に戻します。ブロックと固定は保持します。</p>'
}
function changeMission(id){
 let cfg=id==='custom'?{...c}:{...P.defaults,...mission(id).params};
 for(let k of ['side','depth','gap','n','mass','levels','thick','comX','comY','comZ','absorb','eff','refl'])cfg[k]=project.c[k];
 project.c=cfg;project.id=id;project.lab={...cfg};previewT=0;invalidate();refresh()
}
function bindMission(){
 $('sdMission').value=project.id;$('sdMission').onchange=e=>changeMission(e.target.value)
}
function pairResult(a,b,z){
 const score=y=>'<b class="'+(y.ok?'sdGood':'sdFail')+'">'+(y.ok?'成功':'失敗')+'</b>'+fmm(y.tailMax);
 return '<div class="sdCard"><small>'+(z.goal==='recover'?'保持区間':'全区間')+'の最大偏差　許容 '+z.tol+' mm</small><div class="sdReadout"><div>学習前'+score(a)+'</div><div>学習後'+score(b)+'</div></div></div>'
}
function controls(z,items){
 return '<div class="sdOptions">'+items.map(k=>{let {min,max,label}=params[k];return '<label>'+label.replace(' / 世代','')+'<input type="number" id="sdOpt_'+k+'" min="'+min+'" max="'+max+'" value="'+z[k]+'" step="'+(whole.includes(k)?1:'any')+'"></label>'}).join('')+'</div>'
}
function bindControls(z,items){
 for(let key of items){
  let t=$('sdOpt_'+key);
  t.onchange=()=>{let d={...z,[key]:t.valueAsNumber};try{validate(d);z[key]=d[key];if(['depth','side','gap','mass','n','thick'].includes(key))project.lab[key]=z[key];invalidate();persist();if($('sdAccept')){$('sdAccept').style.display='none';$('sdNext').textContent='軌道試験へ →';$('sdLearnBox').replaceChildren()}if(tabID===3)benchUpdate()}catch(e){t.value=z[key];msg(e.message,true)}}
 }
}
function learnPage(){
 let z=project.c,fields=['iterations','pop','seed','mutation'],free=project.locks.filter((v,i)=>!v&&(i<256?z.lowLayer:z.upLayer)).length;
 panel.innerHTML=goalBox()+'<h3>高さを探索するセル　'+free+' / 512</h3><div class="sdBetween">'+toggle('sdLL','下層',z.lowLayer)+toggle('sdUL','上層',z.upLayer)+toggle('sdRobust','条件を振る',z.robust)+'</div>'+controls(z,fields)+
 '<div id="sdLearnBox"></div><div class="sdFlex">'+button('sdTrain','学習を開始','sdPrimary')+button('sdCancel','中止')+button('sdAccept','候補を採用','sdPrimary')+'</div>'+
 '<p>位相を変える樹脂の高さを世代ごとに最適化します。固定した格子・セルは変更しません。候補は粗い時間刻みで探索し、採用前に指定刻みで再評価します。飛行中の形状は変化しません。</p>'+
 '<p>「条件を振る」は開始位置・姿勢・電力を変えた3条件で評価します。世代を増やしても成功は保証されません。</p>';
 bindMission();bindControls(z,fields);
 for(let [k,n] of [['lowLayer','sdLL'],['upLayer','sdUL'],['robust','sdRobust']])$(n).onchange=e=>{z[k]=e.target.checked;invalidate();refresh(true)};
 $('sdTrain').disabled=free===0||!z.beam||!z.watts;
 if($('sdTrain').disabled)$('sdLearnBox').innerHTML='<p class="sdWarn">'+(!free?'学習できるセルがありません。造形で固定を解除してください。':'人工波 OFF または電力ゼロです。このモデルでは形状を変えても光圧は変わりません。')+'</p>';
 $('sdCancel').style.display='none';$('sdAccept').style.display=trial?'':'none';
 click('sdTrain',train);click('sdCancel',()=>{stop();trial=null;refresh();msg('学習を中止。設計は元のままです。')});
 click('sdAccept',()=>{if(!trial)return;const t=trial;beforeEdit();project.h=t.best.slice();project.history=t.losses.slice();for(let i=0;i<32;i++)if(t.beforeH.slice(i*16,i*16+16).some((x,j)=>x!==project.h[i*16+j]))project.roles[i]='neural';checked=t;tabID=3;refresh();msg(t.changes+' セルを更新。固定セル変更 0。軌道試験に進めます。')});
 if(trial)showTrial()
}
function plotLoss(){
 const cv=$('sdLoss');if(!cv)return;
 let [g,w,y]=ctxFor(cv),arr=trial.losses,lo=Math.min(...arr),hi=Math.max(...arr);
 for(let f of [0,.5,1])line(g,[[8,29+f*(y-52)],[w-8,29+f*(y-52)]],'#aacbf122');
 let pts=arr.map((a,i)=>[8+i*(w-16)/project.c.iterations,y-24-(a-lo)*(y-54)/(hi-lo||1)]);
 line(g,pts,mint,2);dot(g,pts.at(-1),mint);words(g,'損失 '+fmt(arr[0],4)+' → '+fmt(arr.at(-1),4),8,15,mint,12);words(g,(arr.length-1)+' / '+project.c.iterations+' 世代',w-8,y-5,blue,11,'right')
}
function showTrial(){
 $('sdLearnBox').innerHTML='<canvas class="sdChart" id="sdLoss"></canvas>'+(trial.after?pairResult(trial.before,trial.after,project.c)+'<p>更新候補 '+trial.changes+' セル　固定変更 0　探索刻み '+fmt(trial.stride,2)+' s</p>':'');
 plotLoss()
}
function train(){
 if(job)return;
 try{
  const z=project.c;validate(z);
  let before=evaluate(project);trial={before:before.j,beforeH:project.h.slice(),losses:[]};
  const url=URL.createObjectURL(new Blob([TRAINCODE],{type:'text/javascript'}));
  job=new Worker(url);URL.revokeObjectURL(url);
  for(let t of panel.querySelectorAll('input,button,select'))t.disabled=t.id!=='sdCancel';
  $('sdCancel').style.display='';$('sdAccept').style.display='none';$('sdNext').disabled=true;
  $('sdNav').querySelectorAll('button').forEach(t=>t.disabled=true);$('sdPrev').disabled=$('sdLoad').disabled=true;
  const id=job;
  function fail(t){stop();trial=null;refresh(true);msg(t,true)}
  job.onerror=e=>fail('学習を中断しました。'+e.message);
  job.onmessage=e=>{
   if(id!==job)return;
   const d=e.data;
   if(!Number.isFinite(d.loss))return fail('数値発散。条件を変更してください。');
   if(!trial.losses.length)trial.losses.push(d.start);trial.losses.push(d.loss);
   trial.best=d.best;trial.stride=d.stride;
   msg('学習中　'+d.iter+' / '+z.iterations+' 世代　'+d.iter*z.pop+' 候補');
   if(d.iter===z.iterations){
    job.terminate();job=null;
    try{
     if(d.best.some((v,i)=>project.locks[i]&&v!==project.h[i]))throw Error('固定セルを変更した候補を破棄しました。');
     trial.after=evaluate(project,d.best).j;trial.changes=d.best.filter((x,i)=>x!==project.h[i]).length;
     refresh(true);$('sdAccept').scrollIntoView({block:'nearest'});msg('学習完了。候補を採用するまで機体は変更されません。')
    }catch(e){fail(e.message)}
   }else showTrial()
  };
  job.postMessage({c:z,h:project.h,locks:project.locks})
 }catch(e){stop();trial=null;refresh(true);msg(e.message,true)}
}


function launchPage(){
 let z=project.c,fields=['mass','side','depth','gap','n','thick'];
 let approx=(.8+2*z.depth*project.h.reduce((x,y)=>x+y,0)/512)*z.side**2*.00124;
 panel.innerHTML=goalBox()+(checked?pairResult(checked.before,checked.after,z):'')+
 '<div class="sdCard"><div class="sdBetween"><b>投入する機体　'+project.name+'</b><span class="sdCode">'+(project.history.length?project.history.length-1+' 世代':'手動形状')+'</span></div>'+
 '<p>初期位置差 ['+[z.dx,z.dy,z.dz].join(', ')+'] mm<br>初期姿勢 ['+[z.roll,z.pitch,z.yaw].join(', ')+'] °　姿勢 '+(z.free?'自由':'固定')+'<br>'+(z.kick?'外乱 '+z.kickTime+' 秒　Δv '+z.dv+' mm/s':'外乱なし')+'　積分 '+z.dt+' s</p></div>'+
 '<div class="sdBetween"><b>機体の物性と寸法</b>'+button('sdUseMass','PLA 概算質量を使用')+'</div>'+controls(z,fields)+
 '<p class="'+(approx>z.mass?'sdWarn':'')+'">通常 PLA 換算 '+fmt(approx,2)+' g（支持体を除く）。比較用質量 '+z.mass+' g'+(approx>z.mass?' は機体の概算を下回ります。':'。')+'</p>'+
 '<p>軌道投入で形状を固定し、外部発信機を目標点に追従させて飛行を開始します。予測は事前に数値計算します。成功・失敗の後も観察を続けられます。</p>';
 bindMission();bindControls(z,fields);
 click('sdUseMass',()=>{z.mass=clamp(Math.ceil(approx*100)/100,1,10000);project.lab.mass=z.mass;invalidate();refresh(true)})
}
function exampleControls(){
 const el=$('sdExamplePicker');
 el.innerHTML='<summary>設計・学習の見本　9 件</summary><select class="sdFull" id="sdExample">'+STUDIO_EXAMPLES.map((x,i)=>'<option value="'+i+'" '+(i===3?'selected':'')+'>'+x.label+'</option>').join('')+'</select><div id="sdExampleNotes"></div><div class="sdFlex">'+button('sdBefore','学習前から設計')+button('sdAfter','学習後を試す')+button('sdDim','電力 −15%')+'</div><p>見本で作業中の形状・条件を置き換えます。保管する場合は先に保存してください。投入履歴は残ります。</p>';
 const get=()=>STUDIO_EXAMPLES[+$('sdExample').value];
 function describe(){
  let m=get(),cfg={...m.c,watts:m.c.watts*.85},j=evaluate({c:cfg,h:m.best}).j;
  $('sdExampleNotes').innerHTML=pairResult(m.raw,m.after,m.c)+'<p>'+m.c.iterations+' 世代　シード '+m.c.seed+'　固定 '+m.locks.filter(Boolean).length+' セル<br>電力を 85% に下げると '+fmm(j.tailMax)+'　<span class="'+(j.ok?'sdGood':'sdFail')+'">'+(j.ok?'成功':'失敗')+'</span></p>'
 }
 $('sdExample').onchange=describe;
 function sample(which){
  let m=get(),z={...m.c};if(which===2)z.watts*=.85;
  const roles=m.roles.map((k,i)=>which&&m.h.slice(16*i,16*i+16).some((v,j)=>v!==m.best[i*16+j])?'neural':k);
  project={id:m.id,name:(m.shape==='hybrid'?'格子＋NN':'2層')+['・初期','・学習後','・電力85%'][which],c:z,lab:{...z},h:[...(which?m.best:m.h)],locks:[...m.locks],roles,history:which?[...m.loss]:[]};prior=[];previewT=0;invalidate();go(which?3:0)
 }
 ['sdBefore','sdAfter','sdDim'].forEach((k,i)=>click(k,()=>sample(i)));describe()
}
function diagnosis(rec,i){
 const z=rec.design.c,t=rec.judgment,begin=z.goal==='recover'?z.duration-z.recoverHold:0;
 const prev=book.slice(i+1).find(b=>b.design.id===rec.design.id&&['planet','alt','tol','duration','goal','recoverHold'].every(k=>z[k]===b.design.c[k]));
 const diff=prev&&t.tailMax!=null&&prev.judgment.tailMax!=null?t.tailMax-prev.judgment.tailMax:null;
 let notes=[];
 if(z.goal==='recover'&&t.settle!=null&&t.settle>begin)notes.push('保持時間が '+fmt(t.settle-begin,1)+' 秒不足');
 if(diff!=null)notes.push('試行 #'+prev.num+' との最大偏差の差 '+(diff>0?'+':'')+fmm(diff));
 if(i===0){
  let w=evaluate(rec.design).res.rows.filter(v=>v.t>=begin).reduce((n,v)=>!n||v.dist>n.dist?v:n,null);
  if(w)notes.push('最大時 '+seconds(w.t)+'　位置差 XYZ（mm）<br>'+w.d.map(x=>fmt(x*1000,2)).join('　'))
 }
 return notes.length?'<p>'+notes.join('<br>')+'</p>':''
}
function recordPage(){
 panel.innerHTML='<details class="sdCard" id="sdExamplePicker" '+(book.length?'':'open')+'></details><div class="sdBetween"><b>投入履歴　'+book.length+' / 12</b>'+button('sdBackDesign','現在の設計に戻る')+'</div><p>投入時に判定区間を計算し、飛行途中でも試験結果を確認できます。再生後の延長区間は採点に含めません。</p>'+
 (book.length?book.map(({num,design:v,judgment:j},i)=>'<div class="sdItem"><div class="sdBetween"><b>#'+num+'　'+v.name+'</b><strong class="'+(j.ok?'sdGood':'sdFail')+'">'+(j.ok?'成功':'失敗')+'</strong></div><p>'+(mission(v.id)?.name||'自由試験')+'　·　'+Math.max(0,v.history.length-1)+' 世代　·　シード '+v.c.seed+'<br>'+modeLine(v)+'</p><div class="sdReadout"><div><small>判定区間の最大</small><b>'+fmm(j.tailMax)+'</b></div><div><small>終了時の偏差</small><b>'+fmm(j.final)+'</b></div></div><p>'+j.reason+'　／　'+(v.c.goal==='recover'?'連続保持開始 '+seconds(j.settle):'滞在 '+fmt(j.stayPct,1)+'%')+'</p>'+diagnosis(book[i],i)+'<div class="sdFlex">'+button('sdRev'+i,'再設計')+button('sdFit'+i,'再学習')+button('sdPlay'+i,'再生')+'</div></div>').join(''):'<div class="sdCard">軌道投入するとここに結果が残ります。</div>');
 exampleControls();click('sdBackDesign',()=>go(0));
 book.forEach((item,i)=>{
  function revert(t){project=copy(item.design);previewT=0;prior=[];invalidate();go(t);msg('試行 #'+item.num+' の形状と条件を復元しました。')}
  click('sdRev'+i,()=>revert(0));click('sdFit'+i,()=>revert(2));click('sdPlay'+i,()=>{revert(3);launch(item.num)})
 })
}
function launch(existing){
 try{
  if(!safe(project.name))throw Error('設計名を確認してください。');
  validate(project.c);
  let {res,j}=evaluate(project),cfg={...project,title:project.name,res};
  let num=existing||++runIndex;
  loadSim(cfg,true,false);
  if(!existing){book.unshift({num,design:copy(project),judgment:j});book=book.slice(0,12)}
  active={num,j,design:copy(project),res};$('space').classList.add('studioTrial');timeline.follow=true;timeline.width=Math.min(12000*project.c.dt,Math.max(120,project.c.duration));
  persist();closeStudio();choose(0);waveMode=1;seek(0,true);draw()
 }catch(e){msg(e.message,true)}
}
function hud(v,done){
 const b=$('studioReturn');
 if(!active||active.res!==sim){
  b.hidden=true;
  if(c.goal==='recover'&&!done)$('sfNow').textContent='保持 '+(c.duration-c.recoverHold)+'〜'+c.duration+' s';
  return
 }
 b.hidden=false;
 b.textContent=(done?(active.j.ok?'結果':'失敗を分析'):'試行 #'+active.num)+' ・ 再設計 ↗';
 if(c.goal==='recover'&&!done){
  const t0=c.duration-c.recoverHold;
  $('sfNow').textContent=v.t<t0?'保持開始まで '+fmt(t0-v.t,0)+' s':v.valid?'保持判定　残り '+fmt(c.duration-v.t,0)+' s':'保持区間で離脱';
 }
 if(done)$('sfTiny').textContent=active.j.reason
}
function openStudio(t=0){
 if(!project){
  try{let data=localStorage.getItem(storage);if(data)restore(JSON.parse(data))}catch{storeOK=false}
  if(!project)project=base()
 }
 if(!dg.open){dg.showModal();bench=makeBenchView($('sdView'),pickTile)}
 go(t)
}
function closeStudio(){
 stop();persist();if(bench){bench.dispose();bench=null}dg.close();clock=performance.now();dirty=true
}
function go(i){if(job)return;tabID=i;refresh()}
function refresh(retain=false){
 let y=retain?panel.scrollTop:0;
 $('sdName').value=project.name;
 $('sdNav').innerHTML=['造形','照射','学習','軌道投入','試行記録'].map((s,i)=>button('sdTab'+i,(i<4?'<span>0'+(i+1)+'</span>':'')+s,tabID===i?'sel':'')).join('');
 for(let i=0;i<5;i++)click('sdTab'+i,()=>go(i));
 $('sdPrev').disabled=$('sdLoad').disabled=$('sdNext').disabled=false;
 $('sdPrev').textContent=tabID?'戻る':'飛行へ戻る';
 $('sdNext').textContent=['照射試験へ →','学習へ →',trial?'候補を採用 →':'軌道試験へ →','軌道に投入 ↗','再設計へ →'][tabID];
 [designPage,labPage,learnPage,launchPage,recordPage][tabID]();
 benchUpdate();panel.scrollTop=y;persist();note()
}
click('sdPrev',()=>tabID?go(tabID-1):closeStudio());
click('sdNext',()=>{if(tabID===3)launch();else if(tabID===2&&trial)$('sdAccept').click();else go((tabID+1)%5)});
click('sdSolo',()=>{isolate=!isolate;benchUpdate()});click('sdExplode',()=>{explode=!explode;if(explode)isolate=false;benchUpdate()});click('sdWave',()=>{showWave=!showWave;benchUpdate()});
click('sdHome',()=>bench.home());
click('studioOpen',()=>openStudio(0));click('studioReturn',()=>openStudio(4));click('sdClose',closeStudio);
dg.oncancel=e=>{e.preventDefault();closeStudio()};
$('sdName').onchange=e=>{if(safe(e.target.value)){project.name=e.target.value.trim();persist()}else{e.target.value=project.name;msg('名前を24文字以内で入力してください。記号 < > & と引用符は使用できません。',true)}};
click('sdSave',()=>download('LUNA60-Design.json',JSON.stringify(saveObject(),null,2),'application/json'));
click('sdLoad',()=>$('sdFile').click());
$('sdFile').onchange=async e=>{
 let file=e.target.files[0];if(!file)return;
 try{
  if(file.size>2000000)throw Error('2 MB 以下の設計データを選択してください。');
  let o=JSON.parse(await file.text());if(job)throw Error('学習中は読み込めません。');
  restore(o);checked=null;previewT=0;go(0);msg('設計と試行履歴を復元しました。')
 }catch(err){msg('読み込み失敗　'+err.message,true)}finally{e.target.value=''}
};
flight.studio={open:openStudio,hud,clearRun(){active=null;$('space').classList.remove('studioTrial');$('studioReturn').hidden=true},status:()=>copy({project,tabID,level,selected,cell,book,trial,running:!!job,row:calc?.row,orders:calc?.orders}),phase:x=>bench?.phase(x)};
})();
