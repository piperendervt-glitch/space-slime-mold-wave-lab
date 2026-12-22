/* Instantaneous flight readout. Project inertial vectors onto the current
   reference orbit's along-track, normal, and outward radial axes. */
const MotionCore=(()=>{
'use strict';
const P=typeof FlightPhysics!=='undefined'?FlightPhysics:require('./physics.js');
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
function angleDeg(a,b){
 const x=Math.hypot(...a),y=Math.hypot(...b);
 if(!x||!y)return null;
 const u=a.map(v=>v/x),v=b.map(w=>w/y);
 return Math.atan2(P.len(P.cross(u,v)),dot(u,v))*180/Math.PI
}
function sample(env,row){
 const {c,n,r,planet}=env,{t,d,v,q,w}=row;
 const cos=Math.cos(n*t),sin=Math.sin(n*t);
 function orbit([x,y,z],scale){
  return [(cos*x-sin*z)*scale,y*scale,(sin*x+cos*z)*scale]
 }
 // Retain small differences directly, even for millimetres at one au.
 // These are projected inertial velocities, not derivatives in a rotating frame.
 const offset=orbit(d,1000),relative=orbit(v,1000); // mm, mm/s
 const reference=[n*r,0,0],actual=reference.map((u,i)=>u+relative[i]/1000); // m/s
 const distance=P.len(offset),speed=P.len(actual),relativeSpeed=P.len(relative);
 const rate=distance?dot(offset,relative)/distance:null; // mm/s, positive when separating
 const solar=orbit(row.Fsolar,1e9),beam=orbit(row.Fbeam,1e9);
 const drag=orbit(row.Fdrag,1e9),force=orbit(row.F,1e9); // nN, excludes central gravity
 const angle=angleDeg(solar,beam);

 // Ask the same solver for gravity alone. It computes the small tidal term
 // without subtracting rounded planetary accelerations at large radii.
 // Disabling gravity on the craft leaves the reference on its circular orbit.
 const gravityOnly={...env,c:{...c,solar:false,beam:false,drag:false,gg:false}};
 const gravity=orbit(P.loads(gravityOnly,t,d,v,q,w).a,1e6); // µm/s² relative to reference
 const accel=gravity.map((g,i)=>g+force[i]/c.mass); // nN / g = µm/s²
 const position=orbit(d,1);position[2]+=r;
 const radius=P.len(position);
 const gravityActual=c.gravity&&c.gravScale&&radius
  ?position.map(x=>-planet.mu*c.gravScale*x*1e6/(radius**3)):[0,0,0]; // µm/s²
 return {offset,relative,actual,reference,force,solar,beam,drag,gravity,accel,
  rate,distance,speed,relativeSpeed,angle,gravityActual}
}
return {sample}
})();
if(typeof module!=='undefined')module.exports=MotionCore;
