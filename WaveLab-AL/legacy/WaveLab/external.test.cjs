// Run with node external.test.cjs in this folder.
'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const W=require('./physics.js'),E=require('./external.js');
const C=299792458,K=1e9/C,D=Math.PI/180;
const dir=d=>[0,Math.sin(d*D),Math.cos(d*D)];
const mul=(a,k)=>a.map(x=>x*k),sum=(a,b)=>a.map((x,i)=>x+b[i]);
const norm=a=>Math.hypot(...a);
const close=(a,b,tol=1e-10)=>assert.ok(Math.abs(a-b)<=tol,`${a} != ${b} (tol ${tol})`);
const vector=(a,b,tol)=>{assert.equal(a.length,3);a.forEach((x,i)=>close(x,b[i],tol))};
const sample=()=>new W({pattern:'organic',layers:2,seed:1});
const cfg={angleA:0,angleB:40,wattsA:2,wattsB:4,switchTime:300,mass:10,targetA:0,targetB:35,switched:true};
const zero=[0,0,0];

test('Clear and absorbing limits at oblique incidence; no internal feed momentum',()=>{
 const m=new W({pattern:'flat'});
 for(const angle of [-60,-22.7,0,37,60])for(const a of [0,.2,.5,1]){
  m.mask.fill(a);
  const q=E.measure(m,angle),u=dir(angle);
  close(q.fraction,a*a);vector(q.incident,u);
  vector(q.outgoing,mul(u,a*a));vector(q.force,mul(u,K*(1-a*a)));
  const f=q.res.feed;
  const dy=f.im[m.n]*f.re[0]-f.re[m.n]*f.im[0];
  close(dy*m.n*m.n,Math.sin(m.k*m.dx*Math.sin(angle*D)));
  if(a===1)assert.equal(norm(q.force),0)
 }
 const path=E.run(m,cfg).path;
 for(const row of path)for(const v of [row.f,row.p,row.v])vector(v,zero)
});

test('Normal incidence on a real aperture gives no net transverse thrust',()=>{
 for(const pattern of ['random','organic','steerPlus','arcs','fork']){
  const m=new W({pattern});
  const f=E.measure(m,0).force;
  vector(f,[0,0,f[2]]);
  assert.ok(f[2]>0)
 }
});

// Slow direct DFT of output samples; no padded FFT, mode list or transfer helper.
function direct(m,angle,field){
 const n=m.n,tau=2*Math.PI,s=Math.sin(angle*D),out=[0,0,0];
 const cos=[],sin=[];
 for(let j=0;j<n;j++){cos.push(Math.cos(tau*j/n));sin.push(Math.sin(tau*j/n))}
 const r=[],i=[];
 for(let j=0;j<n*n;j++){
  const p=m.k*s*m.dx*((j/n|0)-(n-1)/2);
  r.push(field.re[j]*Math.cos(p)+field.im[j]*Math.sin(p));
  i.push(field.im[j]*Math.cos(p)-field.re[j]*Math.sin(p))
 }
 let fraction=0;
 for(let dy=-n/2;dy<n/2;dy++)for(let dx=-n/2;dx<n/2;dx++){
  const x=dx*m.lambda/m.size,y=s+dy*m.lambda/m.size,z2=1-x*x-y*y;
  if(z2<=0)continue;
  let a=0,b=0;
  for(let row=0;row<n;row++)for(let col=0;col<n;col++){
   const k=(row*dy+col*dx)&(n-1),j=n*row+col;
   a+=r[j]*cos[k]+i[j]*sin[k];b+=i[j]*cos[k]-r[j]*sin[k]
  }
  const w=(a*a+b*b)/(n*n);
  fraction+=w;out[0]+=x*w;out[1]+=y*w;out[2]+=Math.sqrt(z2)*w
 }
 return {fraction,out}
}
test('Independent DFT of final aperture, passivity and 3D momentum balance',()=>{
 for(const [angle,layers,freq] of [[0,0,55],[-23.9,1,60],[46,3,65]]){
  const m=new W({pattern:'arcs',layers,freq}),snapshot=m.dump();
  const guided=m.forward(1).rx.re;
  const q=E.measure(m,angle),expected=direct(m,angle,q.res.planes.at(-1));
  assert.deepEqual(m.dump(),snapshot);
  assert.deepEqual(m.forward(1).rx.re,guided);
  close(q.fraction,expected.fraction);vector(q.outgoing,expected.out);
  vector(sum(q.force,mul(q.outgoing,K)),mul(dir(angle),K));
  assert.ok(q.fraction<=q.res.emitted+1e-12&&q.res.emitted<=1+1e-12);
  assert.ok(norm(q.outgoing)<=q.fraction+1e-12);
  assert.ok(norm(q.force)<=K*(1+q.fraction)+1e-12);
  assert.ok(q.force.reduce((r,v,j)=>r+v*q.incident[j],0)>=-1e-12);
  const far=E.measure(new W({...snapshot,distance:54}),angle);
  vector(far.force,q.force)
 }
});

