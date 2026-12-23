'use strict';
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {Worker,isMainThread,workerData,parentPort}=require('node:worker_threads');
const {fly}=require('./sim.cjs'),plan=require('./plan.cjs');
const root=path.resolve(__dirname,'../../../../verify-sun097/noon-20261223');
const f=x=>path.join(root,x),read=x=>JSON.parse(fs.readFileSync(f(x),'utf8'));
const deadline=Date.parse('2026-12-23T12:00:00+09:00');
const workers=6,files=['runner.cjs','sim.cjs','body.cjs','cable.cjs','layouts.cjs','plan.cjs','../../sunFlight.js','../../sunShapes.js','../../evoFaces.js','../../../../verify-sun097/20261223/best.json'];
const hash=crypto.createHash('sha256');for(const x of files)hash.update(fs.readFileSync(path.resolve(__dirname,x)));const modelHash=hash.digest('hex');
const fmt=i=>'sets/'+String(i).padStart(6,'0')+'.json';
const atomic=(name,value)=>{
 const temp=f(name)+'.'+process.pid+'.part';fs.writeFileSync(temp,JSON.stringify(value));fs.renameSync(temp,f(name));
};
if(!isMainThread){
 const flag=new Int32Array(workerData);
 parentPort.on('message',job=>{try{parentPort.postMessage(fly(job,flag))}catch(e){parentPort.postMessage({error:e.stack})}});
}
async function main(){
 const lock=f('run.lock'),now=Date.now(),resume=process.argv.includes('--resume');
 if(now>=deadline||fs.existsSync(f('STOP')))throw Error('Stop condition');
 if(!resume&&fs.existsSync(root))throw Error('Result directory exists');
 if(resume){
  const prev=read('status.json');
  if(prev.modelHash!==modelHash||prev.deadline!==deadline||prev.status!=='running'||Date.now()-prev.updated<180000)throw Error('Unsafe continuation');
  if(fs.existsSync(lock)&&Date.now()-fs.statSync(lock).mtimeMs<180000)throw Error('Lease still fresh');
  try{process.kill(prev.pid,0);throw Error('Live PID')}catch(e){if(e.code!=='ESRCH')throw e}
  if(fs.existsSync(lock))fs.renameSync(lock,f('expired-'+now+'.lock'));
 }
 fs.mkdirSync(f('sets'),{recursive:true});
 const token=process.pid+'-'+now;
 fs.writeFileSync(lock,token,{flag:'wx'});
 const state={status:'running',modelHash,pid:process.pid,workers,started:resume?read('status.json').started:now,deadline,updated:now,
  completedSets:0,flights:0,individualFlights:0,cuts:{},labels:{},errors:0,qualified:0,phase:'prepare'};
 const pool=Object.fromEntries(plan.ids.map(id=>[id,[]])),done=new Set(),fixed=plan.fixed();
 const flag=new Int32Array(new SharedArrayBuffer(4)),team=[];
 let fixedIndex=0,seq=0,timer,active=null,aborting=false;
 const owns=()=>fs.existsSync(lock)&&fs.readFileSync(lock,'utf8')===token;
 function save(){
  if(!owns())throw Error('Lost writer lock');
  state.updated=Date.now();const date=new Date();fs.utimesSync(lock,date,date);
  state.active=active?{key:active.key,label:active.label,layout:active.cfg.layout,done:active.results.filter(Boolean).length,total:active.items.length}:null;
  atomic('status.json',state);
 }
 function add(group){
  const {label,key,cfg,results,score}=group;
  state.completedSets++;state.flights+=results.length;
  state.labels[label]=(state.labels[label]||0)+1;
  for(const r of results){state.individualFlights+=r.n;if(r.cut)state.cuts[r.cut]=(state.cuts[r.cut]||0)+1}
  if(label==='evolve'){
   seq=Math.max(seq,cfg.seq+1);
   if(score.valid){
    const p=pool[cfg.layout];p.push({key,cfg,...score});p.sort((a,b)=>b.score-a.score||a.key-b.key);p.splice(6);
   }
  }else if(cfg.source)done.add(cfg.source+'|'+label);
  else fixedIndex++;
  if(score.valid&&score.slow===score.count)state.qualified++;
 }
 function next(){
  if(fixedIndex<fixed.length)return fixed[fixedIndex];
  const minute=(deadline-Date.now())/60000;
  const classes=['verify','diagonal','repeat','independent','fixedOptics'];
  if(seq>=plan.ids.length*3&&(minute<=57||seq%78===0)){
   const depth=minute<57?3:1,stages=minute<57?5:2;
   for(let d=0;d<depth;d++)for(let i=0;i<stages;i++)for(const l of plan.ids){
    const source=pool[l][d];if(!source||done.has(source.key+'|'+classes[i]))continue;
    return plan.validation(source.key,source.cfg,i);
   }
  }
  const branch=plan.ids[seq%plan.ids.length];
  return plan.variant(branch,seq,pool[branch]);
 }
 function stop(reason){if(!aborting){aborting=true;state.reason=reason;Atomics.store(flag,0,1)}}
 const endCheck=()=>{
  if(fs.existsSync(f('STOP')))stop('manual');
  if(Date.now()>=deadline)stop('deadline');
 };
 try{
  if(resume){
   while(fs.existsSync(f(fmt(state.completedSets+1))))add(read(fmt(state.completedSets+1)));
  }else atomic('manifest.json',{modelHash,files,workers,node:process.version,deadline,started:now,fixedSets:fixed.length,layouts:require('./layouts.cjs').layouts});
  save();
  for(let i=0;i<workers;i++)team.push(new Worker(__filename,{workerData:flag.buffer}));
  process.on('SIGINT',()=>stop('manual'));process.on('SIGTERM',()=>stop('manual'));
  timer=setInterval(()=>{try{endCheck();save()}catch(e){state.error=e.message;stop('error')}},3000);
  const alarm=setTimeout(()=>stop('deadline'),Math.max(0,deadline-Date.now()));alarm.unref();
  while(!aborting){
   endCheck();if(aborting)break;
   const trial=next(),key=state.completedSets+1;
   active={key,...trial,results:[],at:Date.now()};state.phase=trial.label;save();
   let cursor=0;
   await Promise.all(team.map(async w=>{
    while(!aborting&&cursor<trial.items.length){
     endCheck();if(aborting)return;
     const i=cursor++;
     const r=await new Promise((ok,no)=>{
      function bad(e){w.off('message',good);no(e)}
      function good(value){w.off('error',bad);ok(value)}
      w.once('message',good);w.once('error',bad);w.postMessage({...trial.items[i],cfg:trial.cfg});
     });
     if(r.error)throw Error(r.error);if(r.cut==='stop')return;
     active.results[i]=r;
    }
   }));
   if(active.results.filter(Boolean).length!==trial.items.length){atomic('partial.json',active);break}
   active.score=plan.assess(active.results);active.finished=Date.now();
   atomic(fmt(key),active);add(active);
   if(key<=3||key%25===0)console.log(new Date().toISOString(),key,trial.label,trial.cfg.layout,state.flights,'trials',JSON.stringify(state.cuts));
   active=null;
   if(key%5===0)atomic('selection.json',pool);
   save();
  }
  state.status=state.reason==='deadline'?'finished':state.reason==='manual'?'stopped':'error';
  atomic('selection.json',pool);
 }catch(e){stop('error');state.status='error';state.error=e.stack;state.errors++;throw e}
 finally{
  clearInterval(timer);await Promise.all(team.map(w=>w.terminate()));
  if(owns()){save();fs.unlinkSync(lock)}
  console.log(JSON.stringify(state));
 }
}
if(isMainThread&&require.main===module)main().catch(e=>{console.error(e.stack);process.exitCode=1});
module.exports={root,modelHash,deadline};