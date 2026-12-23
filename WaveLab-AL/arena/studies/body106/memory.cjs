'use strict';
// Phase 106. The solver owns the two excess thermal energies, in joules.
// Read at shadow exit, then steer a finite web power budget into two cells.
const P=require('../scales097/phase097.cjs'),O=require('../scales097/orbit.js');
const G=require('../research098/genes100.json');
const clip=x=>Math.max(-1,Math.min(1,x));
const modes=['thermal','digital','off','sham','noDelta'];
function create(opt={}){
  const mode=opt.mode??'thermal',g=opt.genes??G,p=g.physical;
  const active=mode==='thermal'||mode==='sham';
  const refW=opt.referenceW??(1361*.0512**2*g.web/100);
  const split=active?(opt.split??.01):0;
  const k=p.keep, nominalTau=-O.period/Math.log(k);
  const tau=opt.tau??nominalTau, C0=.025, capacity=opt.capacity??C0;
  const biasK=opt.biasK??0;
  if(!modes.includes(mode)||!(k>0&&k<1)||!(split>=0&&split<=.02)
    ||!(refW>0&&capacity>0&&tau>0)||!Number.isFinite(refW+tau+capacity+biasK)
    ||!(p.width>0&&p.slope>0&&p.mix>=0&&p.mix<=1&&p.nonlinear>=0)
    ||!(g.bias>=0&&g.bias<=100&&g.span>=0))throw RangeError('invalid memory configuration');
  const night=O.period*Math.asin(1737400/O.radius)/Math.PI;
  const daylight=O.period-night;
  // Nominal energy contrast at egress for a permanently saturated write.
  // Deliberately fixed when actual cell properties, power or light history change.
  const scaleJ=split*refW*nominalTau*(-Math.expm1(-daylight/nominalTau))*Math.exp(-night/nominalTau)/(1-k);
  const estimate=P.estimator({...P.nominal,...g});
  let hotShare=.5,route=g.bias,readout=0,tin=null,noon=null;
  const events=[];
  function rates(E1,E2,webW){
    const power=split*webW;
    return [power*hotShare-E1/tau,power*(1-hotShare)-E2/tau];
  }
  function edge(t,litAfter,E1=0,E2=0){
    if(!Number.isFinite(t))throw RangeError('invalid time');
    if(!litAfter){tin=t;return}
    if(tin===null||t<=tin)throw Error('missing or invalid shadow entry');
    if(active&&(!Number.isFinite(E1+E2)||E1<0||E2<0))throw Error('invalid cell energy');
    const {e,delta}=estimate(tin,t,noon);
    const a=Math.tanh(e/p.width);
    const x=mode==='noDelta'?a:p.mix*a+(1-p.mix)*Math.tanh(delta/p.slope);
    const deltaK=(E1-E2)/capacity;
    const thermalPrior=scaleJ>0?clip((deltaK+biasK)*C0/scaleJ):0;
    const prior=mode==='thermal'?thermalPrior:(mode==='sham'||mode==='off'?0:readout);
    readout=mode==='off'?x:k*prior+(1-k)*x;
    route=Math.min(100,Math.max(0,g.bias-g.span*Math.tanh(p.nonlinear*readout)));
    // Experimental control: replay an unperturbed flight at matching exit numbers.
    if(opt.replay){
      route=opt.replay[events.length];
      if(!Number.isFinite(route)||route<0||route>100)throw RangeError('replay route');
    }
    hotShare=active?.5*(1+x):.5;
    events.push({turn:events.length+1,tin,tout:t,noon,route,e,delta,x,prior,readout,deltaK,E1,E2,thermalPrior,hotShare});
    tin=null;noon=null;
  }
  return {edge,rates,alignment(t){noon=t},get route(){return route},get split(){return split},
    get hotShare(){return hotShare},get events(){return events},get readout(){return readout},
    mode,capacity,tau,scaleJ,scaleK:scaleJ/C0,nominalTau,refW};
}
module.exports={create};
