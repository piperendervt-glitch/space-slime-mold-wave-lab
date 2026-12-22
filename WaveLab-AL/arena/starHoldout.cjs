/* Independent, paired attitude errors. Frozen designs only, no reselection. */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const M=require('./loomModel.js'),S=require('./loomSearch.js');
function read(key){
 const d=JSON.parse(fs.readFileSync(path.join(__dirname,'Tether-Star7-'+key+'.json'),'utf8'));
 M.validate(d);
 return d;
}
const designs={front:read('Front'),upright:read('Upright'),trained:read('Trained')};
const seed=20261222,n=2048;
const lines=['design,seed,max_angle_deg,samples,passed,peak_m,p95_m,worst_strain,nominal_m'];
const nominal={axis:[1,0,0],angle:0};
for(const angle of [2,4]){
 for(const [key,d] of Object.entries(designs)){
  const rng=S.random(seed);
  const run=input=>S.trial(d,'earth',input,4000);
  const clean=run(nominal);
  assert.equal(clean.passed,key!=='front');
  const cases=Array.from({length:n},()=>run(S.launch(rng,angle)));
  const a=S.aggregate(cases);
  const errors=cases.map(c=>c.maxError).sort((x,y)=>x-y);
  const row=[key,seed,angle,n,a.passed,a.maxError.toFixed(4),errors[Math.ceil(n*.95)-1].toFixed(4),
   a.maxStrain.toFixed(9),clean.maxError.toFixed(4)].join(',');
  console.log(row);lines.push(row);
 }
}
const file=path.join(__dirname,'Tether-Star7-Holdout.csv'),csv=lines.join('\n')+'\n';
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'),csv);
else fs.writeFileSync(file,csv);
