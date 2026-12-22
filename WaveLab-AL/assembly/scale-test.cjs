// No file output. Compare scaled panels against analytic results and the
// original 50 mm integrator at a different physical time, with unchanged flux.
'use strict';
const assert=require('node:assert/strict');
const configure=require('./scale.js'),O=require('./optical.js'),D=require('./dynamics.js');
const {mul,sub,norm}=O;
const close=(x,y)=>assert(Math.abs(x-y)<1e-10*(1+Math.abs(y)),x+' vs '+y);
const vector=(v,u)=>close(norm(sub(v,u)),0);
const beam=[-1,2,3],rho=.65,flux=1361;
for(const pair of [[0,1],[1,10],[50,NaN],[50,0],[50,1000],[101,10]])assert.throws(()=>configure(...pair));
for(const id of Object.keys(O.catalog)){
  assert.deepEqual(configure().solve(id,beam,rho,flux,true),O.solve(id,beam,rho,flux,true));
  assert.deepEqual(configure().flight(id,beam),D.flight(id,beam));
}
for(const [mm,g] of [[50,10],[25,2.5],[25,1.25],[12.5,.625],[18.25,.813]]){
  const panel=configure(mm,g),s=mm/50,m=g/10,rate=Math.sqrt(s/m);
  const z=[0,0,1],w=flux*(mm/1000)**2,f=w*(1+rho)/299792458;
  const initial=panel.solve('edge2',z);
  close(initial.power,w);
  close(initial.force[2],f*1e9);
  close(initial.torque[1],-f*1e9*mm/4);
  for(const h of panel.flight('plate',z)){
    const a=f/(g/1000);
    vector(h.p,[0,0,.5*a*h.t*h.t]);vector(h.v,[0,0,a*h.t]);vector(h.q,[0,0,0,1]);
  }
  for(const id of Object.keys(O.catalog)){
    const sample=panel.solve(id,beam,rho,flux,true),ref=O.solve(id,beam,rho,flux,true);
    close(sample.grams,ref.faces.length*g);close(sample.flux,flux);
    for(const key of ['power','heat','escaped','projection','intercept','returned'])close(sample[key],ref[key]*s*s);
    vector(sample.force,mul(ref.force,s*s));vector(sample.torque,mul(ref.torque,s**3));
    vector(sample.acceleration,mul(ref.acceleration,s*s/m));
    for(const [i,p] of sample.detail.entries()){
      const base=ref.detail[i];
      close(p.area,base.area*s*s);close(p.direct,base.direct*s*s);close(p.total,base.total*s*s);
      vector(p.force,mul(base.force,s*s));vector(p.torque,mul(base.torque,s**3));
    }
    close(sample.errW,0);close(sample.errP,0);close(sample.errL,0);
    const track=panel.flight(id,beam),raw=D.flight(id,beam,rho,flux,300*rate,panel.step*rate);
    assert.equal(track.length,151);
    for(const [i,h] of track.entries()){
      assert.equal(h.t,2*i);
      const expected=raw[h.t/panel.step];
      vector(h.p,mul(expected.p,s));vector(h.v,mul(expected.v,s*rate));
      vector(h.q,expected.q);vector(h.omega,mul(expected.omega,rate));
    }
  }
  const end=panel.flight('edge2',z).at(-1),angle=2*Math.acos(Math.abs(end.q[3]))*180/Math.PI;
  console.log('PASS all 6 shapes',mm,'mm',g,'g / edge2 +Z, 300 s:',(end.p[2]*1000).toFixed(4),'mm Z',angle.toFixed(4),'deg');
}
