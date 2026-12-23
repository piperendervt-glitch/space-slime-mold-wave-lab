'use strict';
// Stand-alone ambient observations. No comparison to a vacuum model.
const fs=require('node:fs'),path=require('node:path');
function diagnose(csv){
  const head=fs.readFileSync(path.join(__dirname,'hinge-template.csv'),'utf8').trim();
  const [h,...lines]=csv.replace(/^\uFEFF/,'').trim().split(/\r?\n/);
  if(h!==head||!lines.length)throw Error('Use hinge-template.csv with actual samples');
  const groups=new Map();
  let last=0;
  for(const source of lines){
    const fields=source.split(',').map(s=>s.trim());
    if(fields.length!==5||fields.some(s=>!s||!Number.isFinite(Number(s))))throw Error('Invalid reading');
    const [cycle,t,on,angle,temp]=fields.map(Number);
    if(!(Number.isInteger(cycle)&&cycle>=1&&cycle>=last&&t>=0&&(on===0||on===1)))throw Error('Invalid phase');
    if(cycle!==last)groups.set(cycle,[]);
    last=cycle;
    const g=groups.get(cycle);
    if(g.length&&g.at(-1).t>=t)throw Error('Time must increase within each cycle');
    g.push({t,on,angle,temp});
  }
  const rows=[];
  for(const [cycle,g] of groups){
    const begin=g.findIndex(r=>r.on),end=g.findIndex((r,i)=>i>begin&&!r.on);
    if(!(begin>0&&end>begin+1&&end<g.length-1)||g.slice(end).some(r=>r.on))throw Error('Each cycle needs baseline, lit, cooling');
    const baseline=g[begin-1],lit=g.slice(begin,end),hot=lit.reduce((a,b)=>Math.abs(a.angle-baseline.angle)>=Math.abs(b.angle-baseline.angle)?a:b);
    const delta=hot.angle-baseline.angle;
    const crossed=delta===0?null:lit.find(r=>(r.angle-baseline.angle)/delta>=.9);
    rows.push({cycle,delta_deg:delta,atPeakTime_s:hot.t,firstSample90_s:crossed?crossed.t-g[begin].t:null,
      riseAtPeak_C:hot.temp-baseline.temp,endMinusStart_deg:g.at(-1).angle-baseline.angle,
      lightDuration_s:g[end].t-g[begin].t,coolingDuration_s:g.at(-1).t-g[end].t});
  }
  return {rows,changeInStroke_deg:rows.length>1?rows.at(-1).delta_deg-rows[0].delta_deg:null};
}
if(require.main===module)console.log(JSON.stringify(diagnose(fs.readFileSync(process.argv[2],'utf8')),null,2));
module.exports={diagnose};
