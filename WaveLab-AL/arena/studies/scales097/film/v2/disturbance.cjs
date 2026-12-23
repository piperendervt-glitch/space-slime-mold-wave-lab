'use strict';
// Run node disturbance.cjs in film/v2. All dynamics are the existing Phase 097 model.
// This is an explicit scripted disturbance experiment, not an independent hardware test.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const M=require('../../model.js');
const O=require('../../orbit.js');
const P=require('../../phase097.cjs');
const {period}=O, kickLap=40, laps=80, tailLaps=10;
const fields=['lap','error_m','speed_mm_s','A_pct','A_deg','B_deg','along_m','radial_m','lit_0_1','tempA_K','tempB_K',
  'inertial_delta_v_radial_mm_s','inertial_delta_v_along_mm_s','rotating_radial_rate_mm_s','rotating_along_rate_mm_s'];
const offsets=[2000,-2000], perturbations=[0,1,-1,.1,-.1,10,-10];
const limitM=1000,limitMMs=50;
const cache=new Map();
function reference(offset,step) {
  const key=offset+':'+step;
  if(!cache.has(key))cache.set(key,P.run({offset,step,laps}));
  return cache.get(key);
}
// r,s are in the rotating reference basis. The local tangent is orthogonal to
// the actual radial vector (R+r,s). A positive kick is in the prograde direction.
function impulse(state,mmPerSec) {
  const phi=Math.atan2(state.s,O.radius+state.r);
  state.u-=mmPerSec*.001*Math.sin(phi);
  state.v+=mmPerSec*.001*Math.cos(phi);
}
function trial({offset,dv=0,mode='live',step=2,record=true}) {
  if (!offsets.includes(offset)||!Number.isFinite(dv)||!(step>=.25&&step<=2)||
      !['live','fixed','replay','swapped','held'].includes(mode)) throw RangeError('trial options');
  const N=Math.ceil(period/step),dt=period/N,f=offset/O.radius;
  const state={r:-2*O.radius*Math.sin(f*.5)**2,s:O.radius*Math.sin(f),u:0,v:0};
  const mat=M.prepare({route:52,web:.5}),body=M.initial(mat),heating=mat.webP*mat.p.efficiency*.01;
  // Never pass the actual state, error, kick, kick time or starting offset to the
  // observer. Record estimates even for controls, where the estimates do not act.
  const observe=P.estimator(P.nominal);
  const script=mode==='replay'?reference(offset,step).events:
    mode==='swapped'?reference(-offset,step).events:null;
  const trace=[],events=[];
  let peak=0,speed=0,peakLap=0,speedLap=0,route=52,previousY=O.sample(state,0).y;
  let tin=null,noon=null,before,after,end,endSpeed;
  function move(t,h,lit) {
    if (h<=0)return;
    const q=M.advance(mat,body,+lit,h);
    O.step(state,t,h,q.fx/M.mass,q.fy/M.mass);
  }
  function row(j,a) {
    const n=2*Math.PI/period;
    return [j/N,a.error,1000*a.speed,route,body.a/M.rad,body.b/M.rad,a.along,a.radial,+O.isLit(state,j*dt),body.ta,body.tb,
      1000*(state.u-n*state.s),1000*(state.v+n*state.r),1000*state.u,1000*state.v];
  }
  // Exact integer-orbit endpoints plus the closest integration point to each
  // intervening 1/48th of an orbit. Use the lap column, not an assumed cadence.
  const selected=new Uint8Array(N);
  for(let h=0;h<48;h++)selected[Math.round(N*h/48)]=1;
  for(let j=0;j<=laps*N;j++) {
    const t=j*dt;
    if(j===kickLap*N) {
      before=row(j,O.sample(state,t));impulse(state,dv);after=row(j,O.sample(state,t));
    }
    const a=O.sample(state,t);
    if(record&&selected[j%N])trace.push(row(j,a));
    if(j>=(laps-tailLaps)*N){
      if(a.error>peak){peak=a.error;peakLap=j/N}
      if(a.speed*1000>speed){speed=a.speed*1000;speedLap=j/N}
    }
    if(j===laps*N){end=a.error;endSpeed=1000*a.speed;break}
    const lit=O.isLit(state,t),litPart=O.lightFraction(state,t,dt);
    const h=dt*(lit?litPart:1-litPart);
    move(t,h,lit);
    if(h<dt || O.isLit(state,t+h)!==lit){
      if(lit)tin=t+h;
      else if(tin!==null){
        const tout=t+h,measurement=observe(tin,tout,noon);
        // Each case switches at its own observed egress. Replay only reads the
        // next unperturbed A percentage, with no use of new timing residuals.
        if(mode==='held'){
          if(tout<kickLap*period)route=measurement.u;
        } else route=mode==='live'?measurement.u:(script?script[events.length].u:52);
        mat.heatA=heating*route*.01;mat.heatB=heating-mat.heatA;
        events.push({lap:tout/period,tin,tout,noon,e:measurement.e,delta:measurement.delta,u:route});
        tin=null;noon=null;
      }
    }
    move(t+h,dt-h,!lit);
    const next=O.sample(state,t+dt);
    if(next.x<0&&next.y<=0&&previousY>0)noon=t+dt*previousY/(previousY-next.y);
    previousY=next.y;
  }
  assert.equal(events.length,laps);
  assert.ok(Number.isFinite(end+endSpeed+peak+speed));
  if(mode==='live'&&dv===0){
    const ref=reference(offset,step);
    assert.equal(peak,ref.tailMax);assert.equal(speed,1000*ref.tailSpeed);
    assert.equal(end,ref.end.error);
  }
  return {offset,dv,mode,step:dt,peak,speed,peakLap,speedLap,pass:peak<=limitM&&speed<=limitMMs,end,endSpeed,trace,events,before,after};
}
function produce(){
  const rows=[];
  for(const offset of offsets) {
    for(const dv of perturbations) {
      const live=trial({offset,dv}),replay=trial({offset,dv,mode:'replay'}),fixed=trial({offset,dv,mode:'fixed'});
      if(!dv){
        assert.deepEqual(live.trace,replay.trace);
        const ref=P.run({offset,mode:'fixed',fixed:52});
        assert.equal(fixed.peak,ref.tailMax);assert.equal(fixed.speed,ref.tailSpeed*1000);
      }
      assert.deepEqual(live.before,replay.before);
      assert.deepEqual(live.after,replay.after);
      rows.push(live,replay,fixed);
      if(dv===0||dv===1){
        const held=trial({offset,dv,mode:'held'});
        assert.deepEqual(held.before,live.before);
        assert.deepEqual(held.after,live.after);
        rows.push(held);
      }
      console.log(offset,dv,[live,replay,fixed].map(x=>[+x.peak.toFixed(3),+x.speed.toFixed(3),x.pass]));
    }
    rows.push(trial({offset,mode:'swapped'}));
  }
  const out=path.resolve(__dirname,'../../../../../../verify-sun097/orbit-film-en/v2');
  fs.mkdirSync(out,{recursive:true});
  const metadata={period,kickLap,laps,tailLaps,limitM,limitMMs,fields,
    units:'Offset in metres along circle; dv is a local prograde velocity increment in mm/s. Times in seconds, speeds in mm/s. Maxima include both endpoints of the final ten orbits.',
    eventFields:'Actual passage times. Observer estimate e and its difference delta in metres. u is applied A heating percentage, not a new observation used by replay/fixed.',
    assumptions:'Phase097, planar lunar orbit, ideal synchronized clock and sensors, 0.5% absorbing web. No change to controller tuning. Replay starts from its own unperturbed sequence, swapped uses the opposite start. Held copies live until the kick, then holds the last applied light split. Fixed uses 52/48 throughout. Time zero is nominal solar-side transit.',
    rows};
  fs.writeFileSync(path.join(out,'trials.json'),JSON.stringify(metadata));
  const header='mode,initial_along_m,prograde_impulse_mm_s,impulse_after_orbits,trial_orbits,step_s,scored_final_orbits,position_limit_m,speed_limit_mm_s,peak_distance_m,peak_relative_speed_mm_s,peak_distance_at_orbit,peak_speed_at_orbit,end_distance_m,end_relative_speed_mm_s,pass_both_limits,first_post_kick_update_orbit,A_pct_before_kick,A_pct_after_first_update';
  const csv=rows.map(x=>[x.mode,x.offset,x.dv,kickLap,laps,x.step,tailLaps,limitM,limitMMs,x.peak,x.speed,x.peakLap,x.speedLap,x.end,x.endSpeed,x.pass,x.events[kickLap].lap,x.before[3],x.events[kickLap].u].join(','));
  fs.writeFileSync(path.join(__dirname,'Disturbance-Trials.csv'),[header,...csv,''].join('\r\n'));
  console.log(out,rows.length,'trials');
}
module.exports={trial,impulse,reference,kickLap,laps,period};
if(require.main===module)produce();
