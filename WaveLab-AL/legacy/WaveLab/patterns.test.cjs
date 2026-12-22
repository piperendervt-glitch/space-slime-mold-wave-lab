// Run with node patterns.test.cjs from the Wave Lab source directory.
'use strict';
const assert=require('node:assert/strict');
const W=require('./physics.js');
const patterns=['fresnel','split','steerPlus','steerMinus','chirp','apodized','fork'];
const near=(a,b,tol=1e-12)=>assert(Math.abs(a-b)<tol,a+' != '+b);

// Independent checks on the propagating directions. Include cutoff components
// for Parseval only, and undo the phase origin at the centre for winding.
function analyse(sim) {
  const r=sim.forward(),f=W.angularSpectrum(r.planes[0]),n=sim.n*2;
  assert.equal(f.re.length,n*n);assert.equal(f.im.length,n*n);
  let all=0,prop=0,max=0,peak=0,x2=0;
  const sine=u=>(u<n/2?u:u-n)*sim.lambda/(n*sim.dx);
  for(let i=0;i<n*n;i++){
    const p=(f.re[i]**2+f.im[i]**2)/(n*n);
    all+=p;
    const x=sine(i%n),y=sine(Math.floor(i/n));
    if(x*x+y*y>=1)continue;
    prop+=p;x2+=p*x*x;
    if(p>max){max=p;peak=Math.asin(y)*180/Math.PI;}
  }
  near(all,r.emitted);
  assert(prop>0&&prop<=all+1e-12);
  let winding=0,prev=null;
  const ring=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1],[1,0]];
  for(const [u,v] of ring){
    const i=(v+n)%n*n+(u+n)%n;
    const phase=Math.atan2(f.im[i],f.re[i])+Math.PI*(u+v);
    if(prev!==null)winding+=Math.atan2(Math.sin(phase-prev),Math.cos(phase-prev));
    prev=phase;
  }
  const back=W.inverseAngularSpectrum(f);
  for(const k of ['re','im'])back[k].forEach((v,i)=>near(v,r.planes[0][k][i]));
  return {powers:r.powers,peak,x2:x2/prop,winding:winding/(2*Math.PI)};
}
for(const mode of ['em','sound']){
  const results={};
  for(const pattern of [...patterns,'arcs']){
    const sim=new W({mode,pattern});
    results[pattern]=analyse(sim);
    assert.deepEqual(new W({mode,pattern,seed:997}).mask,sim.mask);
    assert(sim.mask.every(v=>v>=0&&v<=1));
  }
  for(let input=0;input<3;input++)for(let target=0;target<3;target++){
    const sim=new W({mode,pattern:'fresnel',input,target});
    const p=sim.forward(input).powers;
    assert(p[target]>.04&&p[target]===Math.max(...p));
  }
  const {split,steerPlus,steerMinus,arcs,chirp,apodized,fork}=results;
  near(split.powers[0],split.powers[2]);
  assert(split.powers[0]>.02&&split.powers[1]<.002);
  near(steerPlus.peak,20,1);near(steerPlus.peak,-steerMinus.peak);
  steerPlus.powers.forEach((p,i)=>near(p,steerMinus.powers[2-i]));
  near(fork.winding,1);near(arcs.winding,0);
  assert(chirp.x2>arcs.x2&&apodized.x2<arcs.x2);
  console.log(mode,'B focus',results.fresnel.powers[1],'split',split.powers,'Y/Z peaks',steerPlus.peak,steerMinus.peak);
  // Keep the selected grating and optimise only the attached phase screens.
  for(const pattern of patterns)for(const layers of [1,2,3]){
    const sim=new W({mode,pattern,layers}),initial=sim.evaluate().score,mask=sim.mask.slice();
    sim.step(1,false,true);
    assert(sim.evaluate().score>initial);
    assert.deepEqual(sim.mask,mask);
    assert.deepEqual(new W(JSON.parse(JSON.stringify(sim.dump()))).dump(),sim.dump());
  }
}
console.log('PASS seven amplitude designs, angular spectrum, 18 focal routes and 42 grating + phase stack trials');
