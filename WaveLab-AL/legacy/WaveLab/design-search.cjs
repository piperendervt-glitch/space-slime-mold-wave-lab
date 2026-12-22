// node design-search.cjs > design-search-results.csv         Full deterministic sweep.
// node design-search.cjs --check                            Re-evaluate selected cases.
// node design-search.cjs --check --full                     Re-evaluate the full grid.
// node design-search.cjs --summary                          Print preset grade data.
// No search runs in the browser. Only a selected example is reconstructed there.
// Each pair is the SAME aperture and same initial phase seed. Training optimizes
// phase only, then the reference test evaluates that one structure in A and B.
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const E=require('./external.js'),P=require('./bench-presets.js');
const file=path.join(__dirname,'design-search-results.csv');
const header=[
 'design','layers','trial','preset','stage','requested_steps','accepted_steps',
 'seed','freq_GHz','gap_mm','mass_g','duration_s','switched','switch_s',
 'angle_A_deg','power_A_W','target_A_deg','angle_B_deg','power_B_W','target_B_deg',
 'frac_A','frac_B','force_x_A_nN','force_y_A_nN','force_z_A_nN','force_x_B_nN','force_y_B_nN','force_z_B_nN',
 'error_A_deg','error_B_deg','heading_A_deg','heading_B_deg','turn_deg','along_A_mm','along_B_mm',
 'end_x_mm','end_y_mm','end_z_mm','end_vx_mm_s','end_vy_mm_s','end_vz_mm_s','result'
].join(',');
const trials=[
 ['normal',P.straight(0)],
 ...[8,-12,16,23].map(a=>['straight_'+a,P.straight(a)]),
 ['positive_turn',P.turn(1)],['negative_turn',P.turn(-1)]
];
const numeric=x=>typeof x==='number'?Number(x.toFixed(8)):x??'NA';
const rounded=g=>Object.fromEntries(Object.entries(g).map(([k,x])=>[k,numeric(x)]));
function simulate(item,layers,trial,cfg,selected){
 const model=P.initial(item.id,layers),initial=model.mask.slice(),rows=[];
 const {angleA,angleB,wattsA,wattsB,targetA,targetB,mass,switched:s,switchTime}=cfg;
 function record(stage,steps){
  const {a,b,path,grade:g}=E.run(model,cfg),{p,v}=path.at(-1);
  for(const [part,power] of [[a,wattsA],[b,wattsB]]){
   assert.ok(part.fraction>=0&&part.fraction<=1);
   assert.ok(Math.hypot(...part.force)*power<=(1+part.fraction)*power*1e9/299792458+1e-10)
  }
  assert.deepEqual(model.mask,initial);
  if(!s)assert.ok(g.turn===null||g.turn<1e-7);
  const row=[item.id,layers,trial,+selected,stage,steps,model.iteration,
    model.config.seed,model.config.freq,model.gap,mass,600,+s,s?switchTime:null,
    angleA,wattsA,targetA,s?angleB:null,s?wattsB:null,s?targetB:null,
    a.fraction,s?b.fraction:null,...path[0].f,...(s?path.at(-1).f:[null,null,null]),
    g.errorA,g.errorB,g.angleA,g.angleB,g.turn,g.alongA,g.alongB,...p,...v,g.ok?'PASS':'FAIL'];
  assert.equal(row.length,header.split(',').length);
  assert.ok(row.every(x=>typeof x!=='number'||Number.isFinite(x)));
  rows.push(row.map(numeric).join(','));
  return rounded(g)
 }
 const before=record(item.steps?'before':'control',0);
 let grade=before;
 if(item.steps){
  E.train(model,cfg,item.steps);
  grade=record('after',item.steps)
 }
 return {before,grade,rows}
}
function main(args){
 const checking=args.includes('--check'),summaryOnly=args.includes('--summary');
 const full=(!checking&&!summaryOnly)||args.includes('--full');
 const lines=[header],summary={};
 for(const item of P.list){
  for(const layers of item.steps?[1,2,3]:[1]){
   for(const [trial,cfg] of item.steps?trials:trials.slice(0,1)){
    const selected=layers===item.layers&&Object.keys(cfg).every(k=>item.cfg[k]===cfg[k]);
    if(!selected&&!full)continue;
    const {before,grade,rows}=simulate(item,layers,trial,cfg,selected);
    lines.push(...rows);
    if(selected){
     assert.ok(grade.ok,item.id+' no longer passes the fixed-attitude test');
     summary[item.id]={before,grade};
     if(checking){
      assert.deepEqual(before,item.before);
      assert.deepEqual(grade,item.grade)
     }
    }
   }
  }
 }
 assert.equal(Object.keys(summary).length,P.list.length);
 if(summaryOnly){console.log(JSON.stringify(summary));return}
 const csv=lines.join('\n')+'\n';
 if(!checking){process.stdout.write(csv);return}
 const expected=fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n').trimEnd().split('\n');
 assert.equal(expected.length,2+2*(P.list.length-1)*3*trials.length);
 const selected=expected.filter((v,i)=>i===0||full||v.split(',')[3]==='1');
 assert.deepEqual(lines,selected);
 console.log('PASS',lines.length-1,'simulation rows,',P.list.length,'presets')
}
main(process.argv.slice(2));
