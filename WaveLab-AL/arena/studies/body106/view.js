'use strict';
(()=>{
const $=id=>document.getElementById(id),set=(id,x)=>$(id).textContent=x;
const put=(id,x)=>$(id).innerHTML=x;
const model=Body106.create($('body'),drawBody);
const flags={labels:true,rays:true,explode:false};
let f,ref,m=3,idx=0,playing=false,last=0,clock=0;
const r2d=180/Math.PI;
const contrasts={locked:'受光中心固定',silent:'記憶読取りなし',replay:'配光の再生'};
const fmt=(x,n=2)=>x>0&&x<10**(-n)?'＜'+(10**(-n)).toFixed(n):x.toLocaleString('en-US',{minimumFractionDigits:n,maximumFractionDigits:n});
const col=(x,pass)=>'<td'+(pass?'':' class="gold"')+'>'+x+'</td>';
const count=x=>'<td'+(x.both===0?'':' class="mint"')+'>'+x.both+' / '+x.n+'</td>';
const row=arr=>'<tr>'+arr.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
function describe(){
 const q=f.q,b=ref.q,mode=$('comparison').value,L=$('length').value,sc=$('scene').value;
 const spin=['spinKick','lateKick'].includes(sc);
 set('scenario',(sc==='roll'?'太陽軸まわりに1°回した状態':'初期の傾き1°')+'から開始。'+f.at+'周後に進行方向へ＋1 mm/s'+(spin?'、角速度に＋0.00015°/s':'')+'の外乱を加えます。');
 set('against',contrasts[mode]);
 set('verdict',q.both?'両基準に適合':(q.aligned?'軌道が基準外':q.orbit?'姿勢が基準外':'両方とも基準外'));
 $('verdict').className=q.both?'mint':'gold';
 const metrics=[['太陽軸の傾き','tailAxis',.1,3,'°'],['傾きの角速度','tailRate',.0001,5,'°/s'],['位置ずれ','peakM',1000,1,' m'],['速度差','peakV',50,2,' mm/s']];
 put('values',metrics.map(([name,k,lim,n,u])=>'<tr><td>'+name+'</td>'+col(fmt(q[k],n),q[k]<=lim)+col(fmt(b[k],n),b[k]<=lim)+'<td>'+lim.toLocaleString('en-US',{maximumFractionDigits:5})+u+'</td></tr>').join(''));
 let detail='';
 if(sc==='roll')detail='軸の傾きはほぼゼロでも、ロールは最大'+fmt(q.tailRoll,1)+'°残っています。ロールを戻す働きは確認できません。';
 else if(sc==='long'||sc==='lateKick')detail='姿勢と軌道を分けて判定します。この場合、速度差が最終10周で50 mm/sを超えます。';
 else if(mode==='locked')detail='提案構造は'+fmt(q.lastBad)+'周付近から最後まで姿勢基準内です。受光中心を固定した対照は、途中で傾きが小さくなっても揺れが続きます。';
 else if(mode==='silent')detail='記憶素子に同じ割合の熱を送り、対照では温度差の読取りだけを止めました。網の姿勢応答と、現在の推定ずれ・前周との差は両方で有効です。';
 else detail='対照は無外乱時の配光を出影ごとに再生します。変化に合わせて配光を更新すると、最終10周の最大速度差は'+fmt(b.peakV)+'から'+fmt(q.peakV)+' mm/sになります。';
 set('why',detail);
 const g=f.geometry;
 set('variant',L+' mm　/　'+(L==='4'?'弱い応答':'強い応答'));
 set('dims','中央の反射鱗と基部は5 g。球の中心は前後に各'+fmt(g.d_mm,3)+' mm、質量は前'+fmt(g.ballFront_g,4)+' g、後'+fmt(g.ballRear_g,4)+' g。枠を含む網は'+fmt(1000*g.net_g,3)+' mg、支柱4本は計'+fmt(1000*g.posts_g,3)+' mgです。'+(L==='4'?'網には中心軸を通す隙間が必要です。':'後方の球と網の間隔は約4.55 mmです。')+'この試験で日照中に網の受光中心が移動した距離は最大'+fmt(1000*q.shiftMax,1)+' µmです。');
 put('cross',[4,24].map(l=>{const a=DATA.contrast[l];return '<tr><td>'+l+' mm</td>'+[a.locked,a['gain0.02'],a['gain0.12']].map(count).join('')+'</tr>'}).join(''));
 put('stress',Object.entries({baseline:'公称値',spread5:'応答のばらつき ±5%',spread15:'応答のばらつき ±15%',locked:'受光中心を固定',silent:'軌道用の記憶を読まない'}).map(([k,title])=>{
   const a=DATA.stress[L][k];return row([title,...[a.axis,a.orbit,a.both].map(n=>n+' / 32')]);
 }).join(''));
}
function drawBody(){
 if(!f)return;
 const a=f.frames[idx];
 model.draw(f.geometry,{ta:a[7],tb:a[8],a:a[9],b:a[10],lit:a[14]},flags);
}
function frame(i){
 idx=Math.max(0,Math.min(f.frames.length-1,i));
 const a=f.frames[idx];
 $('scrub').value=idx;
 set('now',a[0].toFixed(2)+' 周');
 set('bankA',(a[9]*r2d).toFixed(1)+'° '+Math.round(a[7])+' K');
 set('bankB',(a[10]*r2d).toFixed(1)+'° '+Math.round(a[8])+' K');
 set('axis',fmt(a[3],3)+'°');
 set('shift',a[14]?fmt(1000*a[15],1)+' µm':'—');
 set('light',a[14]?'☀ 日照':'◐ 月の影');
 $('light').className=a[14]?'gold':'muted';
 drawBody();plot();
}
function seek(t){
 let lo=0,hi=f.frames.length-1;
 while(lo<hi){const mid=(lo+hi)>>1;if(f.frames[mid][0]<t)lo=mid+1;else hi=mid}
 frame(lo>0&&t-f.frames[lo-1][0]<f.frames[lo][0]-t?lo-1:lo);
}
function plot(){
 if(!f)return;
 const c=$('plot'),g=c.getContext('2d'),w=c.clientWidth,h=c.clientHeight,dpr=Math.min(2,window.devicePixelRatio||1);
 if(w<10||h<10)return;
 const W=Math.round(w*dpr),H=Math.round(h*dpr);
 if(c.width!==W||c.height!==H){c.width=W;c.height=H}
 g.setTransform(W/w,0,0,H/h,0,0);g.clearRect(0,0,w,h);
 const pad=49,end=w-9,top=38,bt=h-25,N=f.laps;
 const x=t=>pad+(end-pad)*t/N;
 const series=o=>m<4?o.profile.map(a=>[a[0],a[m]]):o.events.map(a=>[a[0],a[m===4?2:1]]);
 const a=series(f),b=series(ref);
 const k=Math.max(.0001,...a.concat(b).map(v=>Math.abs(v[1])));
 const factor=10**Math.floor(Math.log10(k));
 const max=m===4?100:Math.ceil(k/factor*2)*factor/2;
 const min=m===5?-max:0;
 const y=v=>bt-(bt-top)*(v-min)/(max-min);
 const start=m<4?'各周の最大':'出影時';
 const title=['','位置ずれ  (m)','速度差  (mm/s)','太陽軸の傾き  (°)','A への配光  (%)','記憶素子の温度差  (K)'][m];
 function line(x0,y0,x1,y1,color,dash=[]){
  g.setLineDash(dash);g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.lineWidth=1;g.strokeStyle=color;g.stroke();g.setLineDash([]);
 }
 function label(s,x,y,align='left',col='#a1bacb'){
  g.fillStyle=col;g.textAlign=align;g.fillText(s,x,y);
 }
 g.font='12px "Segoe UI","Yu Gothic UI",sans-serif';label(start+'　'+title,1,13,'left','#cbe1f0');
 g.fillStyle='#123739';g.fillRect(x(N-10),top,x(N)-x(N-10),bt-top);
 g.font='11px "Segoe UI",sans-serif';
 for(let i=0;i<=4;i++){
   const v=min+i/4*(max-min),t=N*i/4;
   line(pad,y(v),end,y(v),'#284051');line(x(t),top,x(t),bt,'#203645');
   label(Math.abs(v)<1e-9?'0':Number(v.toPrecision(3)).toString(),pad-7,y(v)+4,'right');
   label(t+(i===4?' 周':''),x(t),bt+18,i===4?'right':'center');
 }
 const limit=[0,1000,50,.1][m];
 if(limit&&limit<max)line(pad,y(limit),end,y(limit),'#9dbac9',[2,4]);
 line(x(f.at),top,x(f.at),bt,'#bba887',[3,3]);
 label('外乱 '+f.at+'周',x(f.at),top-6,'center','#ffcf93');
 function draw(list,color,dash,width){
   g.strokeStyle=color;g.lineWidth=width;g.setLineDash(dash);g.lineJoin='round';
   g.beginPath();list.forEach(([t,v],i)=>i===0?g.moveTo(x(t),y(v)):g.lineTo(x(t),y(v)));g.stroke();g.setLineDash([]);
 }
 draw(a,'#64e8cf',[],2.2);draw(b,'#ffc274',[5,4],1.5);
 const at=x(f.frames[idx][0]);line(at,top,at,bt,'#e4faff');g.beginPath();g.arc(at,bt,3,0,7);g.fillStyle='#e4faff';g.fill();
}
function change(preserve=false){
 stop();
 const code=[$('scene').value,$('length').value,$('side').value].join('_')+'_';
 const lap=preserve&&f?f.frames[idx][0]:.23;
 f=DATA.flights[code+'live'];ref=DATA.flights[code+$('comparison').value];
 $('scrub').max=f.frames.length-1;
 describe();seek(Math.min(lap,f.laps));
}
function stop(){playing=false;set('play','▶ 再生')}
function tick(t){
 if(!playing)return;
 if(last)clock+=Math.min(120,t-last)*.001*parseInt($('rate').value,10)/DATA.T;
 last=t;seek(clock);
 if(clock>=f.laps){stop();return}
 requestAnimationFrame(tick);
}
$('play').onclick=()=>{
 if(playing){stop();return}
 clock=idx===f.frames.length-1?0:f.frames[idx][0];last=0;playing=true;set('play','Ⅱ 停止');requestAnimationFrame(tick);
};
for(const id of ['length','side','scene','comparison'])$(id).onchange=()=>change(id!=='scene');
for(const id of Object.keys(flags))$(id).onclick=()=>{flags[id]=!flags[id];$(id).setAttribute('aria-pressed',String(flags[id]));drawBody()};
$('scrub').oninput=e=>{stop();frame(+e.target.value)};
$('kick').onclick=()=>{stop();seek(f.at)};
$('home').onclick=()=>{model.reset();drawBody()};
$('plus').onclick=()=>model.magnify(1.2);$('minus').onclick=()=>model.magnify(1/1.2);
$('plot').onpointerdown=e=>{stop();const b=$('plot').getBoundingClientRect();seek(f.laps*Math.max(0,Math.min(1,(e.clientX-b.left-49)/(b.width-58))))};
for(const btn of document.querySelectorAll('[data-m]'))btn.onclick=()=>{
 m=+btn.dataset.m;
 for(const el of document.querySelectorAll('[data-m]'))el.setAttribute('aria-pressed',String(btn===el));
 plot();
};
$('export').onclick=()=>{
 const table=['lap,error_m,relative_mm_s,tilt_deg,slew_deg_s,roll_deg,shareA_pct,Ta_K,Tb_K,A_rad,B_rad,memDelta_K,web_K,balls_K,lit,litShift_mm',...f.frames.map(a=>a.join(','))];
 const url=URL.createObjectURL(new Blob([table.join('\r\n')+'\r\n'],{type:'text/csv'}));
 const b=document.createElement('a');b.href=url;b.download=['LUNA106',$('scene').value,$('length').value+'mm',$('side').value+'m'].join('_')+'.csv';b.click();setTimeout(()=>URL.revokeObjectURL(url),3000);
};
change();
const observer=new ResizeObserver(()=>{drawBody();plot()});
observer.observe($('plot'));observer.observe($('body'));
})();