test('Single fixed beam stays straight and intensity change alone cannot turn it',()=>{
 const m=sample();
 for(const angleA of [-32,0,51]){
  const args={angleA,angleB:angleA,wattsA:1.2,wattsB:3.7,switchTime:195};
  const single=E.run(m,{...args,switched:false}),switched=E.run(m,args);
  close(single.grade.turn,0,1e-12);close(switched.grade.turn,0,1e-12);
  close(single.grade.angleB,switched.grade.angleB);
  assert.ok(norm(switched.path.at(-1).v)>norm(single.path.at(-1).v));
  const ref=single.path.at(-1);
  for(const {t,p,v} of single.path){
   vector(p,mul(ref.p,(t/600)**2));
   vector(v,mul(ref.v,t/600))
  }
  for(const {p,v} of switched.path){
   vector(p,mul(ref.p,norm(p)/norm(ref.p)));
   vector(v,mul(ref.v,norm(v)/norm(ref.v)))
  }
 }
});

test('Velocity continuous at switch; coast on cutoff; zero power is not a success',()=>{
 const m=sample(),mass=13.2,s=227.5;
 for(const wattsB of [0,3]){
  const {a,b,path}=E.run(m,{...cfg,wattsB,mass,switchTime:s});
  const f=mul(a.force,2),g=mul(b.force,wattsB);
  assert.equal(path.length,241);
  const cut=path[s/2.5];
  vector(cut.v,mul(f,.001*s/mass));vector(cut.f,g);
  for(const {t,f:instant,p,v} of path){
   const h=Math.min(t,s),j=Math.max(t-s,0);
   vector(instant,t<s?f:g);
   vector(mul(v,mass*1e-6),mul(sum(mul(f,h),mul(g,j)),1e-9),1e-17);
   const expected=t<s?mul(f,.0005*t*t/mass):
      sum(cut.p,sum(mul(cut.v,j),mul(g,.0005*j*j/mass)));
   vector(p,expected)
  }
 }
 const args={wattsA:0,wattsB:0};
 const dark=E.run(m,args);
 assert.equal(dark.grade.ok,false);
 for(const name of ['angleA','angleB','errorA','errorB','turn'])assert.equal(dark.grade[name],null);
 for(const row of dark.path)for(const v of [row.f,row.p,row.v])vector(v,zero);
 const snap=m.dump();
 assert.equal(E.train(m,args),0);assert.deepEqual(m.dump(),snap);
 assert.equal(E.run(m,{wattsA:0}).grade.ok,false)
});

test('Analytic joint impulse derivatives through both beams, mask and phase layers',()=>{
 const m=sample(),options={...cfg,angleA:-13,targetA:7,angleB:37,wattsA:1.1,wattsB:3.9,switchTime:247.5};
 for(const switched of [true,false]){
  const task={...options,switched},g=E.gradient(m,task);
  close(g.score,E.score(m,task));
  for(const [a,d] of [[m.mask,g.mask],...m.phases.map((p,j)=>[p,g.phases[j]])]){
   const i=d.reduce((r,x,j)=>Math.abs(x)>Math.abs(d[r])?j:r,0);
   const old=a[i],h=1e-5;
   a[i]=old+h;const plus=E.score(m,task);
   a[i]=old-h;const minus=E.score(m,task);
   a[i]=old;
   close(d[i],(plus-minus)/(2*h),1e-9)
  }
 }
});

test('Training shares one fixed design, preserves locks, supports a bare plate',()=>{
 const m=sample(),snap=m.dump();
 const before=E.run(m,cfg).grade;
 assert.equal(E.train(m,cfg,12),12);
 const after=E.run(m,cfg).grade;
 assert.ok(!before.ok&&after.ok&&after.errorB<before.errorB);
 assert.deepEqual(m.dump().mask,snap.mask);assert.equal(m.iteration,12);
 assert.deepEqual(m.active,snap.active);
 const copy=new W(snap);
 for(let j=0;j<12;j++)E.train(copy,cfg,1);
 assert.deepEqual(m.dump(),copy.dump());
 m.phaseLocks[0].fill(1);
 const saved=m.phases[0].slice();
 E.train(m,cfg,2);
 assert.deepEqual(m.phases[0],saved);
 m.phaseLocks[1].fill(1);
 assert.equal(E.train(m,cfg,1),0);
 const bare=new W({pattern:'arcs'}),score=E.score(bare,cfg);
 bare.locks.fill(1,0,2000);
 const old=bare.mask.slice(0,2000);
 E.train(bare,cfg,3);
 assert.ok(E.score(bare,cfg)>score);
 assert.deepEqual(bare.mask.slice(0,2000),old)
});

test('Reject acoustic or invalid conditions rather than inventing a photon transfer',()=>{
 assert.throws(()=>E.measure(new W({mode:'sound'}),0));
 const m=sample();
 for(const opts of [{angleA:Infinity},{angleB:NaN},{wattsA:-1},{switchTime:601},
                    {switchTime:201},{mass:0},{wattsB:NaN},{targetA:Infinity}]){
  assert.throws(()=>E.run(m,opts))
 }
});
