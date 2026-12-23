'use strict';
// Keep a copy of the two extended traces used in the film. No changes to the study.
const {trial}=require('../trial.cjs');
const {std}=require('../study.cjs');
const fs=require('fs'),path=require('path');
const work=path.resolve(__dirname,'../../../../../verify-sun097/mesh107-film');
fs.mkdirSync(work,{recursive:true});
const mesh=require('../fit-result.json').variants.C;
const nominal=trial({...std,mesh,trace:true,laps:160});
const fixed=trial({...std,mesh:{...mesh,blocked:true},trace:true});
const {response}=require('../bench.cjs');
const cases=require('../qualified.json');
const result={};
for(const [key,run] of [['spin160',nominal],['blocked',fixed]]){
 const saved=cases.find(x=>x.name===key);
 for(const col of ['peakV','tailAxis','shiftMax','peakM'])if(Math.abs(saved[col]-run.q[col])>1e-6)throw Error(key+col);
 result[key]=run.profile;
}
result.hold=response({mesh,sequence:'hold',sample:2}).map(x=>[x.s,x.center_mm]);
fs.writeFileSync(path.join(work,'figures.json'),JSON.stringify(result));
