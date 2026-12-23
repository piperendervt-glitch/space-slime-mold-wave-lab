'use strict';
// Planar SI, point anchors at cell centres. Straight, flexible, unilateral,
// inextensible cables, with any lumped tether mass included in body.mass.
// Call once after a full free step. No length spring or tangential friction.
// Position projection uses the mass metric and Dykstra's per-edge corrections.
// Velocity projection removes only separating normal speed at the active limits
// (zero restitution). peakN = largest edge impulse / dt, a step-average estimate,
// not the instantaneous shock or a material-strength prediction.
function create(bodies,edges){
 if(!Array.isArray(bodies)||!Array.isArray(edges))throw Error('Expected bodies and edges');
 for(const b of bodies)if(![b.x,b.z,b.vx,b.vz,b.mass].every(Number.isFinite)||b.mass<=0)throw Error('Invalid body');
 const seen=new Set();
 const links=edges.map(([i,j,L])=>{
  if(!Number.isInteger(i)||!Number.isInteger(j)||i===j||!bodies[i]||!bodies[j]||
   !Number.isFinite(L)||L<=0)throw Error('Invalid cable');
  const key=Math.min(i,j)+':'+Math.max(i,j);
  if(seen.has(key))throw Error('Duplicate cable');seen.add(key);
  const a=bodies[i],b=bodies[j],fa=b.mass/(a.mass+b.mass),fb=a.mass/(a.mass+b.mass);
  return {a,b,L,L2:L*L,fa,fb,mu:fa*a.mass,rx:0,rz:0,nx:0,nz:0,p:0};
 });
 return {links,active:new Array(links.length),peakN:0,maxErrorM:0,failed:false,tautSteps:0};
}
function project(state,dt){
 if(!(dt>0&&Number.isFinite(dt)))throw Error('Invalid dt');
 const links=state.links,n=links.length,active=state.active;
 if(n===0)return false;
 let changed=false,converged=false;
 // Iterate over all links, since one tautened link can tighten its neighbour.
 for(let iter=0;iter<160;iter++){
  let settled=true;
  for(let k=0;k<n;k++){
   const e=links[k],a=e.a,b=e.b;
   const ux=iter?e.rx:0,uz=iter?e.rz:0;
   const x=b.x-a.x+ux,z=b.z-a.z+uz,d2=x*x+z*z;
   let rx=0,rz=0;
   if(d2>e.L2){
    const d=Math.sqrt(d2),f=(d-e.L)/d;rx=x*f;rz=z*f;
   }
   e.rx=rx;e.rz=rz;
   const dx=rx-ux,dz=rz-uz;
   if(dx===0&&dz===0)continue;
   changed=true;
   const tol=2e-8+1e-12*e.L+2e-15*(Math.abs(a.x)+Math.abs(a.z));
   if(dx*dx+dz*dz>tol*tol)settled=false;
   a.x+=e.fa*dx;a.z+=e.fa*dz;b.x-=e.fb*dx;b.z-=e.fb*dz;
  }
  if(n===1||settled){converged=true;break}
 }
 if(!converged)state.failed=true;
 let m=0;
 for(let k=0;k<n;k++){
  const e=links[k],a=e.a,b=e.b,x=b.x-a.x,z=b.z-a.z,d2=x*x+z*z;
  if(!(d2>=0&&Number.isFinite(d2))){state.failed=true;continue}
  if(d2<e.L2&&e.rx===0&&e.rz===0)continue;
  const d=Math.sqrt(d2),error=d-e.L;
  if(error>state.maxErrorM)state.maxErrorM=error;
  const tol=8e-8+4e-12*e.L+8e-15*(Math.abs(a.x)+Math.abs(a.z));
  if(error>tol)state.failed=true;
  if(error < -tol||d===0)continue;
  e.nx=x/d;e.nz=z/d;e.p=0;active[m++]=e;
 }
 if(!m)return changed;
 state.tautSteps++;
 // Accumulate *non-negative* impulses so that a correction induced by a
 // neighbouring edge can be released. Isolated links solve in one pass.
 const relax=m<=1?1:m<=3?1.10:m<=5?1.26:1.4;
 converged=false;
 for(let iter=0;iter<160;iter++){
  let settled=true;
  for(let k=0;k<m;k++){
   const e=active[k],a=e.a,b=e.b;
   const outward=(b.vx-a.vx)*e.nx+(b.vz-a.vz)*e.nz;
   const p=Math.max(0,e.p+(iter?relax:1)*outward),dp=p-e.p;
   if(!Number.isFinite(p)){state.failed=true;return changed}
   if(dp===0)continue;
   if(Math.abs(dp)>1e-12)settled=false;
   e.p=p;
   const dx=dp*e.nx,dz=dp*e.nz;
   a.vx+=e.fa*dx;a.vz+=e.fa*dz;b.vx-=e.fb*dx;b.vz-=e.fb*dz;
  }
  if(m===1||settled){converged=true;break}
 }
 if(!converged)state.failed=true;
 for(let i=0;i<m;i++){
  const e=active[i],force=e.mu*e.p/dt;
  if(force>state.peakN)state.peakN=force;
 }
 return changed;
}
module.exports={create,project};
