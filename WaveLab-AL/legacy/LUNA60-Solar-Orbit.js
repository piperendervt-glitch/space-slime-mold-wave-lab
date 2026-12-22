// LUNA 60 | 太陽光圧による軌道変化の基準計算。Wave Lab 本体と独立。
// 実行  node LUNA60-Solar-Orbit.js
// ブラウザでは通常の script として読み込み、LunaSolarOrbit.simulate() で時系列を取得。
// 太陽中心の2次元運動。初期位置は1 au、初速は太陽重力のみでの円軌道速度。
// 帆は完全な鏡。向きは半径外向きから見た法線の傾斜角で指定し、理想的に維持。
// 正の傾斜は公転方向へ加速。姿勢制御に必要な機器、エネルギー、トルクは未評価。
// 惑星重力、食、熱再放射、非相対論近似を超える効果は含めない。
// 60 GHz の格子の応答や物理ニューラルネットワークの制御を仮定しない。
// https://ssd.jpl.nasa.gov/astro_par.html
// https://doi.org/10.1017/9781009700429.011
'use strict';
const LunaSolarOrbit = (() => {
  const AU = 149597870700, GM = 1.32712440041279419e20;
  const C = 299792458, SUN = 1361, DAY = 86400;
  const OPT_DEG = Math.asin(1/Math.sqrt(3))*180/Math.PI;
  const vc = Math.sqrt(GM/AU);
  function simulate({angleDeg=OPT_DEG, sideM=0.05, massKg=0.01,
                     days=365.25, stepHours=3, sunlight=true, direction=1}={}) {
    if (![sideM,massKg,days,stepHours].every(v=>Number.isFinite(v) && v>0)
        || !Number.isFinite(angleDeg) || Math.abs(angleDeg)>90
        || ![1,-1].includes(direction)) throw new RangeError('invalid orbit parameters');
    const theta=angleDeg*Math.PI/180, co=Math.cos(theta), si=Math.sin(theta);
    const acc=sunlight ? (2*SUN/C)*sideM**2/massKg*co**2 : 0;
    const count=Math.ceil(days*24/stepHours), h=days*DAY/count;
    if (count>1e6) throw new RangeError('too many steps');
    function derivative([x,y,u,v]) {
      const r=Math.hypot(x,y), ex=x/r, ey=y/r;
      const radial=-GM/r**2 + acc*co*(AU/r)**2;
      const transverse=direction*acc*si*(AU/r)**2;
      return [u,v, radial*ex-transverse*ey, radial*ey+transverse*ex];
    }
    const move=(s,k,dt)=>s.map((x,i)=>x+dt*k[i]);
    let state=[AU,0,0,direction*vc];
    const rows=[];
    for(let j=0;j<=count;j++){
      const [x,y,u,v]=state, r=Math.hypot(x,y);
      const a=1/(2/r-(u*u+v*v)/GM); // 接触軌道長半径。瞬間の太陽距離とは異なる。
      rows.push({day:j*h/DAY,xAU:x/AU,yAU:y/AU,deltaRadiusKm:(r-AU)/1000,
                 deltaSemimajorKm:(a-AU)/1000});
      if(j===count) break;
      const k1=derivative(state), k2=derivative(move(state,k1,h/2));
      const k3=derivative(move(state,k2,h/2)), k4=derivative(move(state,k3,h));
      state=state.map((x,i)=>x+h*(k1[i]+2*k2[i]+2*k3[i]+k4[i])/6);
    }
    return rows;
  }
  function check(){
    const last=opts=>simulate(opts).at(-1);
    const results=[];
    const approxKm=2*AU/vc*365.25*DAY*(2*SUN/C)*0.05**2/0.01*2/(3*Math.sqrt(3))/1000;
    for(const [control,p] of [['off',{sunlight:false}],['normal',{angleDeg:0}],
                            ['prograde',{angleDeg:OPT_DEG}],['retrograde',{angleDeg:-OPT_DEG}]]){
      const a=last(p), b=last({...p,stepHours:1.5}), rev=last({...p,direction:-1});
      const error=Math.abs(a.deltaSemimajorKm-b.deltaSemimajorKm);
      if(!(error<0.01 && Math.abs(a.deltaSemimajorKm-rev.deltaSemimajorKm)<0.01))
        throw Error('step or symmetry check failed');
      if(control==='off' && Math.abs(a.deltaRadiusKm)>0.01) throw Error('circular orbit drift');
      if(p.angleDeg && Math.abs(a.deltaSemimajorKm/approxKm-Math.sign(p.angleDeg))>0.01)
        throw Error('first order estimate mismatch');
      results.push({control,deltaSemimajorKm:a.deltaSemimajorKm,
                    deltaRadiusKm:a.deltaRadiusKm,stepDifferenceKm:error});
    }
    return results;
  }
  return {simulate,check,OPT_DEG};
})();
if(typeof module!=='undefined' && module.exports){
  module.exports=LunaSolarOrbit;
  if (require.main===module) console.table(LunaSolarOrbit.check());
}
