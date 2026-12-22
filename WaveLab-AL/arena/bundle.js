/* Multiple unconnected steady radial strings. SI except lineMg (mg/m).
   Only internal tension and optional local range data are used here. */
const Bundle=(()=>{
'use strict';
const T=typeof Tether==='undefined'?require('./tether.js'):Tether;
const independent=1e-12,floor=1e-14,biasPPM=10,rangeNoise=1e-6;

// Two ranges determine both the common radius and the unknown opening
// angle. This relies on straight, co-radial, equal-length, equal-radius
// strings. Do not use when the two endpoint ranges are indistinguishable.
function triangulate(outer,inner,length,reference){
 if(![outer,inner,length,reference].every(v=>v>0&&Number.isFinite(v)))throw Error('端点の距離を確認してください。');
 const diff=outer-inner;
 if(diff<=0)return null;
 return length*(outer+inner)/(2*diff)-reference;
}
function sample({world='earth',length=1000,count=11,radial=10,phase=0,lineMg=0,
                 strands=4,spacing=1000}={}){
 if(!Number.isInteger(count)||count<2||count>101||!Number.isInteger(strands)||strands<1||strands>64||
    !Number.isFinite(spacing)||spacing<=0)throw Error('鎖の本数・個体数・間隔を確認してください。');
 const c=T.sample({world,length,count,radial,phase,lineMg});
 const {reference,nominal,peak,signal,estimate,omega2,errorPerPPM}=c;
 const radius=reference+radial,span=(strands-1)*spacing;
 if(span>=2*Math.PI*reference)throw Error('鎖の配置が 1 周を超えます。');
 const positions=Array.from({length:strands},(_,index)=>{
  const arc=(index-(strands-1)/2)*spacing;
  return {index,arc,angle:(arc+phase)/reference};
 });
 const slope=-nominal*1e-6/errorPerPPM;
 const noise=Math.hypot(independent/Math.sqrt(strands),floor);
 const sigmaR=noise/Math.abs(slope);
 const sigmaSingle=Math.hypot(independent,floor)/Math.abs(slope);
 const systematicR=peak*biasPPM*1e-6/Math.abs(slope);
 let geometry=null;
 if(strands>=2){
  const chord=2*Math.sin(spacing/(2*reference));
  const outer=(radius+length/2)*chord,inner=(radius-length/2)*chord;
  // Stable nominal derivatives. Inversion itself sees only the two ranges.
  const diff=length*chord,gap=(outer+inner)/2;
  const resolved=diff>5*Math.SQRT2*rangeNoise;
  geometry={outer,inner,gap,change:radial*chord,diff,resolved,rangeNoise,
   estimate:triangulate(outer,inner,length,reference),
   sigmaR:rangeNoise*length*Math.hypot(outer,inner)/(diff*diff),
   knownAngleSigma:rangeNoise/(Math.SQRT2*chord),knownAngleEstimate:gap/chord-reference};
 }
 const omega=Math.sqrt(omega2);
 return {world,length,count,radial,phase,lineMg,strands,spacing,reference,radius,positions,
  totalCount:strands*count,mass:strands*c.mass,peak,nominal,signal,estimate,slope,
  snr:Math.abs(signal)/noise,noise,independent,floor,biasPPM,systematicR,sigmaR,sigmaSingle,
  gain:sigmaSingle/sigmaR,span,geometry,omega,period:2*Math.PI/omega};
}
// Analytic steady circular motion, not a stability or deployment solver.
// The angular speed is from the distributed-mass force balance of Tether.
function propagate(sample,t=0){
 if(!Number.isFinite(t))throw Error('時間を確認してください。');
 const {radius,length,positions,omega}=sample;
 return positions.map(({index,angle})=>{
  const theta=angle+omega*t,s=Math.sin(theta),c=Math.cos(theta);
  const point=r=>[r*s,r*c];
  return {index,theta,center:point(radius),outer:point(radius+length/2),inner:point(radius-length/2),
          velocity:[omega*radius*c,-omega*radius*s]};
 });
}
return {sample,triangulate,propagate};
})();
if(typeof module!=='undefined')module.exports=Bundle;
