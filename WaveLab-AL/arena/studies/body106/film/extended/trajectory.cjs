'use strict';
// Playback sampler. The dynamics and observation events are the same as in trial.cjs.
// Retain signed Y and Z offsets, attitude, and pressure center at a finer cadence for the film.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const home=path.resolve(__dirname,'../..'),scratch=path.resolve(__dirname,'../../../../../../verify-sun097/body106-extended');
const {T,R,V,D,make,rk4,initial}=require('../../plant.cjs');
const {cases}=require('../../study.cjs');
const {trial}=require('../../trial.cjs');
const {replayFor}=require('../../contrast.cjs');
const {zeroTime}=require('../../../research098/rigid101/closed.cjs');
const csv=fs.readFileSync(path.join(home,'viewer.csv'),'utf8').trim().split(/\r?\n/).map(x=>x.split(','));
const idx=Object.fromEntries(csv.slice(1).map(r=>[r[0],Object.fromEntries(csv[0].map((k,i)=>[k,r[i]]))]));
const rows={};
function generate(name,mode){
 const label=name+'_24_2000_'+mode,ref=idx[label];
 const base=cases().find(o=>o.caseId===name+'_24_2000');
 const task={...base,centerLock:mode==='locked',...(mode==='replay'?{replay:replayFor(base)}:{})};
 const {q,profile,events}=trial({...task,trace:true});
 for(const k of ['peakM','peakV','tailAxis','tailRate','tailRoll','lastBad','shiftMax','shiftAfter'])assert.ok(Math.abs(q[k]-Number(ref[k]))<1e-8,label+k);
 const frames=[];
 if(name==='spinKick'){
  const m=make(task),{p,ctrl}=m,s=initial(m),step=rk4(m);
  const N=Math.ceil(T/p.step),dt=T/N,total=N*p.laps,omega=2*Math.PI/T;
  let peak=0,maxShift=0,peakV=0,lastBad=0,targetY=0,tshift=0;
  for(let j=0;j<=total;j++){
   const t=j*dt;
   if(j===p.at*N){
     for(let k=0;k<3;k++)s[10+k]+=p.kickSpin[k]*D;
     const scale=p.dv*.001/Math.hypot(s[0],s[1]);s[3]-=scale*s[1];s[4]+=scale*s[0];
   }
   const a=omega*((j%N)*dt),c=Math.cos(a),b=Math.sin(a);
   const dx=s[0]+R*c,dy=s[1]+R*b;
   const err=Math.hypot(dx,dy,s[2]),v=Math.hypot(s[3]-V*b,s[4]+V*c,s[5])*1000;
   assert.ok(Math.abs(s[7])+Math.abs(s[8])<1e-9);
   const tilt=2*Math.atan2(s[9],s[6])/D;
   const lit=+(s[0]<=0||s[1]**2+s[2]**2>=1737400**2);
   const yy=lit&&!p.centerLock?25.6*m.rail*Math.tanh((s[29]-s[30])/m.readJ):0;
   if(j>=70*N){peak=Math.max(peak,err);peakV=Math.max(peakV,v)}
   if(Math.abs(tilt)>.1||Math.abs(s[12]/D)>.0001)lastBad=j/N;
   if(Math.abs(yy)>maxShift){maxShift=Math.abs(yy);targetY=yy;tshift=j/N}
   const stride=(j<=6*N||j>=39*N&&j<=43*N)?4:40;
   if(j%stride===0||j%N===0||j===p.at*N-1){
    frames.push([j/N,tilt,s[12]/D,yy,s[16]/D,s[17]/D,s[13],s[14],lit,ctrl.route,err,v,dx*b-dy*c,(s[18]-s[19])/ctrl.capacity].map(x=>+x.toFixed(9)));
   }
   if(j===total)break;
   const y0=s[1],v0=s[4];step(s,t,dt);
   if(s[0]<0&&y0>0&&s[1]<=0)ctrl.alignment(t+zeroTime(y0,s[1],v0,s[4],dt));
  }
  for(const [x,y] of [[peak,q.peakM],[peakV,q.peakV],[maxShift,q.shiftMax],[lastBad,q.lastBad]])assert.ok(Math.abs(x-y)<1e-8,label+' playback mismatch '+x+' '+y);
  console.log(mode,'max shift, lap',targetY,tshift,'recovery',q.lastBad,'m',q.peakM,'v',q.peakV);
 }
 return {q,profile,frames,events:events.map(e=>[e.tin/T,e.tout/T,e.route,e.deltaK])};
}
for(const mode of ['live','locked','replay'])rows[mode]=generate('spinKick',mode);
for(const scene of ['long','roll'])rows[scene]=generate(scene,'live');
fs.mkdirSync(scratch,{recursive:true});
fs.writeFileSync(path.join(scratch,'telemetry.json'),JSON.stringify({T,rows}));
