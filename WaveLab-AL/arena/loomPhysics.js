/* Elastic tension-only test rig. SI in the Hill frame of a circular orbit.
   X along track, Y orbit normal, Z radially outward. See loomPhysics.md. */
const LoomPhysics=(()=>{
'use strict';
const P=typeof FlightPhysics==='undefined'?require('../../WaveLab-Studio/physics.js'):FlightPhysics;
const mass=.010,framesPerSector=120;
function orbit(world){
 if(!['earth','sun'].includes(world))throw Error('地球または太陽を指定してください。');
 const radius=world==='earth'?P.planets.earth.R+550000:149597870700;
 const n=Math.sqrt(P.planets[world].mu/radius**3);
 return {radius,n,period:2*Math.PI/n};
}
const valid=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
function acceleration(world,point){
 if(!valid(point))throw Error('座標を確認してください。');
 const {n}=orbit(world);
 return [0,-n*n*point[1]||0,3*n*n*point[2]||0];
}
function run({world='earth',points,edges=[],refine=1,sectors=1,resume=null,stiffness=world==='earth'?1e-6:1e-10}){
 if(!Number.isInteger(sectors)||sectors<1||sectors>12)throw Error('観測区間は1〜12を指定してください。');
 // Use the original 1/12-orbit cadence even on extended runs. All snapshots
 // on a shorter run remain bit-identical, without resetting the springs.
 const {radius,n,period}=orbit(world),sectorTime=period/12,duration=sectorTime*sectors;
 if(!Array.isArray(points)||points.length<1||points.length>256||!points.every(valid)||
    !Array.isArray(edges)||edges.length>512||![1e-6,1e-8,1e-10].includes(stiffness)||![1,2,4,8].includes(refine))
  throw Error('初期位置・接続・計算刻みを確認してください。');
 const size=points.length,N=3*size,E=edges.length;
 const s=new Float64Array(2*N),tmp=s.slice(),d=s.slice(),sum=s.slice();
 const a=new Uint16Array(E),b=new Uint16Array(E),degree=new Uint16Array(size);
 const used=new Set(),restLengths=[];
 for(let k=0;k<size;k++)s.set(points[k],3*k);
 function length(q,i,j){
  const x=q[j]-q[i],y=q[j+1]-q[i+1],z=q[j+2]-q[i+2];
  return Math.sqrt(x*x+y*y+z*z);
 }
 for(let k=0;k<E;k++){
  const edge=edges[k];
  if(!Array.isArray(edge)||edge.length!==2||edge.some(i=>!Number.isInteger(i)||i<0||i>=size))
   throw Error('接続先を確認してください。');
  const [i,j]=edge,key=Math.min(i,j)*size+Math.max(i,j);
  const L=length(s,3*i,3*j);
  if(!Number.isFinite(L)||L<=0||used.has(key))throw Error('長さゼロまたは重複した接続があります。');
  used.add(key);a[k]=3*i;b[k]=3*j;degree[i]++;degree[j]++;restLengths.push(L);
 }
 // The input geometry always specifies the original unstretched lengths.
 // Only after computing these lengths do we restore the actual SI states.
 // The short training path allocates no checkpoint or configuration string.
 const full=sectors===12,lapFrames=12*framesPerSector;
 const setup=full?JSON.stringify([world,stiffness,refine,points,edges]):null;
 let lap=1;
 if(resume!=null){
  const {version,state,initialEnergy,energyError,energyScale}=resume;
  if(!full||version!==1||resume.setup!==setup||!Number.isSafeInteger(resume.lap)||resume.lap<1||
     !Number.isSafeInteger((resume.lap+1)*lapFrames)||!Array.isArray(state)||state.length!==s.length||
     !state.every(Number.isFinite)||![initialEnergy,energyError,energyScale].every(Number.isFinite)||
     energyError<0||energyScale<0)
   throw Error('紐の継続データ・周回期間・投入条件を確認してください。');
  s.set(state);lap=resume.lap+1;
 }
 // The Hessian of a taut spring is at most k*I in the edge direction
 // basis. A graph Laplacian bound controls the fastest resolved mode.
 let bound=0;
 for(const [i,j] of edges)bound=Math.max(bound,degree[i]+degree[j]);
 const K=stiffness/mass,n2=n*n;
 const frequency=3*n+Math.sqrt(K*bound);
 const subdivisions=refine*Math.max(1,Math.ceil(sectorTime*frequency/(framesPerSector*.12)));
 const step=sectorTime/(framesPerSector*subdivisions);
 const frames=[],tensions=new Float64Array(E),peaks=new Float64Array(E);
 let maxTension=0,maxStrain=0,maxRadius=0,minAltitude=Infinity;
 function derivative(q,observe){
  for(let i=0;i<N;i+=3){
   d[i]=q[N+i];d[i+1]=q[N+i+1];d[i+2]=q[N+i+2];
   d[N+i]=-2*n*q[N+i+2];
   d[N+i+1]=-n2*q[i+1];
   d[N+i+2]=2*n*q[N+i]+3*n2*q[i+2];
  }
  for(let k=0;k<E;k++){
   const i=a[k],j=b[k],x=q[j]-q[i],y=q[j+1]-q[i+1],z=q[j+2]-q[i+2];
   const L=Math.sqrt(x*x+y*y+z*z),stretch=L-restLengths[k];
   if(stretch<=0){if(observe)tensions[k]=0;continue}
   const w=K*stretch/L,ax=x*w,ay=y*w,az=z*w;
   d[N+i]+=ax;d[N+i+1]+=ay;d[N+i+2]+=az;
   d[N+j]-=ax;d[N+j+1]-=ay;d[N+j+2]-=az;
   if(observe){
    const force=stiffness*stretch;
    tensions[k]=force;
    peaks[k]=Math.max(peaks[k],force);
    maxTension=Math.max(maxTension,force);
    maxStrain=Math.max(maxStrain,stretch/restLengths[k]);
   }
  }
 }
 // A derivative at the current accepted state is already available.
 function advance(){
  for(let i=0;i<2*N;i++){sum[i]=d[i];tmp[i]=s[i]+d[i]*step*.5}
  derivative(tmp,false);
  for(let i=0;i<2*N;i++){sum[i]+=2*d[i];tmp[i]=s[i]+d[i]*step*.5}
  derivative(tmp,false);
  for(let i=0;i<2*N;i++){sum[i]+=2*d[i];tmp[i]=s[i]+d[i]*step}
  derivative(tmp,false);
  for(let i=0;i<2*N;i++)s[i]+=step/6*(sum[i]+d[i]);
  derivative(s,true);
 }
 // Compare to the invariant at launch, not to the last lap boundary.
 let initialEnergy=resume?.initialEnergy??0,energyError=resume?.energyError??0,energyScale=resume?.energyScale??0;
 function save(frame){
  const pos=[],vel=[];
  let speed2=0,y2=0,z2=0,springEnergy=0;
  for(let i=0;i<N;i+=3){
   const x=s[i],y=s[i+1],z=s[i+2],vx=s[N+i],vy=s[N+i+1],vz=s[N+i+2];
   pos.push([x,y,z]);vel.push([vx,vy,vz]);
   maxRadius=Math.max(maxRadius,Math.sqrt(x*x+y*y+z*z));
   minAltitude=Math.min(minAltitude,Math.hypot(x,y,radius+z)-P.planets[world].R);
   speed2+=vx*vx+vy*vy+vz*vz;y2+=y*y;z2+=z*z;
  }
  for(const f of tensions)springEnergy+=.5*f*f/stiffness;
  const kinetic=.5*mass*speed2,c=.5*mass*n2;
  const energy=kinetic+springEnergy+c*(y2-3*z2);
  if(!Number.isFinite(energy))throw Error('計算できる範囲を超えました。');
  if(!frame&&!resume)initialEnergy=energy;
  energyError=Math.max(energyError,Math.abs(energy-initialEnergy));
  energyScale=Math.max(energyScale,kinetic+springEnergy+c*(y2+3*z2));
  const time=frame===lapFrames?lap*period:(lap-1)*period+sectorTime*frame/framesPerSector;
  frames.push({time,points:pos,velocities:vel,
    tensions:Array.from(tensions),peakTensions:Array.from(peaks),energy,kinetic,springEnergy});
  peaks.set(tensions);
 }
 derivative(s,true);save(0);
 for(let frame=1;frame<=framesPerSector*sectors;frame++){
  for(let j=0;j<subdivisions;j++)advance();
  save(frame);
 }
 const nextLap=full?Object.freeze({version:1,setup,lap,state:Object.freeze(Array.from(s)),
   initialEnergy,energyError,energyScale}):null;
 return {world,frames,period,duration,sectors,radius,n,step,subdivisions,restLengths,lap,resume:nextLap,
   stiffness,mass,maxTension,maxStrain,maxRadius,minAltitude,extentRatio:maxRadius/radius,
   fastSpring:world==='sun'&&E>0&&stiffness>1e-10,
   energyError,energyScale,energyDrift:energyScale?energyError/energyScale:0};
}
return {run,acceleration};
})();
if(typeof module!=='undefined')module.exports=LoomPhysics;
