/* One pool per Arena document. Changing editors doesn't cancel active jobs.
   The solver never receives UI objects or a mutable reference to a saved draft. */
const LoomJobs=(()=>{
 'use strict';
 const key='luna60-loom-trials-v1',copy=o=>JSON.parse(JSON.stringify(o));
 const listeners=new Set(),workers=new Map();
 // Raw trials are available to export while this page is open. Keep them
 // separate from version history so the browser's storage quota isn't exhausted.
 const datasets=new WeakMap();
 let designs=[],serial=0,progress=[false,false,false,false,false,false],paused=false,volatile=false;
 const capacity=Math.min(2,Math.max(1,(navigator.hardwareConcurrency||2)-1));
 const current=item=>item.version===0?item.original:item.runs[item.version-1].design;
 function load(){
  try{
   const raw=JSON.parse(localStorage.getItem(key));
   if(!raw)return;
   const rows=raw.designs;
   if(!Array.isArray(rows)||rows.length>64||!Number.isInteger(raw.serial)||!Array.isArray(raw.progress))return;
   rows.forEach(item=>{
    LoomModel.validate(item.original);item.runs.forEach(run=>LoomModel.validate(run.design));
    if(!Number.isInteger(item.id)||!Number.isInteger(item.version)||!current(item))throw Error();
    if(item.job){item.job.state='queued';item.job.completed=0;item.job.best=null;paused=true}
   });
   progress=raw.progress.map(Boolean);serial=raw.serial;designs=rows;
  }catch(e){volatile=true}
 }
 function notify(save=true){
  if(save){
   try{localStorage.setItem(key,JSON.stringify({designs,progress,serial}));volatile=false}
   catch(e){volatile=true}
  }
  for(const fn of listeners)fn();
 }
 function mark(i){if(!progress[i]){progress[i]=true;notify()}}
 function validate(design,world=design.world){
  LoomModel.validate(design);
  if(design.points.length<2||!design.edges.length)throw Error('2体以上を紐で結んでください');
  const size=LoomModel.inspect(design).radius*design.scale;
  if(size>.01*(world==='sun'?149597870700:6921000))throw Error('局所近似の範囲を超えます。1目盛を短くしてください');
 }
 function add(design,name){
  validate(design);
  if(designs.length>=64)throw Error('保存は64案までです。不要な案を整理してください');
  const id=++serial;
  const item={id,name:(name||LoomModel.presets[design.name]||'自由形状').slice(0,26)+' #'+id,
   original:copy(design),version:0,runs:[],job:null,selected:true,error:'',results:{}};
  designs.push(item);progress[2]=true;notify();return item;
 }
 function worker(){
  const source=['physics','loomModel','loomPhysics','loomSearch','loomFit'].map(id=>document.getElementById(id).textContent).join('\n');
  const code=`
  let session,paused=false,timer;
  const fail=e=>postMessage({error:e.message||'試験に失敗しました'});
  function step(){
   if(paused)return;
   try{
    const start=performance.now();let p;
    do{p=session.step()}while(!p.done&&performance.now()-start<50);
    if(p.done)postMessage({result:session.result(),rows:session.rows?.()});
    else{postMessage({progress:p});timer=setTimeout(step,0)}
   }catch(e){fail(e)}
  }
  onmessage=e=>{
   try{
    const data=e.data;
    if(data.launch){
     const {world,design,replay,sectors,resume}=data.launch;
     const props=LoomModel.physical(design),targets=props.points;
     if(replay)props.points=LoomSearch.perturb(targets,replay.sample);
     const result=LoomPhysics.run({...props,sectors,resume});
     // Recheck the training horizon separately. A later violation of the
     // local approximation must not make the first checkpoint invalid.
     let checkpoint;
     if(sectors===12&&!resume){
      const short=LoomPhysics.run(props);
      const {frames,...meta}=short;
      checkpoint={meta,score:LoomSearch.score(short,targets,world)};
     }
     const score=LoomSearch.score(result,targets,replay?.stage??world,replay?.radius);
     if(replay&&Math.abs(score.ratio-replay.sample.ratio)>1e-7*Math.max(1,score.ratio))
      throw Error('保存した試験値と再計算が一致しません。学習条件を確認してください。');
     // Fleet uses the saved positions, not an interpolated force model.
     for(const f of result.frames){
      f.peakStrain=0;f.peakEdge=-1;
      for(let k=0;k<f.peakTensions.length;k++){
       const ratio=f.peakTensions[k]/(result.stiffness*result.restLengths[k]);
       if(ratio>f.peakStrain){f.peakStrain=ratio;f.peakEdge=k}
      }
     }
     postMessage({result,score,checkpoint,targets:replay||resume?targets:undefined});return;
    }
    if(data.start){session=(data.start.fit?LoomFit:LoomSearch).create(data.start);step();return}
    if(data.pause!==undefined){paused=data.pause;clearTimeout(timer);if(!paused)step()}
   }catch(e){fail(e)}
  };`;
  const url=URL.createObjectURL(new Blob([source,'\n',code],{type:'text/javascript'}));
  try{return new Worker(url)}finally{URL.revokeObjectURL(url)}
 }
 function execute(item){
  const job=item.job;
  function finish(error,data){
   workers.get(item.id)?.terminate();workers.delete(item.id);
   if(data){
    const history=data.trail;
    if(history.length>128)data.trail=history.filter((r,i)=>i===history.length-1||i%Math.ceil(history.length/127)===0);
    data.parent=job.parent;
    item.runs.push(data);item.version=item.runs.length;
    item.results={};progress[3]=true;
   }
   item.job=null;item.error=error||'';if(!designs.some(r=>r.job))paused=false;notify();setTimeout(pump,0);
  }
  try{
   const thread=worker();workers.set(item.id,thread);job.state='active';
   thread.onmessage=({data})=>{
    if(item.job!==job)return;
    if(data.error||data.result){
     if(data.result&&data.rows)datasets.set(data.result,data.rows);
     finish(data.error,data.result);return
    }
    const {completed,total,best}=data.progress;
    job.completed=completed;job.total=total;job.best=Number.isFinite(best)?best:null;
    notify(false);
   };
   thread.onerror=e=>{e.preventDefault();if(item.job===job)finish(e.message||'ワーカーを起動できません')};
   const previous=item.runs[job.parent-1];
   const prior=job.settings.fit&&previous?.stage===job.settings.stage?previous.fit?.model:undefined;
   thread.postMessage({start:{...job.settings,design:current(item),prior}});
  }catch(e){finish(e.message)}
 }
 function pump(){
  if(paused)return;
  for(const item of designs){
   if(workers.size>=capacity)break;
   if(item.job?.state==='queued')execute(item);
  }
  notify(false);
 }
 function enqueue(items,settings){
  const rows=items.filter(i=>!i.job);
  if(!rows.length)throw Error('未実行の設計を選択してください');
  for(const item of rows)validate(current(item),settings.stage==='sun'?'sun':'earth');
  for(const item of rows){
   item.error='';
   item.job={parent:item.version,settings:copy(settings),state:'queued',completed:0,total:settings.trials+settings.holdout*2,best:null};
  }
  notify();pump();
 }
 function pause(){
  paused=!paused;
  workers.forEach(w=>w.postMessage({pause:paused}));notify(false);pump();
 }
 function cancel(item){
  workers.get(item.id)?.terminate();workers.delete(item.id);item.job=null;
  if(!designs.some(r=>r.job))paused=false;
  notify();pump();
 }
 function remove(item){
  if(item.job)return;
  designs=designs.filter(i=>i!==item);notify();
 }
 function launch(items,world,update,finish,replay=null,sectors=1,series=null){
  if(!items.length||items.length>32)throw Error('投入は1〜32案を選択してください');
  const todo=items.map(item=>{
   const design=copy(current(item));
   validate(design,world);design.world=world;
   if(world==='sun')design.stiffness=1e-10;
   return {id:item.id,name:item.name,design,version:item.version};
  });
  const out=[],w=worker();let ended=false;
  function stop(){ended=true;w.terminate()}
  function send(){update(out.length,todo.length);w.postMessage({launch:{world,design:todo[out.length].design,replay,sectors,resume:series?.states[out.length]}})}
  function fail(msg){stop();finish(msg)}
  w.onmessage=({data})=>{
   if(ended)return;
   if(data.error){fail(data.error);return}
   const entry={...todo[out.length],result:data.result,score:data.score,checkpoint:data.checkpoint,targets:data.targets,stage:replay?.stage??world};
   out.push(entry);
   if(out.length<todo.length){send();return}
   stop();
   if(series){finish(null,out);return}
   for(const test of out){
    const row=designs.find(a=>a.id===test.id);
    if(row&&row.version===test.version){
      const brief=({passed,ratio,valid})=>({passed,ratio,valid});
      const saved=brief(test.checkpoint?.score??test.score);
      if(test.checkpoint)saved.full=brief(test.score);
      row.results[world]=saved;
     }
   }
   if(!replay)mark(world==='earth'?4:5);
   if(!replay&&items[0].id)notify();
   finish(null,out);
  };
  w.onerror=e=>{e.preventDefault();fail(e.message||'軌道計算を開始できません')};
  send();return stop;
 }
 // Advance from a compact solver state. Never feed deformed positions back
 // as targets, or overwrite a training record with a later lap's result.
 function stepFleet(entries,restart,update,finish){
  const items=entries.map(e=>({id:e.id,name:e.name,version:0,original:e.design}));
  const states=entries.map(e=>restart?undefined:e.result.resume);
  if(!restart&&states.some(s=>!s))throw Error('終点の状態を取得できません。最初から再試験してください。');
  return launch(items,entries[0].result.world,update,(error,next)=>{
   if(error){finish(error);return}
   for(const [i,e] of next.entries()){
    const prev=entries[i];
    e.version=prev.version;
    if(!restart){
     e.history={invalid:prev.history?.invalid||!prev.score.valid,
                failed:prev.history?.failed||prev.score.valid&&!prev.score.passed};
    }
   }
   finish(null,next);
  },null,12,{states});
 }
 load();
 return {mark,add,enqueue,remove,cancel,launch,stepFleet,current,notify,pause,rows:run=>datasets.get(run),
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn)},
  get state(){return {designs,progress,paused,capacity,volatile}}};
})();
