/* Geometry recipes and finite-horizon challenges. All forces, torques and
   trajectories come from FlightPhysics. Missions never steer the spacecraft. */
const StudioCore=(()=>{
'use strict';
const P=typeof FlightPhysics!=='undefined'?FlightPhysics:require('./physics.js');
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));

// A tile is a 4 x 4 phase screen. Return *relative heights*, in row-major
// order, for h[256*layer + 16*tile + cell]. A cycle is a pattern offset.
// The phase delay in radians is calculated separately by P.spectrum.
function pattern(kind,{dir=0,period=4,depth=1,fill=.5,phase=0,seed=603,levels=9}={}){
 if(!['flat','input','output','neural','lens'].includes(kind))throw Error('未知のタイル形状です。');
 if(![dir,period,depth,fill,phase,seed,levels].every(Number.isFinite))throw Error('タイルの数値を確認してください。');
 const n=clamp(Math.round(levels),2,65)-1,p=clamp(period,1,8),angle=(dir%360)*Math.PI/180;
 const a=Math.cos(angle),b=Math.sin(angle),height=clamp(depth,0,1),duty=clamp(fill,0,1);
 const noise=kind==='neural'?P.make('random',seed,65537):null;
 return Array.from({length:16},(_,i)=>{
  const x=i%4,y=i>>2;
  // Snap to suppress round-off at grating edges, e.g. cos(90 degrees).
  const u=Math.round(((x*a+y*b)/p+clamp(phase,0,1))*1e12)/1e12,f=u-Math.floor(u);
  let v=0;
  if(kind==='input')v=Number(f<duty);
  if(kind==='output')v=p>1?Math.min(1,f*p/(p-1)):f;
  if(kind==='neural')v=noise[i];
  // Sample a parabolic cap. p is its diameter in cells, measured between
  // extrapolated edges. Its focal properties depend on the optical model.
  if(kind==='lens')v=Math.max(0,1-4*((x-1.5)**2+(y-1.5)**2-.5)/(p*p));
  return Math.round(v*height*n)/n
 })
}

function mission(id,name,hint,planet,hold,settings){
 const {alt,au}=P.planets[planet],kind=hold?'recover':'hold';
 const params={planet,alt,au,strict:true,seed:603,dt:1,pop:8,
  ...(hold?{goal:'recover',recoverHold:hold,iterations:32}:{goal:'track',iterations:40}),...settings};
 return {id,name,hint,kind,hold:hold||params.duration,params}
}
const missions=[
 mission('hold','地球・軌道維持','目標点から出発。太陽光と電波の圧力を受けながら全区間で偏差を抑えます。','earth',0,
  {duration:900,tol:150,robust:true}),
 mission('recover','月・軌道復帰','目標の外側 30 mm から出発。軌道に戻った後の行き過ぎにも注意します。','moon',120,
  {duration:600,tol:10,dz:30,roll:0,pitch:0,yaw:0,sunEl:90,watts:9,robust:true}),
 mission('kick','火星・外乱からの復帰','目標の内側 25 mm から出発。200 秒後に進行方向の速度と姿勢の角速度が変わります。','mars',150,
  {duration:600,tol:9,dz:-25,sunEl:85,watts:9,kick:true,kickTime:200,dv:-.08,dw:.015,robust:false}),
 mission('limit','エウロパ・木星の影','目標の内側 30 mm から出発。木星の影では太陽光が途切れ、外部ビームは照射を続けます。','europa',250,
  {duration:1600,tol:7.5,dz:-30,sunEl:85,watts:.9,robust:false})
];

// "first" here means first entry (the older P.simulate stats.first denotes
// first EXIT). Boundary times are measured at integration samples. The
// integrator explicitly steps onto the start of the recovery hold.
function judge(mission,sim,c){
 const s=sim.stats,rows=sim.rows,recover=mission?.kind==='recover'||(!mission&&c.goal==='recover');
 const hold=recover?(c.recoverHold??mission?.hold??Math.min(120,c.duration)):c.duration;
 const start=c.duration-hold,eps=1e-8,impact=s.impact;
 let first=null,settle=null,tailMax=null,final=null;
 if(rows.length){
  for(const row of rows){
   if(row.t>c.duration+eps)break;
   final=row.dist;
   if(row.dist<=c.tol){first??=row.t;settle??=row.t}else settle=null;
   if(row.t>=start-eps)tailMax=Math.max(tailMax??0,row.dist)
  }
 }else if(recover){
  ({entry:first,settle,tailMax,final}=s)
 }else{
  // The historic fast path omits terminal distance and stores crossings only.
  first=s.first===0?(s.events.find(e=>e[1])?.[0]??null):0;
  settle=s.events.length?(s.events.at(-1)[1]?s.events.at(-1)[0]:null):0;
  tailMax=s.max
 }
 const complete=s.t>=c.duration-eps&&(rows[0]?.t??0)<=start+eps&&hold>0&&hold<=c.duration;
 const ok=!impact&&complete&&(recover?tailMax!==null&&tailMax<=c.tol&&settle!==null&&settle<=start+eps:
  c.strict?s.max<=c.tol:s.stay>=c.minStay&&settle!==null);
 if(impact||!complete)settle=null;
 const reason=impact?'天体に衝突':!complete?'判定時間が不足':ok?(recover?'復帰・保持に成功':'軌道維持に成功'):
  first===null?'許容範囲に未到達':recover?(settle===null?'終了時に範囲外':'連続保持時間が不足'):
  c.strict?'途中で許容範囲を超過':settle===null?'終了時に範囲外':'滞在率が不足';
 return {ok,first,settle,final,max:s.max,tailMax,stayPct:s.stay,impact,reason}
}
return {pattern,missions,judge}
})();
if(typeof module!=='undefined')module.exports=StudioCore;
