// Run: node physics.test.cjs. No browser, packages, or network required.
'use strict';
const assert=require('node:assert/strict');
const WavePhysics=require('./physics.js');
const n=64,m=n*n;
const close=(a,b,tol=1e-12)=>assert(Math.abs(a-b)<=tol, a+' != '+b+' (tol '+tol+')');
const norm=f=>f.re.reduce((s,x,i)=>s+x*x+f.im[i]*f.im[i],0);
const pc=x=>(x*100).toFixed(4)+'%';
const report=[];

function annulus(s,input=1) {
  for(let i=0;i<m;i++) {
    const x=(i%n-31.5)*s.dx,y=(Math.floor(i/n)-31.5)*s.dx,r=Math.hypot(x,y);
    s.weights[input][i]=Math.abs(r-13)<3 ? 1 : r<7 ? -.75 : 0;
  }
}

// Independent inverse-DFT sum of the continuous-propagator samples, for a
// unit impulse. Tests indexing, phase sign, FFT scaling and mode selection.
for(const mode of ['em','sound']) {
  const s=new WavePhysics({mode});
  close(s.lambda,mode==='em'?299.792458/60:8.575);
  const p=2*n, t=2*Math.PI, z=13.2;
  const f={re:new Float64Array(m),im:new Float64Array(m)};
  f.re[23*n+16]=1;
  const out=s._propagate(f,z);
  for(const [x,y] of [[16,23],[12,45],[63,27],[0,8]]) {
    let re=0,im=0;
    for(let u=-n;u<n;u++) for(let v=-n;v<n;v++) {
      const q=s.k*s.k-(t/(p*s.dx))**2*(u*u+v*v);
      if(q<=0) continue;
      const angle=t*(u*(x-16)+v*(y-23))/p+z*Math.sqrt(q);
      re+=Math.cos(angle); im+=Math.sin(angle);
    }
    close(out.re[y*n+x],re/(p*p),1e-13);
    close(out.im[y*n+x],im/(p*p),1e-13);
  }
}

// Parseval and passive boundaries imply non-increasing sampled energy.
// Each slice is propagated from its preceding aperture, not another slice.
for(const mode of ['em','sound']) for(const layers of [0,1,2,3]) {
  for(const pattern of ['flat','organic','stripes','arcs','random']) {
    const s=new WavePhysics({mode,layers,pattern,seed:377});
    for(const r of s.evaluate().results) {
      close(norm(r.feed),1);
      close(norm(r.planes[0]),r.emitted);
      close(norm(r.rx),r.total);
      let sum=1;
      r.planes.forEach((f,j)=>{
        const e=norm(f);
        assert(e<=sum+1e-12);
        close(norm(s.slice(r,j*s.gap)),e);
        sum=e;
      });
      assert(norm(s.slice(r,s.zRx-.5))<=sum+1e-12);
      close(norm(s.slice(r,s.zRx)),r.total);
      assert(r.total<=sum+1e-12);
      assert(r.powers.reduce((a,b)=>a+b,0)<=r.total+1e-12);
    }
  }
}
console.log('PASS: DFT reference and power bounds (120 forward cases)');

let maxRelativeError=0,derivativeChecks=0;
for(const [task,match,layers] of [['focus',false,0],['route',false,3],
    ['split',false,2],['custom',false,1],['custom',true,2]]) {
  const s=new WavePhysics({task,layers,match,seed:75});
  if(task==='custom') {
    annulus(s);
    s.active=[0,1];
    for(let i=0;i<m;i++) s.weights[0][i]=i%7===0 ? .45 : i%3===0 ? -.35 : 0;
  }
  const g=s.gradient();
  close(g.score,s.evaluate().score);
  for(const [v,d] of [[s.mask,g.mask],...s.phases.map((p,j)=>[p,g.phases[j]])]) {
    let index=0;
    for(let i=1;i<m;i++) if(Math.abs(d[i])>Math.abs(d[index])) index=i;
    const old=v[index],h=1e-5;
    v[index]=old+h;
    const plus=s.evaluate().score;
    v[index]=old-h;
    const minus=s.evaluate().score;
    v[index]=old;
    const exact=d[index],numeric=(plus-minus)/(2*h);
    const rel=Math.abs(exact-numeric)/Math.max(Math.abs(exact),1e-12);
    assert(rel<1e-5,'Bad derivative '+task+' '+rel);
    maxRelativeError=Math.max(maxRelativeError,rel);
    derivativeChecks++;
  }
}
console.log('PASS: '+derivativeChecks+' adjoint derivatives, max relative error '+maxRelativeError.toExponential(3));

