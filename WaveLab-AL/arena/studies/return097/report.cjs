'use strict';
// Usage: node report.cjs after a completed run. Outputs one self-contained local report.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {out,json}=require('./gate.cjs');
const get=name=>json(path.join(out,name+'.json'));
const {names}=require('../../sunShapes.js');
const manifest=get('manifest'),progress=get('progress'),rows=get('metrics'),days=get('daily').rows;
assert.equal(progress.status,'finished');
assert.equal(rows.length,manifest.total);
assert.equal(days.length,rows.length);
const jp={ahead:'前方',behind:'後方',outward:'反太陽側',sunward:'太陽側',center:'ずれなし'};
const modes={free:'自律応答',frozen:'応答固定',gravity:'重力のみ',memoryOff:'記憶なし'};
const ids=manifest.cases.map(x=>x.id);
const fmt=(n,p=1)=>n===null?'—':n.toLocaleString('ja-JP',{maximumFractionDigits:p});
const dir=manifest.directions.map(r=>r[0]);
const options=(a,fn)=>a.map(v=>'<option value="'+v+'">'+fn(v)+'</option>').join('');
const escapeData=o=>JSON.stringify(o).replaceAll('<','\\u003c');
const curves=rows.map((r,i)=>{
 const d=days[i];
 for(const k of ['id','mode','dv','dt','direction'])assert.equal(r[k],d[k]);
 return d.daily.map(([x,z])=>+Math.hypot(x,z).toFixed(2));
});
const source=manifest.search;
const cohort=rows.filter(r=>r.direction!=='center'&&['free','frozen'].includes(r.mode));
const simple=cohort.every(r=>{
 const reached=r.dv===-.4&&['ahead','behind'].includes(r.direction);
 return r.complete&&r.agree&&(r.firstEntryD!==null)===reached&&r.held30===reached&&!r.final30&&r.endKm>1000;
});
const section=simple?'<section><h2>試験全体の結論</h2><p><strong>4方向からの自律復元は確認できなかった。</strong> 相対速度ゼロでは、どの個体も4方向すべてで1,000 km圏内に進入しなかった。初速差 −400 mm/s では前後からのみ30日以上留まれたが、いずれも最終的に圏外へ出た。応答を固定した対照でも同じ傾向があり、自律応答による復元とは判断できない。</p><p>下表では個体と条件を切り替えられる。計算刻みの選択によって日数や距離は変わる。</p></section>':'';
const time=new Date(progress.updated).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'});
const html=`<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>太陽周回 #097 ｜ 軌道復元試験</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#08121e;color:#edf5fa;font:15px/1.7 system-ui,"Yu Gothic UI",sans-serif}
main{max-width:1080px;margin:auto;padding:26px 20px}h1{font-size:clamp(24px,4vw,36px);letter-spacing:.02em;line-height:1.3;margin:10px 0}h2{font-size:18px;margin:0 0 12px}
header small,a,.hot{color:#67e5ca}p{margin:8px 0;color:#bbccda}small{font-size:13px;color:#a6bfd2}
section{background:#0f1d2d;border:1px solid #273d51;border-radius:14px;margin-top:18px;padding:18px}
.controls{display:flex;flex-wrap:wrap;gap:12px;margin-top:20px}label{font-size:13px;color:#a8c2d6}
select{display:block;background:#102336;color:white;border:1px solid #48637c;border-radius:7px;margin-top:3px;padding:8px;font-size:15px}
strong{color:#78ebcf}.warn{color:#ffc074}.scroll{overflow:auto}table{border-collapse:collapse;white-space:nowrap;width:100%;text-align:right;font-variant-numeric:tabular-nums}
th,td{padding:9px;border-bottom:1px solid #274054}th{font-size:13px;color:#b2c9d9}th:first-child,td:first-child{text-align:left;position:sticky;left:0;background:#0f1d2d}
tr:last-child td{border-top:2px solid #436480;color:#a6bfd2}canvas{display:block;width:100%;height:276px}
#facts{font-size:clamp(17px,2.5vw,22px);line-height:1.6;padding-bottom:9px}
.key{display:inline-flex;align-items:center;margin-right:14px;font-size:13px}.key:before{content:"";background:var(--color);height:3px;width:18px;margin-right:6px}
@media(max-width:580px){main{padding:18px 10px}section{padding:12px}.controls{gap:10px}th,td{padding:7px;font-size:13px}}
</style><main>
<header><small>LUNA 60　／　太陽周回 #097　　数値シミュレーション</small>
<h1>4方向から目標点に戻れるか</h1>
<p>太陽から 1 au の円軌道上を動く目標点を基準に、初期位置を各方向に 2,000 km ずらした。1,000 km 以内に入った時刻と、その後に留まれた時間を分けて記録した。</p>
<small>夜間探索 第${source.generation}世代　総合首位 ${source.id}　／　復元試験 ${rows.length}件（対照を含む）　${time} 日本時間</small></header>${section}
<div class="controls">
<label>個体<select id="who">${options(ids,x=>x+' '+names[manifest.cases.find(c=>c.id===x).g.kind])}</select></label>
<label>初期相対速度<select id="vel"><option value="0">0 mm/s</option><option value="-0.4">−400 mm/s</option></select></label>
<label>応答<select id="mode">${options(manifest.modes,x=>modes[x])}</select></label>
<label>計算刻み<select id="dt"><option>7.5</option><option>15</option></select> 秒</label></div>
<section><div id="facts" aria-live="polite"></div><div class="scroll"><table><thead><tr><th>初期位置</th><th>最短 km</th><th>初進入 日</th><th>最長連続 日</th><th>圏外へ出た回数</th><th>最終 km</th><th>最終 mm/s</th><th>判定</th></tr></thead><tbody id="data"></tbody></table></div>
<p id="checks"></p><small>「30日滞在」は連続30日以上の区間があったこと。「最後も30日」は終了直前30日間も圏内だったこと。初進入の「—」は未進入。ずれなしは同じ速度で出発した対照。</small></section>
<section><h2>目標点からの距離</h2><div id="legend"></div><canvas id="plot" aria-label="各方向の位置ずれと1,000 km境界の日ごとの推移"></canvas>
<small>横軸は経過日、縦軸は km の対数目盛。1 km 未満は下端に表示。図は1日ごとの値を使い、進入・滞在の判定には全計算ステップを使用した。</small></section>
<section><h2>試験の読み方</h2>
<p>前後は公転方向、反太陽側と太陽側は半径方向。相対速度は目標点とともに回る座標系で指定し、半径方向の初速はゼロ。各試験の上限は1,096日。進入・退出の時刻は隣接する計算点の距離から線形補間した。</p>
<p>応答固定では光学応答だけを初期値に保ち、姿勢は自由に回転する。記憶なしでは過去の吸収光量の重みをゼロにした。重力のみでは光圧を使わない。重力だけでも圏内を通過する可能性がある。</p>
<p>7.5秒刻みは光の角度2,880分割・応答12分割、15秒刻みは1,440分割・8分割。両者の一致は数値収束の証明にはならない。光の入射方向・強度と吸収履歴を使うモデルで、目標点との位置誤差は個体に与えていない。</p>
<p>軌道面内・姿勢1自由度。30日間の滞在は今回の判定基準であり、安定な軌道復元や実機での動作を保証しない。太陽から同じ距離に戻っても公転位相が違えば目標点に戻ったとは数えない。</p>
<small>同じフォルダーに計算条件 manifest.json、全条件の数値 metrics.csv、日ごとの位置と速度 daily.json を保存。</small>
</section></main>
<script>
const rows=${escapeData(rows)},curves=${escapeData(curves)},jp=${escapeData(jp)},dir=${escapeData(dir)};
const byId=id=>document.getElementById(id),fmt=${fmt.toString()};
const colors=['#57e3ca','#ffbb76','#9eabff','#fa87bb','#a1b6c8'];
const current=()=>rows.filter(r=>r.id===byId('who').value&&r.dv===+byId('vel').value&&r.dt===+byId('dt').value&&r.mode===byId('mode').value);
function plot(){
 const c=byId('plot'),s=c.getContext('2d'),w=c.clientWidth,h=c.clientHeight,dpr=window.devicePixelRatio||1;
 c.width=w*dpr;c.height=h*dpr;s.scale(dpr,dpr);
 const a=current(),series=a.map(r=>curves[rows.indexOf(r)]),top=Math.max(4,Math.ceil(Math.log10(Math.max(...a.map(r=>r.maxKm)))));
 const X=d=>56+(w-80)*d/1096,Y=n=>h-32-(h-46)*Math.log10(Math.max(1,n))/top;
 s.font='11px system-ui';s.textAlign='right';
 for(let i=0;i<=top;i++){
 const n=10**i,y=Y(n);
 s.fillStyle=i===3?'#f8db8c':'#acc2d4';s.fillText(n.toLocaleString('ja-JP'),50,y+4);
 s.strokeStyle=i===3?'#c7a668':'#294157';s.setLineDash(i===3?[5,4]:[]);s.beginPath();s.moveTo(X(0),y);s.lineTo(X(1096),y);s.stroke();
 }
 s.textAlign='center';s.fillStyle='#acc2d4';
 for(const t of [0,365,730,1096])s.fillText(t+'日',X(t),h-9);
 for(let i=series.length-1;i>=0;i--){
 s.strokeStyle=colors[i];s.setLineDash(i===4?[3,4]:[]);s.lineWidth=1.65;s.beginPath();
 series[i].forEach((v,j)=>s.lineTo(X(j),Y(v)));s.stroke();
 }
}
function show(){
 const a=current(),four=a.filter(r=>r.direction!=='center');
 const count=k=>four.filter(r=>r[k]===true).length;
 const valid=four.filter(r=>r.complete);
 byId('facts').innerHTML='4方向のうち　進入 <strong>'+valid.filter(r=>r.firstEntryD!==null).length+'</strong>　30日滞在 <strong>'+count('held30')+'</strong>　最後も30日 <strong>'+count('final30')+'</strong>';
 byId('data').innerHTML=a.map(r=>'<tr><td>'+jp[r.direction]+'</td><td>'+fmt(r.minKm,2)+'</td><td>'+fmt(r.firstEntryD,2)+'</td><td>'+fmt(r.longestD,2)+'</td><td>'+r.exits+'</td><td>'+fmt(r.endKm)+'</td><td>'+fmt(r.endMps*1000)+'</td><td>'+(!r.complete?'判定保留':r.final30?'<strong>最後も30日</strong>':r.held30?'30日滞在':r.firstEntryD!==null?'30日未満':'未進入')+'</td></tr>').join('');
 const flagged=a.filter(r=>!r.agree);
 byId('checks').innerHTML=flagged.length?'<span class="warn">刻みによる判定差または未完了　'+flagged.map(r=>jp[r.direction]).join('、')+'</span>':'2通りの計算精度で、進入の有無・30日滞在・終了直前30日の判定は一致。';
 byId('legend').innerHTML=dir.map((d,i)=>'<span class="key" style="--color:'+colors[i]+'">'+jp[d]+'</span>').join('');
 plot();
}
document.querySelectorAll('select').forEach(e=>e.onchange=show);window.addEventListener('resize',plot);show();
</script></html>`;
fs.writeFileSync(path.join(out,'report.html'),html,'utf8');
console.log('Report saved in',out);