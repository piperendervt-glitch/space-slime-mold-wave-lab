/* 60 GHz, +Z entrance, two phase screens. See fieldBank.md. */
'use strict';
const W=require('./waveProbe.js'),C=require('../clay/plate.js');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const train=Array.from({length:13},(_,i)=>5*i-30);
const test=Array.from({length:12},(_,i)=>5*i-27.5);
const outer=[-42.5,-37.5,37.5,42.5],angles=[...train,...test,...outer];
const ids=['flat','lens','ring','blaze','wave','random','learned'];
const names=['平板','レンズ','同心円','階段','波形','乱数','探索形状'];
const zero=Array(256).fill(0);
const seed=id=>C.seed(id,603).h.slice(0,256).concat(zero);
const actions=['平坦','−X 強','＋X 強','−X 弱','＋X 弱','−X 中','＋X 中'].map((name,i)=>{
 const level=[0,1,1,.36,.36,.67,.67][i];
 return {name,h:zero.map((_,j)=>level*((i&1)?j%4:3-j%4)/3)};
});
function read(h,angle){
 const f=W.field({h,angle,watts:2});
 assert.equal(f.side,1);
 const s=Array(16).fill(0);
 for(let y=0;y<64;y++)for(let x=0;x<64;x++){
  const i=2*((16*64+y)*64+x);
  s[(y>>4)*4+(x>>4)]+=(f.amp[i]**2+f.amp[i+1]**2)/256;
 }
 assert(s.every(v=>v>=0&&Number.isFinite(v)));
 return s;
}
const withExit=(h,a)=>h.slice(0,256).concat(a.h);
function cases(h,angle){
 return actions.map(a=>W.simulate({h:withExit(h,a),angle,watts:2}));
}
const quick=process.argv.includes('--quick');
const check=quick||process.argv.includes('--check');
const columns=['shape','split','angle_deg','action','hit_W','absorbed_W','transmitted_W',
 'reflected_W','unresolved_W','Fx_nN','Fy_nN','Fz_nN','power_residual_W','momentum_residual_nN',
 'sensor_max_change','action_field_rechecked'];
