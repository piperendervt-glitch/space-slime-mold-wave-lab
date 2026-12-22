// Save an independent reproduction of the "586秒の波" preset and four branches.
const P=require('./physics.js'),F=require('./motion-forecast.js');
const M=require('./motion-core.js'),W=require('./wave-flow-core.js');
const bench=require('./checks/benchmark.json');
const c={...P.defaults,...bench.c,...bench.cases.after.set},h=bench.best;
const env=P.env(c,h),row=P.simulate(c,h).rows.find(r=>r.t===586);
const m=M.sample(env,row),w=W.sample(env,h,row);
const f=F.run(c,h,row,450);
const fs=require('node:fs'),path=require('node:path');
const sample=v=>Math.round(v*1e9)/1e9;
const out=['branch,from_s,incident_beam_at_586_W,incident_sun_at_586_W,beam_force_at_586_nN,sun_force_at_586_nN,dist_at_586_mm,dist_at_900_mm,dist_at_1036_mm,first_exit_s'];
for(const [name,b] of Object.entries(f)){
 const rf=name==='current'||name==='noSun',sun=name==='current'||name==='noBeam';
 const values=[row.t,rf?row.beam:0,sun?row.sun:0,rf?P.len(m.beam):0,sun?P.len(m.solar):0,
  m.distance,b.rows.find(x=>x.t===900).dist,b.end.dist,b.rows.find(x=>!x.valid).t];
 out.push([name,...values.map(sample)].join(','))
}
if(w.residual>1e-10)throw Error('Radiation force mismatch');
const csv=out.join('\n')+'\n',target=path.join(__dirname,'checks','motion-586.csv');
if(process.argv.includes('--check')){
 if(fs.readFileSync(target,'utf8')!==csv)throw Error('Motion comparison mismatch');
 console.log('PASS four 586 s branches and full radiation impulse balance')
}else process.stdout.write(csv);
