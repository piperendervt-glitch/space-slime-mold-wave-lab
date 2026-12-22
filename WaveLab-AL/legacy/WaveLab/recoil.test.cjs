// Independent small-bench checks. Run with node recoil.test.cjs.
'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const WavePhysics=require('./physics.js');
const R=require('./recoil.js');
const C=299792458, TAU=2*Math.PI;
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b} (tol ${tol})`);
function vector(a,b,tol){
  assert.equal(a.length,3);
  a.forEach((val,j)=>close(val,b[j],tol));
}
const scale=(a,s)=>a.map(x=>x*s);
const params={mass:10,watts:2,duration:600,cut:600,spin:0,target:[0,0,-1]};

// Direct DFT on signed frequency indices. No FFT, cached kernels, receiver
// window or intensity centroids enter this independent outgoing momentum sum.
// Translating the zero-padded aperture changes phase but not modal power.
function direct(model,channel){
  const n=model.n,N=n*2,field=model.forward(channel).planes.at(-1);
  const cos=Array.from({length:N},(_,a)=>Math.cos(TAU*a/N));
  const sin=Array.from({length:N},(_,a)=>Math.sin(TAU*a/N));
  const step=model.lambda/(N*model.dx);
  let fraction=0,outgoing=[0,0,0];
  for(let iy=-n;iy<n;iy++)for(let ix=-n;ix<n;ix++){
    const x=ix*step,y=iy*step,z2=1-x*x-y*y;
    if(z2<=0)continue;
    let re=0,im=0;
    for(let r=0;r<n;r++)for(let c=0;c<n;c++){
      const j=r*n+c,k=(r*iy+c*ix)&(N-1);
      re+=field.re[j]*cos[k]+field.im[j]*sin[k];
      im+=field.im[j]*cos[k]-field.re[j]*sin[k];
    }
    const power=(re*re+im*im)/(N*N)*Math.sqrt(z2); // projected flux kz/k
    fraction+=power;
    outgoing[0]+=x*power;
    outgoing[1]+=y*power;
    outgoing[2]+=Math.sqrt(z2)*power;
  }
  return {fraction,outgoing};
}
test('Final-aperture DFT agrees for a single plate and layered networks',()=>{
  for(const [pattern,layers,input,freq] of [['steerPlus',0,1,60],['organic',2,0,55],['arcs',3,2,65]]){
    const m=new WavePhysics({pattern,layers,input,freq,seed:702});
    const snapshot=m.dump(),e=direct(m,input),q=R.measure(m,input);
    assert.deepEqual(m.dump(),snapshot);
    assert.ok(q.fraction>0&&q.fraction<=1+1e-12);
    assert.ok(Math.hypot(...q.outgoing)<=q.fraction+1e-12);
    close(q.fraction,e.fraction,1e-12);
    vector(q.outgoing,e.outgoing,1e-12);
    vector(q.force,scale(e.outgoing,-1e9/C),1e-11);
    assert.ok(q.force[2]<0);
  }
});
test('Moving a virtual detector does not exert a force or change outgoing flux',()=>{
  const m=new WavePhysics({pattern:'organic',layers:2,distance:16});
  const far=new WavePhysics({...m.dump(),distance:48});
  assert.notEqual(m.forward(1).total,far.forward(1).total);
  const a=R.measure(m,1),b=R.measure(far,1);
  close(a.fraction,b.fraction);
  vector(a.force,b.force);
});
test('Opposite deflection swaps the transverse recoil, not its axial sign',()=>{
  const [a,b]=['steerPlus','steerMinus'].map(pattern=>R.measure(new WavePhysics({pattern}),1));
  assert.ok(a.force[1]<0&&b.force[1]>0);
  vector(a.force,[b.force[0],-b.force[1],b.force[2]],1e-11);
  close(a.fraction,b.fraction);
  const [pa,pb]=[a,b].map(q=>R.trace(q,params).at(-1).p);
  assert.ok(pa[1]<0&&pb[1]>0&&pa[2]<0&&pb[2]<0);
});
test('Adding and training phase layers changes recoil with an unchanged grating',()=>{
  const s=new WavePhysics({pattern:'arcs',layers:2});
  const first=R.measure(s,1),mask=s.mask.slice();
  R.train(s,1,params.target,3);
  const last=R.measure(s,1);
  assert.deepEqual(mask,s.mask);
  assert.notDeepEqual(first.force,last.force);
  const expected=direct(s,1);
  vector(last.force,scale(expected.outgoing,-1e9/C),1e-11);
});
test('Closed mask, no power or immediate cutoff leaves a stationary craft',()=>{
  const m=new WavePhysics(),energized=R.measure(m,1);
  m.mask.fill(0);
  const dark=R.measure(m,1);
  close(dark.fraction,0);
  vector(dark.force,[0,0,0]);
  for(const [obs,custom] of [[dark,{}],[energized,{watts:0}],[energized,{cut:0}]]){
    for(const row of R.trace(obs,{...params,...custom})){
      for(const key of ['v','p','f'])vector(row[key],[0,0,0]);
    }
  }
});
test('Constant force, off-grid cutoff and inertial coasting obey impulse balance',()=>{
  const q=R.measure(new WavePhysics({pattern:'steerPlus'}),1);
  for(const cut of [157.135,params.duration]){
    const cfg={...params,cut,mass:7.5,watts:1.9},rows=R.trace(q,cfg);
    const force=scale(q.force,cfg.watts);
    const a=scale(force,.001/cfg.mass); // nN/g to mm/s²
    assert.equal(rows.length,241);
    close(rows[0].t,0);close(rows.at(-1).t,cfg.duration);
    for(const {t,p,v,f} of rows){
      const u=Math.min(t,cut);
      vector(v,scale(a,u));
      vector(p,scale(a,u*(t-u*.5)),1e-8);
      vector(f,t<cut?force:[0,0,0]);
      assert.ok(Math.hypot(...v)*cfg.mass*1e-6<=cfg.watts*u/C+1e-16);
    }
  }
});
test('Y-axis spin follows the exact time integral including coasting',()=>{
  const q=R.measure(new WavePhysics({pattern:'steerMinus'}),1);
  for(const [spin,cut] of [[.6,600],[-.34,421.17]]){
    const cfg={...params,spin,cut},rows=R.trace(q,cfg);
    const w=spin*TAU/360,[x,y,z]=scale(q.force,cfg.watts*.001/cfg.mass);
    for(const {t,p,v,f} of rows){
      const u=Math.min(t,cut),s=Math.sin(w*u),c=Math.cos(w*u);
      const A=s/w,B=(1-c)/w,D=B/w,E=(u-A)/w;
      const speed=[x*A+z*B,y*u,z*A-x*B];
      const atCut=[x*D+z*E,.5*y*u*u,z*D-x*E];
      vector(v,speed,1e-9);
      vector(p,atCut.map((a,i)=>a+(t-u)*speed[i]),1e-7);
      if(t<cut)vector(f,scale([x*c+z*s,y,z*c-x*s],cfg.mass*1000));
    }
  }
});

test('Steering score derivative at the exit plane and optimizer agree',()=>{
  const m=new WavePhysics({pattern:'fork',layers:2,task:'route'});
  const channel=2,target=[0,.3,-1],cost=R.objective(target);
  const r=m.forward(channel),field=r.planes.at(-1);
  const g={re:new Float64Array(field.re.length),im:new Float64Array(field.im.length)};
  const initial=cost(m,r,g);
  for(const part of ['re','im']){
    const a=g[part],p=field[part],eps=1e-6;
    let i=0;
    for(let j=1;j<a.length;j++)if(Math.abs(a[j])>Math.abs(a[i]))i=j;
    const prev=p[i];
    p[i]=prev+eps;const plus=cost(m,r);
    p[i]=prev-eps;const minus=cost(m,r);
    p[i]=prev;
    close((plus-minus)/(2*eps),2*a[i],1e-9);
  }
  const active=m.active.slice(),mask=m.mask.slice();
  m.phaseLocks[0].fill(1);
  const locked=m.phases[0].slice();
  R.train(m,channel,target,5);
  assert.deepEqual(m.active,active);
  assert.deepEqual(m.mask,mask);
  assert.deepEqual(m.phases[0],locked);
  assert.ok(cost(m,m.forward(channel))>initial);
});
test('Acceptance requires both progress and heading, with no photon model for sound',()=>{
  const straight=R.measure(new WavePhysics({pattern:'arcs'}),1);
  assert.ok(R.grade(R.trace(straight,params),params.target).ok);
  assert.ok(!R.grade(R.trace(straight,{...params,watts:0}),params.target).ok);
  assert.ok(!R.grade(R.trace(straight,{...params,spin:.6}),params.target).ok);
  assert.throws(()=>R.measure(new WavePhysics({mode:'sound'}),1));
  assert.throws(()=>R.trace(straight,{...params,mass:0}));
});
test('Angular-spectrum score differentiates through mask and both phase layers',()=>{
  const m=new WavePhysics({pattern:'steerPlus',layers:2});
  const cost=R.objective(params.target),g=m.gradient(cost);
  const evaluate=()=>cost(m,m.forward(1));
  close(g.score,evaluate(),1e-12);
  for(const [field,grad] of [[m.mask,g.mask],...m.phases.map((p,j)=>[p,g.phases[j]])]){
    let i=0;
    for(let j=1;j<grad.length;j++)if(Math.abs(grad[j])>Math.abs(grad[i]))i=j;
    const prior=field[i],h=1e-5;
    field[i]=prior+h;const plus=evaluate();
    field[i]=prior-h;const minus=evaluate();
    field[i]=prior;
    close((plus-minus)/(2*h),grad[i],1e-10);
  }
});
test('Two-layer +Y grating changes from off-target to within 5° after 12 steps',()=>{
  const m=new WavePhysics({pattern:'steerPlus',layers:2,input:1,seed:1});
  const report=()=>R.grade(R.trace(R.measure(m,1),params),params.target);
  const before=report(),mask=m.mask.slice();
  R.train(m,1,params.target,12);
  const after=report();
  close(before.worst,17.797267372,1e-6);
  close(after.worst,3.930203479,1e-6);
  close(before.along,6.374397882,1e-6);
  close(after.along,7.452132532,1e-6);
  assert.ok(!before.ok&&after.ok&&after.side<before.side);
  assert.deepEqual(mask,m.mask);
});
