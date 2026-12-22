// node --test wave-flow-core.test.cjs
'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const vm=require('node:vm'),fs=require('node:fs');
const P=require('./physics.js'),W=require('./wave-flow-core.js');
const {best}=require('./checks/benchmark.json');
const normal={roll:0,pitch:0,yaw:0,free:false};
const sum=items=>items.reduce((s,x)=>s+x.power,0);
const norm2=field=>field.reduce((s,x)=>s+x*x,0);
function near(a,b,tol=1e-12){
 assert.ok(Math.abs(a-b)<=tol,`${a} vs ${b} ± ${tol}`)
}
function check(config={},h=best,time=0){
 const c={...P.defaults,...config,duration:time||1},env=P.env(c,h);
 const row=P.simulate(c,h).rows.find(r=>r.t===time);
 const f=W.sample(env,h,row),{tiles,paths,beamIn,solarIn,residual}=f;
 assert.equal(tiles.length,16);
 near(sum(tiles),row.beam);
 near(sum(paths.solar)+sum(paths.beam)+row.abs+row.scattered,row.beam+row.sun);
 near(residual,0);
 const loads=P.loads(env,row.t,row.d,row.v,row.q,row.w,true);
 assert.deepEqual(paths.beam,loads.rays.filter(x=>x.power>0).sort((a,b)=>b.power-a.power));
 for(const rays of [paths.solar,paths.beam]){
  rays.forEach(({power,dir},i)=>{
   assert.ok(power>0&&(!i||rays[i-1].power>=power));near(P.len(dir),1)
  })
 }
 near(P.len(beamIn),1);near(P.len(solarIn),1);
 for(let j=0;j<3;j++){
  near(P.rot(row.q,beamIn)[j],row.beamDir[j]);
  near(P.rot(row.q,solarIn)[j],-row.sunDir[j]);
  const moment=tiles.reduce((s,x,i)=>s+x.power*env.opt.nodes[i][j],0);
  near(moment,loads.spot[j]*row.beam)
 }
 return {f,env,row}
}
test('Trained Earth at 586 s: W per tile, positive directions, body-frame momentum',()=>{
 const {f,row,env}=check({},best,586);
 near(sum(f.tiles),.33688656,1e-6);
 near(f.tiles[8].power,.064345818,1e-6);
 assert.ok(f.paths.beam.some(r=>r.k===16)&&f.paths.beam.some(r=>r.k===0));
 assert.deepEqual(f.paths.solar.map(r=>r.k),[0,16]);
 // A deliberately inconsistent force sample should result in a 1 nN residual.
 near(W.sample(env,best,{...row,Fsolar:row.Fsolar.map((x,i)=>i?x:x+1e-9)}).residual,1)
});
test('Flat plates transfer a uniform amplitude with the analytic gap phase',()=>{
 const {f,env}=check(normal,P.make('flat'));
 const phase=2*Math.PI*env.c.gap*env.c.ghz/299.792458;
 for(const {phases:[a,b,c]} of f.tiles)for(let i=0;i<32;i+=2){
  near(a[i],.25);near(a[i+1],0);
  for(const p of [b,c]){near(p[i],.25*Math.cos(phase));near(p[i+1],.25*Math.sin(phase))}
 }
});
test('Both traversals recover all 16 modal coefficients for each 4×4 tile',()=>{
 for(const side of [0,1]){
  const {f,env}=check({...normal,tilt:side?150:30});
  assert.equal(f.beamIn[2]<0,!!side);
  const phi=2*Math.PI*(env.c.n-1)*env.c.depth*env.c.ghz/299.792458;
  for(const [i,{phases:[a,b,c]}] of f.tiles.entries()){
   for(const field of [a,b,c])assert.equal(field.length,32);
   near(norm2(a),1);assert.ok(norm2(b)<=1+1e-12);near(norm2(c),norm2(b));
   for(let k=0;k<16;k++){
    const first=phi*best[side*256+16*i+k],last=phi*best[(1-side)*256+16*i+k];
    near(a[2*k],.25*Math.cos(first));near(a[2*k+1],.25*Math.sin(first));
    near(c[2*k],b[2*k]*Math.cos(last)-b[2*k+1]*Math.sin(last));
    near(c[2*k+1],b[2*k]*Math.sin(last)+b[2*k+1]*Math.cos(last));
    // Independently project the reconstructed exit plane onto order k.
    let re=0,im=0;
    for(let j=0;j<16;j++){
     const phase=Math.atan2(c[2*j+1],c[2*j])-Math.PI/2*((j%4)*(k%4)+(j>>2)*(k>>2));
     const amp=Math.hypot(c[2*j],c[2*j+1])/4;
     re+=amp*Math.cos(phase);im+=amp*Math.sin(phase)
    }
    near(re*re+im*im,env.opt.coeff[2*i+side][k])
   }
  }
 }
});
test('A subwavelength tile removes nonzero orders in the gap',()=>{
 const {f}=check({...normal,ghz:16},P.make('random'));
 for(const {phases:[,b]} of f.tiles){
  assert.ok(norm2(b)<.99999);
  for(let j=2;j<32;j++)near(b[j],b[j%2])
 }
 assert.ok(f.paths.beam.every(r=>r.k===0||r.k===16))
});
test('Grazing incidence does not produce a positive-power ray without a direction',()=>{
 const c={...P.defaults,...normal,pitch:90,watts:100,duration:1};
 const f=W.sample(P.env(c,best),best,P.simulate(c,best).rows[0]);
 for(const {dir} of f.paths.beam)near(P.len(dir),1);
 near(f.residual,0)
});
test('Moving and capped illumination, dark intervals, solar orbit and drag',()=>{
 check({move:12,tilt:35,bx:3,drag:true},best,73);
 const capped=check({...normal,sigma:2,bx:6.4,by:6.4,comX:0,comY:0});
 near(sum(capped.f.tiles),capped.env.c.watts);
 const dark=check({blink:true,duty:10,solar:false},best,60);
 assert.deepEqual(dark.f.paths,{beam:[],solar:[]});
 assert.ok(dark.f.tiles.every(x=>x.power===0));
 const eclipse=check({beam:false},best,2360);
 assert.ok(eclipse.row.shade);assert.deepEqual(eclipse.f.paths.solar,[]);
 check({...P.world('sun'),absorb:1,refl:0,reflect:0,sAbs:1},best,15)
});
test('Available after concatenating physics.js without CommonJS',()=>{
 const src=['physics.js','wave-flow-core.js'].map(x=>fs.readFileSync(require.resolve('./'+x),'utf8')).join('\n');
 const core=vm.runInNewContext(src+'\nWaveFlowCore');
 const {env,row,f}=check();
 near(sum(core.sample(env,best,row).tiles),sum(f.tiles))
});
