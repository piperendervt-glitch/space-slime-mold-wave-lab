'use strict';
// 1D scalar, monochromatic transfer used in WaveLab-AL/manufacture.py.
// One classifier per aperture, using two equal-gain point receivers. No voltage calibration.
const fs=require('node:fs'),path=require('node:path');
const rad=Math.PI/180;
function amp(part,theta,phase,c=343,dx=0,z=90,shift=0){
 if(part==='plate')return 0;
 const k=2*Math.PI*40/c,ang=theta*rad;
 let a=0,b=0;
 for(let i=0;i<90;i++){
   if(part==='slots'&&(i<10||i>=80||i%20<10))continue;
   const x=(i-44.5)*.8+shift;
   const r=Math.hypot(500*Math.sin(ang)-x,500*Math.cos(ang));
   for(const side of [-1,1]){
     const d=Math.hypot(x-10*side-dx,z),f=k*(r+d)+(side>0?phase*rad:0);
     a+=Math.cos(f)/(d*r);b+=Math.sin(f)/(d*r);
   }
 }
 return Math.hypot(a,b);
}
function choose(part){
 const angles=Array.from({length:36},(_,i)=>2*i);
 let best={margin:-Infinity};
 for(const A of angles)for(const B of angles){
   if(Math.abs(A-B)<4)continue;
   const m0=amp(part,A,0)-amp(part,B,0),m180=amp(part,B,180)-amp(part,A,180);
   const margin=Math.min(m0,m180);
   if(margin>best.margin)best={A,B,margin,m0,m180};
 }
 return best;
}
function test(part,pair){
 let seed=100301;
 const rnd=a=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return a*(seed/2147483648-1)};
 let hits=0,ties=0,worst=Infinity;const rows=[];
 for(let i=0;i<128;i++){
   const c=343+rnd(3),dx=rnd(1),z=90+rnd(2),shift=rnd(.4),a=pair.A+rnd(1),b=pair.B+rnd(1);
   const gainA=1+rnd(.05),gainB=1+rnd(.05);
   for(const nominalPhase of [0,180]){
     const phase=nominalPhase+rnd(10);
     const A=gainA*amp(part,a,phase,c,dx,z,shift),B=gainB*amp(part,b,phase,c,dx,z,shift);
     const margin=nominalPhase===0?A-B:B-A;
     if(margin>0)hits++;if(margin===0)ties++;
     worst=Math.min(worst,margin);
     rows.push({part,i,c_m_s:c,sourceX_mm:dx,sourceZ_mm:z,maskX_mm:shift,A_deg:a,B_deg:b,gainA,gainB,nominalPhase,phase,amplitudeA:A,amplitudeB:B,margin});
   }
 }
 return {part,pair,n:rows.length,hits,ties,worst,rows};
}
if(require.main===module){
 const slots=choose('slots'),none=choose('none');
 const all=[test('slots',slots),test('none',slots),test('plate',slots),test('none',none)];
 const details=all.flatMap(({rows},i)=>rows.map(q=>({group:i,...q})));
 const sum=all.map(({rows,...x})=>x);
 fs.writeFileSync(path.join(__dirname,'wave40.json'),JSON.stringify(sum,null,2)+'\n');
 fs.writeFileSync(path.join(__dirname,'103-wave40.csv'),[Object.keys(details[0]),...details.map(Object.values)].map(x=>x.join(',')).join('\n')+'\n');
 console.log(sum.map(x=>[x.part,x.pair.A,x.pair.B,x.hits,x.ties,x.worst]));
}
module.exports={amp,choose,test};
