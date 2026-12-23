'use strict';
const {run,T,I}=require('./rigid.cjs'),fs=require('node:fs'),path=require('node:path');
const spin=[1,0,0],tilt=[.1,.1,.1],drift=[.001,-.001,.001];
const scenarios={
  lock:{locked:true},pureDrift:{pressureTorque:false,gravityGradient:false},
  lightOnly:{gravityGradient:false},gradientOnly:{pressureTorque:false},free:{},
  tilt:{tiltDeg:tilt},tumble:{spinDegS:drift},normal:{normalKickMMs:10},normalMinus:{normalKickMMs:-10},
  earth:{earth:true},movingSun:{moving:true},combined:{moving:true,earth:true,normalKickMMs:10,tiltDeg:tilt,spinDegS:drift},
  spinSlow:{spinDegS:[.1,0,0]},spinMid:{spinDegS:[.5,0,0]},spinFast:{spinDegS:spin},
  reverse:{spinDegS:[-1,0,0]},spinCombined:{moving:true,earth:true,normalKickMMs:10,tiltDeg:tilt,spinDegS:spin}
};
function solve(){
  const rows=[],samples=[];
  for(const [id,p] of Object.entries(scenarios)){
    const {state,trace,...data}=run(p);
    const fine=run({...p,step:1});
    const firstDelta=data.firstOver10s===null||fine.firstOver10s===null?null:Math.abs(data.firstOver10s-fine.firstOver10s);
    const check={step:fine.dt,thresholdAgreement:(data.firstOver10s===null)===(fine.firstOver10s===null),
      firstOver10DeltaS:firstDelta,peakAxisDeltaDeg:Math.abs(data.peakAxisDeg-fine.peakAxisDeg),
      endAxisDeltaDeg:Math.abs(data.end.axisDeg-fine.end.axisDeg),
      peakGapDeltaM:Math.abs(data.peakGapM-fine.peakGapM),peakSpeedDeltaMMs:Math.abs(data.peakSpeedMMs-fine.peakSpeedMMs)};
    rows.push({id,...data,check});
    samples.push(...trace.map(r=>({id,...r})));
  }
  const summary={phase:101,periodS:T,inertiaKgM2:I,axisThresholdDeg:10,rows};
  const flat=rows.map(r=>({id:r.id,peakAxisDeg:r.peakAxisDeg,firstOver10s:r.firstOver10s,firstBacks:r.firstBacks,
    secondsOver10:r.secondsOver10,peakGapM:r.peakGapM,peakNormalM:r.peakNormalM,peakSpeedMMs:r.peakSpeedMMs,
    endGapM:r.end.gapM,endSpeedMMs:r.end.speedMMs,edges:r.edges,...r.check}));
  const csv=a=>[Object.keys(a[0]).join(','),...a.map(r=>Object.values(r).join(',')),''].join('\r\n');
  for(const [file,text] of [['summary.json',JSON.stringify(summary,null,2)+'\n'],['summary.csv',csv(flat)],['trace.csv',csv(samples)]])
    fs.writeFileSync(path.join(__dirname,file),text);
  console.table(flat.map(r=>({id:r.id,first10min:r.firstOver10s===null?'—':(r.firstOver10s/60).toFixed(2),
    axisDeg:r.peakAxisDeg.toFixed(2),gapM:r.peakGapM.toFixed(3),vMMs:r.peakSpeedMMs.toFixed(3),zM:r.peakNormalM.toFixed(3),
    halved:r.thresholdAgreement,endDiffDeg:r.endAxisDeltaDeg.toFixed(4)})));
  return summary;
}
if(require.main===module)solve();
module.exports={solve,scenarios};
