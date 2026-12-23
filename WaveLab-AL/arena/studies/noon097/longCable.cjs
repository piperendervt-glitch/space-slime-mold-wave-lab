'use strict';
// Point-centre, frictionless, unilateral cables along an open path only.
// For unit edge rows J=(-u_i,+u_i), solve
//    q >= 0, A q >= b, q*(A q-b)=0,  A=J M^-1 J^T.
// A is tridiagonal positive definite; inactive links start new blocks.
// Position: project free coordinates onto successive tangent halfspaces.
// Velocity: project outward motion of taut links, perfectly inelastic.
// Corrections -M^-1 J^T q always have zero mass-weighted sum.
// No material strain or resolved shock. peakN = largest impulse / dt.
function create(bodies,edges){
 if(!Array.isArray(bodies)||!Array.isArray(edges)||bodies.length!==edges.length+1)
  throw Error('Expected one open chain');
 const n=edges.length,arr=()=>new Float64Array(n+1);
 const inv=arr(),L=arr(),diag=arr();
 for(let i=0;i<=n;i++){
  const b=bodies[i];
  if(!b||![b.x,b.z,b.vx,b.vz,b.mass].every(Number.isFinite)||b.mass<=0||!Number.isFinite(1/b.mass))
   throw Error('Invalid body');
  inv[i]=1/b.mass;
 }
 for(let i=0;i<n;i++){
  const [a,b,l]=edges[i];
  if(a!==i||b!==i+1||!Number.isFinite(l)||l<=0)throw Error('Expected ordered edges [i,i+1,L]');
  L[i]=l;diag[i]=inv[i]+inv[i+1];
 }
 return {bodies,n,inv,L,diag,off:arr(),x:arr(),z:arr(),nx:arr(),nz:arr(),rhs:arr(),
  q:arr(),d:arr(),enabled:new Uint8Array(n),active:new Uint8Array(n),
  peakN:0,maxErrorM:0,failed:false,tautSteps:0,maxVelocityError:0};
}
// A positive free violation seeds the active block. Drop negative multipliers
// and insert violated inactive constraints until the complementarity test passes.
// Any iteration limit is a failure, never silently accepted.
function solve(s,tol){
 const {n,enabled,active,rhs,q,d,diag,off}=s;
 for(let i=0;i<n;i++)active[i]=enabled[i]&&rhs[i]>=0?1:0;
 for(let pass=0;pass<4*n+8;pass++){
  let last=0,prev=0;
  for(let i=0;i<n;i++){
   if(!active[i]){q[i]=d[i]=last=prev=0;continue}
   const k=off[i]*last,pivot=diag[i]-off[i]*k;
   if(!(pivot>0&&Number.isFinite(pivot)))return false;
   d[i]=last=1/pivot;
   q[i]=prev=rhs[i]-k*prev;
  }
  let changed=false,next=0;
  for(let i=n-1;i>=0;i--){
   if(!active[i]){next=0;continue}
   q[i]=next=d[i]*(q[i]-off[i+1]*next);
   if(!Number.isFinite(next))return false;
   if(next<0){active[i]=0;changed=true}
  }
  if(changed)continue;
  let left=0;
  for(let i=0;i<n;i++){
   if(enabled[i]&&!active[i]&&rhs[i]-off[i]*left-off[i+1]*q[i+1]>tol){
    active[i]=1;changed=true;
   }
   left=q[i];
  }
  if(!changed)return true;
 }
 return false;
}
function fail(s,reason){s.failed=true;s.reason=reason;return false}
function project(s,dt){
 if(!(dt>0&&Number.isFinite(dt)))throw Error('Invalid dt');
 const {n,bodies:ps,x,z,nx,nz,L,inv,off,rhs,q,enabled}=s;
 if(!n||s.failed)return false;
 let scale=1,vs=1;
 for(let i=0;i<=n;i++){
  const b=ps[i];x[i]=b.x;z[i]=b.z;
  scale=Math.max(scale,Math.abs(b.x),Math.abs(b.z));
  vs=Math.max(vs,Math.abs(b.vx),Math.abs(b.vz));
 }
 if(!Number.isFinite(scale+vs))return fail(s,'non-finite state');
 const tol=1e-9+8*Number.EPSILON*scale,vtol=1e-13*vs;
 let changed=false,ready=false;
 for(let pass=0;pass<24;pass++){
  let solvePos=false;
  for(let i=0;i<n;i++){
   const a=ps[i],b=ps[i+1],dx=b.x-a.x,dz=b.z-a.z;
   const dist=Math.sqrt(dx*dx+dz*dz);
   if(!Number.isFinite(dist))return fail(s,'distance overflow');
   const u=dist?dx/dist:1,v=dist?dz/dist:0;
   nx[i]=u;nz[i]=v;
   if(i)off[i]=-inv[i]*(u*nx[i-1]+v*nz[i-1]);
   enabled[i]=1;
   rhs[i]=pass?(x[i+1]-x[i])*u+(z[i+1]-z[i])*v-L[i]:dist-L[i];
   if(rhs[i]>0)solvePos=true;
  }
  if(!solvePos&&!pass){q.fill(0);ready=true;break}
  if(!solve(s,tol*.125))return fail(s,'position solve');
  let px=0,pz=0;
  for(let i=0;i<=n;i++){
   const cx=q[i]*nx[i],cz=q[i]*nz[i];
   ps[i].x=x[i]+(cx-px)*inv[i];ps[i].z=z[i]+(cz-pz)*inv[i];
   px=cx;pz=cz;
  }
  changed=true;
  let error=0;
  for(let i=0;i<n;i++){
   const a=ps[i],b=ps[i+1],dx=b.x-a.x,dz=b.z-a.z;
   const dist=Math.sqrt(dx*dx+dz*dz),gap=dist-L[i];
   error=Math.max(error,gap);
   if(q[i]>0){
    // Bound the residual of the nonlinear position KKT equations as a
    // displacement as well as checking length. Reject rotated stale normals.
    const mismatch=Math.max(Math.abs(nx[i]-dx/dist),Math.abs(nz[i]-dz/dist));
    error=Math.max(error,-gap,q[i]*Math.max(inv[i],inv[i+1])*mismatch);
   }
  }
  if(error<=tol){ready=true;break}
 }
 if(!ready)return fail(s,'position iteration limit');
 let taut=false,solveVel=false;
 for(let i=0;i<n;i++){
  const a=ps[i],b=ps[i+1],dx=b.x-a.x,dz=b.z-a.z;
  const dist=Math.sqrt(dx*dx+dz*dz),gap=dist-L[i];
  if(!Number.isFinite(dist))return fail(s,'invalid position');
  if(gap>s.maxErrorM)s.maxErrorM=gap;
  if(gap>tol)return fail(s,'length residual');
  if(gap<0&&q[i]===0||dist===0){enabled[i]=0;continue}
  taut=true;enabled[i]=1;
  const u=dx/dist,v=dz/dist;nx[i]=u;nz[i]=v;
  if(i)off[i]=-inv[i]*(u*nx[i-1]+v*nz[i-1]);
  const speed=u*(b.vx-a.vx)+v*(b.vz-a.vz);
  if(!Number.isFinite(speed))return fail(s,'speed overflow');
  rhs[i]=speed;
  if(speed>0)solveVel=true;
 }
 if(!taut)return changed;
 s.tautSteps++;
 if(!solveVel)return changed;
 if(!solve(s,vtol*.125))return fail(s,'velocity solve');
 let ix=0,iz=0;
 for(let i=0;i<=n;i++){
  const cx=q[i]*nx[i],cz=q[i]*nz[i],b=ps[i];
  b.vx+=(cx-ix)*inv[i];b.vz+=(cz-iz)*inv[i];
  ix=cx;iz=cz;
  s.peakN=Math.max(s.peakN,q[i]/dt);
 }
 for(let i=0;i<n;i++)if(enabled[i]){
  const a=ps[i],b=ps[i+1],speed=(b.vx-a.vx)*nx[i]+(b.vz-a.vz)*nz[i];
  const err=q[i]>0?Math.abs(speed):Math.max(0,speed);
  s.maxVelocityError=Math.max(s.maxVelocityError,err);
  if(!(err<=vtol))return fail(s,'speed residual');
 }
 return changed;
}
module.exports={create,project};
