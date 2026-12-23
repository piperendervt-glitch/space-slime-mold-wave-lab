'use strict';
const fs=require('node:fs'),path=require('node:path');
const {pool,csv}=require('./pool.cjs');
const {cases}=require('./study.cjs');
const {replayFor}=require('./contrast.cjs');
const {T}=require('./plant.cjs');
const read=x=>fs.readFileSync(path.join(__dirname,x),'utf8');
const key=o=>[o.name,o.L_mm,o.offset,o.control].join('_');
async function main(){
 const scenes=['spinKick','design','lateKick','long','roll'];
 const inputs=cases().filter(x=>scenes.includes(x.name));
 const tasks=inputs.flatMap(x=>['live','locked','silent','replay'].map(control=>({...x,trace:true,control,
    ...(control==='locked'?{centerLock:true}:control==='silent'?{mode:'sham'}:control==='replay'?{replay:replayFor(x)}:{})})));
 const flights=await pool(tasks);
 const data={T,stress:JSON.parse(read('stress.json')),contrast:JSON.parse(read('contrast.json')),flights:{}};
 const metrics=[];
 for(const r of flights){
   const {q,geometry,trace,profile,events}=r;
   const id=key(r);
   metrics.push({id,...q});
   // Time is shared by all controls. Display samples are rounded, numerical verdicts use full integration grids.
   const full=r.control==='live';
   const compact=trace.map(a=>[a[0],+a[1].toFixed(3),+a[2].toFixed(4),a[3],a[4],+a[5].toFixed(4),+a[6].toFixed(3),
     +a[7].toFixed(2),+a[8].toFixed(2),a[9],a[10],+a[11].toFixed(5),+a[12].toFixed(2),+a[13].toFixed(2),a[14],a[19]]);
   const prof=profile.map(([i,angle,m,v])=>[i,+m.toFixed(3),+v.toFixed(4),+angle.toFixed(7)]);
   data.flights[id]={q,profile:prof,at:r.at,laps:profile.length,...(full?{geometry,frames:compact}:{}),
     events:events.map(e=>[e.turn,+e.deltaK.toFixed(6),+e.route.toFixed(4)])};
 }
 csv('viewer',metrics);
 if(process.argv.includes('--data'))fs.writeFileSync(path.join(__dirname,'viewer-data.json'),JSON.stringify(data));
 else assemble(data);
}
function assemble(data){
 const html=read('index.in.html').replace('/*BODY*/',()=>read('bodyview.js')).replace('/*FLIGHTS*/',()=>JSON.stringify(data)).replace('/*VIEW*/',()=>read('view.js'));
 fs.writeFileSync(path.join(__dirname,'LUNA60-Body106.html'),html);
 console.log('built',Object.keys(data.flights).length,Buffer.byteLength(html),'bytes');
}
if(require.main===module){
 if(process.argv.includes('--assemble'))assemble(JSON.parse(read('viewer-data.json')));
 else main().catch(e=>{console.error(e);process.exitCode=1});
}
