// SW29. Full 3D rigid-body translation and free rotation under external light.
// The quaternion [x,y,z,w] maps body vectors to the inertial lab frame.
// Positions, velocities, angular momenta and angular velocities are in that frame.
const Dynamics29=(()=>{
'use strict';
const O=typeof module!=='undefined' && module.exports ? require('./optical.js') : Optics29;
const {add,sub,mul,cross,norm}=O;
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const matVec=(A,x)=>A.map(row=>dot(row,x));
const xyz=[0,1,2];
const side=.05, massPerPanel=.010;
const transpose=A=>xyz.map(i=>A.map(row=>row[i]));
function inverse(A){
  const adj=xyz.map(i=>cross(A[(i+1)%3],A[(i+2)%3]));
  const det=dot(A[0],adj[0]);
  if(!(det>0))throw Error('singular inertia');
  return transpose(adj.map(row=>mul(row,1/det)));
}
function inertia(id){
  const {faces,com}=O.geometry(id);
  const J=xyz.map(()=>[0,0,0]);
  for(const [axis,s] of faces){
    const r=mul(sub(O.V(axis,s),com),side);
    const r2=dot(r,r);
    for(const i of xyz){
      // Thin square through its centre, then parallel-axis shift to assembly COM.
      J[i][i]+=massPerPanel*side**2*(i===axis?2:1)/12;
      for(const j of xyz)J[i][j]+=massPerPanel*((i===j?r2:0)-r[i]*r[j]);
    }
  }
  return J;
}
function rotate(q,v){
  const u=q.slice(0,3), z=mul(cross(u,v),2);
  return add(v,add(mul(z,q[3]),cross(u,z)));
}
function unrotate(q,v){return rotate([-q[0],-q[1],-q[2],q[3]],v)}
function product(q,r){
  const a=q.slice(0,3),b=r.slice(0,3);
  const u=add(cross(a,b),add(mul(a,r[3]),mul(b,q[3])));
  return O.unit([...u,q[3]*r[3]-dot(a,b)]);
}
function drift(q,L,h,inv,depth=0){
  // Implicit midpoint for the Euler top in body coordinates. The matching
  // Cayley update preserves world angular momentum and free rotational energy.
  if(h===0 || norm(L)===0)return q.slice();
  const m0=unrotate(q,L);
  let m=m0;
  const ref=norm(m0);
  for(let iter=0;iter<22;iter++){
    const w=matVec(inv,m);
    const next=add(m0,mul(cross(m,w),.5*h));
    if(norm(sub(next,m))<=4e-15*ref)return product(q,[...mul(w,.5*h),1]);
    m=next;
  }
  if(depth>=18)throw RangeError('free rotation failed to converge; shorten the time step');
  return drift(drift(q,L,h/2,inv,depth+1),L,h/2,inv,depth+1);
}
function freeRotation(id,q,L,h){return drift(q,L,h,inverse(inertia(id)))}
function flight(id,direction,rho=.65,flux=1361,duration=300,step=2){
  if(!Object.hasOwn(O.catalog,id)||!Number.isFinite(duration)||duration<0||
     !Number.isFinite(step)||step<=0||!Number.isFinite(flux)||flux<0||
     !Number.isFinite(rho)||rho<0||rho>1||direction?.length!==3||
     !Array.from(direction).every(Number.isFinite)||norm(direction)<1e-11)
    throw RangeError('invalid flight conditions');
  const beam=O.unit(Array.from(direction));
  const mass=O.geometry(id).grams/1000,inv=inverse(inertia(id));
  let p=[0,0,0],v=[0,0,0],L=[0,0,0],q=[0,0,0,1];
  function loads(){
    // Geometric shadowing and every mirror encounter are recomputed in the
    // current orientation. The optical solver returns nN and nN mm about COM.
    const x=O.solve(id,unrotate(q,beam),rho,flux);
    return [mul(rotate(q,x.force),1e-9/mass),mul(rotate(q,x.torque),1e-12)];
  }
  const history=[];
  let [a,tau]=loads();
  let t=0;
  for(let n=1;;n++){
    const omega=rotate(q,matVec(inv,unrotate(q,L)));
    history.push({t,p,v,q,omega});
    if(t===duration)return history;
    const end=Math.min(n*step,duration),h=end-t;
    if(!(h>0))throw RangeError('time step is too small');
    // Optical half impulse, inertial translation and torque-free drift, then
    // the second half impulse at the new attitude. All updates allocate anew.
    v=add(v,mul(a,.5*h));
    L=add(L,mul(tau,.5*h));
    p=add(p,mul(v,h));
    q=drift(q,L,h,inv);
    [a,tau]=loads();
    v=add(v,mul(a,.5*h));
    L=add(L,mul(tau,.5*h));
    t=end;
  }
}
return {flight,inertia,rotate,unrotate,freeRotation};
})();
if(typeof module!=='undefined')module.exports=Dynamics29;