for(const [mode,task,layers,steps] of [['em','focus',0,15],['em','route',2,15],
    ['em','split',1,15],['em','custom',0,20],['sound','custom',0,20]]) {
  const s=new WavePhysics({mode,task,layers,match:task==='custom',seed:1});
  if(task==='custom') annulus(s);
  const initial=s.evaluate().score;
  let prev=initial;
  for(let it=0;it<steps;it++) {
    const before=s.step();
    close(before,prev);
    const after=s.evaluate().score;
    assert(after>=before-1e-14);
    prev=after;
  }
  const {score,results}=s.evaluate();
  assert(score>2*initial&&score>.02,'Poor learning for '+task);
  if(task==='route') for(const r of results) assert(Math.max(...r.powers)===r.powers[r.input]);
  if(task==='split') assert(Math.min(results[1].powers[0],results[1].powers[2])>.02);
  if(task==='custom') {
    const f=results[1].rx;
    let a=0,k=0,forbidden=0;
    for(let i=0;i<m;i++) {
      const amplitude=Math.hypot(f.re[i],f.im[i]);
      if(s.weights[1][i]>0) { a+=amplitude; k++; }
      else forbidden+=amplitude*amplitude*(-s.weights[1][i]);
    }
    close(score,a*a/k-forbidden,1e-10);
  }
  const copy=new WavePhysics(JSON.parse(JSON.stringify(s.dump())));
  close(copy.evaluate().score,score);
  assert.deepEqual(copy.dump(),s.dump());
  report.push({mode,task,layers,steps,before:pc(initial),after:pc(score)});
}
console.table(report);

const s=new WavePhysics({seed:77,layers:2,task:'route'});
const same=new WavePhysics({seed:77,layers:2,task:'route'});
const other=new WavePhysics({seed:78,layers:2,task:'route'});
assert.deepEqual(s.mask,same.mask);
assert.notDeepEqual(s.mask,other.mask);
s.locks.fill(1,0,m/2);
s.phaseLocks[0].fill(1,0,m/2);
s.phaseLocks[1].fill(1,m/2);
const baseline=s.dump();
s.step(3,true,false);
assert.deepEqual(s.dump().mask.slice(0,m/2),baseline.mask.slice(0,m/2));
assert.notDeepEqual(s.dump().mask.slice(m/2),baseline.mask.slice(m/2));
assert.deepEqual(s.dump().phases,baseline.phases);
const updated=s.dump();
s.step(3,false,true);
assert.deepEqual(s.dump().mask,updated.mask);
assert.deepEqual(s.dump().phases[0].slice(0,m/2),updated.phases[0].slice(0,m/2));
assert.notDeepEqual(s.dump().phases[0].slice(m/2),updated.phases[0].slice(m/2));
assert.deepEqual(s.dump().phases[1].slice(m/2),updated.phases[1].slice(m/2));
assert.notDeepEqual(s.dump().phases[1].slice(0,m/2),updated.phases[1].slice(0,m/2));
assert.deepEqual(new WavePhysics(s.dump()).phaseLocks,s.phaseLocks);
s.mask.fill(0);
assert.equal(s.evaluate().score,0);
assert.equal(s.step(),0);
assert.equal(s.evaluate().score,0);
assert.throws(()=>new WavePhysics({freq:-1}));
assert.throws(()=>new WavePhysics({layers:4}));
assert.throws(()=>new WavePhysics({mask:[.5]}));
assert.throws(()=>new WavePhysics({active:[3]}));
console.log('PASS: inverse design, exact JSON round-trip, seeded masks, locks and input validation');
