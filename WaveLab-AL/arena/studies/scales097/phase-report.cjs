'use strict';
// Rebuild with node phase-report.cjs in this directory. No external packages.
const fs=require('node:fs'),path=require('node:path');
const {run}=require('./phase097.cjs');
const cases=[
 ['調整後　日中の整列＋月影',{}],
 ['配光固定　52 / 48',{mode:'fixed'}],
 ['月影の時刻のみ',{mode:'shadow'}],
 ['延長　160周',{laps:160}],
 ['時計の進み　+0.1 ppm',{ppm:.1}],
 ['時計の進み　+1 ppm',{ppm:1}],
 ['時計の初期差　+0.5 秒',{clock:.5}],
 ['検出時刻の揺れ　±10 ms',{jitter:.01}],
 ['計算刻み　1秒以下',{step:1}],
 ['小さいずれ　±1.5 km',{offset:1500}],
 ['大きいずれ　±2.5 km',{offset:2500}],
 ['元の網と配光固定　68 / 32',{web:1.2,fixed:68,mode:'fixed'}],
 ['元の網で同じ制御',{web:1.2}],
 ['元の網での初期制御',{web:1.2,bias:68,gain:.06,damp:.57,span:35,unit:6.3}],
 ['元の網と月影のみの初期制御',{web:1.2,bias:68,gain:.06,damp:.57,span:35,unit:6.3,mode:'shadow'}],
 ['初期ずれなし',{offset:0}],
];
const rows=['条件,方式,開始位相差_m,周回数,網の吸収面積率_pct,初期配光A_pct,配光ゲイン,差分ゲイン,振幅_pct,規格化係数,時計初期差_s,時計進み_ppm,一様時刻揺れ半幅_s,乱数シード,刻み_s,初の1km以内_周,以後終了まで1km以内_周,終端誤差_m,終端相対速さ_mm_s,最終10周最大誤差_m,最終10周最大相対速さ_mm_s,位置速度同時合格'];
const all=cases.map(([name,opts])=>{
  const data=[];
  for(const sign of [1,-1]) {
    const x=run({...opts,offset:sign*(opts.offset??2000)}), p=x.p;
    const ok=x.tailMax<=1000&&x.tailSpeed<=.05;
    rows.push([name,p.mode,p.offset,p.laps,p.web,x.series[0].route,p.gain,p.damp,p.span,p.unit,p.clock,p.ppm,p.jitter,p.seed,x.dt,x.first??'',x.tailStart??'',x.end.error,x.end.speed*1000,x.tailMax,x.tailSpeed*1000,ok?'合格':'未達'].join(','));
    data.push({p,ok,peak:x.tailMax,speed:x.tailSpeed*1000,tail:x.tailStart,
      trace:x.trace.map(row=>row.map(y=>+y.toFixed(5)))});
    if(!opts.offset&&opts.offset===0)break;
  }
  console.log(name,...data.map(x=>[x.peak.toFixed(2),x.speed.toFixed(2),x.ok]));
  return {name,data};
});
const template=fs.readFileSync(path.join(__dirname,'phase.in'),'utf8');
if(!template.includes('/*DATA*/'))throw Error('template');
fs.writeFileSync(path.join(__dirname,'Phase097-results.csv'),'\uFEFF'+rows.join('\r\n')+'\r\n');
fs.writeFileSync(path.join(__dirname,'LUNA60-Phase097.html'),template.replace('/*DATA*/',()=>JSON.stringify(all)));
