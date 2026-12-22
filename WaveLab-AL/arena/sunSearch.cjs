// Seeded, family-preserving descent from sunBody id=96. Only training and
// refinement cases rank candidates. Held-out cases never feed selection.
'use strict';
const {Worker,isMainThread,parentPort}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const S=require('./sunShapes.js'),E=require('./sunFlight.js');
const ancestor=require('./evoHistory.json').sunBody.entries[96].g;
const training=[
 {name:'基準 −400 mm/s',dv:-.4},
 {name:'−360 mm/s・姿勢 +2°',dv:-.36,pitch:2,spin:.001,mass:1.02,wave:.001,phase:1.3},
 {name:'−440 mm/s・姿勢 −2°',dv:-.44,pitch:-2,spin:-.001,mass:.98,wave:.001,phase:3.1},
 {name:'90日目に +25 mm/s',dv:-.4,kick:.025,when:90,radial:.01,light:.998}
];
const hold=[
 {name:'初速を反転 +400 mm/s',dv:.4},
 {name:'−320 mm/s・軽量',dv:-.32,pitch:4,spin:-.002,mass:.96,light:1.002,wave:.001,phase:.4},
 {name:'−480 mm/s・重量増',dv:-.48,pitch:-4,spin:.002,mass:1.04,light:.998,wave:.001,phase:2.9},
 {name:'120日目に −40 mm/s',dv:-.4,kick:-.04,when:120,radial:-.015,pitch:1,wave:.001,phase:2.4},
 {name:'位置ずれ +50 km・応答誤差',dv:-.4,offset:50,shift:.06,pitch:3.5,wave:.001,phase:4.2},
 {name:'180日目に +50 mm/s',dv:-.4,kick:.05,when:180,radial:.012,offset:-45,spin:.003,shift:-.04,pitch:-3},
 {name:'初期角速度 +0.01°/s',dv:-.4,spin:.01,pitch:5,wave:.002,phase:.9},
 {name:'姿勢 −8°・複合外乱',dv:-.42,pitch:-8,spin:-.003,offset:20,light:1.003,radial:-.02,mass:.97,kick:.03,when:60}
];
const cases=training.concat(hold);
const modes=['free','frozen','neutral','gravity','locked','memoryOff'];
const rnd=x=>Math.round(x*1e6)/1e6;
function metrics(r){
 const {rows,...values}=r;
 return Object.fromEntries(Object.entries(values).map(([k,v])=>[k,typeof v==='number'?rnd(v):v]));
}
function task({entry,dt,res,levels,days,screen=false,ids,which}){
 const g=entry.g,model=E.compile(g,res,levels);
 const fly=(i,mode)=>metrics(E.run(g,{scenario:cases[i],days,mode,dt,stop:screen,record:false,model}));
 if(!screen)return ids.flatMap(caseIndex=>which.map(mode=>({id:entry.id,caseIndex,mode,...fly(caseIndex,mode)})));
 const r=training.map((_,i)=>fly(i,'free')),f=fly(0,'frozen');
 const span=a=>a.cut?0:(a.first??days);
 const life=r.map(span),avg=life.reduce((x,y)=>x+y)/life.length;
 const min=Math.min(...life),delta=f.cut?0:life[0]-span(f);
 const score=.48*min+.33*avg+.19*life[0]+.07*Math.max(-100,Math.min(100,delta));
 return {...entry,score:rnd(score),life,frozen:f.cut?null:span(f),cut:r.filter(x=>x.cut).length};
}
if(!isMainThread)parentPort.on('message',m=>parentPort.postMessage(task(m)));
function pool(count){
 const workers=Array.from({length:count},()=>new Worker(__filename));
 async function map(items){
  const rows=[];let i=0;
  await Promise.all(workers.map(async w=>{
   while(i<items.length){
    const index=i++;
    rows[index]=await new Promise((ok,fail)=>{
     function failed(e){w.off('message',done);fail(e)}
     function done(r){w.off('error',failed);ok(r)}
     w.once('error',failed);w.once('message',done);w.postMessage(items[index]);
    });
   }
  }));
  return rows;
 }
 return {map,close:()=>workers.forEach(w=>w.terminate())};
}
const clip=(x,l,h)=>rnd(Math.max(l,Math.min(h,x)));
function offspring(id,kind,gen,ranked,seed){
 let state=(seed+Number(id)*2654435761)>>>0;
 function random(){
  state=(state+0x6d2b79f5)|0;let v=Math.imul(state^state>>>15,state|1);
  v^=v+Math.imul(v^v>>>7,v|61);return ((v^v>>>14)>>>0)/4294967296;
 }
 const parent=ranked.length&&random()>.13?ranked[Math.floor(random()**2*Math.min(4,ranked.length))]:null;
 const g={cut:.45,...(parent?parent.g:ancestor),kind};
 if(gen>1||Number(id)%8!==0){
  const magnitude=!parent?1.45:random()<.18?1:random()<.55?.5:.18;
  const jump=x=>magnitude*x*(random()+random()-1);
  const test=()=>!parent||random()<.55;
  if(test())g.cut=clip(g.cut+jump(.5),.1,.85);
  if(test())g.fold=clip(g.fold+jump(44),6,78);
  if(test())g.aspect=clip(g.aspect*2**jump(1.35),.33,3);
  if(test())g.twist=clip(g.twist+jump(54),-76,76);
  if(test())g.absorb=clip(g.absorb+jump(.23),.04,.6);
  g.reflect=clip(g.reflect+(test()?jump(.34):0),.05,.96-g.absorb);
  if(test())g.contrast=clip(g.contrast+jump(.6),.15,1);
  if(test())g.tau=clip(g.tau*10**jump(1.45),600,5e5);
  const wi=Math.floor(random()*4);
  g.w=g.w.map((v,i)=>clip(v+((wi===i||test())?jump(6):0),-10,10));
 }
 return {id:'D'+id,gen,g,parent:parent?parent.id:'097'};
}
const base={id:'097',g:ancestor,parent:null,gen:0},rank=(a,b)=>b.score-a.score||a.id.localeCompare(b.id);
const dest=name=>path.join(__dirname,name);
function store(name,value){
 const file=dest(name),data=typeof value==='string'?value:JSON.stringify(value)+'\n';
 if(process.argv.includes('--check')){
  if(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==data)throw Error('Mismatch '+name);
 }else fs.writeFileSync(file,data);
}
async function train(p){
 const seed=972603,entries=[],champions=['097'],archive=S.kinds.map(()=>[]);
 const coarse={dt:60,res:180,levels:2,screen:true,days:730},pop=8,generations=16;
 entries.push(...await p.map([{entry:base,...coarse}]));
 for(let gen=1;gen<=generations;gen++){
  let queue=[];
  S.kinds.forEach((k,i)=>{
   for(let j=0;j<pop;j++){
    const num=((gen-1)*S.kinds.length+i)*pop+j;
    const entry=offspring(String(num).padStart(4,'0'),k,gen,archive[i],seed);
    queue.push({entry,...coarse});
   }
  });
  const results=await p.map(queue);entries.push(...results);
  archive.forEach((a,i)=>{a.push(...results.filter(r=>r.g.kind===S.kinds[i]));a.sort(rank)});
  const top=archive.map(a=>a[0]).sort(rank)[0];champions.push(top.id);
  console.log('Generation',gen,top.id,top.g.kind,top.score,top.life,top.frozen);
 }
 const bank={seed,pop,generations,coarse,entries,champions};
 store('sunHistory.json',bank);
 return bank;
}
module.exports={pool,task,training,hold,cases,modes,rank,train,store,dest,base};

