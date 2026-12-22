'use strict';
// Offline Node training / resumable checkpoints. Atomic single-writer snapshots.
const fs=require('node:fs'),path=require('node:path'),S=require('./evoSearch.js'),E=require('./evoOrbit.js'),B=require('./evoBench.js');
const assert=require('node:assert/strict'),base=__dirname;
const arg=k=>process.argv.find(v=>v.startsWith('--'+k+'='))?.split('=').slice(1).join('=');
const check=process.argv.includes('--check');
const bytes=data=>JSON.stringify(data)+'\n';
function emit(file,data){
 const p=path.join(base,file);
 if(check)assert.ok(fs.readFileSync(p,'utf8').replace(/\r\n/g,'\n')===data,file+' mismatch');
 else fs.writeFileSync(p,data);
}
function evolve(state,generations,save=()=>{}){
 const target=state.pop*generations;
 while(state.entries.length<target){
  S.step(state);
  if(state.entries.length%state.pop===0){
   const top=state.entries[state.winners.at(-1)];
   console.log(state.world,state.mode,state.winners.length,top.id,top.g.kind,top.life);
   save(state);
  }
 }
 return state;
}
function checkpoint(file){
 const p=path.resolve(file),exists=fs.existsSync(p);
 if(path.extname(p)!=='.json'||/evo(History|Report)\.json$/i.test(p))throw Error('Choose a separate JSON file');
 if(exists&&arg('from'))throw Error('Choose a fresh output for a fork');
 const source=arg('from')||p;
 const saved=(exists||arg('from'))?JSON.parse(fs.readFileSync(source,'utf8')):null;
 const state=saved?(arg('line')?saved[arg('line')]:saved):S.create({world:arg('world')||'earth',seed:+(arg('seed')||603),
  mode:arg('mode')||'live',pop:+(arg('pop')||14),steps:+(arg('steps')||180),laps:+(arg('laps')||5),mutation:+(arg('mutation')||1)});
 S.check(state);
 const count=+(arg('generations')||10);
 if(!Number.isSafeInteger(count)||count<1)throw Error('Invalid number of generations');
 const goal=state.winners.length+count;
 const lock=p+'.lock',fd=fs.openSync(lock,'wx');fs.closeSync(fd);
 try{
  if(exists&&JSON.stringify(state)!==JSON.stringify(JSON.parse(fs.readFileSync(p,'utf8'))))throw Error('Changed checkpoint');
  if(!exists&&fs.existsSync(p))throw Error('New checkpoint exists');
  evolve(state,goal,s=>{const tmp=p+'.'+process.pid+'.tmp';fs.writeFileSync(tmp,bytes(s));fs.renameSync(tmp,p)});
 }finally{fs.unlinkSync(lock)}
}
function train(){
 const history={};
 for(const mode of ['live','material'])for(const world of ['earth','sun']){
  const live=mode==='live',s=S.create({world,mode,pop:live?21:14,laps:10,steps:360,seed:603});
  history[live?world:world+'Body']=evolve(s,live?20:8);
  assert(S.check(s));
 }
 emit('evoHistory.json',bytes(history));
 return history;
}
function main(){
 if(arg('out'))return checkpoint(arg('out'));
 if(process.argv.includes('--train'))return train();
 if(process.argv.includes('--validate'))return validate(JSON.parse(fs.readFileSync(path.join(base,'evoHistory.json'),'utf8')));
 if(process.argv.includes('--quick')){
  const h=JSON.parse(fs.readFileSync(path.join(base,'evoHistory.json'),'utf8'));
  const report=JSON.parse(fs.readFileSync(path.join(base,'evoReport.json'),'utf8'));
  for(const [key,s] of Object.entries(h)){
   S.check(s);const e=s.entries[s.winners.at(-1)];
   assert.equal(e.id,report[key].id);
   assert.deepEqual(S.evaluate(e.g,s).life,e.life);
   for(const sign of [-1,1]){
    const a=E.run(e.g,{world:s.world,mode:s.mode,sign,laps:10,steps:720,substeps:2,model:E.compile(e.g,720,8),record:false});
    const r=report[key].controls[sign][s.mode];
    assert.equal(a.first,r.first);assert(Math.abs(a.max-r.max)<1e-5*Math.max(1,r.max));
   }
  }
  console.log('PASS four archives and eight reference orbits');return;
 }
 if(check)return validate(train());
 console.log('Use --out=run.json [--world=earth|sun --mode=live|material --generations=10], --train, --validate, or --check');
}
if(require.main===module)main();

