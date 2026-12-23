'use strict';
const fs=require('node:fs'),path=require('node:path');
const {trial}=require('./closed.cjs'),{I}=require('./rigid.cjs'),B=require('../../scales097/model.js');
const side=Math.sqrt(B.area),distance=side/Math.sqrt(12),J=B.mass*side*side/12;
// Equal opposite point masses of M/4 at X=±d, a central uniform plate of mass M/2.
// Ix=J, Iy=Iz=J/2+M*d*d/2. Equal axes at d=L/sqrt(12).
function inertia(deltaUm=0){
  const d=distance+deltaUm*1e-6;
  if(!(d>0&&Number.isFinite(d)))throw Error('axial distance');
  const Jy=deltaUm===0?J:J/2+B.mass*d*d/2;
  return [J,Jy,Jy];
}
const specs={
  original:{flat:true,split:true},
  inertiaOnly:{split:true},
  centreOnly:{flat:true},
  both:{},
  axialPlus10um:{deltaUm:10},axialMinus10um:{deltaUm:-10},
  axialPlus1um:{deltaUm:1},axialMinus1um:{deltaUm:-1},
  armPlus10um:{armUm:10},armMinus10um:{armUm:-10},
  armPlus1um:{armUm:1},armMinus1um:{armUm:-1},
  tilt01deg:{tiltDeg:[0,0,.1]},roll01deg:{tiltDeg:[.1,0,0]},
  rateTiny:{spinDegS:[0,0,1e-6]},rateSmall:{spinDegS:[0,0,1e-5]},
  combined:{armUm:1,deltaUm:1,tiltDeg:[0,0,.1],spinDegS:[0,0,1e-6]}
};
function build({flat=false,split=false,deltaUm=0,armUm=0,tiltDeg,spinDegS}){
  return {inertia:flat?I:inertia(deltaUm),armFraction:split?1:armUm*1e-6/(side/4),tiltDeg,spinDegS};
}
function solve({id,offset,step}){
  const result=trial({mode:'free',offset,dv:1,hardware:build(specs[id]),step});
  return {id,...result};
}
function jobs(){
  const tasks=[];
  for(const id of Object.keys(specs))for(const offset of [2000,-2000]){
    tasks.push({id,offset,step:2});
    if(['both','combined','rateTiny','axialPlus1um','armPlus1um'].includes(id))tasks.push({id,offset,step:1});
  }
  return tasks;
}
function report(results){
  const rows=results.filter(x=>x.dt>1),fine=results.filter(x=>x.dt<=1);
  const checks=fine.map(q=>{
    const r=rows.find(a=>q.id===a.id&&q.offset===a.offset);
    return {id:q.id,offset:q.offset,passMatch:r.pass===q.pass,dPeakM:Math.abs(r.peak-q.peak),
      dSpeedMMs:Math.abs(r.speed-q.speed),dAxisDeg:Math.abs(r.peakAxisDeg-q.peakAxisDeg)};
  });
  const data={phase:'101-balance',sideM:side,plateMassKg:B.mass/2,eachMassKg:B.mass/4,
    axialDistanceM:distance,specs,rows,fine,checks};
  fs.writeFileSync(path.join(__dirname,'balance.json'),JSON.stringify(data,null,2)+'\n');
  fs.writeFileSync(path.join(__dirname,'balance.csv'),[Object.keys(results[0]).join(','),
    ...results.map(r=>Object.values(r).join(',')),''].join('\r\n'));
  console.table(Object.keys(specs).map(id=>{
    const a=rows.filter(r=>r.id===id),worst=k=>Math.max(...a.map(x=>x[k])).toFixed(3);
    return {id,passing:a.filter(x=>x.pass).length,gapM:worst('peak'),speedMMs:worst('speed'),axisDeg:worst('peakAxisDeg')};
  }));
  console.log('Refinements',checks.length,'verdict changes',checks.filter(c=>!c.passMatch).length);
}
if(require.main===module){
  const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
  if(!isMainThread)parentPort.postMessage(workerData.map(solve));
  else{
    const all=jobs(),n=3;
    Promise.all(Array.from({length:n},(_,i)=>new Promise((resolve,reject)=>{
      const worker=new Worker(__filename,{workerData:all.filter((_,j)=>j%n===i)});
      worker.once('message',resolve);worker.once('error',reject);
      worker.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code))});
    }))).then(results=>report(results.flat().sort((a,b)=>Object.keys(specs).indexOf(a.id)-Object.keys(specs).indexOf(b.id)
      ||b.offset-a.offset||b.dt-a.dt)));
  }
}
module.exports={distance,inertia,build,specs,jobs,solve};
