'use strict';
const assert=require('node:assert/strict');
const {cfg,speed,omega,criticalDeg,period,local,geometry,inShadow,predicted,times,
  estimate,relay,consensus,simulate}=require('./shadow.cjs');
const close=(x,y,eps=1e-6)=>assert(Math.abs(x-y)<eps,x+' vs '+y);
const n=cfg.count,tau=2*Math.PI;
close(local.reduce((a,b)=>a+b,0),0);
close(omega*period,tau);
assert(criticalDeg>71&&criticalDeg<72);
assert.equal(geometry(criticalDeg).eclipse,false);
assert.equal(geometry(80).durationS,0);
assert.equal(times(geometry(80),1,2000),null);
assert.equal(estimate(1,null),null);
assert.equal(simulate(80,2000,1,1).rmseM,null);
assert.throws(()=>geometry(120));
const origin=relay(n,n/2),early=relay(n,n/2-1);
for(const ids of origin)assert.deepEqual(ids,Array.from({length:n},(_,i)=>i));
assert.equal(consensus(local,early[0]),null);
for(const beta of [0,60,-60])for(const common of [-2000,2000]){
  const g=geometry(beta),values=[];
  assert(inShadow(beta,0));assert(!inShadow(beta,Math.PI));
  assert(inShadow(beta,g.halfRad-1e-6));assert(!inShadow(beta,g.halfRad+1e-6));
  for(let i=0;i<n;i++){
    const trueM=common+local[i],pair=times(g,i,trueM);
    const theta=t=>tau*i/n+trueM*omega/speed+omega*t;
    assert(!inShadow(beta,theta(pair.entry-.001)));
    assert(inShadow(beta,theta(pair.entry+.001)));
    assert(inShadow(beta,theta(pair.exit-.001)));
    assert(!inShadow(beta,theta(pair.exit+.001)));
    close(pair.exit-pair.entry,g.durationS);
    close(predicted(i)-(pair.entry+pair.exit)/2,trueM/speed);
    values.push(estimate(i,pair));
    close(values[i],trueM);
    const biased={entry:pair.entry+1,exit:pair.exit+1};
    close(estimate(i,biased),trueM-speed);
    const equiv=times(g,i,trueM-speed);
    close(equiv.entry,biased.entry);close(equiv.exit,biased.exit);
  }
  for(const ids of origin)close(consensus(values,ids),common);
}
const a=simulate(0,2000,1,0);
assert.deepEqual(a,simulate(0,2000,1,0));
close(a.localRmseM,speed/Math.sqrt(2),25);
close(a.rmseM,speed/Math.sqrt(2*n),8);
close(simulate(60,-2000,1,1).biasM,a.biasM-speed);
close(simulate(0,-2000,0,1).biasM,-speed);
close(simulate(60,2000,0,0).rmseM,0);
console.log('PASS: shadow geometry, crossing times, signed phase, averaging, relay, shared clock ambiguity and seeded Monte Carlo.');

