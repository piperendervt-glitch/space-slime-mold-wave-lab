/* Passive routing experiment. Node only. The two-screen winner is replayed
   and audited through ClayPlate. The multi-screen calculation is a research
   extension and does not change any game or flight equations. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const Plate=require('../clay/plate.js');
const P=require('../../WaveLab-Studio/physics.js');
const {side,ghz,depth,gap,n,refl,absorb,eff}=P.defaults;
const rad=Math.PI/180,tau=2*Math.PI,wave=299.792458/ghz,d=wave/(side/4);
const tilt=Math.asin(d/2)/rad,angles=[-tilt,tilt],watts=2,halfAngleDeg=4;
const receivers=[-1,1].map(s=>[s*d/2,d,Math.sqrt(1-1.25*d*d)]);
const direct=(1-refl-absorb)*(1-eff),dif=(1-refl-absorb)*eff;
const seedList=Array.from({length:12},(_,i)=>603+i),steps=240;
const cutoff=Math.cos(rad*halfAngleDeg);
const flat=Plate.seed('flat').h;
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const port=(v,r)=>dot(v,r)>=cutoff;
const axes=i=>[[0,1,-2,-1][i%4]*d,[0,1,-2,-1][i>>2]*d];
const near=(a,b,tol=1e-11)=>assert.ok(Math.abs(a-b)<tol,a+' != '+b);
const clean=x=>Math.abs(x)<1e-13?0:x;
const rounded=x=>+x.toFixed(12);
const median=xs=>{
 const a=[...xs].sort((a,b)=>a-b),i=Math.floor(a.length/2);
 return (a[i]+a[a.length-1-i])/2;
};
function random(seed){
 let s=seed>>>0;
 return ()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296};
}
const expand=tile=>Array.from({length:512},(_,k)=>tile[(k>>8)*16+k%16]);
const cosine=[],sine=[];
for(let l=0;l<16;l++)for(let k=0;k<16;k++){
 const p=tau/4*((l%4)*(k%4)+(l>>2)*(k>>2));
 cosine.push(Math.cos(p)/4);sine.push(Math.sin(p)/4);
}
function transform(a,b,sign){
 for(let l=0;l<16;l++){
  let r=0,i=0;
  for(let k=0;k<16;k++){
   const c=cosine[l*16+k],s=sign*sine[l*16+k];
   r+=c*a[2*k]-s*a[2*k+1];i+=c*a[2*k+1]+s*a[2*k];
  }
  b[l*2]=r;b[l*2+1]=i;
 }
}
// All 16 tiles repeat one shared motif, so the modal fractions need only
// one propagation. The 16 Gaussian quadrature weights sum to Plate's hit.
function screens(count,budget){
 const fixed=budget==='fixedTotal';
 const depthMm=fixed?2*depth/count:depth,gapMm=count===1?0:fixed?gap/(count-1):gap;
 const phase=tau*(n-1)*depthMm/wave;
 const gate=Array.from({length:16},(_,k)=>{
  const [x,y]=axes(k),z=1-x*x-y*y;
  if(z<=0)return [0,0];
  const p=tau*gapMm*Math.sqrt(z)/wave;return [Math.cos(p),Math.sin(p)];
 });
 function propagate(tile){
  const a=new Float64Array(32),b=new Float64Array(32);
  for(let k=0;k<16;k++)a[2*k]=.25;
  for(let l=0;l<count;l++){
   for(let k=0;k<16;k++){
    const t=phase*tile[l*16+k],c=Math.cos(t),s=Math.sin(t);
    const u=a[2*k],v=a[2*k+1];
    a[2*k]=u*c-v*s;a[2*k+1]=u*s+v*c;
   }
   transform(a,b,-1);
   if(l===count-1)break;
   for(let k=0;k<16;k++){
    const [c,s]=gate[k],u=b[2*k],v=b[2*k+1];
    b[2*k]=u*c-v*s;b[2*k+1]=u*s+v*c;
   }
   transform(b,a,1);
  }
  const fractions=Float64Array.from({length:16},(_,k)=>b[2*k]**2+b[2*k+1]**2);
  assert.ok(fractions.reduce((s,x)=>s+x,0)<=1+1e-10);
  return fractions;
 }
 return {count,budget,depthMm,gapMm,propagate};
}
function response(angle){
 const {hit:hitW,incident}=Plate.simulate({h:flat,angle,watts});
 const modes=Array.from({length:16},(_,k)=>{
  const [dx,dy]=axes(k),weights=[0,0,0];
  for(const sx of [-1,1])for(const sy of [-1,1]){
   const x=incident[0]+(k%4===2?sx*Math.abs(dx):dx);
   const y=k>>2===2?sy*Math.abs(dy):dy,z=1-x*x-y*y;
   if(z<=0)continue;
   const dir=[x,y,Math.sqrt(z)];
   weights[0]+=+port(dir,receivers[0])/4;
   weights[1]+=+port(dir,receivers[1])/4;
   weights[2]+=.25;
  }
  return weights;
 });
 return fractions=>{
  let aW=0,bW=0,open=0;
  for(let k=0;k<16;k++){
   const m=modes[k],p=fractions[k];
   aW+=p*m[0];bW+=p*m[1];open+=p*m[2];
  }
  aW*=hitW*dif;bW*=hitW*dif;
  const outW=hitW*(direct+open*dif),scatterW=hitW*dif*Math.max(0,1-open);
  const reflectW=refl*hitW,absW=absorb*hitW;
  assert.ok(aW+bW<=outW+1e-11&&hitW<=watts);
  near(outW+reflectW+absW+scatterW,hitW);
  return {angle,aW,bW,hitW,outW,scatterW,reflectW,absW};
 };
}
const look=angles.map(response);
function evaluate(screen,tile){
 const fractions=screen.propagate(tile),[a,b]=look.map(fn=>fn(fractions));
 const desiredW=Math.min(a.aW,b.bW),leakW=Math.max(a.bW,b.aW);
 return {desiredW,leakW,score:desiredW-leakW,ports:[a,b]};
}
// Centre each mask at 50% fill and rescale if its extrema exceed [0,1].
// Equal integrated relief within each budget, regardless of the search path.
function centre(mask,l){
 let sum=0,amp=.5;
 for(let k=16*l;k<16*l+16;k++)sum+=mask[k];
 for(let k=16*l;k<16*l+16;k++)amp=Math.max(amp,Math.abs(mask[k]-sum/16));
 for(let k=16*l;k<16*l+16;k++)mask[k]=.5+(mask[k]-sum/16)*.5/amp;
}
function optimize(screen,seed){
 const {count}=screen,rng=random(seed);
 const initial=Array.from({length:16*count},()=>.5+.12*(rng()-.5));
 for(let l=0;l<count;l++)centre(initial,l);
 let tile=initial,best=evaluate(screen,tile);
 const history=[];
 function record(step,accepted){
  const {score,desiredW,leakW}=best;
  history.push({step,accepted,score:rounded(score),errorW:rounded(lookLimit-score),
   desiredW:rounded(desiredW),leakW:rounded(leakW)});
 }
 const lookLimit=dif*Math.min(...best.ports.map(p=>p.hitW));
 record(0,false);
 for(let step=1;step<=steps;step++){
  const q=tile.slice(),l=Math.floor(rng()*count),axis=rng()<.5;
  const row=Math.floor(rng()*4),mode=Math.floor(rng()*5);
  const gain=(rng()*2-1)*(.06+1.15*(1-step/steps));
  for(let k=0;k<16;k++){
   const t=axis?k%4:k>>2;
   const dh=mode<2?((t+row)%4)/3-.5:mode===2?+(t===row):
             mode===3?rng()-.5:+(rng()<.20);
   q[16*l+k]+=gain*dh;
  }
  centre(q,l);
  const trial=evaluate(screen,q),accepted=trial.score>best.score;
  if(accepted){tile=q;best=trial}
  record(step,accepted);
 }
 near(tile.reduce((s,v)=>s+v,0),count*8);
 return {seed,tile,initial,history,...best};
}
const layers=[],all=[];
let winner;
for(const budget of ['perLayer','fixedTotal'])for(const count of [1,2,4,8]){
 const sc=screens(count,budget),{depthMm,gapMm}=sc;
 const runs=seedList.map(seed=>optimize(sc,seed));
 for(const trial of runs){
  const {desiredW,leakW,score,seed,ports}=trial;
  all.push({budget,count,depthMm,gapMm,meanReliefMm:count*depthMm/2,seed,
   steps,desiredW,leakW,score,hitW:ports[0].hitW,outW:ports[0].outW,
   scatterW:ports[0].scatterW,reflectW:ports[0].reflectW,absW:ports[0].absW});
  if(count===2&&budget==='perLayer'&&(!winner||score>winner.score))winner=trial;
 }
 const powers=runs.map(r=>r.desiredW);
 layers.push({budget,count,depthMm,gapMm,seeds:runs.length,steps,
  medianW:median(powers),minW:Math.min(...powers),maxW:Math.max(...powers),
  medianLeakW:median(runs.map(r=>r.leakW))});
}
console.table(layers);
const h=expand(winner.tile),initial=expand(winner.initial);
const contrast=(desired,leak)=>desired>1e-12&&leak>1e-12?10*Math.log10(desired/leak):null;
function inspect(mask,angle,power=watts){
 const r=Plate.simulate({h:mask,angle,watts:power});
 const [aW,bW]=receivers.map(receiver=>r.rays.reduce((s,b)=>s+(port(b.dir,receiver)?b.power:0),0));
 const target=angle===0?null:angle<0?'A':'B';
 const desiredW=target===null?null:target==='A'?aW:bW;
 const leakW=target===null?null:target==='A'?bW:aW;
 near(r.out+r.reflect+r.abs+r.scatter,r.hit);
 assert.ok(aW+bW<=r.out+1e-11&&r.hit<=power+1e-11);
 const force=r.incident.map((u,i)=>1e9/299792458*(r.hit*u-r.rays.reduce((s,b)=>s+b.power*b.dir[i],0)));
 force.forEach((v,i)=>near(v,r.force[i]));
 return {angle,target,aW,bW,desiredW,leakW,hitW:r.hit,outW:r.out,scatterW:r.scatter,
  reflectW:r.reflect,absW:r.abs,contrastDb:contrast(desiredW,leakW),force:r.force};
}
const results=angles.map(a=>inspect(h,a));
console.log('winner',winner.seed,results);
// Verify the extension against the game, including leakage and energy,
// for the 12 fitted masks, multiple incidence angles and random masks.
const ref=screens(2,'perLayer'),r=random(811);
let audits=0;
for(const tile of [winner.tile,winner.initial,
 ...seedList.map(seed=>optimize(ref,seed).tile),
 ...Array.from({length:16},()=>Array.from({length:32},()=>r()))]){
 const spec=ref.propagate(tile);
 const legacy=P.spectrum(P.defaults,expand(tile)).coeff[0];
 for(let i=0;i<16;i++)near(spec[i],legacy[i]);
 for(const a of [...angles,0,34,-51,angles[0]+2]){
  const pred=response(a)(spec),actual=inspect(expand(tile),a);
  for(const k of ['aW','bW','hitW','outW','absW','scatterW','reflectW'])near(pred[k],actual[k]);
  audits++;
 }
}
const controls=[];
function add(label,mask,angle,power=watts){
 const t=inspect(mask,angle,power);
 controls.push({label,watts:power,...t});return t;
}
for(const angle of angles){
 add('trained',h,angle);
 add('initial',initial,angle);
 add('flat',flat,angle);
 add('off',h,angle,0);
 add('half',h,angle,1);
}
add('normal',h,0);
const shifted=add('shift_2deg',h,angles[0]+2);
const alias=add('ambiguous',h,angles[0]+2,watts*results[0].aW/shifted.aW);
near(alias.aW,results[0].aW);
near(alias.bW,results[0].bW);
assert.ok(results.every(t=>t.desiredW>.7&&t.leakW<.005));
// Fixed frequency and geometry, two mutually exclusive incident directions.
// Nothing transmits when incident power is zero.
for(const x of controls.filter(x=>x.label==='off'))near(x.aW+x.bW+x.outW,0);
const payload={
 name:'60 GHz・二方向の受動回折',h,initial,
 settings:{angles,watts,frequencyGHz:ghz,seed:winner.seed,steps,halfAngleDeg,receivers,
           depthMm:depth,gapMm:gap,seeds:seedList},results,history:winner.history,layers
};
function write(name,text){
 const file=path.join(__dirname,name);
 if(process.argv.includes('--check')){
  assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===text,name+' differs');
 }else fs.writeFileSync(file,text);
}
function csv(data){
 const keys=Object.keys(data[0]);
 const val=x=>typeof x==='number'?rounded(clean(x)):x;
 return [keys.join(','),...data.map(row=>keys.map(k=>val(row[k])).join(','))].join('\n')+'\n';
}
write('passive.json',JSON.stringify(payload,null,2)+'\n');
write('passive.csv',csv(controls.map(({force,...t})=>({...t,Fx_nN:force[0],Fy_nN:force[1],Fz_nN:force[2]}))));
write('layers.csv',csv(all));
console.log('parity checks',audits,'matched angle/power alias',alias.angle,controls.at(-1).watts);
