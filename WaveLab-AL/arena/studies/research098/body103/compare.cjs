'use strict';
// Read only. The templates deliberately contain no observations.
const fs=require('node:fs'),path=require('node:path');
const M=require('../../scales097/model.js'),{base}=require('./model.cjs');
function read(mode,csv){
  if(!['thermal','wave40'].includes(mode))throw Error('mode');
  const header=fs.readFileSync(path.join(__dirname,mode+'-template.csv'),'utf8').trim();
  const [first,...rows]=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(first!==header)throw Error('Use the supplied CSV header');
  if(!rows.length)throw Error('No measurements supplied');
  return rows.map((row,i)=>{
    const raw=row.split(',').map(v=>v.trim());
    if(raw.length!==header.split(',').length||raw.some(s=>s===''))throw Error('Invalid CSV row '+(i+2));
    const vals=raw.map((s,j)=>mode==='wave40'&&(j===0||j===4)?s:Number(s));
    if(vals.some(z=>typeof z==='number'&&!Number.isFinite(z)))throw Error('Invalid value '+(i+2));
    return vals;
  });
}
function thermal(csv){
  const inputs=read('thermal',csv);
  if(inputs.length<2||inputs[0][0]!==0)throw Error('Need time 0 and at least one later measurement');
  const body=M.initial(M.prepare(base)),mae=[0,0,0,0];
  let k,last;
  for(const [time,irr,route,a,b,ta,tb] of inputs){
    if(time>604800||[a,b].some(z=>z<0||z>90)||[ta,tb].some(z=>z<=0))throw Error('Unsupported values');
    if(last!==undefined){
      if(time<=last)throw Error('Samples must be in increasing time order');
      const span=time-last,steps=Math.ceil(span/2);
      for(let j=0;j<steps;j++)M.advance(k,body,1,span/steps);
      const y=[body.a/M.rad,body.b/M.rad,body.ta,body.tb];
      [a,b,ta,tb].forEach((v,i)=>mae[i]+=Math.abs(y[i]-v)/(inputs.length-1));
    }else if([a,b,ta-190,tb-190].some(z=>Math.abs(z)>1e-6))throw Error('Requires Phase097 initial state at 190 K and zero tilt');
    last=time;
    k=M.prepare({...base,sun:irr,route});
  }
  return {compared:inputs.length-1,maeAngleA_deg:mae[0],maeAngleB_deg:mae[1],
    maeTempA_K:mae[2],maeTempB_K:mae[3]};
}
function wave40(csv){
  const rows=read('wave40',csv),seen=new Set();
  let hits=0,ties=0;
  for(const [id,hz,a,b,port] of rows){
    if(seen.has(id)||hz!==40000||a<0||b<0||!['A','B'].includes(port))throw Error('Invalid 40 kHz sample');
    seen.add(id);
    if(a===b)ties++;
    else if(port===(a>b?'A':'B'))hits++;
  }
  return {count:rows.length,hits,ties,misses:rows.length-hits-ties};
}
if(require.main===module) {
  const [mode,name]=process.argv.slice(2);
  if(!['thermal','wave40'].includes(mode)||!name)throw Error('node compare.cjs thermal|wave40 measurements.csv');
  console.log(JSON.stringify(({thermal,wave40})[mode](fs.readFileSync(name,'utf8')),null,2));
}
module.exports={thermal,wave40};
