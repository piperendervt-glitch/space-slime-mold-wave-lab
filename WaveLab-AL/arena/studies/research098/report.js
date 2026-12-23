'use strict';
const $=id=>document.getElementById(id);
const labels={live:'100 新候補',original:'097 元の個体',replay:'100 指令再生',frozen:'100 配光固定'};
const fmt=(v,k=2)=>v==null?'—':v.toLocaleString('ja-JP',{minimumFractionDigits:k,maximumFractionDigits:k});
const table=(h,rows)=>'<table><thead><tr>'+h.map(v=>'<th>'+v+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+v+'</td>').join('')+'</tr>').join('')+'</tbody></table>';
const rate=m=>m.pass+' / '+m.n;
function chapter(i){
 const group=d.p102.rows,summary=d.p100.summary,a=d.body.phase103,b=d.body.phase104,c=d.body.phase105;
 const methods=d.p99.summary;
 const single=(
  [tag,title,desc,caption,head,rows]
 )=>{
  $('card').innerHTML='<div><span class="tag">'+tag+'</span><h2>'+title+'</h2><p>'+desc+'</p><small>'+caption+'</small></div><div class="overflow">'+table(head,rows)+'</div>';
 };
 for(const el of $('nav').children)el.classList.toggle('active',el.dataset.phase==i);
 if(i===98)single(['098　 /　 位置と速度','制御の強さを変えた効果','新たなゲイン設定は、訓練8条件で最悪の相対速度を64.72から55.92 mm/sに抑えました。追加20条件では合格数がひとつ減りました。','前後2 kmに加え、初期ずれや加速の時刻、方向、回数を変更。強い外乱と240周は別集計です。',['同時合格','097','098'],Object.entries({training:'訓練',unseen:'追加条件',large:'±10 mm/s',extended:'240周'}).map(([k,n])=>[n,...['original','evolved'].map(t=>rate(d.p98.summary[t][k]))])]);
 if(i===99)single(['099　 /　 時刻推定','時計の進みと初期ずれは別の問題','最初の月の影の通過時間だけで補正すると、±1ミリ秒の検出誤差で合否が逆転しました。最初の24周の指令を内部モデルで再計算して時計の進みを推定すると、＋0.1 ppmと±1ミリ秒を組み合わせた10件に合格しました。','初期の時計ずれ±0.5秒は補正できませんでした。内部モデルによる再計算は計算機上の比較用で、身体による実装は未確認です。',['合格数','補正なし','初回の影','24周推定'],Object.entries({drift:'進み・遅れ',bias:'初期ずれ',jitter1ms:'揺れ ±1 ms',driftNoise:'進みと揺れ',blind:'−0.34 ppmと揺れ',early:'推定中に外乱'}).map(([k,l])=>[l,...['original','eclipse','predict24'].map(t=>rate(methods[t][k]))])]);
 if(i===100)single(['100　 /　 光熱応答の候補','前作の外乱試験に両方向から合格','網の受光割合と、位置の推定値・前周からの変化を組み合わせる応答を探索しました。＋1 mm/sの外乱に対して、先行と後方の両方で最後の10周に位置・速度の基準を満たしました。','指令再生は同じ開始位置で外乱なしの指令を使用。固定は40周時点の配光を保持します。新規24条件では元の個体の方が1件多く合格。物理回路の実現性は未検証です。',['同時合格','097','100'],Object.entries({training:'選抜用',earlierPanel:'追加条件',blind:'新規の検証',large:'±10 mm/s',extended:'240周'}).map(([k,n])=>[n,rate(summary.original[k]),rate(summary.twoChannel[k])])]);
 if(i===101)single(['101　 /　 姿勢の自由度','正対の維持と操舵の両立が課題','同じ新候補を前後2 kmから80周飛ばしました。自転によって正対ずれが小さくても、横方向の力を必要な向きへ出し続けられるとは限りません。','各4件は開始位置2通り×外乱の有無。角度は全80周、距離は最後の10周における各組の最大値。自由回転の距離は刻みに依存するため概算です。',['姿勢','合格','最大偏角','最大ずれ'],Object.entries({lock:'正対拘束',free:'自由回転',spin:'初期1°/秒'}).map(([k,l])=>{const v=d.p101.rows.filter(x=>x.mode===k);return [l,v.filter(x=>x.pass).length+' / 4',fmt(Math.max(...v.map(x=>x.peakAxisDeg)),1)+'°',fmt(Math.max(...v.map(x=>x.peak)),0)+' m']})]);
 if(i===102)single(['102　 /　 群体の位置推定','隣接測距が助ける範囲','500 m間隔の9体を4周観察。自然光による時刻観測に隣接測距を加えると推定誤差が減りました。距離だけでは全体が同じだけ先行した場合のずれを識別できません。','表は沿軌道位置の推定誤差の二乗平均平方根。操舵は含みません。長紐では並び順が入れ替わり、計算刻みの影響も大きくなります。',['観測','各個体','隣同士'],Object.entries({solo:'単独',relative:'相対距離のみ',radio:'無線＋光観測',optical:'光通信＋光観測',sharedClockError:'共通の時計誤差',tetherRadio:'長紐＋測距',tetherBearing:'長紐＋測距と方位'}).map(([k,l])=>{const q=group.find(x=>x.id===k);return [l,...[q.absoluteRMSE_m,q.relativeRMSE_m].map(v=>v==null?'不明':fmt(v)+' m')]})]);
 if(i===103)single(['103　 /　 製造公差','網の受光割合とヒンジ厚に敏感','仮定した公差の組み合わせを、2種類の配光で8周期ずつ試しました。平均横力の変化は基準比 '+fmt(a.weakest.change_pct,1)+'% から ＋'+fmt(a.strongest.change_pct,1)+'% でした。','表は1変数ずつ変えた時の最大変化率。097の固定配光モデル。材料疲労や製造可能性の実測は含みません。',['変更した値','横力の変化量'],a.ranking.map(v=>[({web:'網の受光割合',h:'ヒンジ厚',alpha:'熱膨張率差',capacity:'熱容量',lag:'応答時間',rho:'反射率'})[v.name],fmt(v.maxDelta_pct,2)+'%'])]);
 if(i===101&&d.balance){
  const detail=document.createElement('div');detail.className='extra';
  detail.innerHTML='<h3>追加試験　質量と反射面の釣り合い</h3><p>慣性を3軸で等しくし、各群の圧力中心を重心にそろえると、最初から正対し無回転なら飛行を維持しました。傾きが自力で戻る機構はありません。圧力中心を逆向きに1 µmずつずらすと両方の開始位置で失敗しました。これは仮定した誤差の一例です。</p><div class="overflow">'+table(['＋1 mm/s の試験','合格','最大相対速度'],Object.entries({inertiaOnly:'慣性だけ一致',centreOnly:'圧力中心だけ一致',both:'両方一致',armPlus1um:'圧力中心 各1 µmずれ',rateTiny:'初期回転 0.000001°/秒'}).map(([k,n])=>{let v=d.balance.rows.filter(x=>x.id===k);return [n,v.filter(x=>x.pass).length+' / '+v.length,fmt(Math.max(...v.map(x=>x.speed)),2)+' mm/s']}))+'</div>';
  $('card').append(detail);
  const panel=document.createElement('div');panel.className='extra';
  const held=d.holdout.summary,profile=d.trim.series;
  const names={zero:'移動なし',exact24:'24 mm',near24:'24 ±1 mm',near4:'4 ±1 mm',largerError:'24 ±1 mm・誤差10倍'};
  panel.innerHTML='<h3>網が光圧を受ける位置を動かす</h3><p>網が吸収する光の量を変えず、力の作用点だけを重心から光の進行方向に移しました。正対が崩れると姿勢を戻す向きのトルクが生じるかを、慣性をそろえた仮想構造で調べました。棒は各位置での合格数です。</p><div class="bars">'+profile.map(v=>'<div><b>'+v.passing+'/6</b><i style="height:'+Math.max(2,v.passing*10)+'px;background:'+(v.passing===6?'#67edd2':'#ffb786')+'"></i>'+v.shift+'</div>').join('')+'</div><small>作用点の移動量（mm）　／　＋1 mm/s、前後2 km、初期傾きまたは圧力中心の誤差</small><h3 style="margin-top:25px">選抜後に外乱の方向と時刻を変えた検証</h3><div class="overflow">'+table(['作用点','合格','最大距離 m','最大速度 mm/s'],held.map(x=>[names[x.key],x.pass+' / '+x.n,fmt(x.peakM,1),fmt(x.speed,1)]))+'</div><small>各16件、3次元の速度変化は大きさ1 mm/s。初期姿勢・回転・質点位置・鏡の圧力中心にも誤差を設定。10倍は質点位置と鏡の圧力中心のみ。±は設定範囲で、製造可能な公差を意味しません。支持構造の追加質量・遮光・熱伝達は未計算です。</small>';
  $('card').append(panel);
  const timing=document.createElement('div');timing.className='extra';
  timing.innerHTML='<h3>軌道上の16か所で外乱を試す</h3><p>同じ16件で外乱のタイミングをずらしました。55周完了後まで遅らせると、位置は全て基準内でも速度差が3件で超過しました。24 mmだけが最適とは言えません。</p><div class="overflow">'+table(['外乱時刻・作用点','合格','最大距離 m','最大速度 mm/s'],d.timing.summary.map(v=>[(v.window==='late'?'55周後':'元の周')+'・'+(v.key==='near4'?'4':'24')+' mm付近',v.pass+' / '+v.n,fmt(v.peakM),fmt(v.speed)]))+'</div><small>最終10周での各最大値のうち最も大きな値。24 mm付近の全32件で計算刻みを半分にしても判定は同じでした。</small>';
  $('card').append(timing);
 }
 if(i===103){
  const extra=document.createElement('div');extra.className='extra';
  extra.innerHTML='<h3>地上実験の準備　40 kHz の波動計算</h3><p>2つの音源の同相・逆相を、0°と14°の受信点で分類しました。スリット付きは'+d.wave[0].hits+' / 256、板のない条件も'+d.wave[1].hits+' / 256。今回はスリットの利点を確認できませんでした。振幅は相対値で、空気中の実測はこれからです。</p>';
  $('card').append(extra);
 }
 if(i===104)single(['104　 /　 修復と成長','予備部品の質量も評価','32対のうち8対が故障した例。8対を入れ替えても、破損部品と予備部品を運ぶため、加速度は元の約93%でした。','修復動作は仮定し、面積と質量から算出。加速度は健全時10 gの個体に対する比率。実物の自動修復は未検証です。',['方策','予備','総質量','加速度'],b.damaged8.map((v,j)=>[['放置','交換','交換＋拡張'][j],v.stock+'対',fmt(v.mass_g,1)+' g',fmt(v.accelPctOfOriginal,1)+'%'])]);
 if(i===105)single(['105　 /　 自己複製の必要条件','原料とエネルギーの試算','処理済みの外部原料と製造設備を仮定した48条件中、1年分のエネルギーと質量の両方を満たしたのは'+c.withinBoth+'件でした。自己複製の成立は確認していません。','代表例は歩留まり80%、変換20%、処理5 kJ/g、維持0.5 mW。休止中は配光用の電力を生産に振り向け、軌道維持との同時動作を仮定しません。',['代表条件','試算'],[['製造する質量',fmt(c.reference.output_g,1)+' g'],['必要な原料',fmt(c.reference.required_g,1)+' g'],['必要な日数',fmt(c.reference.idealEnergyDays,1)+' 日'],['1年で可能な処理単価の上限',fmt(c.ceiling_kJ_per_g,2)+' kJ/g']]]);
}
for(const [j,name] of ['位置復元','時計','光熱応答','自由回転','群体','製造公差','修復','複製条件'].entries()){
 const b=document.createElement('button');b.dataset.phase=j+98;
 b.innerHTML='<span>'+String(j+98).padStart(3,'0')+'</span>'+name;
 b.onclick=()=>chapter(j+98);$('nav').append(b);
}
chapter(100);
$('rigid').onclick=()=>{chapter(101);$('nav').scrollIntoView({block:'start'})};
let field=1,paths=true,scope=false,playing=false,lap=47,last=0;
const view=BodyView.create($('body'),body);
const control=()=>d.flights[$('side').value],run=()=>control()[$('method').value];
function indexAt(x){
 const arr=run().trace;
 let a=0,b=arr.length-1;while(b>a){const m=(a+b)>>1;if(arr[m][0]<x)a=m+1;else b=m}
 return a&&x-arr[a-1][0]<arr[a][0]-x?a-1:a;
}
function body(){
 const tr=run(),x=tr.trace[indexAt(lap)];
 const [u,err,speed,along,radial,pct,ta,tb,a,b,lit]=x;
 view.draw({p:{web:tr.web,cover:42,rho:86,sun:1361}},{t:u*d.T,ta,tb,a,b,lit},paths);
 $('light').textContent=lit?'☀ 日照':'◐ 月の影';$('pct').textContent=fmt(pct,1)+'%';
 $('angles').textContent=fmt(a*180/Math.PI,1)+'° / '+fmt(b*180/Math.PI,1)+'°';
 $('temps').textContent=fmt(ta,0)+' / '+fmt(tb,0)+' K';
 $('value').textContent=(field===1?'目標まで　':'速度差　')+fmt(x[field],2)+(field===1?' m':' mm/s');
 $('lap').textContent=fmt(u,2)+' 周';$('seek').value=indexAt(lap);
}
function graph(){
 const c=$('graph'),ctx=c.getContext('2d'),w=c.clientWidth,h=c.clientHeight,dpi=Math.min(2,devicePixelRatio||1);
 c.width=w*dpi;c.height=h*dpi;ctx.scale(dpi,dpi);ctx.font='12px Segoe UI,Arial';
 const start=scope?70:0,trace=run().trace.filter(row=>row[0]>=start),v=field===1?1000:50;
 const hi=Math.max(...trace.map(q=>q[field]))*1.12,ceiling=hi>v*.5?Math.max(v*1.13,hi):hi;
 const X=a=>48+(w-64)*(a-start)/(80-start),Y=y=>h-30-(h-47)*y/ceiling;
 function line(a,b,col,width=1){ctx.beginPath();ctx.strokeStyle=col;ctx.lineWidth=width;ctx.moveTo(...a);ctx.lineTo(...b);ctx.stroke()}
 ctx.fillStyle='#41e9c50d';ctx.fillRect(X(70),10,X(80)-X(70),h-40);
 for(let i=0;i<=4;i++){
  let t=start+(80-start)*i/4,y=Y(ceiling*i/4);ctx.textAlign='right';ctx.fillStyle='#adc0ce';ctx.fillText(fmt(ceiling*i/4,0),40,y+4);
  line([48,y],[w-16,y],'#223646');line([X(t),12],[X(t),h-30],'#223646');
  ctx.textAlign='center';ctx.fillText(t,X(t),h-8);
 }
 if(v<ceiling){ctx.setLineDash([6,4]);line([48,Y(v)],[X(80),Y(v)],'#ff917b');ctx.setLineDash([]);ctx.fillStyle='#ff9a81';ctx.fillText('上限 '+v,X(start+.16*(80-start)),Y(v)-5)}
 if(!scope){line([X(40),16],[X(40),h-30],'#fac479');ctx.fillStyle='#fac479';ctx.fillText('外乱',X(40),12)}
 ctx.strokeStyle='#63f1d1';ctx.lineWidth=1.8;ctx.beginPath();
 trace.forEach((row,j)=>{if(j)ctx.lineTo(X(row[0]),Y(row[field]));else ctx.moveTo(X(row[0]),Y(row[field]))});ctx.stroke();
 const q=run().trace[indexAt(lap)];line([X(q[0]),14],[X(q[0]),h-30],'#a8b9ce',1.5);
 ctx.beginPath();ctx.arc(X(q[0]),Y(q[field]),4.6,0,Math.PI*2);ctx.fillStyle='#fff';ctx.fill();
}
function paint(){body();graph()}
function select(){
 $('specimen').textContent=labels[$('method').value];$('seek').max=run().trace.length-1;
 $('comparison').innerHTML=table(['条件','距離 m','速度 mm/s','同時判定'],Object.entries(labels).map(([k,l])=>{
  const q=control()[k];return [l,fmt(q.peak,2),fmt(q.speed,2),q.pass?'<span class="good">合格</span>':'<span class="bad">未達</span>']
 }));$('comparison').querySelectorAll('tbody tr').forEach((el,j)=>el.classList.toggle('selected',Object.keys(labels)[j]===$('method').value));paint();
}
function scopeSet(flag){scope=flag;$('zoom').textContent=scope?'全80周':'最後の10周';if(scope&&lap<70)lap=70;$('seek').min=scope?indexAt(70):0;paint()}
function stop(){playing=false;$('play').textContent='▶ 再生'}
function frame(now){if(!playing)return;if(now-last<33){requestAnimationFrame(frame);return}
 lap=Math.min(80,lap+Math.min(.18,(now-last)/1000)*Number($('rate').value));last=now;paint();
 if(lap>=80)stop();else requestAnimationFrame(frame)}