const csv=[columns.join(',')];
let maxPower=0,maxMomentum=0,fields=0;
function verify(id,angle,index,r,s,other){
 const partition=train.includes(angle)?'train':test.includes(angle)?'test':'outer';
 const loss=r.hit-r.abs-r.out-r.reflect-r.scatter;
 assert(r.hit>0&&r.hit<=2);
 assert([r.abs,r.out,r.reflect,r.scatter].every(v=>v>=0&&Number.isFinite(v)));
 assert(Math.abs(loss)<1e-11);
 for(const ray of r.rays){
  assert(ray.power>0&&Math.abs(Math.hypot(...ray.dir)-1)<1e-11);
 }
 const residual=Math.hypot(...r.force.map((f,j)=>{
  const out=r.rays.reduce((v,b)=>v+b.power*b.dir[j],0);
  return f-(r.incident[j]*r.hit-out)*1e9/299792458;
 }));
 assert(residual<1e-10);
 assert(Math.hypot(...r.force)<=2*r.hit*1e9/299792458+1e-11);
 maxPower=Math.max(maxPower,Math.abs(loss));maxMomentum=Math.max(maxMomentum,residual);
 if(other){
  assert.deepEqual(other,s);
  if(index!==0)fields++;
 }
 const change=other?Math.max(...s.map((v,i)=>Math.abs(v-other[i]))):null;
 csv.push([id,partition,angle,index,r.hit,r.abs,r.out,r.reflect,r.scatter,...r.force,loss,residual,
  change,Number(!!other)].map(v=>typeof v==='number'?+v.toPrecision(12):v).join(','));
}
function samples(id,h){
 return angles.map(angle=>{
  const states=cases(h,angle),{hit,abs}=states[0],s=read(h,angle);
  for(const [i,r] of states.entries()){
   assert.equal(r.hit,hit);assert.equal(r.abs,abs);
   const probe=i===0?s:(!quick||angle===0)?read(withExit(h,actions[i]),angle):null;
   verify(id,angle,i,r,s,probe);
  }
  return {angle,s,force:states.map(r=>r.force),hit,abs};
 });
}
function metrics(measurements){
 const sensors=measurements.map(m=>{const sum=m.s.reduce((a,b)=>a+b);return m.s.map(v=>v/sum)});
 const nearest=sensors.map((s,i)=>Math.min(...sensors.map((t,j)=>i===j?Infinity:Math.hypot(...s.map((v,k)=>v-t[k])))));
 const fx=measurements.map(m=>m.force.map(f=>f[0]));
 const margin=Math.min(...fx.map(v=>Math.min(Math.max(...v),-Math.min(...v))));
 const spread=fx.map(v=>Math.max(...v)-Math.min(...v));
 const error=fx.map(v=>Math.min(...v.map(Math.abs)));
 const mean=x=>x.reduce((a,b)=>a+b)/x.length;
 const rms=Math.sqrt(mean(error.map(v=>v*v))),worst=Math.max(...error);
 const nearestMin=Math.min(...nearest),nearestAvg=mean(nearest),span=mean(spread);
 const score=200*nearestMin+150*nearestAvg+.3*span-14*rms-5*worst-10*Math.max(0,.15-margin);
 return {score,margin,span,rms,worst,nearestMin,nearestAvg};
}
// Symmetric relief in X avoids a built-in thrust preference. Rows are
// identical to prevent unwanted Y-force. Heights have 0.1 mm resolution.
function fromProfile(profile){
 const h=seed('flat');
 for(let y=0;y<16;y++)for(let x=0;x<16;x++)h[C.idx(x,y,0)]=profile[Math.min(x,15-x)]/32;
 return h;
}
function search(){
 let state=603;
 const rand=n=>{state=(Math.imul(1664525,state)+1013904223)>>>0;return Math.floor(state/4294967296*n)};
 let best=null,evaluated=0;
 for(let i=0;i<=128;i++){
  const profile=best?best.profile.slice():Array(8).fill(16);
  if(i>0){
   const count=i%11===0?8:i%4===0?3:1;
   for(let j=0;j<count;j++){
    const x=count===8?j:rand(8);
    const n=profile[x]+(rand(2)?1:-1)*(1+rand(i>90?2:7));
    profile[x]=Math.max(0,Math.min(32,n));
   }
   if(profile.every((v,k)=>v===best.profile[k]))continue;
  }
  const h=fromProfile(profile);
  const trial=train.map(angle=>({s:read(h,angle),force:cases(h,angle).map(r=>r.force)}));
  evaluated++;
  const m=metrics(trial);
  if(!best||m.score>best.score+1e-9){
   best={i,profile,...m};
   if(!check)console.log('selected',i,profile.join(','),Object.values(m).map(x=>x.toPrecision(4)).join(' '));
  }
 }
 console.log('profiles evaluated',evaluated);
 return best;
}
const learnedProfile=[17,19,22,15,14,6,31,32];
function record(ext,content){
 const file=path.join(__dirname,'fieldBank.'+ext);
 const saved=fs.existsSync(file)?fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n'):null;
 if(check){
  assert(saved!==null,'Missing '+file);
  if(ext==='json')assert(saved===content,'Profile or optical values changed in '+file);
  else{
   const lines=saved.trimEnd().split('\n');
   assert.equal(lines.length,csv.length);
   // Fast checks omit the final two columns only for unprobed actions.
   for(let i=0;i<csv.length;i++){
    const truncate=quick&&csv[i].endsWith(',,0');
    const columnsToCheck=s=>truncate?s.split(',').slice(0,-2).join(','):s;
    assert.equal(columnsToCheck(lines[i]),columnsToCheck(csv[i]),'Optical result changed at line '+(i+1));
   }
  }
 }else if(content!==saved)fs.writeFileSync(file,content);
}
function main(){
 if(!quick)assert.deepEqual(search().profile,learnedProfile);
 const designs=ids.map((id,i)=>{
  const h=id==='learned'?fromProfile(learnedProfile):seed(id);
  const data=samples(id,h);
  const report={};
  for(const [group,angles] of Object.entries({train,test,outer})){
   const m=metrics(data.filter(v=>angles.includes(v.angle)));
   report[group]=Object.fromEntries(Object.entries(m).map(([k,v])=>[k,+v.toPrecision(6)]));
  }
  if(!check)console.log(id,JSON.stringify(report));
  return {id,name:names[i],h,samples:data};
 });
 record('json',JSON.stringify({train,test,outer,designs,actions})+'\n');
 record('csv',csv.join('\n')+'\n');
 console.log('PASS',quick?'quick':'full',{maxPower,maxMomentum,actions:csv.length-1,changedPlates:fields});
}
if(require.main===module)main();
