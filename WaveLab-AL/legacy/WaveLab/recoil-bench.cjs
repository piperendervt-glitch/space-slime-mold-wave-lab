// Run node recoil-bench.cjs for CSV or node recoil-bench.cjs --check to compare.
// Port numbering in this report is one-based, as displayed in Wave Lab.
// Rest start, no gravity. Input power is supplied on board. The first moving
// sample is at 2.5 s. R.grade checks every nonzero velocity in the trace.
'use strict';
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const W=require('./physics.js'),R=require('./recoil.js');
const patterns=['organic','arcs','stripes','random','flat','fresnel','chirp',
                'apodized','split','steerPlus','steerMinus','fork'];
const channel=1,target=[0,0,-1],steps=12;
const settings={watts:2,mass:10,duration:600,cut:600,spin:0};
const lines=[[
  'case','initial_pattern','phase_layers','trainable','requested_steps','accepted_steps',
  'seed','frequency_GHz','port','gap_mm','receiver_distance_mm','target',
  'feed_W','mass_g','duration_s','cut_s','spin_Y_deg_s','sample_dt_s',
  'initial_emitted_fraction','initial_emitted_W','feed_energy_J','emitted_energy_J',
  'initial_Fx_nN','initial_Fy_nN','initial_Fz_nN','final_x_mm','final_y_mm','final_z_mm',
  'final_vx_mm_s','final_vy_mm_s','final_vz_mm_s','along_mm','peak_side_mm',
  'first_moving_error_deg','final_error_deg','worst_error_deg','grade'
].join(',')];
const moving=v=>Math.hypot(...v)>1e-14;
const error=v=>moving(v)?Math.atan2(Math.hypot(v[0],v[1]),-v[2])*180/Math.PI:'N/A';
function number(x) {
  if(typeof x!=='number')return x;
  assert(Number.isFinite(x));
  return Number(x.toFixed(9));
}
function record(name,m,requested,options={}) {
  const {pattern,layers,seed,freq,gap,distance}=m.config;
  const cfg={...settings,...options},a=R.measure(m,channel);
  const track=R.trace(a,cfg),g=R.grade(track,target);
  const first=track.find(row=>moving(row.v)),last=track.at(-1);
  const energy=cfg.watts*Math.min(cfg.cut,cfg.duration);
  assert(a.fraction>=0&&a.fraction<=1+1e-12);
  assert(Math.hypot(...track[0].f)<=cfg.watts*a.fraction*1e9/299792458+1e-12);
  // At 0 W no power fraction can be measured and there is no velocity angle.
  const row=[
    name,pattern,layers,layers?'phases':'mask',requested,m.iteration,
    seed,freq,channel+1,gap,distance,'-Z',cfg.watts,cfg.mass,cfg.duration,
    cfg.cut,cfg.spin,track[1].t,cfg.watts?a.fraction:'N/A',cfg.watts*a.fraction,
    energy,energy*a.fraction,...track[0].f,...last.p,...last.v,g.along,g.side,
    first?error(first.v):'N/A',error(last.v),first?g.worst:'N/A',g.ok?'PASS':'FAIL'
  ];
  assert.equal(row.length,lines[0].split(',').length);
  lines.push(row.map(number).join(','));
}
for(const pattern of patterns)for(const layers of [0,2]){
  const m=new W({mode:'em',freq:60,input:channel,pattern,layers});
  record('before',m,0);
  const mask=m.mask.slice();
  R.train(m,channel,target,steps);
  if(layers)assert.deepEqual(m.mask,mask);
  record('after',m,steps);
  if(pattern==='steerPlus'&&layers===2){
    record('cut',m,steps,{cut:200});
    record('spin',m,steps,{spin:.3});
    record('no_input',m,steps,{watts:0});
  }
}
const csv=lines.join('\n')+'\n';
if(process.argv.includes('--check')){
  const reference=fs.readFileSync(path.join(__dirname,'recoil-results.csv'),'utf8');
  assert.equal(csv,reference.replace(/\r\n/g,'\n'),'Recoil benchmark mismatch');
  console.log('PASS',lines.length-1,'recoil cases including cutoff, spin and zero power');
}else process.stdout.write(csv);
