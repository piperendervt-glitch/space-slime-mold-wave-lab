'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {make}=require('./geometry.cjs');
function close(x,y,t=1e-11){assert.ok(Math.abs(x-y)<=t,[x,y,t].join(' '))}
test('mass, centering and trim hold over the intended range in either orientation',()=>{
 for(const L_mm of [0,-24,-2,2,4,8,12,16,20,24,28]){
  for(const trim of [true,false]){
   const a=make({L_mm,trim});
   close(a.mass,.01,1e-16);
   close(a.plate_g+a.ballFront_g+a.ballRear_g+a.shaft_g+a.net_g+a.posts_g,10);
   close(a.com_mm*10,L_mm*(a.net_g+a.posts_g/2)+(a.ballRear_g-a.ballFront_g)*a.d_mm);
   assert.ok(a.inertia.every(x=>x>0));
   close(a.inertia[1],a.inertia[2],1e-20);
   if(trim){close(a.com_mm,0);close(a.inertia[0],a.inertia[1],1e-19)}
   else{
    close(a.d_mm,51.2/Math.sqrt(12));close(a.ballFront_g,a.ballRear_g);
    assert.ok(a.inertia[1]<a.inertia[0]);
   }
  }
 }
});
test('independent 60-cell plate plus component-wise parallel-axis sum around actual centre',()=>{
 for(const u of [{L_mm:4},{L_mm:24,trim:false},{L_mm:-12,err_um:5,wear:.02}]){
  const a=make(u),w=a.width_mm,c=a.com_mm,d=a.d_mm,h=w/8;
  let x=0,y=0,n=0;
  for(let i=0;i<8;i++)for(let j=0;j<8;j++){
   if([3,4].includes(i)&&[3,4].includes(j))continue;
   n++;
   x+=(h*h/6+((i-3.5)*h)**2+((j-3.5)*h)**2)*5/60;
   y+=(h*h/12+((j-3.5)*h)**2+c*c)*5/60;
  }
  assert.equal(n,60);
  for(const [m,z] of [[a.ballFront_g,-d],[a.ballRear_g,d]]){
    const base=.4*m*a.r_mm**2;
    x+=base;y+=base+m*(z-c)**2;
  }
  for(const [m,len,r,cen,dy,dz] of [
   [a.shaft_g,a.shaftLength_mm,a.shaftDiameter_mm/2,0,0,0],
   [a.posts_g,Math.abs(a.L_mm),a.postDiameter_mm/2,a.L_mm/2,w/2,w/2]]){
    x+=m*(r*r/2+dy*dy+dz*dz);
    y+=m*(len*len/12+r*r/4+(cen-c)**2+dz*dz);
  }
  const r=a.frameDiameter_mm/2;
  x+=a.frame_g*(w*w/3+r*r/4)+a.strand_g*w*w/6;
  y+=a.frame_g*(w*w/6+3*r*r/8)+a.strand_g*(w*w+a.filmThickness_mm**2)/12+a.net_g*(a.L_mm-c)**2;
  close(a.inertia[0],x*1e-9,1e-19);
  close(a.inertia[1],y*1e-9,1e-19);
 }
});
test('reflection swaps fill, distance error breaks equality and wear loses mass on the +X side',()=>{
 const f=make({L_mm:24}),b=make({L_mm:-24});
 close(f.ballFront_g,b.ballRear_g);
 close(b.ballFront_g,f.ballRear_g);
 close(f.d_mm,b.d_mm);
 const a=make({L_mm:24,err_um:1}),w=make({L_mm:24,wear:.01});
 close(a.d_mm-f.d_mm,.001);
 close(a.ballRear_g,f.ballRear_g);
 assert.ok(a.inertia[1]>a.inertia[0]);
 close(w.mass,f.mass-.01*f.ballRear_g*.001);
 close(w.com_mm*w.mass*1000,-.01*f.ballRear_g*f.d_mm);
});
test('geometric interference and validity checks',()=>{
 assert.ok(make({L_mm:4}).netIntersectsShaft);
 for(const L_mm of [12,16,-12,-16])assert.ok(make({L_mm}).netIntersectsBall);
 assert.ok(!make({L_mm:24}).netIntersectsBall);
 for(const params of [{L_mm:NaN},{err_um:Infinity},{trim:1},{wear:-.1},{wear:1.1}])
   assert.throws(()=>make(params),RangeError);
});
