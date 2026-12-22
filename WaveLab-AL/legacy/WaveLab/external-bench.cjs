// node external-bench.cjs emits CSV; --check compares the committed trace.
// External beam power means W intercepted by the entire 51.2 mm square.
// Fractions include only forward propagating modes of the final aperture.
// Missing energy is accounted as absorption. The force components here are
// nN at the stated power, not the per-watt values returned by measure().
// A and B are velocity checkpoints at transition and at 600 s respectively.
// Positive heading = +Z toward +Y. Errors and turn use full 3D directions.
// A single-beam run evaluates both checkpoints at 600 s (B has no duration).
// A static control has no heading, not a zero-degree heading.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const W=require('./physics.js'),S=require('./sketch.js'),E=require('./external.js');
const main={angleA:0,angleB:40,wattsA:2,wattsB:4,switchTime:300,mass:10,
            targetA:0,targetB:35,switched:true};
const columns=[
 'case','stage','initial_mask','phase_layers','trainable','requested_steps','accepted_steps',
 'seed','frequency_GHz','gap_mm','mass_g','duration_s','sample_dt_s','switched','switch_s',
 'incidence_A_deg','power_A_W','incidence_B_deg','power_B_W','target_A_deg','target_B_deg',
 'transmitted_A_fraction','transmitted_B_fraction','intercepted_J','transmitted_J','absorbed_J',
 'Fx_A_nN','Fy_A_nN','Fz_A_nN','Fx_B_nN','Fy_B_nN','Fz_B_nN',
 'x_A_mm','y_A_mm','z_A_mm','x_B_mm','y_B_mm','z_B_mm',
 'vx_A_mm_s','vy_A_mm_s','vz_A_mm_s','vx_B_mm_s','vy_B_mm_s','vz_B_mm_s',
 'along_A_mm','along_B_mm','heading_A_deg','heading_B_deg','error_A_deg','error_B_deg','turn_deg','grade'
];
const lines=[columns.join(',')];
function value(x){
 if(x===null)return 'N/A';
 if(typeof x!=='number')return x;
 assert.ok(Number.isFinite(x));
 return Number(x.toFixed(9))
}
function experiment(name,key,layers,changes={},paired=true){
 const c={...main,...changes};
 if(!c.switched)Object.assign(c,{angleB:c.angleA,wattsB:c.wattsA,targetB:c.targetA,switchTime:600});
 const {angleA,angleB,wattsA,wattsB,switchTime:t,mass,targetA,targetB,switched}=c;
 const m=new W({mask:S.preset(key),layers,seed:1});
 const original=m.mask.slice();
 function record(stage,steps){
  const {a,b,path:rows,grade:g}=E.run(m,c);
  const A=rows[t/2.5],B=rows.at(-1);
  const eA=t*wattsA,eB=(600-t)*wattsB,energy=eA+eB,transmitted=eA*a.fraction+eB*b.fraction;
  assert.ok(transmitted>=0&&transmitted<=energy+1e-10);
  for(const q of [a,b]){
   assert.ok(q.fraction>=0&&q.fraction<=1);
   assert.ok(Math.hypot(...q.outgoing)<=q.fraction+1e-10)
  }
  if(layers)assert.deepEqual(m.mask,original);
  if(name==='single'||name==='intensity_only')assert.ok(g.turn!==null&&g.turn<1e-9);
  if(!paired)assert.ok(g.turn===null&&Math.hypot(...B.p)===0&&!g.ok);
  if(name==='change_angle'&&key==='discs'&&layers===2)assert.equal(g.ok,stage==='after');
  const row=[
   name,stage,key,layers,paired?(layers?'phases':'mask'):'none',steps,m.iteration,
   m.config.seed,m.config.freq,m.gap,mass,600,2.5,+switched,switched?t:null,
   angleA,wattsA,switched?angleB:null,switched?wattsB:null,targetA,targetB,
   eA?a.fraction:null,eB?b.fraction:null,energy,transmitted,energy-transmitted,
   ...rows[0].f,...(switched?B.f:[null,null,null]),...A.p,...B.p,...A.v,...B.v,
   g.alongA,g.alongB,g.angleA,g.angleB,g.errorA,g.errorB,g.turn,g.ok?'PASS':'FAIL'
  ];
  assert.equal(row.length,columns.length);
  lines.push(row.map(value).join(','))
 }
 record(paired?'before':'control',0);
 if(paired){E.train(m,c,12);record('after',12)}
}
for(const [key] of S.motifs)for(const layers of [0,2])experiment('change_angle',key,layers);
experiment('single','ring',0,{switched:false});
experiment('intensity_only','discs',2,{angleB:0});
experiment('transparent','open',0,{},false);
experiment('no_input','discs',2,{wattsA:0,wattsB:0},false);
const csv=lines.join('\n')+'\n';
if(process.argv.includes('--check')){
 const saved=fs.readFileSync(path.join(__dirname,'external-results.csv'),'utf8');
 assert.equal(csv,saved.replace(/\r\n/g,'\n'),'External beam benchmark mismatch');
 console.log('PASS',lines.length-1,'external beam experiments')
}else process.stdout.write(csv);
