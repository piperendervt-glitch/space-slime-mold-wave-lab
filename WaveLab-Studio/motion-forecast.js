/* Branch from a sampled flight state. The simulation clock, attitude,
   velocity, external impulse flag and distance from the target all carry over. */
const MotionForecast=(()=>{
 'use strict';
 const P=typeof FlightPhysics!=='undefined'?FlightPhysics:require('./physics.js');
 const maxSteps=40000,chunk=1024,eps=1e-8;
 const tooLong=()=>new RangeError('予測が4万ステップを超えます。予測時間を短くしてください。');

 // R points from the central body to the reference point at this sample.
 // Resolve the inertial difference on along-track, normal and radial axes.
 function sample(r){
  const [x,y,z]=r.d, radius=Math.hypot(r.R[0],r.R[2]);
  const sin=r.R[0]/radius,cos=r.R[2]/radius;
  const d=[1000*(cos*x-sin*z),1000*y,1000*(sin*x+cos*z)];
  if(!Number.isFinite(r.dist+r.spin+r.speed+r.t)||!d.every(Number.isFinite))
   throw new RangeError('予測計算が発散しました。時間刻みを確認してください。');
  return {t:r.t,dist:r.dist,d,valid:r.valid}
 }

 function branch(c,h,row,stop){
  const rows=[];
  let state=row,impact=false;
  // Chunk by actual integration steps, never by changing dt. This bounds
  // temporary telemetry storage, even for long horizons or fast pulses.
  do{
   const left=maxSteps-Math.max(0,rows.length-1);
   if(!left)throw tooLong();
   // Match the main timeline's exact stop and restart at the assessment
   // boundary. The solver handles recovery windows, pulses and kicks.
   const end=state.t<c.duration-eps?Math.min(c.duration,stop):stop;
   const segmentSteps=end<=state.t?0:Math.min(chunk,left);
   const sim=P.simulate(c,h,{state,end,segmentSteps});
   for(let i=rows.length?1:0;i<sim.rows.length;i++)rows.push(sample(sim.rows[i]));
   const last=sim.rows.at(-1);
   impact=sim.stats.impact;
   if(!impact&&last.t<stop-eps&&last.t<=state.t)throw new RangeError('予測時刻を進められません。');
   state=last
  }while(!impact&&state.t<stop-eps);
  return {rows,impact,end:rows.at(-1)}
 }

 function run(c,h,row,seconds){
  const stop=row.t+seconds;
  if(!Number.isFinite(seconds)||seconds<0||!Number.isFinite(row.t)||row.t<0||
     !Number.isFinite(stop)||!Number.isFinite(c.dt)||c.dt<=0)
   throw new RangeError('予測時間と時間刻みを確認してください。');
  if(seconds>maxSteps*c.dt+eps)throw tooLong();
  // Each call starts from the same immutable input. Turning off the beam
  // can remove pulse boundaries, so compare branches by time, not index.
  const simulate=off=>branch({...c,...off},h,row,stop);
  return {current:simulate({}),noBeam:simulate({beam:false}),
   noSun:simulate({solar:false}),dark:simulate({beam:false,solar:false})}
 }
 return {run,maxSteps}
})();
if(typeof module!=='undefined')module.exports=MotionForecast;