const regular={dt:30,res:720,levels:4},fine={dt:15,res:1440,levels:8};
async function refine(p,bank){
 const shortlist=S.kinds.flatMap(k=>bank.entries.filter(x=>x.gen&&x.g.kind===k).sort(rank).slice(0,4));
 const screened=await p.map(shortlist.map(entry=>({entry,screen:true,...regular,days:1096})));
 const finalists=S.kinds.map(k=>screened.filter(x=>x.g.kind===k).sort(rank)[0]);
 const check=await p.map(finalists.map(entry=>({entry,screen:true,...fine,days:1096})));
 const board=check.map((x,i)=>({...x,regularScore:finalists[i].score,regularLife:finalists[i].life,
     robust:Math.min(finalists[i].score,x.score)})).sort((a,b)=>b.robust-a.robust);
 store('sunFinals.json',{screened,board});
 console.log('Finalists',board.map(x=>[x.id,x.g.kind,x.robust,x.life,x.frozen]));
 return board;
}
function split(entry,settings,days,ids,which){
 return ids.map(i=>({entry,...settings,days,ids:[i],which}));
}
const idx=cases.map((_,i)=>i);
async function validate(p,bank,board){
 const winner=board[0],selected=[base,winner],work=[];
 for(const e of selected){
  for(const mode of ['free','frozen'])work.push(...split(e,regular,1096,idx,[mode]));
  for(const mode of ['gravity','locked','neutral','memoryOff'])work.push(...split(e,regular,1096,[0,4],[mode]));
 }
 for(const e of board.slice(1))work.push(...split(e,regular,1096,[0,4],['free']));
 const tests=(await p.map(work)).flat();
 const fineWork=[];
 for(const e of selected){
  for(const mode of ['free','frozen'])fineWork.push(...split(e,fine,1096,idx,[mode]));
 }
 const extra={dt:7.5,res:2880,levels:12};
 const finerWork=selected.flatMap(e=>split(e,extra,1096,[0,4],['free']));
 const finer=(await p.map(fineWork.concat(finerWork))).flat();
 const lines=['id,caseIndex,mode,dt_s,angles,levels,simulated_days,cut,exit_10000km_d,exit_1000km_d,max_km,final_km,inside_fraction,returns,max_deg_s,action_min,action_max'];
 for(const [values,opt] of [[tests,regular],[finer.slice(0,fineWork.length),fine],[finer.slice(fineWork.length),extra]]){
  for(const t of values)lines.push([t.id,t.caseIndex,t.mode,opt.dt,opt.res,opt.levels,t.days,+t.cut,t.first,t.tight,t.max,t.end,t.inside,t.returns,t.rate,t.actionMin,t.actionMax].join(','));
 }
 store('sunTrials.csv',lines.join('\n')+'\n');
 const picks=['097',...board.map(x=>x.id)];
 // Slider shows a representative born each generation. On a tied
 // screening score prefer the finalist with better refinement rank.
 const tier=e=>picks.includes(e.id)?picks.indexOf(e.id):999;
 const champions=bank.champions.map((_,i)=>bank.entries.filter(e=>e.gen===i)
  .sort((a,b)=>b.score-a.score||tier(a)-tier(b)||rank(a,b))[0].id);
 const needed=new Set(champions.concat(picks));
 for(const key of needed){
  const e=bank.entries.find(x=>x.id===key);
  if(e.parent)needed.add(e.parent);
 }
 const entries=bank.entries.filter(e=>needed.has(e.id));
 const data={entries,champions,picks,best:winner.id,cases,tests,options:regular};
 store('sunData.json',data);
 console.log('Replay',picks,'cases',tests.length,'step checks',finer.length);
}
if(isMainThread&&require.main===module){
 const p=pool(Math.min(8,Math.max(1,os.availableParallelism()-2)));
 (async()=>{
  const arg=x=>process.argv.includes('--'+x);
  const b=arg('refine')||arg('validate')?require('./sunHistory.json'):await train(p);
  const board=arg('validate')?require('./sunFinals.json').board:await refine(p,b);
  await validate(p,b,board);
 })().catch(e=>{console.error(e);process.exitCode=1}).finally(p.close);
}