function validate(history){
 const csv=['lineage,id,kind,mode,ablation,sign,laps,steps_per_lap,substeps,angles,action_intervals,seed,bias_sigma,initial_speed_factor,first_exit_lap,pass,peak_m,terminal_m,rms_m,fraction_inside'];
 const report={};
 for(const [key,state] of Object.entries(history)){
  S.check(state);
  const {world,mode}=state,top=state.entries[state.winners.at(-1)],initial=state.entries[state.winners[0]];
  const data=report[key]={id:top.id,initial:initial.id,controls:{},held:{},long:{},fine:{},bench:[]};
  const g=top.g,model=E.compile(g,720,8);
  for(let stage=1;stage<=5;stage++){
   const b=B.run(g,{stage,mode:'live'});
   data.bench.push([b.maxX,b.maxTilt,b.endZ]);
  }
  const summarize=a=>({first:a.first,max:a.max,end:a.end,ok:a.passed,inside:a.inside});
  function test(sign,variant=mode,{laps=10,seed=603,bias=0,delta=1,substeps=2,steps=720,m=model,e=top,ablation='none'}={}){
   const a=E.run(e.g,{world,sign,laps,mode:variant,seed,bias,delta,steps,substeps,model:m,record:false,ablation});
   assert(a.max>=0&&a.max>=a.end&&a.passed===(a.max<=a.limit));
   csv.push([key,e.id,e.g.kind,variant,ablation,sign,laps,steps,substeps,m.res,m.levels,seed,bias,delta,
    a.first==null?'':a.first.toFixed(8),+a.passed,...[a.max,a.end,a.rms,a.inside].map(x=>x.toPrecision(11))].join(','));
   return summarize(a);
  }
  for(const sign of [1,-1]){
   const ctl=data.controls[sign]={};
   for(const v of (mode==='live'?['live','locked','blind','material','fixed']:['material','fixed']))ctl[v]=test(sign,v);
   for(const ablation of ['memoryOff','frozen'])ctl[ablation]=test(sign,mode,{ablation});
   ctl.initial=test(sign,mode,{e:initial,m:E.compile(initial.g,720,8)});
   data.fine[sign]=test(sign,mode,{m:E.compile(g,1440,16),substeps:4});
   if(world==='earth')data.long[sign]=test(sign,mode,{laps:100});
   else data.long[sign]=test(sign,mode,{laps:30});
   const hidden=[];
   if(mode==='live'){
    for(let seed=907;seed<915;seed++)hidden.push(test(sign,mode,{seed}));
    const stress=[test(sign,mode,{seed:907,bias:1}),test(sign,mode,{seed:907,bias:-1}),
      test(sign,mode,{seed:907,delta:.8}),test(sign,mode,{seed:907,delta:1.2})];
    data.held[sign]={passed:hidden.filter(x=>x.ok).length,n:hidden.length,stress};
   }
   console.log(key,sign,'training',top.life,'validation',ctl[mode].first,ctl[mode].max,'long',data.long[sign].first,'held',data.held[sign]?.passed);
  }
 }
 emit('evoReport.json',bytes(report));emit('evoValidation.csv',csv.join('\n')+'\n');
 console.log('PASS',csv.length-1,'orbit validations');
}
