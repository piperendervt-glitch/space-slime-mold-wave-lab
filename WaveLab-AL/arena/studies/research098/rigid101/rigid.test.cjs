'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const B=require('../../scales097/model.js'),M=require('./rigid.cjs');
function near(x,y,eps){assert.ok(Math.abs(x-y)<=eps,[x,y,eps].join(' '))}
test('3D light agrees with Phase 097 at normal incidence and bounds momentum and absorbed heat',()=>{
  const k=B.prepare({web:.5,route:52});
  for(const a of [0,.09,.5,Math.PI/2])for(const b of [0,.42,Math.PI/2]){
    const base=B.optics(k,a,b),r=M.optics(k,{a,b},[1,0,0],1);
    near(r.F[0],base.fx,1e-22);near(r.F[1],base.fy,1e-22);near(r.F[2],0,1e-22);
    near(base.absorbed,r.absorbed,1e-12);near(base.ha,r.ha,1e-12);
    for(let j=-30;j<=30;j++){
      const v=[.8*Math.cos(.13*j),.8*Math.sin(.13*j),.6];
      const q=M.optics(k,{a,b},v,1),dark=M.optics(k,{a,b},v,0);
      near(Math.hypot(...dark.F)+Math.hypot(...dark.M)+dark.absorbed,0,0);
      assert.ok(q.ha+q.hb<=q.absorbed&&q.absorbed+q.reflected<=k.power);
      assert.ok(Math.hypot(...q.F)*B.c<=q.absorbed+2*q.reflected+1e-13);
      assert.ok(q.F.reduce((s,f,i)=>s+v[i]*f,0)>=-1e-23);
    }
  }
});
test('reference and pressure-free spacecraft coincide with and without Earth tides',()=>{
  for(const earth of [false,true]){
    const r=M.run({flux:0,laps:1,earth,spinDegS:[.01,.01,.01]});
    near(r.peakGapM,0,0);near(r.peakSpeedMMs,0,0);
    assert.equal(r.edges,2);near(Math.hypot(...r.state.slice(6,10)),1,1e-12);
  }
});
test('the RK4 attitude solver conserves inertial angular momentum in free motion',()=>{
  const spin=[.045,-.13,.21],r=M.run({flux:0,gravityGradient:false,spinDegS:spin,laps:1});
  const A=M.attitude(r.state),L=M.toSpace(A,M.I.map((v,j)=>v*r.state[10+j]));
  L.forEach((v,j)=>near(v,spin[j]*B.rad*M.I[j],2e-17));
});
test('locking the Sun axis recovers the old trajectory and thermal state after one revolution',()=>{
  const cfg={web:.5,route:52,laps:1},s=B.run(cfg,.25).series.at(-1),r=M.run({...cfg,locked:true,step:.25});
  near(s.error,r.end.gapM,.00001);near(s.speed*1000,r.end.speedMMs,.00001);
  for(const [j,n] of ['ta','tb','tc','a','b'].entries())near(s[n],r.state[13+j],.00001);
  assert.equal(r.peakAxisDeg,0);near(r.peakNormalM,0,0);
});
test('normal kick applied halfway through the first orbit produces expected small inclined circular motion',()=>{
  const a=M.run({flux:0,laps:1,normalKickMMs:10}),b=M.run({flux:0,laps:1,normalKickMMs:-10});
  near(a.peakNormalM,.01*M.T/(2*Math.PI),.00002);
  near(a.peakNormalM,b.peakNormalM,1e-12);near(a.peakSpeedMMs,10,.0001);
});
test('halving the step converges for a one-orbit three-axis start',()=>{
  const p={tiltDeg:[.1,-.2,.3],spinDegS:[.001,.001,-.001],laps:1};
  const r=M.run(p),f=M.run({...p,step:1});
  assert.ok(r.firstOver10s>0&&f.firstOver10s>0);
  near(r.firstOver10s,f.firstOver10s,2.01);near(r.end.axisDeg,f.end.axisDeg,.003);near(r.end.gapM,f.end.gapM,.001);
});
test('Earth force is differential and gravity-gradient torque has the expected sign',()=>{
  const a=M.gravity([M.R,0,0],null),b=M.gravity([M.R,0,0],[384400000,0,0]);
  assert.ok(b[0]>a[0]&&b[0]-a[0]<.0001);
  const u=M.gradient([[1,0,0],[0,1,0],[0,0,1]],[1,1,0],1);
  assert.ok(u[2]<0);
});
