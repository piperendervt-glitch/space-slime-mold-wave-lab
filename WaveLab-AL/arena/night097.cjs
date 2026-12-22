/* Resume-safe, deadline-limited experiment runner. Each worker runs exactly
   one flight or one 3D check at a time. No network, GPU or external AI. */
'use strict';
const {Worker,isMainThread,parentPort}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path');
const shape=require('./sunShapes.js'),flight=require('./sunFlight.js'),spin=require('./sunSpin.cjs');
const board=require('./sunFinals.json').board,seedGenome=require('./evoHistory.json').sunBody.entries[96].g;
const num=x=>Math.round(x*1e6)/1e6,bound=(x,l,r)=>num(Math.max(l,Math.min(r,x)));
function dice(seed){
 let s=seed>>>0;
 return ()=>{s=(s+0x6d2b79f5)|0;let v=Math.imul(s^s>>>15,s|1);
  v^=v+Math.imul(v^v>>>7,v|61);return ((v^v>>>14)>>>0)/4294967296};
}
function spawn(state,idx){
 const serial=state.generation*state.size+idx+1,rand=dice(state.seed+Math.imul(2654435761,serial));
 const type=shape.kinds[idx%shape.kinds.length],pick=a=>a[Math.floor(rand()*a.length)];
 const shortlist=state.hall.filter(e=>e.g.kind===type);
 const original=board.find(e=>e.g.kind===type);
 const base=(idx<8&&!state.generation)?original:rand()<.12?{id:'097',g:seedGenome}:
  shortlist.length&&rand()<.72?pick(shortlist):original;
 const g={cut:.45,...base.g,kind:type,w:base.g.w.slice()},parents=[base.id];
 if(state.generation||idx>=8){
  if(rand()<.25){
   const q=pick(state.hall.length?state.hall:board);
   if(q.id!==base.id){parents.push(q.id);g.w=q.g.w.slice();g.tau=q.g.tau}
  }
  const factor=pick([.07,.18,.35,.7,1.5]),j=s=>(rand()+rand()-1)*factor*s,change=()=>rand()<.52;
  if(change())g.fold=bound(g.fold+j(45),6,78);
  if(change())g.aspect=bound(g.aspect*2**j(1.6),.33,3);
  if(change())g.cut=bound(g.cut+j(.55),.1,.85);
  if(change())g.twist=bound(g.twist+j(56),-76,76);
  if(change())g.absorb=bound(g.absorb+j(.23),.04,.6);
  g.reflect=bound(g.reflect+(change()?j(.31):0),.05,.96-g.absorb);
  if(change())g.contrast=bound(g.contrast+j(.64),.15,1);
  if(change())g.tau=bound(g.tau*10**j(1.45),600,5e5);
  const wi=pick([0,1,2,3]);
  g.w=g.w.map((v,i)=>bound(v+(i===wi||change()?j(6):0),-10,10));
 }
 return {id:'N'+String(serial).padStart(7,'0'),parents,gen:state.generation+1,g,score:0,stage:0,runs:[]};
}
const nominal={dv:-.4};
function challenge(gen,seed){
 const rand=dice(seed+Math.imul(gen,40503)),offset=k=>num(k*(2*rand()-1));
 return {dv:offset(.05)-.4,radial:offset(.018),offset:offset(60),mass:1+offset(.04),pitch:offset(5),
  spin:offset(.003),shift:offset(.06),wave:.002,phase:offset(Math.PI),light:1+offset(.003),kick:offset(.05),when:120+Math.floor(offset(65))};
}
const shared=[
 {dv:-.37,pitch:2.5,spin:-.001,mass:1.02,radial:-.01,wave:.001},
 {dv:-.43,pitch:-2.5,spin:.001,mass:.98,radial:.01,wave:.001,phase:1.2},
 {dv:-.4,offset:50,kick:-.035,when:120,spin:.002,pitch:3,shift:.04,wave:.001,phase:2.2}
];
// Every survivor gets the same fixed conditions and the same unseen draw per generation.
// The audit cases are logged only, never used to choose parents.
function jobs(e,stage,draw){
 const job=(key,scenario,days,dt,res,levels,mode='free',g=e.g)=>({key,scenario,days,dt,res,levels,mode,g});
 if(stage===0)return [job('base',nominal,1096,45,240,3)];
 if(stage===1)return [...shared,draw].map((c,i)=>job('mix'+i,c,1096,30,480,4));
 if(stage===2)return [job('fine',nominal,1096,15,1440,8),job('frozen',nominal,1096,15,1440,8,'frozen'),
   ...[-1,1].map(i=>job(i<0?'buildLo':'buildHi',{dv:-.4,pitch:-i*1.5,spin:i*.0015,mass:1+.025*i,light:1-.002*i},
     1096,20,720,6,'free',{...e.g,fold:e.g.fold+i*.5,twist:e.g.twist-i*.5,reflect:e.g.reflect*(1+i*.02)}))];
 if(stage===3)return [job('long',nominal,3653,15,1440,8),job('repeat',nominal,3653,7.5,2880,12),
    job('longMix',shared[2],3653,15,1440,8),job('memoryOff',nominal,3653,15,1440,8,'memoryOff'),
    job('opposite',{dv:.4},1096,30,720,4),job('stress',draw,3653,15,1440,8)];
 if(stage===4)return [{key:'tilt',g:e.g,spin:true},{key:'tiltMirror',g:e.g,spin:true},
   job('audit1',{dv:-.48,spin:.002,pitch:4.7,mass:1.05,kick:.04,when:60},1096,15,1440,8),
   job('audit2',{dv:-.32,spin:-.002,pitch:-4.7,mass:.95,kick:-.04,when:60},1096,15,1440,8)];
 throw Error('Unknown stage');
}
function evaluate(j){
 const {key,g,scenario,days,dt,mode,res,levels}=j;
 if(j.spin){
  const a=key==='tilt'?1:-1,r=spin.run(g,{dt:2.5,tilt:a*.5,spin:a*.001});
  return {key,maxOff:num(r.maxOff),maxSpin:num(r.maxSpin),dt:2.5,seconds:3600};
 }
 const model=flight.compile(g,res,levels);
 const r=flight.run(g,{model,scenario,days,mode,dt,record:false,stop:true});
 return {key,days,dt,res,levels,mode,cut:r.cut,observed:num(r.days),first:r.first===null?null:num(r.first),
  tight:r.tight===null?null:num(r.tight),max:num(r.max),end:num(r.end),rate:num(r.rate)};
}
if(!isMainThread)parentPort.on('message',j=>{
 try{parentPort.postMessage(evaluate(j))}catch(err){parentPort.postMessage({key:j.key,error:String(err.message)})}
});
function rank(a,b){return b.stage-a.stage||b.score-a.score||a.id.localeCompare(b.id)}
function assess(e,phase){
 const get=k=>e.runs.find(r=>r.key===k);
 const life=k=>{const r=get(k);return !r||r.error||r.cut?0:r.first??r.days};
 const span=(...ks)=>Math.min(...ks.map(life));
 const base=life('base');
 const mix=span('mix0','mix1','mix2','mix3');
 const built=span('fine','buildLo','buildHi');
 const long=span('long','repeat'),hard=span('longMix','stress');
 const gain=get('frozen')&&!get('frozen').cut&&!get('frozen').error?Math.max(0,life('fine')-life('frozen')):0;
 const bonus=long?Math.max(0,1-Math.max(get('long').max,get('repeat').max)/10000):0;
 const tilt=phase>=4?Math.max(get('tilt').maxOff??180,get('tiltMirror').maxOff??180):0;
 e.score=num(.12*base+.5*mix+.6*built+.9*long+.45*hard+.06*gain+80*bonus-tilt);
 if(e.runs.some(r=>r.error||r.cut)&&phase===0)e.score=0;
 const pass=[base>=365,mix>=365,built>=730,long>=1096&&hard>=365,tilt<20][phase];
 e.stage=phase===4?(pass?4:3):Math.min(3,phase+Number(pass));
 return phase<4&&pass;
}
function groupTop(items,limit){
 const result=[],seen=new Set();
 for(const e of [...items].sort(rank)){
  if(!seen.has(e.g.kind)){seen.add(e.g.kind);result.push(e)}
 }
 for(const e of [...items].sort(rank))if(result.length<limit&&!result.includes(e))result.push(e);
 return result.slice(0,limit);
}
function compactEntry(e){
 return {id:e.id,gen:e.gen,stage:e.stage,g:e.g,parents:e.parents,score:e.score,
   runs:e.runs.filter(x=>['long','repeat','longMix','base','fine','frozen','memoryOff','tilt','tiltMirror','stress','audit1','audit2','opposite'].includes(x.key))};
}
function finalists(hall){
 const selected=groupTop(hall,12).sort(rank);
 return selected.map(compactEntry);
}

