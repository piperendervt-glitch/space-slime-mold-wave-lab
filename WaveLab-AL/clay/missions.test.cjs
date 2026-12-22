/* Reach all seven goals by brush strokes alone. No new trajectories are read
   from disk, and no mission may change its velocities or environment. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const Clay=require('./brush.js'),Swarm=require('./swarm.js'),Plate=require('./plate.js');

// Screen offsets in m, positive to the right and up. Basis from view.js's
// orthographic camera, preserving depth in the default grab plane.
function grab(d,number,right,up,radius=5,view='iso'){
  const a=view==='iso' ? .43 : 0, b=view==='iso' ? .50 : Math.PI/2-.00001;
  const delta=[Math.cos(a)*right-Math.sin(a)*Math.sin(b)*up,
               Math.sin(a)*right+Math.cos(a)*Math.sin(b)*up,
               Math.cos(b)*up];
  const base=Clay.copy(d), i=number-1;
  Clay.stroke(d,base,{tool:'drag',radius,strength:.8},base.p[i],delta,i,1);
  return [view,'#'+number,'R'+right,'U'+up,'r'+radius].join(' ');
}

// One top-view vertical stroke from -2 to +2 cell widths. X is relative to
// the plate centre. Each cell spans 1.25 view units in the plate renderer.
function raise(d,x,segments,layer=1){
  const options={tool:'raise',layer,radius:1,strength:.7,repeat:true,mirror:false};
  let previous=null;
  for(let i=0;i<=segments;i++){
    const point={x:1.25*x,y:1.25*(-2+4*i/segments)};
    Plate.brush(d,options,point,previous);
    previous=point;
  }
  if(layer===1)assert.ok(d.h.slice(0,256).every(x=>x===0));
  return 'top raise repeated X='+x+' cells Y=-2..2';
}

function solution(id,d,segments){
  switch(id){
    case 0:return grab(d,8,-14,0);
    case 1:return grab(d,8,0,4,1);
    case 2:return raise(d,.75,segments);
    case 3:return grab(d,2,3,0,14,'top')+' then '+grab(d,3,-3,0,14,'top');
    case 4:return raise(d,-.75,segments);
    case 5:return grab(d,27,-14,-4);
    case 6:raise(d,.75,segments);return 'both layers '+raise(d,.75,segments,0);
    default:throw new Error('Unknown mission');
  }
}

const output=[];
const headers=['mission','name','state','step_s','stroke_segments','gesture','passed','reason',
 'gap_m','tail_error_m','tail_rms_um_s','min_tail_largest_group','fx_nN_minus10','fx_nN_0','fx_nN_plus10'];
output.push(headers.join(','));
function record(id,d,step,segments,gesture=''){
  const meta=Clay.levels[id],swarm=meta.mode==='swarm';
  const data=Clay.valid(meta.mode,d);
  assert.ok(Clay.matches(id,data),meta.name);
  const r=swarm?Swarm.simulate({...data,h:step}):Clay.optics(data,id);
  assert.equal(r.passed,!!gesture,meta.name+' '+r.reason);
  if(swarm)assert.equal(r.frames.at(-1).t,86400);
  if(id===6)assert.equal(r.passed,r.series.every(x=>x>=.15));
  const metrics=swarm?[r.gap,r.err,r.rms,r.connected,null,null,null]:
    [null,null,null,null,...(r.series||[null,r.fx,null])];
  const row=[id+1,meta.name,gesture?'after':'before',step||'',segments||'',gesture,+r.passed,r.reason,
    ...metrics.map(x=>x===null?'':+x.toFixed(6))];
  output.push(row.map(x=>/[,"\n]/.test(x)?'"'+String(x).replaceAll('"','""')+'"':x).join(','));
}
assert.equal(Clay.levels.length,7);
Clay.levels.forEach((meta,id)=>{
  const swarm=meta.mode==='swarm';
  for(const [step,segments] of swarm?[[60,0],[30,0]]:[[0,20],[0,40]]){
    const d=Clay.initial(id);
    record(id,d,step,segments);
    const gesture=solution(id,d,segments);
    record(id,d,step,segments,gesture);
  }
  // An easier single-angle goal can be reached while the three-angle one fails.
  if(id===6){
    const edge=Clay.initial(id);
    raise(edge,.75,20);
    assert.ok(Clay.optics(edge,2).passed);
    assert.ok(!Clay.optics(edge,6).passed);
  }
});
const data=output.join('\n')+'\n',dest=path.join(__dirname,'results-missions.csv');
if(process.argv.includes('--write'))fs.writeFileSync(dest,data);
assert.equal(fs.readFileSync(dest,'utf8').replaceAll('\r\n','\n'),data,'mission reference changed');
console.log('PASS 7 missions, 14 initial failures and 14 brush-only solutions, 60/30 s or 20/40 segments.');