$('play').onclick=()=>{if(playing)return stop();if(lap>=80)lap=scope?70:0;playing=true;$('play').textContent='Ⅱ 停止';last=performance.now();requestAnimationFrame(frame)};
$('seek').oninput=()=>{stop();lap=run().trace[+$('seek').value][0];paint()};
$('zoom').onclick=()=>scopeSet(!scope);
$('impact').onclick=()=>{stop();lap=40;scopeSet(false)};
$('graph').onclick=e=>{stop();const start=scope?70:0;lap=Math.min(80,Math.max(start,start+(80-start)*(e.offsetX-48)/($('graph').clientWidth-64)));paint()};
$('side').onchange=$('method').onchange=select;
$('pos').onclick=$('vel').onclick=e=>{field=e.target.id==='pos'?1:2;$('pos').classList.toggle('active',field===1);$('vel').classList.toggle('active',field===2);paint()};
$('home').onclick=()=>{view.reset();body()};$('plus').onclick=()=>view.magnify(1.18);$('minus').onclick=()=>view.magnify(1/1.18);
$('pathBtn').onclick=()=>{paths=!paths;$('pathBtn').textContent=paths?'光路 ON':'光路 OFF';body()};
$('export').onclick=()=>{
 const txt='lap,error_m,speed_mm_s,along_m,radial_m,A_pct,TA_K,TB_K,angleA_rad,angleB_rad,lit\r\n'+run().trace.map(q=>q.join(',')).join('\r\n');
 const a=document.createElement('a');a.download='LUNA60-'+$('method').value+'-'+($('side').value==1?'ahead':'behind')+'.csv';a.href=URL.createObjectURL(new Blob([txt],{type:'text/csv'}));a.click();setTimeout(()=>URL.revokeObjectURL(a.href),8000)
};
window.addEventListener('resize',paint);select();
