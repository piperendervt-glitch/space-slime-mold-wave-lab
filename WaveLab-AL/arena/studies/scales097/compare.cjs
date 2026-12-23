'use strict';
// One-revolution comparisons. Reproduce with node compare.cjs.
const fs = require('node:fs'), path = require('node:path'), M = require('./model.js');
const cases = [
  ['標準',{}],['均等配光',{route:50}],['左右反転',{route:32}],
  ['熱変形なし',{alpha:0}],['細い網',{web:.1}],['細い網＋低放射',{web:.1,ea:4}],
  ...[.15,.2,.25,.3,.5,.75,1,1.5,2].map(web=>['吸収面積率の比較',{web}])
];
const header='条件,周回数,日射_W_m2,網の吸収面積率_pct,配光A_pct,集光効率_pct,鱗面積率_pct,鏡面反射率_pct,膨張差_ppm_K,厚さ_um,長さ_mm,群の熱容量_mJ_K,群の有効放射面積_mm2,対本体熱コンダクタンス_uW_K,角度応答_s,基準角_deg,最大刻み_s,最大ヒンジ温度_K,最大A_deg,最大B_deg,最大横力絶対値_nN,終端の横力_nN,終端ずれ_m,最大ずれ_m,固定0度終端ずれ_m,固定45度終端ずれ_m,固定90度終端ずれ_m,終端相対速さ_m_s,終端進行方向_m,終端動径方向_m';
const rows=[header];
for(const [name,params] of cases) {
  const r=M.run(params), p=r.p, last=r.series.at(-1);
  const fixed=deg=>M.run({...params,fixed:deg}).series.at(-1).control;
  const row=[name,p.laps,p.sun,p.web,p.route,p.efficiency,p.cover,p.rho,p.alpha,p.h,p.length,
    p.capacity,p.ea,p.contact,p.lag,p.cold,r.dt,r.maxT,r.maxA/M.rad,r.maxB/M.rad,
    Math.max(...r.series.map(v=>Math.abs(v.fy)*1e9)),last.fy*1e9,
    last.error,r.peak,fixed(0),last.control,fixed(90),last.speed,last.along,last.radial];
  if (row.length!==header.split(',').length || !row.slice(1).every(Number.isFinite)) throw Error(name);
  rows.push(row.join(','));
}
fs.writeFileSync(path.join(__dirname,'Scales097-comparison.csv'),'\uFEFF'+rows.join('\r\n')+'\r\n');
console.log(rows.length-1,'configurations; thermal response plus 0, 45 and 90 degree baselines.');
