// Directional survey, independent of visualization. Rerun with node sweep.cjs --check.
'use strict';
const S=require('./optical.js'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {norm,sub,mul,unit}=S;
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
const mean=a=>a.reduce((x,y)=>x+y,0)/a.length;
function fibonacci(n){
 return Array.from({length:n},(_,i)=>{
  const z=1-2*(i+.5)/n,phi=Math.PI*(3-Math.sqrt(5))*i,R=Math.sqrt(1-z*z);
  return [R*Math.cos(phi),R*Math.sin(phi),z]
 })
}
function save(name,rows){
 const file=path.join(__dirname,name),keys=Object.keys(rows[0]);
 const data=keys.join(',')+'\n'+rows.map(r=>keys.map(k=>r[k]).join(',')).join('\n')+'\n';
 if(process.argv.includes('--check'))assert.equal(fs.readFileSync(file,'utf8'),data);
 else fs.writeFileSync(file,data)
}
const ids=Object.keys(S.catalog),single=1361*.05**2,example=[],summaries=[];
let worstP=0,worstW=0,worstT=0;
function row(id,d,rho=.65,flux=1361){
 const v=S.solve(id,d,rho,flux),a=v.acceleration,f=v.force,m=v.torque;
 for(const x of [v.power,...a,...f,...m,v.heat,v.errP,v.errW,v.errL])assert(Number.isFinite(x));
 assert(v.power>=0 && v.power<=flux*.05*.05*Math.sqrt(3)+1e-8);
 assert(norm(f)<=2*v.power/299792458*1e9+1e-8 && dot(a,v.d)>=-1e-10);
 assert(v.maxHits<=3 && v.errW<1.e-7 && v.errP<1.e-6 && v.errL<1.e-5);
 worstP=Math.max(worstP,v.errP);worstW=Math.max(worstW,v.errW);worstT=Math.max(worstT,v.errL);
 if(id==='cube'||id==='plate'){
  const expected=single*(flux/1361)*(id==='cube'?v.d.map(Math.abs).reduce((x,y)=>x+y):Math.abs(v.d[2]));
  assert(Math.abs(v.power-expected)<1e-9);
  assert(norm(m)<1e-7)
 }
 return {id,grams:v.grams,rho,dx:v.d[0],dy:v.d[1],dz:v.d[2],power_W:v.power,
  absorbed_W:v.heat,escapes_W:v.escaped,along_um_s2:dot(a,v.d),lateral_um_s2:norm(S.cross(a,v.d)),
  total_um_s2:norm(a),torque_nN_mm:norm(m),max_hits:v.maxHits,back_W:v.returned,
  fx_nN:f[0],fy_nN:f[1],fz_nN:f[2],tx_nN_mm:m[0],ty_nN_mm:m[1],tz_nN_mm:m[2]}
}
const directions=[[1,2,3],[-1,-2,-3],[3,-1,2],[-1,-1,-1],[1,1,1],...Array.from({length:3},(_,j)=>S.V(j)),...Array.from({length:3},(_,j)=>S.V(j,-1))];
for(const id of ids){
 for(const d of directions){
  example.push(row(id,d));
  for(const r of [0,1])row(id,d,r);
  assert.equal(row(id,d,.65,0).power_W,0)
 }
 for(const N of [256,1024,4096]){
  const R=fibonacci(N).map(d=>row(id,d));
  const col=k=>R.map(r=>r[k]);
  const result={id,N,mean_W:mean(col('power_W')),min_sample_W:Math.min(...col('power_W')),
   mean_along_um_s2:mean(col('along_um_s2')),mean_lateral_um_s2:mean(col('lateral_um_s2')),
   mean_magnitude_um_s2:mean(col('total_um_s2')),mean_torque_nN_mm:mean(col('torque_nN_mm')),
   max_sample_torque_nN_mm:Math.max(...col('torque_nN_mm'))};
  summaries.push(result);
  if(N===4096)console.log(id,Object.values(result).slice(2).map(v=>v.toPrecision(4)).join(' '))
 }
}
assert(Math.abs(row('plate',[0,0,1],1).fz_nN-2*single/299792458*1e9)<1e-8);
assert.equal(row('plate',[0,1,0]).power_W,0);
for(const x of ids)assert(norm(S.solve(x,[1,2,3],0).torque)<1e-7||['edge2','corner3'].includes(x));
save('directional.csv',example);save('survey.csv',summaries);
console.log('Residuals (W, nN, nN mm)',worstW,worstP,worstT);