const jst=ms=>new Date(ms+32400000).toISOString().slice(0,19).replace('T',' ');
function render(s){
 const title={running:'探索中',finished:'終了',stopped:'手動停止',error:'停止・要確認'}[s.status];
 const rows=finalists(s.hall).map(e=>{
  const time=(k,f='first')=>{const r=e.runs.find(r=>r.key===k);return !r?'—':r.cut?'高速・保留':r.error?'計算エラー':r[f]===null?
   '≧'+(r.first??r.days).toFixed(0):r[f].toFixed(1)};
  return '<tr><td>'+e.id+'　'+shape.names[e.g.kind]+'</td><td>'+e.stage+'</td><td>'+time('base')+'</td><td>'+time('long')+'</td><td>'+time('repeat')+'</td><td>'+time('repeat','tight')+'</td><td>'+time('opposite')+'</td><td>'+time('tilt','maxOff')+'</td></tr>';
 }).join('');
 return '<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
 (s.status==='running'?'<meta http-equiv="refresh" content="30">':'')+
 '<title>太陽周回 #097　夜間探索</title><style>body{color:#edf6ff;background:#06111e;font:15px/1.8 system-ui;margin:4vw auto;max-width:1080px;padding:0 14px}b,a{color:#70f1d2}span{color:#ffcd81}header{font-size:13px;letter-spacing:.14em}h1{font-size:clamp(22px,4vw,32px);margin:.4em 0}section{overflow:auto;background:#0d2030;border:1px solid #304251;border-radius:12px}table{font-variant-numeric:tabular-nums;border-collapse:collapse;width:100%;text-align:right;white-space:nowrap}td,th{padding:9px;border-bottom:1px solid #253848}td:first-child,th:first-child{text-align:left;color:#82e2d4}p{color:#bccdde}div{font-size:18px}small{color:#a8becf}a{display:inline-block;padding:6px 12px;background:#143435;border-radius:9px;margin-right:8px}</style>'+
 '<header>LUNA 60　/　太陽周回 #097　　<b>'+title+'</b></header><h1>自由回転の夜間探索</h1>'+
 '<div><b>'+s.generation+' 世代</b>　'+(s.generation*s.size)+' 体　'+s.flights+' 飛行　'+s.spinTests+' 回の3軸試験</div>'+
 '<p>最終更新 '+jst(s.updated)+'　終了予定 '+jst(s.until)+'（日本時間）　'+s.workers+' 並列<br>表示は完了世代の累計。現在の工程　<span id="step">'+s.phase+'</span>　高速回転による打ち切り '+s.cuts+' 件　計算エラー '+s.errors+' 件</p>'+
 '<p id="old"></p><section><table><thead><tr><th>個体と形</th><th>段階</th><th>初選</th><th>15 秒刻み</th><th>7.5 秒刻み</th><th>厳格</th><th>逆向き</th><th>面外角 °</th></tr></thead><tbody>'+rows+'</tbody></table></section>'+
 '<p>値は目標点から初めて離れるまでの日数。基準は −400 mm/s、許容1万 km。厳格列は許容1,000 km、逆向き列は ＋400 mm/s。≧ は試験上限まで圏内、— は未実施。面外角は別途行う1時間の3軸試験の最大傾きです。3軸での長期維持は判定していません。</p>'+
 '<p>段階1は基準365日、2は外乱4条件で365日、3は製造誤差を含む3条件で730日、4は長期・外乱試験に加えて短期の面外角を両方向で20°未満に抑えた個体です。上位候補から順に追加検証します。全条件に通る保証はありません。</p>'+
 '<a href="best.json" download>best.json</a> <a href="status.json">status.json</a><p>ゲームで「太陽周回 #097　自由回転」を開き、夜間探索の読込からこのフォルダーの best.json を選択してください。追加個体はゲームの標準刻みで再計算されます。</p>'+
 '<small>30秒ごとに最新の保存結果を表示。更新が長く途絶えた場合は実行状態を確認してください。</small>'+
 '<script>if('+JSON.stringify(s.status==='running')+'&&Date.now()-'+s.updated+'>90000)document.getElementById("old").textContent="更新が途絶えています。最後の記録を表示中です。";</script></html>';
}
const phases=['基準飛行','初速と外乱','製造誤差と応答固定','10年と逆方向','3軸と独立検証'];
async function main(){
 const opt=(k,d)=>process.argv.find(v=>v.startsWith('--'+k+'='))?.slice(k.length+3)??d;
 const root=path.resolve(opt('out',''));
 if(!opt('out')||root===path.parse(root).root)throw Error('--out needs a dedicated directory');
 const file=k=>path.join(root,k),read=k=>JSON.parse(fs.readFileSync(file(k),'utf8'));
 const status='status.json';
 if(process.argv.includes('--stop')){
  if(!fs.existsSync(file(status)))throw Error('No such run');
  fs.writeFileSync(file('STOP'),'Stop requested');return;
 }
 fs.mkdirSync(file('generations'),{recursive:true});
 const limit=+opt('batches',Infinity),started=Date.now(),existing=fs.existsSync(file(status));
 const until=Date.parse(opt('until','')),seed=+opt('seed',971223),workers=+opt('workers',6),size=+opt('size',48);
 if(!Number.isInteger(workers)||workers<1||workers>16||!Number.isInteger(size)||size<8||size>500||!Number.isSafeInteger(seed)||
    !(until>started&&until-started<=86400000)||!(limit>0))throw Error('Check workers, size, seed and explicit end time within 24h');
 if(existing&&!process.argv.includes('--resume'))throw Error('Saved run exists, use --resume');
 const lock=file('night.lock');
 let fd;
 try{fd=fs.openSync(lock,'wx')}catch(e){
  if(e.code!=='EEXIST')throw e;
  if(!process.argv.includes('--resume')||Date.now()-fs.statSync(lock).mtimeMs<120000)throw Error('Another search is active or its lease has not expired');
  fs.renameSync(lock,file('expired-'+started+'.lock'));fd=fs.openSync(lock,'wx');
 }
 const token=process.pid+'-'+started;
 fs.writeFileSync(fd,token);
 const owns=()=>fs.existsSync(lock)&&fs.readFileSync(lock,'utf8')===token;
 function save(name,data){
  if(!owns())throw Error('Lost writer lease');
  const target=file(name),tmp=target+'.'+token+'.tmp';
  fs.writeFileSync(tmp,typeof data==='string'?data:JSON.stringify(data));
  fs.renameSync(tmp,target);
 }
 let s,stopping=false,timer,stopReason,team=[],finished;
 try{
  const version=require('node:crypto').createHash('sha256');
  for(const name of ['night097.cjs','sunSpin.cjs','sunShapes.js','sunFlight.js','evoFaces.js','sunFinals.json','evoHistory.json'])
   version.update(fs.readFileSync(path.join(__dirname,name)));
  const fingerprint=version.digest('hex');
  s=existing?read(status):{format:'night-run-1',started,until,seed,size,workers,generation:0,flights:0,spinTests:0,cuts:0,errors:0,hall:[],fingerprint,passes:[0,0,0,0,0]};
  if(s.seed!==seed||s.size!==size||s.fingerprint!==fingerprint)throw Error('Run parameters or source changed. Use a fresh directory.');
  if(fs.existsSync(file('STOP')))throw Error('Manual STOP present');
  Object.assign(s,{until,workers,pid:process.pid,status:'running',phase:'開始準備',updated:Date.now()});
  function snapshot(exportBest=false){
   s.updated=Date.now();const date=new Date(s.updated);fs.futimesSync(fd,date,date);
   if(exportBest)save('best.json',{format:'sun-night-1',generation:s.generation,entries:finalists(s.hall)});
   save(status,s);save('progress.html',render(s));
  }
  const stopPromise=new Promise(resolve=>finished=resolve);
  function stop(reason){
   if(stopping)return;
   stopping=true;stopReason=reason;finished(null);
   for(const w of team)w.terminate();
  }
  process.on('SIGINT',()=>stop('stopped'));process.on('SIGTERM',()=>stop('stopped'));
  const deadline=setTimeout(()=>stop('finished'),until-Date.now());
  deadline.unref();
  const begin=s.generation;
  snapshot(false);
  team=Array.from({length:workers},()=>new Worker(__filename));
  async function batch(list){
   let next=0;
   const results=[];
   const tasks=team.map(async worker=>{
    while(!stopping&&next<list.length){
     const ix=next++;
     const result=await new Promise((ok,no)=>{
      function fail(error){worker.off('message',good);no(error)}
      function good(ans){worker.off('error',fail);ok(ans)}
      worker.once('error',fail);worker.once('message',good);worker.postMessage(list[ix].job);
     });
     results[ix]=result;
    }
   });
   return Promise.race([Promise.all(tasks).then(()=>results),stopPromise]);
  }
  let failure;
  timer=setInterval(()=>{
   try{if(Date.now()>=until)stop('finished');else if(fs.existsSync(file('STOP')))stop('stopped');else snapshot()}
   catch(e){failure=e;stop('error')}
  },5000);
  while(!stopping&&s.generation-begin<limit){
   if(Date.now()>=until){stop('finished');break}
   const gen=s.generation+1,draw=challenge(gen,seed);
   const entries=Array.from({length:size},(_,i)=>spawn(s,i)),count=[];
   let active=entries;
   for(let level=0;level<=4&&active.length;level++){
    const queue=active.flatMap(e=>jobs(e,level,draw).map(job=>({e,job})));
    s.phase='第'+gen+'世代　'+phases[level]+'　'+active.length+'体';snapshot();
    const result=await batch(queue);
    if(!result)break;
    result.forEach((r,i)=>queue[i].e.runs.push(r));
    active=active.filter(e=>assess(e,level));
    count.push(level===4?entries.filter(e=>e.stage===4).length:active.length);
    active=groupTop(active,[20,8,3,2,0][level]);
   }
   if(stopping){save('partial.json',{generation:gen,draw,entries,passes:count,unfinished:true});break}
   const all=entries.flatMap(e=>e.runs);
   const errors=all.filter(r=>r.error).length;
   if(errors===all.length)throw Error('All flights failed '+all[0].error);
   const record={generation:gen,seed,draw,passes:count,entries};
   save('generations/'+String(gen).padStart(6,'0')+'.json',record);
   s.generation=gen;
   s.errors+=errors;s.cuts+=all.filter(r=>r.cut).length;
   s.flights+=all.filter(r=>!r.seconds&&!r.error).length;
   s.spinTests+=all.filter(r=>r.seconds).length;
   count.forEach((x,i)=>s.passes[i]+=x);
   const pool=s.hall.concat(entries.filter(e=>e.score>0&&!e.runs.some(r=>r.error)));
   s.hall=shape.kinds.flatMap(k=>pool.filter(e=>e.g.kind===k).sort(rank).slice(0,4)).sort(rank);
   s.phase='第'+gen+'世代 保存済み';
   snapshot(true);console.log(jst(Date.now()),s.phase,s.flights,'flights',s.hall[0]?.id,s.hall[0]?.stage);
  }
  if(failure)throw failure;
  s.status=stopReason||'finished';s.phase='完了世代を保存';snapshot(!!s.generation);
 }catch(err){
  if(s&&s.pid===process.pid&&owns()){s.status='error';s.phase='実行エラー';s.error=err.message;save(status,s);save('progress.html',render(s))}
  throw err;
 }finally{
  clearInterval(timer);await Promise.all(team.map(w=>w.terminate()));
  fs.closeSync(fd);if(owns())fs.unlinkSync(lock);
 }
}
module.exports={jobs,spawn,assess,rank,challenge,evaluate,render};
if(isMainThread&&require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
