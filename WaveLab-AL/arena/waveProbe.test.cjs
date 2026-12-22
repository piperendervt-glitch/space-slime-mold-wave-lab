/* Direct checks of the optical probe. No browser, GPU or external files. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const W=require('./waveProbe.js'),C=require('../clay/plate.js');
const P=require('../../WaveLab-Studio/physics.js');
const TAU=2*Math.PI,k=TAU*P.defaults.ghz/299.792458;
const near=(a,b,eps=1e-10)=>assert.ok(Math.abs(a-b)<=eps,a+' != '+b);
const shapes=['flat','blaze','random'].map(name=>C.seed(name,603).h);
const reverse=h=>h.slice(256).concat(h.slice(0,256));
const out=['angle_deg,incident_x,incident_z,hit_W,transmitted_W,reflected_W,absorbed_W,unresolved_W,Fx_nN,Fy_nN,Fz_nN,relative_E_gap_real,relative_E_gap_imag'];
const at=(f,x,y,z)=>{const i=2*(x+f.nx*(y+f.ny*z));return [f.amp[i],f.amp[i+1]]};
let worstPower=0,worstForce=0,compat=0,sweeps=0;
for(const [id,h] of shapes.entries()){
 const copy=h.slice();
 for(let angle=0;angle<=360;angle++){
  const a=angle*TAU/360;
  const r=W.simulate({h,angle});
  sweeps++;
  near(r.incident[0],Math.sin(a));near(r.incident[1],0);near(r.incident[2],Math.cos(a));
  assert.ok(r.hit>=0&&r.hit<=2);
  assert.ok([r.abs,r.out,r.scatter,r.reflect].every(v=>Number.isFinite(v)&&v>=0));
  near(r.reflect,r.hit*.08);
  near(r.abs,r.hit*.08);
  const loss=r.hit-r.out-r.reflect-r.scatter-r.abs;
  worstPower=Math.max(worstPower,Math.abs(loss));near(loss,0);
  assert.ok(Math.hypot(...r.force)<=2*r.hit*1e9/299792458+1e-11);
  for(const ray of r.rays){
   assert.ok(ray.power>0);
   near(Math.hypot(...ray.dir),1);
   assert.equal(Math.sign(ray.dir[2]),ray.k===16?-r.side:r.side);
  }
  for(let j=0;j<3;j++){
   const sum=r.rays.reduce((s,ray)=>s+ray.power*ray.dir[j],0);
   const expected=(r.hit*r.incident[j]-sum)*1e9/299792458;
   worstForce=Math.max(worstForce,Math.abs(r.force[j]-expected));
   near(r.force[j],expected);
   if(id===0)near(r.force[j],(r.abs+(j===2?2*r.reflect:0))*r.incident[j]*1e9/299792458);
  }
  const signed=angle>180?angle-360:angle;
  if(Math.abs(signed)<=60){
   const old=C.simulate({h,angle:signed});
   for(const key of ['hit','abs','out','reflect','scatter','force','torque','incident','spot','rays'])
    assert.deepEqual(r[key],old[key]);
   compat++;
  }
  if(angle===90||angle===270){
   assert.equal(r.hit,0);assert.equal(r.side,0);assert.equal(r.rays.length,0);
   assert.equal(Math.hypot(...r.force),0);
  }
  if(angle===360)assert.deepEqual(r,W.simulate({h,angle:0}));
  const flip=W.simulate({h:reverse(h),angle:180-angle});
  near(r.hit,flip.hit);near(r.out,flip.out);near(r.scatter,flip.scatter);
  for(let j=0;j<3;j++)near(r.force[j],(j===2?-1:1)*flip.force[j]);
  if(id===1&&angle%10===0){
   const field=W.field({h,angle});
   out.push([angle,r.incident[0],r.incident[2],r.hit,r.out,r.reflect,r.abs,r.scatter,...r.force,
     ...at(field,31,31,16)].map(v=>Math.abs(v)<1e-13?0:+v.toPrecision(9)).join(','));
  }
 }
 assert.deepEqual(h,copy);
}
const h=shapes[2];
for(const cfg of [{angle:NaN},{watts:-.1},{watts:6},{h:h.slice(0,511)},{h:h.map(()=>2)}]){
 for(const method of [W.simulate,W.field])assert.throws(()=>method({h,...cfg}));
}
for(const angle of [0,59.5,90,144,180,270,325.2]){
 assert.equal(W.simulate({h,angle,watts:0}).hit,0);
 const dark=W.field({h,angle,watts:0});assert.equal(dark.peak,0);assert.ok(!dark.amp.some(x=>x!==0));
 const f=W.field({h,angle}),b=W.field({h:reverse(h),angle:180-angle});
 assert.equal(f.amp.length,64*64*33*2);
 assert.ok(f.amp.every(Number.isFinite));
 if(angle===90||angle===270){assert.equal(f.peak,0);continue}
 const layer=2*f.nx*f.ny;
 let diff=0;
 for(let z=0;z<f.nz;z++)for(let i=0;i<layer;i++){
  diff=Math.max(diff,Math.abs(f.amp[z*layer+i]-b.amp[(f.nz-1-z)*layer+i]));
 }
 near(diff,0,5e-7);
 const power=j=>{
  const z=f.side>0?j:f.nz-1-j;
  return f.amp.subarray(z*layer,(z+1)*layer).reduce((sum,x)=>sum+x*x,0);
 };
 // Phase-only screens + lossy constant, evanescent decay and aperture truncation
 // cannot increase the discrete L2 norm. This is not an absolute wattmeter.
 const p0=power(8);
 for(let j=9;j<33;j++)assert.ok(power(j)<=p0*1.000001);
}
const ref=W.field({h,angle:30});
const half=W.field({h,angle:30,watts:.5});
for(let i=0;i<ref.amp.length;i++)near(half.amp[i],ref.amp[i]*.5);
assert.deepEqual(W.field({h,angle:360}).amp,W.field({h,angle:0}).amp);
const u=Math.sin(Math.PI/6),w=Math.cos(Math.PI/6);
const p=(x,y,z)=>[Math.sqrt(w)*Math.exp(-((x*w-z*u)**2+y*y)/(4*21*21)),k*(x*u+z*w)];
function phaseAt(x,y,screen){
 const i=(x>>2),j=(y>>2);
 return h[screen*256+16*((i>>2)+4*(j>>2))+(i&3)+4*(j&3)]*k*.7*3.2;
}
for(const [x,y,z] of [[28,30,0],[7,42,4],[37,25,8]]){
 const [a,b]=at(ref,x,y,z);
 let [amp,phase]=p((x-31.5)*.8,(y-31.5)*.8,(z-16)*.35);
 if(z===8){amp*=Math.sqrt(.84);phase+=phaseAt(x,y,0)}
 near(a,amp*Math.cos(phase),1e-7);near(b,amp*Math.sin(phase),1e-7);
}

// Independent direct DFT at selected observation points. Input plane was
// sampled above. Check both propagations and the second phase operation.
function direct(field,start,end,x,y){
 const size=128,depth=.35*(end-start);
 const d=TAU/(size*.8),aa=new Float64Array(128*64*2);
 for(let y0=0;y0<64;y0++)for(let m=0;m<128;m++)for(let x0=0;x0<64;x0++){
  const index=2*(x0+64*(y0+64*start));
  const a=field.amp[index],b=field.amp[index+1];
  const phase=TAU*m*(x-x0)/size,c=Math.cos(phase),s=Math.sin(phase),q=2*(m+128*y0);
  aa[q]+=a*c-b*s;aa[q+1]+=a*s+b*c;
 }
 let re=0,im=0;
 for(let m=0;m<size;m++)for(let n=0;n<size;n++){
  let r=0,i=0;
  for(let y0=0;y0<64;y0++){
   const q=2*(m+128*y0),a=aa[q],b=aa[q+1],phase=TAU*n*(y-y0)/size;
   r+=a*Math.cos(phase)-b*Math.sin(phase);
   i+=a*Math.sin(phase)+b*Math.cos(phase);
  }
  const g=k*k-d*d*((m>64?m-128:m)**2+(n>64?n-128:n)**2);
  const amp=g>=0?1:Math.exp(-Math.sqrt(-g)*depth);
  const phase=(g>=0?Math.sqrt(g)*depth:0)+(end===24?phaseAt(x,y,1):0);
  re+=amp*(r*Math.cos(phase)-i*Math.sin(phase))/(size*size);
  im+=amp*(r*Math.sin(phase)+i*Math.cos(phase))/(size*size);
 }
 const got=at(field,x,y,end);
 near(got[0],re,2e-7);near(got[1],im,2e-7);
 return Math.hypot(got[0]-re,got[1]-im);
}
const err=Math.max(direct(ref,8,9,17,57),direct(ref,8,16,29,33),
 direct(ref,8,24,36,19),direct(ref,24,32,43,31));
const csv=out.join('\n')+'\n',file=path.join(__dirname,'waveProbe.csv');
if(process.argv.includes('--check'))assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv);
else fs.writeFileSync(file,csv);
console.log('PASS',sweeps,'load tests,',compat,'legacy matches. Max power and force residuals',
 worstPower,'W,',worstForce,'nN. DFT error',err);
