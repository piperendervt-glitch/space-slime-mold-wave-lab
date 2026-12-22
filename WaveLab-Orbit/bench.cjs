const fs=require('fs'),a=require('node:assert/strict'),P=require('./physics.js');
const c=P.defaults,h=P.make('default'),locks=Array(512).fill(false),train=P.trainer(c,h,locks);
const history=[],cases={};let last;
for(let j=0;j<c.iterations;j++){last=train();history.push(last.loss)}
function save(name,set,body=last.best){
 let params={...c,...set},res=P.simulate(params,body);
 let {t,stay,back,first,max,rms,ok,theta}=res.stats;
 console.log(name,[ok,stay,first,max,rms,theta,back].map(v=>typeof v==='number'?+v.toFixed(5):v).join(' '));
 cases[name]={set,stats:res.stats};
 if(['before','after','reentry','fixed'].includes(name))fs.writeFileSync('checks/'+name+'.csv',['t_s,x_mm,y_mm,z_mm,err_mm,pass,alt_m,spin_deg_s,f_N,tau_Nm,beam_W,solar_W,abs_W',...res.rows.map(r=>[r.t,...r.d.map(x=>x*1000),r.dist,+r.valid,r.alt,r.spin,P.len(r.F),P.len(r.tau),r.beam,r.sun,r.abs].join(','))].join('\n'));
 for(let r of res.rows){
  a.ok(Math.abs(Math.hypot(...r.q)-1)<1e-10);
  a.ok(Number.isFinite(r.dist)&&r.beam<=params.watts+1e-9&&r.abs+r.scattered<=r.sun+r.beam+1e-9);
  if(!params.drag)a.ok(P.len(r.F)<=2*(r.sun+r.beam)/299792458+1e-17)
 }
 return res
}
let before=save('before',{},h),after=save('after',{}),fixed=save('fixed',{free:false});
save('noPressureTorque',{torque:false});save('noGG',{gg:false});
let fine=save('fine',{dt:.5}),tiny=save('tiny',{dt:.25});
save('beamOff',{beam:false});save('solarOff',{solar:false});save('broad',{sigma:30});save('flat',{},P.make('flat'));
let ideal=save('coast',{solar:false,beam:false,duration:6000});
let demo=save('reentry',{vx:.65,kick:true,dv:-1.4},h);
save('long',{duration:5700});save('rollPlus',{roll:7});save('dense',{drag:true,rho:1e-12});
a.ok(!before.stats.ok&&after.stats.ok&&!fixed.stats.ok&&demo.stats.back===1&&!demo.stats.ok&&ideal.stats.max<.001);
a.ok(Math.abs(tiny.stats.max-after.stats.max)<.01);
let r=demo.rows[159],resume=P.simulate({...c,...cases.reentry.set},h,{state:r});a.deepEqual(resume.rows.at(-1).d,demo.rows.at(-1).d);
let sub=P.trainer({...c,iterations:2,pop:2},h,locks.map((_,i)=>i<256));sub();a.deepEqual(sub().best.slice(0,256),h.slice(0,256));
let E=P.env({...c,solar:false,gg:false,beam:false},h);
let impact=P.simulate({...E.c,alt:.01,dz:-20e3},h);a.ok(impact.stats.impact&&!impact.stats.ok);
let spec=P.spectrum(c,h);let sum=spec.coeff.map(z=>z.reduce((s,v)=>s+v,0));
a.ok(Math.max(...sum)<1+1e-10);
let unit=P.simulate({...c,free:false,solar:false,eff:0,absorb:0,refl:0},h);a.ok(unit.stats.max<.001);
fs.writeFileSync('checks/benchmark.json',JSON.stringify({c,h,history,...last,cases,spectralMax:Math.max(...sum)},null,2));
console.log('PASS');
