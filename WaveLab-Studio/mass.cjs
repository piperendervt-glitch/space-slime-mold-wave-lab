// Evaluate the same learned geometry at the Studio PLA mass estimate.
'use strict';
const P=require('./physics.js'),S=require('./studio-core.js'),fs=require('node:fs');
const out=['id,shape,seed,nominal_g,PLA_g,peak_nominal_mm,peak_PLA_mm,ok_PLA,final_PLA_mm'];
for(const t of JSON.parse(fs.readFileSync('checks/studio-trials.json','utf8'))){
 const {best,c}=t;
 const mass=Math.ceil((.8+2*c.depth*best.reduce((a,b)=>a+b,0)/512)*c.side**2*.00124*100)/100;
 const q={...c,mass},z=S.judge(S.missions.find(m=>m.id===t.id),P.simulate(q,best),q);
 out.push([t.id,t.shape,c.seed,c.mass,mass,t.after.tailMax,z.tailMax,+z.ok,z.final].join(','))
}
fs.writeFileSync('checks/studio-mass.csv',out.join('\n')+'\n'); console.log(out.join('\n'))
