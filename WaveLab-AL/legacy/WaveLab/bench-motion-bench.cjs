// Run node bench-motion-bench.cjs --check to verify; --write to regenerate.
// Unless named otherwise, masks are from LabSketch, default seed=1, 60 GHz.
// upper_ring retains only cells at y>0, lower_ring only cells at y<0.
// The same trained model is evaluated both clamped and free about X.
// Bench flags suppress acceleration along constrained degrees of freedom;
// measured force and torque remain visible. A clamped translation has no grade.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const W=require('./physics.js'),S=require('./sketch.js'),E=require('./external.js'),B=require('./bench-motion.js');
const normal={switched:false,angleA:0,wattsA:2,targetA:0,mass:10};
const switched={...normal,switched:true,angleB:40,wattsB:4,targetB:35,switchTime:300};
const free={move:true,rotate:true};
const columns=[
 'experiment','shape','nn_layers','seed','updates','freq_GHz','gap_mm','mass_g','com_z_mm','inertia_g_mm2',
 'move','rotate_X','angular_grid_deg','integration_step_s','switch_s','incidence_A_deg','nominal_A_W',
 'incidence_B_deg','nominal_B_W','target_A_deg','target_B_deg','initial_intercepted_W',
 'initial_Fx_nN','initial_Fy_nN','initial_Fz_nN','initial_torque_X_nN_mm','final_s','final_relative_deg',
 'final_intercepted_W','final_transmitted_W','final_absorbed_W','final_Fx_nN','final_Fy_nN','final_Fz_nN',
 'final_torque_X_nN_mm','final_theta_X_deg','final_omega_X_deg_s','final_x_mm','final_y_mm','final_z_mm',
 'final_vx_mm_s','final_vy_mm_s','final_vz_mm_s','checkpoint_error_deg','final_error_deg','along_mm','grade'
];
const lines=[columns.join(',')];
function build(shape,layers){
 const custom=shape.endsWith('_ring'),mask=S.preset(custom?'ring':shape);
 if(custom){
  const upper=shape==='upper_ring';mask.fill(0,upper?0:2048,upper?2048:4096)
 }
 return new W({mask,layers,seed:1,freq:60,gap:12})
}
function cell(x){
 if(x==null)return 'N/A';
 if(typeof x!=='number')return x;
 assert.ok(Number.isFinite(x));return Number(x.toFixed(8))
}
function record(name,shape,m,c,options=free){
 const r=B.run(m,c,options),i=r.path[0],q=r.path.at(-1),g=r.grade;
 assert.equal(r.path.length,241);assert.equal(q.t,600);
 assert.equal(r.stopped,false);
 for(const l of r.path){
  assert.ok(l.fraction<=1+1e-10&&l.fraction>=0);
  assert.ok(Math.hypot(...l.f)<=1e9/299792458*l.watts*(1+l.fraction)+1e-9)
 }
 const row=[
  name,shape,m.phases.length,m.config.seed,m.iteration,m.config.freq,m.gap,c.mass,r.com,r.inertia,
  +!!options.move,+!!options.rotate,options.rotate?(options.angularStep||1):null,2.5/(options.rotate?(options.substeps||10):1),
  c.switchTime,c.angleA,c.wattsA,c.angleB,c.wattsB,c.targetA,c.targetB,i.watts,
  ...i.f,i.torque,q.t,q.relative,q.watts,q.watts*q.fraction,q.watts*(1-q.fraction),...q.f,q.torque,q.theta,q.omega,
  ...q.p,...q.v,c.switched?g?.errorA:null,g?.errorB,g?.alongB,g?(g.ok?'PASS':'FAIL'):'CLAMPED'
 ];
 assert.equal(row.length,columns.length);lines.push(row.map(cell).join(','));
 return r
}
const upper=build('upper_ring',2);
record('clamped','upper_ring',upper,normal,{});
record('translation_only','upper_ring',upper,normal,{move:true});
record('rotation_only','upper_ring',upper,normal,{rotate:true});
record('coupled','upper_ring',upper,normal);
record('halved_grid_and_time_step','upper_ring',upper,normal,{...free,angularStep:.5,substeps:20});
record('coast','upper_ring',upper,{...switched,angleB:0,wattsB:0,targetB:0});
record('no_power','upper_ring',upper,{...normal,wattsA:0});
record('symmetric','ring',build('ring',0),normal);
record('asymmetric','upper_ring',build('upper_ring',0),normal);
record('mirror','lower_ring',build('lower_ring',0),normal);
record('transparent','open',build('open',0),{...normal,angleA:-35,targetA:-35});
const black=build('blank',0);
for(const angleA of [0,60,75,90,120,180,240,270,300,360]){
 const r=record('full_absorption','blank',black,{...normal,angleA,targetA:angleA>180?angleA-360:angleA});
 assert.equal(r.grade.ok,angleA!==90&&angleA!==270)
}
const discs=build('discs',2),initial=discs.mask.slice();
for(const phase of ['initial','trained']){
 if(phase==='trained'){
  E.train(discs,switched,12);assert.deepEqual(initial,discs.mask)
 }
 const fixed=record(phase+'_fixed','discs',discs,switched,{move:true});
 const moving=record(phase+'_rotating','discs',discs,switched);
 if(phase==='trained'){
  const fine=record('trained_halved_grid_and_time_step','discs',discs,switched,
                    {...free,angularStep:.5,substeps:20});
  assert.ok(fixed.grade.ok&&!moving.grade.ok&&!fine.grade.ok)
 }
}
const csv=lines.join('\n')+'\n',file=path.join(__dirname,'bench-motion-results.csv');
if(process.argv.includes('--check')){
 const saved=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n');
 assert.equal(saved,csv,'Bench motion comparison differs from stored results');
 console.log('PASS',lines.length-1,'bench configurations')
}else if(process.argv.includes('--write'))fs.writeFileSync(file,csv);
else process.stdout.write(csv);
