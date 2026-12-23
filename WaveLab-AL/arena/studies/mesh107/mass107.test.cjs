'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {make}=require('./mass107.cjs');
const legacy=require('../body106/geometry.cjs');
const close=(x,y,eps=1e-11)=>assert.ok(Math.abs(x-y)<=eps,`${x} != ${y} (tol ${eps})`);

test('zero extra mass preserves every Phase 106 field exactly',()=>{
 for(const opts of [{},{L_mm:24},{trim:false,wear:.2,err_um:5},{L_mm:-12,wear:.5}]){
   const a=make({...opts,extra_g:0}),b=legacy.make(opts);
   for(const k of Object.keys(b))assert.deepEqual(a[k],b[k]);
   assert.equal(a.module_g,0);
 }
});

test('5–120 mg, 24 mm offset: total mass, centre, equal inertias and clearances',()=>{
 const G=legacy.make({L_mm:24});
 for(let mg=5;mg<=120;mg++){
   const g=make({L_mm:24,extra_g:mg/1000});
   close(g.mass,.010,1e-16);
   close(g.net_g,G.net_g,0);
   close(g.module_g*4,mg/1000);
   close(g.net_g+g.plate_g+g.posts_g+g.shaft_g+g.ballFront_g+g.ballRear_g+4*g.module_g,10);
   close((g.ballFront_g-g.ballRear_g)*g.d_mm,24*(g.net_g+g.posts_g/2+g.extra_g));
   close(g.com_mm,0);
   close(g.inertia[0],g.inertia[1],1e-19);
   close(g.inertia[1],g.inertia[2],0);
   assert.ok(g.inertia[0]>G.inertia[0]);
   assert.ok(!g.netIntersectsBall&&!g.netIntersectsShaft);
   assert.ok(g.meshBallGap_mm>4.54&&g.moduleBallGap_mm>22);
   close(g.moduleEdgeGap_mm,.8);
 }
 assert.ok(make({L_mm:24,extra_g:.12}).effectiveFrontDensity_g_cm3>G.ballDensity_g_cm3);
});

test('direct sum of distinct point modules about actual centre with build errors and mass loss',()=>{
 for(const opt of [{L_mm:24,extra_g:.120,err_um:-50,wear:.02},
             {L_mm:22,extra_g:.035,radius_mm:17,trim:false},
             {L_mm:-24,extra_g:.005,wear:.007}]){
   const g=make(opt),c=g.com_mm,w=g.width_mm,d=g.d_mm,L=g.L_mm,R=g.radius_mm;
   const pm=g.plate_g*(w*w+g.hole_mm**2)/12;
   const rr=g.frameDiameter_mm/2;
   let x=2*pm+g.strand_g*w*w/6+g.frame_g*(w*w/3+rr*rr/4);
   let y=pm+g.plate_g*c*c+g.frame_g*(w*w/6+3*rr*rr/8)+
      g.strand_g*(w*w+g.filmThickness_mm**2)/12+g.net_g*(L-c)**2;
   for(const [m,len,r,mid,dy,dz] of [
    [g.shaft_g,g.shaftLength_mm,g.shaftDiameter_mm/2,0,0,0],
    [g.posts_g,Math.abs(L),g.postDiameter_mm/2,L/2,w/2,w/2]]){
      x+=m*(r*r/2+dy*dy+dz*dz);
      y+=m*(len*len/12+r*r/4+(mid-c)**2+dz*dz);
   }
   for(const [m,cen] of [[g.ballFront_g,-d],[g.ballRear_g,d]]){
      x+=.4*m*g.r_mm**2;y+=m*(.4*g.r_mm**2+(cen-c)**2);
   }
   let z=y;
   for(const [py,pz] of [[0,R],[0,-R],[R,0],[-R,0]]){
      x+=g.module_g*(py*py+pz*pz);
      y+=g.module_g*((L-c)**2+pz*pz);
      z+=g.module_g*((L-c)**2+py*py);
   }
   [x,y,z].forEach((v,i)=>close(v*1e-9,g.inertia[i],1e-19));
   close(g.mass*1000*c,L*(g.net_g+g.posts_g/2+g.extra_g)+d*(g.ballRear_g-g.ballFront_g));
   close(g.mass*1000,10-g.lost_g);
 }
});

test('mass reflection, nominal fill retained after symmetric distance error, and invalid inputs',()=>{
 const f=make({L_mm:24,extra_g:.075}),b=make({L_mm:-24,extra_g:.075});
 close(f.ballRear_g,b.ballFront_g);close(f.d_mm,b.d_mm);
 const err=make({L_mm:24,extra_g:.075,err_um:1});
 close(f.ballRear_g,err.ballRear_g);close(err.d_mm-f.d_mm,.001);
 assert.ok(err.inertia[1]>err.inertia[0]);
 assert.ok(make({L_mm:12,extra_g:.015}).netIntersectsBall);
 assert.ok(make({L_mm:4,extra_g:.015}).netIntersectsShaft);
 for(const arg of [{extra_g:-1},{extra_g:NaN},{extra_g:5},{radius_mm:0},
       {radius_mm:25.7},{radius_mm:Infinity},{trim:1},{err_um:NaN},{wear:1.1}]){
    assert.throws(()=>make(arg),RangeError);
 }
});
