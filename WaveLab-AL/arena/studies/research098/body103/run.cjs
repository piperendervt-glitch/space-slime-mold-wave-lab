'use strict';
const fs=require('node:fs'),path=require('node:path');
const {bodyTrial,repairTrial,copyTrial}=require('./model.cjs');
function table(name,rows){
  const cols=Object.keys(rows[0]);
  fs.writeFileSync(path.join(__dirname,name),[cols.join(','),...rows.map(q=>cols.map(k=>q[k]??'').join(',')),''].join('\r\n'));
}
function run(){
  const heat=bodyTrial();
  table('103-tolerances.csv',heat.cases);
  table('103-cycles.csv',heat.history);
  const repair=repairTrial(heat.summary.nominal[0]);
  table('104-repair.csv',repair.rows);
  const copy=copyTrial();
  table('105-resources.csv',copy.rows);
  const summary={phase103:heat.summary,phase104:repair.summary,phase105:copy.summary};
  fs.writeFileSync(path.join(__dirname,'summary.json'),JSON.stringify(summary,null,2)+'\n');
  console.log(JSON.stringify({phase103:{runs:heat.summary.count,force_nN:heat.summary.nominal.map(r=>r.meanY_nN),
    driftPct:[heat.summary.weakest.change_pct,heat.summary.strongest.change_pct],top:heat.summary.ranking[0]},
    phase104:{runs:repair.rows.length,recoveryPct:repair.summary.damaged8.map(r=>r.accelPctOfOriginal)},
    phase105:{runs:copy.rows.length,withinBoth:copy.summary.withinBoth,maxCost_kJ_per_g:copy.summary.ceiling_kJ_per_g}}));
}
if(require.main===module)run();
