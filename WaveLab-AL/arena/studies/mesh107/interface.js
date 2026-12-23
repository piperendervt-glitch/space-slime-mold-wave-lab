'use strict';
const $=id=>document.getElementById(id),num=(v,n=1)=>Math.abs(v)<.5*10**(-n)?(0).toFixed(n):(v<0?'−':'+')+Math.abs(v).toFixed(n);
const tell=(id,x)=>$(id).textContent=x, kinds=Data.variants,colors=['#71e5cc','#ffcd7e','#93b4cd','#7ec8ff'];
const opt={rays:true,labels:true,explode:false};
const part=Micro107.create($('part'),scene),web=Web107.create($('mesh'),scene);
let view=part,records=[],now=3600,mesh,playing=false,prev=0,custom={};
$('design').value='C';
function scene(){
 const r=records[Math.round(now/10)];if(!r)return;
 view.draw({...opt,angle:r.deg,tP:r.tPlus_K,tM:r.tMinus_K,travel:r.travel_um/1000,center:r.center_mm,lit:!!r.lit,h:1.25,w:.3,length:.3});
}
function changeView(isWeb){
 view=isWeb?web:part;$('part').hidden=isWeb;$('mesh').hidden=!isWeb;
 $('web').classList.toggle('on',isWeb);$('micro').classList.toggle('on',!isWeb);
 tell('caption',isWeb?'51.2 mm 角　網と4辺の受光部（模式図）':'＋Y 辺　開口 0.30 mm（模式図）');scene();
}
$('micro').onclick=()=>changeView(false);$('web').onclick=()=>changeView(true);
for(const k of Object.keys(opt))$(k).onclick=()=>{$(k).classList.toggle('on',opt[k]=!opt[k]);scene()};
$('home').onclick=()=>{view.reset();scene()};$('plus').onclick=()=>view.magnify(1.22);$('minus').onclick=()=>view.magnify(.82);
function axes(id,top,bottom,ticks,xt,fmt=String){
 const cv=$(id),w=cv.clientWidth,h=cv.clientHeight,k=Math.max(1.5,Math.min(2.5,devicePixelRatio||1));
 if(cv.width!==Math.round(w*k)||cv.height!==Math.round(h*k)){cv.width=Math.round(w*k);cv.height=Math.round(h*k)}
 const c=cv.getContext('2d');c.setTransform(k,0,0,k,0,0);c.clearRect(0,0,w,h);
 const L=43,R=w-10,T=11,B=h-24;
 const x=t=>L+(R-L)*t,y=v=>B-(v-bottom)*(B-T)/(top-bottom);
 c.font='11px "Segoe UI","Yu Gothic UI",sans-serif';c.textBaseline='middle';
 function line(points,color,width=1,dash=[]){
   c.setLineDash(dash);c.lineWidth=width;c.strokeStyle=color;c.beginPath();
   let draw=false;
   for(const [i,j] of points){if(!Number.isFinite(j)){draw=false;continue}if(draw)c.lineTo(i,j);else c.moveTo(i,j);draw=true}
   c.stroke();c.setLineDash([]);
 }
 c.fillStyle='#a5bdcf';c.textAlign='right';
 for(const v of ticks){line([[L,y(v)],[R,y(v)]],v===0?'#435971':'#243b4c');c.fillText(fmt(v),L-8,y(v))}
 xt.forEach((v,i)=>{const u=x(i/(xt.length-1));line([[u,T],[u,B]],'#253a49');
  c.textAlign=i===xt.length-1?'right':'center';c.fillText(v,u,B+15)});
 return {c,L,R,T,B,x,y,line};
}
const legend=(id,items)=>$(id).innerHTML=items.map(([col,v])=>'<span><i style="background:'+col+'"></i>'+v+'</span>').join('');
function graph(){
 const m=$('metric').value,mode=$('seq').value;
 const [unit,key,min]=({center_mm:['mm','受光中心',.4],delta:['K','温度差',10],power:['µW','吸収の差',10],travel_um:['µm','吸収板',40]})[m];
 const values=records.map(r=>m==='power'?r.pPlus_uW-r.pMinus_uW:m==='delta'?r.tPlus_K-r.tMinus_K:r[m]);
 const a=Math.max(min,Math.ceil(Math.max(...values.map(Math.abs))/(min/2))*(min/2));
 const {c,T,B,L,R,x,y,line}=axes('chart',a,-a,[-a,-a/2,0,a/2,a],['0','45','90','135','180 分'],v=>v===0?'0':v.toFixed(a<1?1:0));
 if(m==='center_mm'){
  c.fillStyle='#51dbc412';
  for(const v of [.3,-.1])c.fillRect(L,y(v),R-L,y(-.2)-y(0));
 }
 if(mode==='shadow'){c.fillStyle='#a7c4e618';c.fillRect(x(1/3),T,x(7/12)-x(1/3),B-T)}
 else if(mode!=='hold')line([[x(.5),T],[x(.5),B]],colors[1],1.2,[4,4]);
 line(values.map((v,i)=>[x(i/(values.length-1)),v===null?NaN:y(v)]),colors[0],2.1);
 const u=x(now/10800),v=values[Math.round(now/10)];
 line([[u,T],[u,B]],'#bedce3',1);
 if(v!==null){c.fillStyle='#ddfffa';c.beginPath();c.arc(u,y(v),4,0,Math.PI*2);c.fill()}
 const items=[[colors[0],key+'（'+unit+'）']];
 if(m==='center_mm')items.push(['#30756f','目標の移動幅 ±0.1〜0.3']);
 if(mode!=='hold')items.push([mode==='shadow'?colors[2]:colors[1],{shadow:'遮光',release:'正面へ',reverse:'反転'}[mode]]);
 legend('key',items);
}
function draw(){
 const r=records[Math.round(now/10)];if(!r)return;
 tell('time',Math.floor(r.s/60)+'分 '+String(r.s%60).padStart(2,'0')+'秒');$('scrub').value=r.s;
 tell('light',r.lit?'●　入射 '+num(r.deg,2)+'°':'遮光中');
 $('value').innerHTML=r.lit?num(r.center_mm,3)+' <span class="unit">mm</span>':'光圧なし';
 const v=Math.abs(r.center_mm);
 tell('range',!r.lit?'受光中心は未定義':v>=.1&&v<=.3?'目標の移動幅内':v<.1?'移動幅 0.1 mm 未満':'移動幅 0.3 mm 超');
 tell('pPlus','＋Y　'+r.pPlus_uW.toFixed(1)+' µW');tell('pMinus',r.pMinus_uW.toFixed(1)+' µW　−Y');
 $('ratio').style.width=(r.lit?r.pPlus_uW/(r.pPlus_uW+r.pMinus_uW)*100:50)+'%';
 $('beam').classList.toggle('dark',!r.lit);
 tell('tPlus',r.tPlus_K.toFixed(1)+' K');tell('tMinus',r.tMinus_K.toFixed(1)+' K');
 tell('dp',num(r.pPlus_uW-r.pMinus_uW)+' µW');tell('dt',num(r.tPlus_K-r.tMinus_K)+' K');tell('travel',num(r.travel_um)+' µm');
 scene();graph();
}
function recompute(){
 const choice=$('design').value,angle=+$('angle').value,sequence=$('seq').value;
 mesh=choice==='custom'?custom:choice==='locked'?{...kinds.C,blocked:true}:choice==='isolatedC'?{...kinds.C,pair:0}:kinds[choice];
 records=Bench.response({mesh,angle,sequence});
 tell('angleRead',num(angle,2)+'°');tell('jump',({reverse:'反転へ',release:'正面へ',shadow:'遮光へ',hold:'終点へ'})[sequence]);
 const i=records.findIndex(x=>x.s>5400&&Math.sign(angle)*x.center_mm<=0),r=records[i],before=records[i-1];
 const crossing=r&&before?before.s+10*before.center_mm/(before.center_mm-r.center_mm):0;
 let note=mesh.blocked?'吸収板を固定したので、温度差が生じても光を受ける位置は変わりません。':
 angle===0?'正面からの光は左右に同じ量だけ届きます。入射角を変えてみてください。':
 sequence==='shadow'?'60〜105分は光を遮ります。光圧は消えますが、温度差や梁の曲がりは徐々に減ります。':
 sequence==='hold'?'同じ角度で照らし続けたとき、180分後の中心は '+num(records.at(-1).center_mm,3)+' mm です。':
 sequence==='release'?'90分で光を正面に戻します。温度差が残る間は吸収板が中心に戻りきりません。':
 r?'光を反転してから約'+((crossing-5400)/60).toFixed(1)+'分後に、受光中心が反対側へ移ります。':'光の反転後も、計算終了まで受光中心は反対側へ移りません。';
 tell('comment',note);draw();
}
function flight(){
 const name=$('orbiter').value,d=Data[name],r=d.selected;
 const {x,y,T,B,line}=axes('flight',1,-3,[-3,-2,-1,0,1],['0','20','40','60','80 周'],v=>v===-3?'≤.001':String(10**v));
 for(const [key,col] of [['lockedAxis',colors[1]],['axis',colors[0]]])line(d.profile.map(p=>[x(p.lap/80),y(Math.log10(Math.max(.001,p[key])))]),col,2);
 line([[x(0),y(-1)],[x(1),y(-1)]],colors[2],1,[4,4]);line([[x(.5),T],[x(.5),B]],colors[3],1.3,[3,4]);
 legend('flightLegend',[[colors[0],'設計 '+name],[colors[1],'吸収板を固定'],[colors[2],'0.1°'],[colors[3],'40周後に外乱']]);
 $('score').innerHTML=[['active','設計 '+name],['blocked','吸収板を固定'],['isolated','左右の結合なし'],['tolerance05','開口 ±0.5 µm ほか'],['tolerance1','開口 ±1.0 µm ほか']].map(([k,label])=>{
  const v=d.groups[k+'_all'];return '<tr><td>'+label+'</td><td>'+v.axis+'</td><td>'+v.orbit+'</td><td class="mint">'+v.both+' / '+v.n+'</td></tr>';
 }).join('');
 tell('verdict','グラフの代表例は初期の傾き1°、軌道上のずれ＋2 km。40周後に速度と回転を乱しました。網の受光中心は最大'+r.shiftMax.toFixed(3)+' mm、外乱後は最大'+r.shiftAfter.toFixed(3)+' mm移動しました。約'+(r.lastBad-40).toFixed(1)+'周後から姿勢基準を満たし続けました。160周まで延ばすと終盤の速度誤差が'+d.long.peakV.toFixed(1)+' mm/秒となり、軌道基準を外れました。表の開口ずれには梁の応答倍率のばらつき±5%も含みます。');
}
function pause(){playing=false;tell('play','▶');$('play').setAttribute('aria-label','再生')}
function tick(t){
 if(!playing)return;
 const last=Math.round(now/10);now=Math.min(10800,now+Math.min(150,t-prev)*.001*+$('speed').value);prev=t;
 if(Math.round(now/10)!==last)draw();
 if(now>=10800)pause();else requestAnimationFrame(tick);
}
$('play').onclick=()=>{if(playing){pause();return}if(now>=10795)now=0;playing=true;tell('play','Ⅱ');$('play').setAttribute('aria-label','一時停止');prev=performance.now();requestAnimationFrame(tick)};
$('scrub').oninput=()=>{pause();now=+$('scrub').value;draw()};
$('jump').onclick=()=>{pause();now=({reverse:5400,release:5400,shadow:3600,hold:10800})[$('seq').value];draw()};
$('chart').onclick=e=>{pause();now=10800*Math.min(1,Math.max(0,(e.offsetX-43)/($('chart').clientWidth-53)));draw()};
$('angle').oninput=recompute;$('seq').onchange=$('design').onchange=recompute;$('orbiter').onchange=flight;$('metric').onchange=graph;
const inputs=[['beam','梁の長さ（mm）',1,2],['thick','二層の総厚（µm）',3,12],['alpha','膨張率の差（ppm/K）',5,25],['capMJ','熱容量（mJ/K）',.05,2],['pair','左右結合（µW/K）',0,.5],['link','母材への熱伝導（µW/K）',.01,1],['ea','有効放射面積（mm²）',.03,.2]];
$('fields').innerHTML=inputs.map(([k,t,l,h])=>'<label for="i_'+k+'">'+t+'</label><input required id="i_'+k+'" type="number" min="'+l+'" max="'+h+'" step="any">').join('');
$('configure').onclick=()=>{const n=Network.prepare(mesh);for(const [k] of inputs)$('i_'+k).value=n[k];$('settings').showModal()};
$('close').onclick=()=>$('settings').close();
$('defaults').onclick=()=>{$('design').value='B';$('settings').close();recompute()};
$('params').onsubmit=e=>{e.preventDefault();custom={...kinds.B};for(const [k] of inputs)custom[k]=+$('i_'+k).value;$('design').value='custom';$('settings').close();recompute()};
$('export').onclick=()=>{
 const cfg=Network.prepare(mesh),rows=records.map(r=>({...r,design:$('design').value,sequence:$('seq').value,...Object.fromEntries(inputs.map(([k])=>[k,cfg[k]]))}));
 const data=[Object.keys(rows[0]).join(','),...rows.map(r=>Object.values(r).join(','))].join('\r\n');
 const a=document.createElement('a');a.download='Mesh107-'+$('design').value+'-'+$('seq').value+'.csv';a.href=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
};
changeView(false);recompute();flight();window.addEventListener('resize',()=>{draw();flight()});
