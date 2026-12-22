/* Run from repo root: node WaveLab-AL/arena/bundle.test.cjs --check */
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const B=require('./bundle.js'),T=require('./tether.js');
const near=(a,b,d)=>assert.ok(Math.abs(a-b)<=d,a+' != '+b);
const distance=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const records=[];
// Fixed Gaussian draws. Use the same errors for paired comparisons across
// configurations. The common component is drawn once for each realization.
function ensemble(strands){
 let state=613;
 const uniform=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)+.5)/4294967296;
 const normal=()=>Math.sqrt(-2*Math.log(uniform()))*Math.cos(2*Math.PI*uniform());
 const trials=8192;
 const errors=[];
 for(let i=0;i<trials;i++){
  const common=normal(),noise=Array.from({length:strands},normal);
  const mean=noise.reduce((a,b)=>a+b,0)/strands;
  errors.push({common,mean,one:noise[0]});
 }
 const rms=fn=>Math.sqrt(errors.reduce((x,e)=>x+fn(e)**2,0)/trials);
 return sample=>{
  const {floor,independent}=sample;
  const random=e=>e.common*floor+e.mean*independent;
  const shared=e=>e.common*floor+e.one*independent;
  const measured=rms(random),commonOnly=rms(shared);
  near(measured/sample.noise,1,.04);
  near(commonOnly/Math.hypot(floor,independent),1,.04);
  const biased=rms(e=>(random(e)+sample.peak*sample.biasPPM*1e-6)/sample.slope);
  near(biased/Math.hypot(sample.systematicR,sample.sigmaR),1,.04);
  return {measured,commonOnly,biased};
 };
}
const sizes=[1,4,16,64],collect=new Map(sizes.map(n=>[n,ensemble(n)]));
function record(label,s,extra={}){
 const g=s.geometry,{measured,commonOnly,biased}=collect.get(s.strands)(s);
 records.push({test:label,world:s.world,length_m:s.length,count:s.count,strands:s.strands,
  spacing_m:s.spacing,phase_m:s.phase,radial_m:s.radial,line_mg_m:s.lineMg,mass_kg:s.mass,
  peak_N:s.peak,signal_N:s.signal,rms_N:s.noise,sim_rms_N:measured,sim_all_correlated_N:commonOnly,
  SNR:s.snr,estimate_m:s.estimate,sigma_single_m:s.sigmaSingle,sigma_group_m:s.sigmaR,gain:s.gain,
  bias_10ppm_m:s.systematicR,sim_rms_with_bias_m:biased,
  inner_m:g?.inner,outer_m:g?.outer,chord_change_m:g?.change,
  resolved:g?+g.resolved:'',inferred_m:g?.resolved?g.estimate:'',
  two_ranges_sigma_m:g?.sigmaR,known_opening_sigma_m:g?.knownAngleSigma,
  second_radial_m:'',initial_chord_m:'',after_period_chord_m:'',...extra});
}
function testGeometry(s){
 const p=B.propagate(s,s.period*.37),q=B.propagate(s,s.period);
 const tol=s.world==='earth'?1e-7:.001;
 const first=B.propagate(s,0);
 for(let j=0;j<p.length;j++){
  near(distance(q[j].center,first[j].center),0,tol);
  near(distance(p[j].inner,p[j].outer),s.length,tol);
  if(j){
   near(distance(p[j].inner,p[j-1].inner),s.geometry.inner,tol);
   near(distance(p[j].outer,p[j-1].outer),s.geometry.outer,tol);
   near(distance(p[j].center,p[j-1].center),s.geometry.gap,tol);
  }
 }
 if(s.strands===1){assert.equal(s.geometry,null);return}
 const g=s.geometry;
 near(g.outer-g.inner,g.diff,1e-9);
 near(g.knownAngleEstimate,s.radial,tol);
 // Ranges supplied to the inverse have ordinary floating-point precision.
 near(g.estimate,s.radial,Math.max(tol,4*s.radius*Number.EPSILON*g.outer/g.diff));
 const e=g.rangeNoise;
 if(g.diff>100*e){
  const infer=(o,i)=>B.triangulate(o,i,s.length,s.reference);
  const a=(infer(g.outer+e,g.inner)-infer(g.outer-e,g.inner))/2;
  const b=(infer(g.outer,g.inner+e)-infer(g.outer,g.inner-e))/2;
  near(Math.hypot(a,b)/g.sigmaR,1,.002);
 }
}
for(const world of ['earth','sun']){
 const dr=world==='earth'?10:1e6;
 for(const [length,spacing] of [[100,100],[1000,1000],[1e5,1e4],[1e6,1e5]]){
  for(const count of [11,101])for(const lineMg of [0,1]){
   const opts={world,length,count,lineMg,spacing,radial:dr};
   const single=T.sample(opts);
   let prev=Infinity;
   for(const strands of sizes){
    const s=B.sample({...opts,strands});
    testGeometry(s);
    assert.equal(s.totalCount,strands*count);
    assert.equal(s.peak,single.peak);
    assert.equal(s.signal,single.signal);
    assert.equal(s.mass,single.mass*strands);
    assert.ok(s.noise<prev&&s.noise>=s.floor);
    assert.ok(s.gain<=Math.sqrt(strands)+1e-12);
    const moved=B.sample({...opts,strands,phase:dr});
    for(const field of ['signal','peak','estimate','noise','systematicR'])
     assert.equal(moved[field],s[field]);
    assert.deepEqual(moved.geometry,s.geometry);
    prev=s.noise;
    record('ensemble',s);
   }
  }
 }
 const base={world,length:1000,count:11,radial:0,spacing:1000,lineMg:1,strands:4};
 const ref=B.sample(base);
 for(const phase of [-dr,dr,ref.reference*Math.PI/3]){
  const s=B.sample({...base,phase});
  assert.equal(s.signal,0);
  assert.equal(s.geometry.change,0);
  testGeometry(s);
  record('phase_only',s);
 }
 for(const radial of [-dr,dr])for(const spacing of [100,1000,10000,100000]){
  const s=B.sample({...base,spacing,radial});
  testGeometry(s);
  assert.equal(Math.sign(s.signal),-Math.sign(radial));
  record('spacing',s);
 }
 // A departure from the equal-radius assumption: two non-interacting
 // chains rotate at their own angular rates. Do not feed their changing
 // chord to the equal-radius inverse as if station keeping were assured.
 const shifted=B.sample({...base,radial:dr});
 const chord=t=>distance(B.propagate(ref,t)[0].center,B.propagate(shifted,t)[1].center);
 const initial=chord(0),final=chord(ref.period);
 for(const t of [0,ref.period]){
  const delta=base.spacing/ref.reference+(shifted.omega-ref.omega)*t;
  near(chord(t),Math.hypot(dr,2*Math.sqrt(ref.radius*shifted.radius)*Math.sin(delta/2)),.001);
 }
 assert.ok(Math.abs(final-initial)>50);
 record('mixed_pair',ref,{second_radial_m:dr,initial_chord_m:initial,after_period_chord_m:final});
 console.log(world,'unequal-radius pair chord, m',initial,final);
}
for(const opts of [{strands:0},{strands:65},{count:102},{spacing:-1},{spacing:1e8},{length:1.1e6}])
 assert.throws(()=>B.sample(opts));
assert.equal(B.triangulate(1,1,1,10),null);
const keys=Object.keys(records[0]);
const file=path.join(__dirname,'bundle.csv');
const csv=[keys.join(','),...records.map(r=>keys.map(k=>r[k]).join(','))].join('\n')+'\n';
if(process.argv.includes('--check'))
 assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'bundle.csv has changed');
else fs.writeFileSync(file,csv);
console.log(records.length,'configurations, tension ensemble and steady propagation checks passed.');
