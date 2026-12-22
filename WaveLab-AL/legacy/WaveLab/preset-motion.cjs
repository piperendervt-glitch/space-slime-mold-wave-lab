// Replay the saved winning structures without retraining under an altered constraint.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const B=require('./bench-motion.js'),P=require('./bench-presets.js');
const rows=['id,nn_layers,angle_A_deg,angle_B_deg,rotate_X,angular_grid_deg,dt_s,final_theta_deg,final_error_deg,final_along_mm,grade'];
for(const t of P.list){
 const {model,cfg}=P.load(t.id);
 let normal;
 for(const [rotate,angularStep,substeps] of [[false,1,10],[true,1,10],[true,.5,20]]){
  const r=B.run(model,cfg,{move:true,rotate,angularStep,substeps}),g=r.grade;
  if(!rotate){assert.ok(g.ok);assert.ok(Math.abs(g.errorB-t.grade.errorB)<1e-6)}
  else if(angularStep===1)normal=g;
  else assert.equal(g.ok,normal.ok);
  rows.push([t.id,t.layers,cfg.angleA,cfg.switched?cfg.angleB:'',+rotate,angularStep,2.5/substeps,
    r.path.at(-1).theta.toFixed(6),g.errorB.toFixed(6),g.alongB.toFixed(6),g.ok?'PASS':'FAIL'].join(','))
 }
}
const csv=rows.join('\n')+'\n',file=path.join(__dirname,'preset-motion.csv');
if(process.argv.includes('--check')){
 assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),csv);
 console.log('PASS all 9 preset motion pairs and refined runs')
}else if(process.argv.includes('--save'))fs.writeFileSync(file,csv,'utf8');
else process.stdout.write(csv);
