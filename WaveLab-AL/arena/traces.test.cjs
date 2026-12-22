/* Regenerate with node traces.test.cjs --write. CI uses --check. */
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const T=require('./traces.js'),P=require('./passive.json');
const {capacity:C,conductance:G,thresholdW,capture,absorb,collect,pulseS}=T.assumptions;
const near=(x,y,tol=1e-12)=>assert.ok(Math.abs(x-y)<=tol, x+' differs from '+y);
const expected=['A','B'];
const rows=['angle_deg,a_W,b_W,mode,write_s,wait_s,probe_mW,after_write_A_K,after_write_B_K,before_read_A_K,before_read_B_K,received_A_uW,received_B_uW,difference_uW,decision,input_J,escape_J,received_J,bath_J,forced_erase_J,stored_J,residual_J'];
let peak=0;
function conservation(r){
 for(const q of [r.A,r.B]){
  for(const [k,x] of Object.entries(q)){
   assert.ok(Number.isFinite(x),k);
   if(k!=='residualJ')assert.ok(x>=-1e-13,k);
  }
  assert.ok(q.reflectance<=.85+1e-14);
  near(q.inputJ,q.escapeJ+q.receivedJ+q.bathJ+q.storedJ);
  near(q.writeAbsorbedJ+q.readAbsorbedJ,q.bathJ+q.storedJ);
  near(q.receivedW*pulseS,q.receivedJ);
  near(q.afterK*C,q.storedJ);
 }
 const e=r.energy;
 near(e.residualJ,0);
 peak=Math.max(peak,Math.abs(e.residualJ));
}
for(const [i,s] of P.results.slice(0,2).entries()){
 const initial=T.simulate(s);
 assert.equal(initial.decision,expected[i]);
 near(initial.differenceW*1e6,[5.925776445,-5.922968901][i],1e-8);
 const end=60+(C/G)*Math.log(Math.abs(initial.differenceW)/thresholdW);
 assert.equal(T.simulate({...s,waitS:end-.01}).decision,expected[i]);
 assert.equal(T.simulate({...s,waitS:end+.01}).decision,'none');
 const record=options=>{
  const {mode,writeS,waitS,probeMW}={...T.defaults,...options};
  const r=T.simulate({...s,...options}),{A,B,differenceW,decision,energy:e}=r;
  conservation(r);
  rows.push([s.angle,s.aW,s.bW,mode,writeS,waitS,probeMW,A.writeK,B.writeK,A.beforeK,B.beforeK,
   A.receivedW*1e6,B.receivedW*1e6,differenceW*1e6,decision,e.inputJ,e.escapeJ,e.receivedJ,e.bathJ,e.eraseJ,e.storedJ,e.residualJ]
   .map(x=>typeof x==='number'&&!Number.isInteger(x)?x.toPrecision(12):x).join(','));
  return r;
 };
 for(const mode of T.modes)for(const waitS of [0,30,60,120,165,170,300,600]){
  const r=record({mode,waitS});
  assert.equal(r.decision,mode==='thermal'&&waitS<=165?expected[i]:'none');
  if(mode!=='thermal')near(r.differenceW,0);
  if(mode==='absent'){
   near(r.energy.escapeJ,r.energy.inputJ);near(r.energy.storedJ+r.energy.bathJ+r.energy.receivedJ,0);
  }else{
   for(const q of [r.A,r.B]){
    const written=q.watts*capture*absorb/G*(1-Math.exp(-60*G/C));
    near(q.writeK,written);
    near(q.beforeK,mode==='erase'?0:written*Math.exp(-waitS*G/C));
    if(mode==='fixed')near(q.receivedW,.001*collect*.25);
    if(mode==='erase')near(q.eraseJ,C*written);
   }
   if(mode==='thermal')near(r.differenceW,initial.differenceW*Math.exp((60-waitS)*G/C),1e-16);
  }
 }
 assert.equal(record({writeS:0}).decision,'none');
 assert.equal(record({probeMW:0}).decision,'none');
 console.log('Case',expected[i],'threshold wait (s)',end.toFixed(4));
}
for(const mode of T.modes)for(const writeS of [0,1e-9,300])for(const waitS of [0,1200])for(const probeMW of [0,4]){
 const r=T.simulate({aW:2,bW:0,mode,writeS,waitS,probeMW});conservation(r);
 const equal=T.simulate({aW:1,bW:1,mode,writeS,waitS,probeMW});
 assert.equal(equal.decision,'none');conservation(equal);
}
for(const bad of [{mode:'xyz'},{aW:NaN},{bW:Infinity},{aW:-1},{aW:2,bW:.1},
 {writeS:301},{waitS:1201},{probeMW:4.1},{waitS:-1},{probeMW:-1},{writeS:-1},{waitS:'60'}])
 assert.throws(()=>T.simulate({...P.results[0],...bad}),RangeError);
const csv=rows.join('\n')+'\n',file=path.join(__dirname,'traces.csv');
const flag=process.argv[2];
if(flag==='--write')fs.writeFileSync(file,csv);
else if(flag==='--check')assert.equal(fs.readFileSync(file,'utf8').replaceAll('\r\n','\n'),csv,'traces.csv changed');
else if(flag)throw Error('Use --write or --check');
console.log('PASS',rows.length-1,'trace rows. Maximum absolute residual including boundary tests (J):',peak);
