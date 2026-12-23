'use strict';
// Use only timestamps for the command; truth and target never enter makeSensor().
// Sun fixed at -X. At x<0, measure the crossing of the plane Y=0 even when Z differs.
const fs=require('node:fs'),path=require('node:path');
const B=require('../../scales097/model.js'),P=require('../../scales097/phase097.cjs');
const M=require('./rigid.cjs'),G=require('../genes100.json');
const {T,R,V}=M;
const modes={lock:{locked:true},free:{},spin:{spinDegS:[1,0,0]}};
function makeSensor(k,g=G){
  const estimate=P.estimator({...P.nominal,...g}),p=g.physical;
  const power=k.webP*k.p.efficiency*.01;
  let memory=0,tin=null,noon=null;
  const events=[];
  // Apply the same insertion loss at launch and on every later update.
  k.heatA*=1-p.loss;k.heatB*=1-p.loss;
  function edge(tout,light){
    if(!light){tin=tout;return}
    if(tin===null)throw Error('missing shadow entry');
    const {e,delta}=estimate(tin,tout,noon);
    const x=p.mix*Math.tanh(e/p.width)+(1-p.mix)*Math.tanh(delta/p.slope);
    memory=p.keep*memory+(1-p.keep)*x;
    const route=Math.min(100,Math.max(0,g.bias-g.span*Math.tanh(p.nonlinear*memory)));
    const a=power*route*.01;
    k.heatA=a*(1-p.loss);k.heatB=(power-a)*(1-p.loss);
    events.push({turn:events.length+1,tin,tout,noon,route,e,delta});
    tin=null;noon=null;
  }
  return {edge,alignment:t=>{noon=t},events};
}
// Cubic Hermite root of the transverse position at a descending crossing.
function zeroTime(y0,y1,v0,v1,dt){
  const a=2*(y0-y1)+dt*(v0+v1),b=3*(y1-y0)-dt*(2*v0+v1),c=dt*v0;
  let u=y0/(y0-y1);
  for(let i=0;i<3;i++)u-=(y0+u*(c+u*(b+u*a)))/(c+u*(2*b+3*a*u));
  return dt*Math.min(1,Math.max(0,u));
}
function trial({mode='lock',offset=2000,dv=0,laps=80,step=2,capture=false,hardware=null,pulse=null}={}){
  if(!Object.hasOwn(modes,mode)||![2000,-2000].includes(offset)||![0,1].includes(dv)
      ||!Number.isInteger(laps)||laps<10||laps>80||dv&&laps<=40||!(step>=.25&&step<=2))throw RangeError('scenario');
  const p={...M.defaults,...modes[mode]},k=B.prepare({web:G.web,route:G.bias});
  if(hardware){
    if(mode!=='free'||!Array.isArray(hardware.inertia)||hardware.inertia.length!==3||
      hardware.inertia.some(x=>!Number.isFinite(x)||x<=0)||!(Math.abs(hardware.armFraction)<=1))throw RangeError('hardware');
    p.inertia=hardware.inertia;p.armFraction=hardware.armFraction;
    p.webOffsetM=hardware.webOffsetM??0;
    if(!(Math.abs(p.webOffsetM)<=.03))throw RangeError('web offset');
    for(const name of ['tiltDeg','spinDegS']){
      const v=hardware[name]??[0,0,0];
      if(!Array.isArray(v)||v.length!==3||!v.every(Number.isFinite))throw RangeError(name);
      p[name]=v;
    }
  }
  const s=M.init(k,p),phase=offset/R;
  s[0]=-R*Math.cos(phase);s[1]=-R*Math.sin(phase);s[3]=V*Math.sin(phase);s[4]=-V*Math.cos(phase);
  const sensor=makeSensor(k),advance=M.integrator(p,k,sensor.edge);
  const N=Math.ceil(T/step),dt=T/N;
  if(pulse&&(dv!==0||!Number.isFinite(pulse.at+pulse.along+pulse.radial+pulse.normal)||!(pulse.at>0&&pulse.at<laps)))
    throw Error('one finite, timed pulse required');
  const pulseIndex=pulse?Math.round(pulse.at*N):-1;
  let peak=0,speed=0,peakAxisDeg=0,peakNormalM=0,refErrorM=0,refSpeedMMs=0,peakAt=0,speedAt=0;
  const shots=[];
  for(let j=0;j<=N*laps;j++){
    const t=j*dt;
    if(j===pulseIndex){
      const r=Math.hypot(s[0],s[1]);
      s[3]+=.001*(s[0]*pulse.radial-s[1]*pulse.along)/r;
      s[4]+=.001*(s[1]*pulse.radial+s[0]*pulse.along)/r;
      s[5]+=.001*pulse.normal;
    }
    if(dv&&j===40*N){
      const r=Math.hypot(s[0],s[1]); // local prograde tangent in the original XY plane
      s[3]-=.001*dv*s[1]/r;s[4]+=.001*dv*s[0]/r;
    }
    const axisDeg=Math.acos(Math.min(1,Math.max(-1,M.attitude(s)[0][0])))/B.rad;
    const gap=Math.hypot(s[0]-s[18],s[1]-s[19],s[2]-s[20]);
    const v=Math.hypot(s[3]-s[21],s[4]-s[22],s[5]-s[23])*1000;
    peakAxisDeg=Math.max(peakAxisDeg,axisDeg);
    peakNormalM=Math.max(peakNormalM,Math.abs(s[2]-s[20]));
    if(!Number.isFinite(gap+v+axisDeg))throw Error('non-finite state');
    if(j>=(laps-10)*N){
      if(gap>peak){peak=gap;peakAt=j/N}
      if(v>speed){speed=v;speedAt=j/N}
    }
    // Cross-check all grid samples against an analytic circular reference.
    const ph=2*Math.PI*(j%N)/N,c=Math.cos(ph),u=Math.sin(ph);
    refErrorM=Math.max(refErrorM,Math.hypot(s[18]+R*c,s[19]+R*u,s[20]));
    refSpeedMMs=Math.max(refSpeedMMs,1000*Math.hypot(s[21]-V*u,s[22]+V*c,s[23]));
    if(capture&&(j%N===0||capture==='attitude'&&j%Math.ceil(N/12)===0))shots.push({lap:j/N,gap,v,axisDeg,z:s[2],route:sensor.events.at(-1)?.route??G.bias});
    if(j===N*laps)break;
    const y0=s[1],v0=s[4];
    advance(s,t,dt);
    if(s[0]<0&&y0>0&&s[1]<=0)sensor.alignment(t+zeroTime(y0,s[1],v0,s[4],dt));
  }
  if(sensor.events.length!==laps)throw Error('missed update');
  return {mode,offset,dv,laps,dt,peak,speed,peakAt,speedAt,pass:peak<=1000&&speed<=50,peakAxisDeg,peakNormalM,
    refErrorM,refSpeedMMs,updates:sensor.events.length,...(capture?{events:sensor.events,shots}:{})};
}
function jobs(){
  const tasks=[];
  for(const mode of Object.keys(modes))for(const offset of [2000,-2000])for(const dv of [0,1]){
    tasks.push({mode,offset,dv,step:2});
    if(dv===1)tasks.push({mode,offset,dv,step:1});
  }
  return tasks;
}
function report(metrics){
  const rows=metrics.filter(r=>r.dt>1),fine=metrics.filter(r=>r.dt<=1);
  const checks=fine.map(q=>{
    const r=rows.find(a=>q.mode===a.mode&&q.offset===a.offset&&q.dv===a.dv);
    return {mode:q.mode,offset:q.offset,dv:q.dv,passMatch:r.pass===q.pass,
      dPeakM:Math.abs(r.peak-q.peak),dSpeedMMs:Math.abs(r.speed-q.speed),dAxisDeg:Math.abs(r.peakAxisDeg-q.peakAxisDeg)};
  });
  const csv=[Object.keys(metrics[0]).join(','),...metrics.map(r=>Object.values(r).join(',')),''].join('\r\n');
  const summary={phase:'101-closed',genes:G,kickAfterOrbits:40,rows,fine,checks};
  fs.writeFileSync(path.join(__dirname,'closed.json'),JSON.stringify(summary,null,2)+'\n');
  fs.writeFileSync(path.join(__dirname,'closed.csv'),csv);
  console.table(rows.map(({mode,offset,dv,peak,speed,peakAxisDeg,pass})=>({mode,offset,dv,peak,speed,peakAxisDeg,pass})));
  console.table(checks);
}
if(require.main===module){
  const {Worker,isMainThread,parentPort,workerData}=require('node:worker_threads');
  if(!isMainThread)parentPort.postMessage(workerData.map(trial));
  else{
    const all=jobs(),n=3;
    Promise.all(Array.from({length:n},(_,i)=>new Promise((resolve,reject)=>{
      const worker=new Worker(__filename,{workerData:all.filter((_,j)=>j%n===i)});
      worker.once('message',resolve);worker.once('error',reject);
      worker.once('exit',code=>{if(code!==0)reject(Error('worker exit '+code))});
    }))).then(results=>report(results.flat().sort((a,b)=>a.mode.localeCompare(b.mode)||b.offset-a.offset||a.dv-b.dv||b.dt-a.dt)));
  }
}
module.exports={trial,makeSensor,zeroTime,jobs};
