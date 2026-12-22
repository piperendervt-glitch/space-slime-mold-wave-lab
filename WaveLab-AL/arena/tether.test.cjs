const T=require('./tether.js'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const csv=['world,span_m,nodes,line_mg_per_m,dr_m,along_m,mass_kg,gap_m,max_N,delta_N,delta_ppm,estimated_dr_m,one_ppm_equivalent_m,extra_path_m,phase_deg,wrapped_along_m,half_fringe_m,adjacent_phase_deg,adjacent_limit_m,coarse_fine_m'];
let n=0;
for(const world of ['earth','sun']){
 const diff=world==='earth'?10:1e6,R=T.reference(world);
 for(const length of world==='earth'?[1,100,1000,10000,1e5]:[1,100,1e4,1e5,1e6,1e7]){
  for(const count of [2,11,101])for(const lineMg of [0,1]){
   const defaults={world,length,count,lineMg},q=T.sample({...defaults,radial:0});
   for(const radial of [-diff,0,diff])for(const phase of [0,diff]){
    const a=T.sample({...defaults,radial,phase});
    assert.equal(a.segments.length,count-1);
    assert.ok(a.segments.every(t=>t>0)&&Math.abs(a.balanceError)<a.peak*2e-11);
    for(let j=0;j<count;j++){
     const net=(a.segments[j]||0)-(a.segments[j-1]||0)+a.residual[j];
     assert.ok(Math.abs(net)<a.peak*2e-11);
    }
    assert.ok(Math.abs(a.estimate-radial)<R*5e-14);
    if(radial!==0)assert.ok(a.signal*radial<0);
    if(radial===0)assert.equal(a.peak,q.peak);
    if(length===1&&count===2)assert.ok(Math.abs(q.peak/(1.5*q.omega2*q.mass/2*length)-1)<1e-9);
    if(!phase)assert.ok(!a.phaseDegrees);
    if(phase&&Math.abs(phase)<a.wrapDistance)assert.ok(Math.abs(a.wrapped-phase)<1e-7);
    if(phase&&Math.abs(phase)>a.wrapDistance)assert.ok(Math.abs(a.wrapped-phase)>1e-4);
    if(Math.abs(phase)<a.adjacentLimit)assert.ok(Math.abs(a.recovered-phase)<1e-7);
    if(Math.abs(phase)>a.adjacentLimit)assert.ok(Math.abs(a.recovered-phase)>1e-4);
    if(phase!==0)assert.deepEqual(a.segments,T.sample({...defaults,radial,phase:0}).segments);
    csv.push([world,length,count,lineMg,radial,phase,a.mass,a.gap,a.peak,a.signal,a.ppm,a.estimate,a.errorPerPPM,a.path,a.phaseDegrees,a.wrapped,a.wrapDistance,a.adjDegrees,a.adjacentLimit,a.recovered].map(v=>typeof v==='number'?Number(v.toPrecision(10)):v).join(','));
    n++;
   }
  }
 }
}
assert.throws(()=>T.sample({world:'earth',length:1200000}));
const f=path.join(__dirname,'tether.csv'),s=csv.join('\n')+'\n';
if(process.argv.includes('--check'))assert.equal(fs.readFileSync(f,'utf8').replace(/\r\n/g,'\n'),s);
else fs.writeFileSync(f,s);
console.log(n,'tether states incl. force balance, blind phase and wrap tests OK');
