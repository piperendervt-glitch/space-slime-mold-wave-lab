// Fast, single-thread checks. The full search is deliberately not repeated.
// Node and browser trigonometry can accumulate different spin phases, so
// replay asserts physical bounds and conclusions rather than V8-specific bits.
'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const F=require('./evoFaces.js'),G=require('./sunShapes.js'),E=require('./sunFlight.js');
const S=require('./sunSearch.cjs'),H=require('./sunHistory.json'),D=require('./sunData.json');
const {screened,board}=require('./sunFinals.json');
const near=(a,b,t)=>assert(Math.abs(a-b)<=t,`${a} vs ${b} (tolerance ${t})`);
const day=86400,R=149597870700,mu=132712440041279420000,n=Math.sqrt(mu/R**3);
const old=S.base.g,now=board[0].g;
assert.deepEqual(H.entries[0].g,require('./evoHistory.json').sunBody.entries[96].g);
assert.equal(H.entries[0].id,'097');
assert.equal(D.best,'D0805');
assert.equal(now.kind,'twin');
assert.deepEqual(D.cases,S.training.concat(S.hold));
assert.equal(S.training.length,4);
assert.equal(S.hold.length,8);
assert.equal(new Set(D.cases.map(c=>c.name)).size,12);
assert(S.training.every(c=>c.dv<0)&&S.hold[0].dv===.4);

// Check lineage and re-rank using only the four training lifetimes.
const index=new Map(H.entries.map(e=>[e.id,e]));
function scored(e,days){
 assert.equal(e.life.length,S.training.length);
 assert(e.life.every(t=>t>=0&&t<=days));
 assert.equal(e.cut,e.life.filter(t=>t===0).length);
 const mean=e.life.reduce((a,b)=>a+b,0)/e.life.length;
 const bonus=e.frozen===null?0:Math.max(-100,Math.min(100,e.life[0]-e.frozen));
 near(e.score,.48*Math.min(...e.life)+.33*mean+.19*e.life[0]+.07*bonus,6e-7);
 assert.deepEqual(e.g,index.get(e.id).g);
}
assert.equal(H.entries.length,1025);
assert.equal(H.entries.length,index.size);
assert.equal(index.size,H.pop*H.generations*G.kinds.length+1);
for(const e of H.entries){
 scored(e,730);
 near(G.build(e.g).mass,.01,1e-15);
 if(!e.gen)continue;
 const parent=index.get(e.parent);
 assert(parent&&parent.gen<e.gen);
 assert(parent.id==='097'||parent.g.kind===e.g.kind);
}
assert.equal(D.champions.length,H.generations+1);
const replay=new Set(D.entries.map(e=>e.id));
for(const e of D.entries){
 assert.deepEqual(e,index.get(e.id));
 assert(!e.parent||replay.has(e.parent));
}
for(let i=1;i<=H.generations;i++){
 const cohort=H.entries.filter(e=>e.gen===i);
 for(const k of G.kinds)assert.equal(cohort.filter(e=>e.g.kind===k).length,H.pop);
 const champ=index.get(D.champions[i]);
 assert(replay.has(champ.id)&&champ.gen===i);
 assert.equal(champ.score,Math.max(...cohort.map(e=>e.score)));
 const incumbent=H.entries.filter(e=>e.gen&&e.gen<=i).sort(S.rank)[0];
 assert.equal(H.champions[i],incumbent.id);
}
const top=G.kinds.flatMap(k=>H.entries.filter(e=>e.gen&&e.g.kind===k).sort(S.rank).slice(0,4));
assert.deepEqual(screened.map(e=>e.id),top.map(e=>e.id));
for(const e of screened)scored(e,1096);
assert.equal(new Set(board.map(e=>e.g.kind)).size,G.kinds.length);
for(const e of board){
 scored(e,1096);
 const regular=screened.filter(x=>x.g.kind===e.g.kind).sort(S.rank)[0];
 assert.equal(e.id,regular.id);
 assert.equal(e.regularScore,regular.score);
 assert.deepEqual(e.regularLife,regular.life);
 assert.equal(e.robust,Math.min(e.regularScore,e.score));
}
assert.equal(D.best,board[0].id);
assert.equal(board[0].robust,Math.max(...board.map(e=>e.robust)));
assert.deepEqual(D.picks,['097',...board.map(e=>e.id)]);
assert(D.picks.every(id=>replay.has(id)));

// Match every saved UI result to the corresponding CSV row, including
// censored trajectories. The two finer sampling levels are CSV only.
const lines=fs.readFileSync(S.dest('sunTrials.csv'),'utf8').trim().split(/\r?\n/);
assert.equal(lines.shift().split(',').length,17);
const csv=new Map();
for(const line of lines){
 const cells=line.split(',');
 assert.equal(cells.length,17);
 const [id,i,m,dt,angles,levels,days,cut,first,tight,max,end,inside,returns,rate,lo,hi]=cells;
 const key=[id,i,m,dt].join('/');
 assert(!csv.has(key)&&D.picks.includes(id)&&D.cases[i]&&S.modes.includes(m));
 assert.deepEqual([+angles,+levels],({'30':[720,4],'15':[1440,8],'7.5':[2880,12]})[dt]);
 assert(cells.slice(3).every(v=>Number.isFinite(+v)));
 const r={days:+days,cut:cut==='1',first:first===''?null:+first,tight:tight===''?null:+tight,
  max:+max,end:+end,inside:+inside,returns:+returns,rate:+rate,actionMin:+lo,actionMax:+hi};
 assert(r.cut?r.days<1096:r.days===1096);
 assert(r.end<=r.max&&r.inside>=0&&r.inside<=1&&r.actionMin>=-1&&r.actionMax<=1);
 assert(r.first===null?r.max<=10000:r.max>=10000&&r.first<=r.days);
 assert(r.tight===null?r.max<=1000:r.max>=1000&&r.tight<=(r.first??r.days));
 if(m==='frozen')assert.equal(r.actionMin,r.actionMax);
 csv.set(key,r);
}
assert.equal(csv.size,130);
assert.equal(D.tests.length,78);
const get=(id,i,m,dt=30)=>{
 const key=[id,i,m,dt].join('/');
 assert(csv.has(key),key);return csv.get(key);
};
for(const t of D.tests){
 const {id,caseIndex,mode,limit,rms,turns,period,...r}=t;
 assert.equal(limit,10000);
 assert.deepEqual(r,get(id,caseIndex,mode));
}
for(const id of ['097',D.best]){
 for(const m of ['free','frozen'])for(let i=0;i<12;i++)for(const dt of [30,15])get(id,i,m,dt);
 for(const i of [0,4]){
  for(const m of S.modes)get(id,i,m);
  const a=get(id,i,'free',15),b=get(id,i,'free',7.5);
  assert(!a.cut&&!b.cut);
  if(a.first===null)assert.equal(b.first,null);else near(a.first,b.first,.1);
  near(a.max,b.max,b.max*.01);
 }
}
for(const id of D.picks)for(const i of [0,4])get(id,i,'free');
// Known borderline reversals must remain visible in the archived evidence.
for(const i of [1,7])assert.notEqual(get(D.best,i,'free').first===null,get(D.best,i,'free',15).first===null);

// Independent inertial Kepler solution. The slower particle starts at
// aphelion. Measure eccentric anomaly u from aphelion, not perihelion.
function keplerError(days){
 const v=Math.sqrt(mu/R)-.4,e=1-R*v*v/mu,a=R/(1+e),t=days*day;
 const M=t*Math.sqrt(mu/a**3);
 let u=M;
 for(let j=0;j<5;j++)u-=(u+e*Math.sin(u)-M)/(1+e*Math.cos(u));
 return Math.hypot(a*(Math.cos(u)+e)-R*Math.cos(n*t),
                   a*Math.sqrt(1-e*e)*Math.sin(u)-R*Math.sin(n*t))/1000;
}
let left=130,right=133;
for(let i=0;i<40;i++){
 const mid=(left+right)/2;
 if(keplerError(mid)>10000)right=mid;else left=mid;
}
near(left,131.8671,.0001);
near(E.period,2*Math.PI/n,1e-7);
const model=E.compile(old);
const run=o=>E.run(old,{model,days:1,...o});
for(const o of [{dt:0},{days:0},{mode:'none'},{scenario:{mass:0}},{scenario:{wave:1.1}}])
 assert.throws(()=>run(o));
const gravity=run({mode:'gravity',days:150});
near(gravity.first,left,1e-5);
near(gravity.end,keplerError(150),1e-4);
assert(gravity.rows.every(r=>!r.flux&&!r.hit&&!r.torque[1]));
assert(gravity.rows.at(-1).t>gravity.first*day);
const fast=run({scenario:{spin:1}});
assert(fast.cut&&fast.days===0&&fast.first===null);
const far=run({scenario:{offset:R/10000},days:.01});
near(far.rows[0].flux,1361/1.01,1e-9);
assert.equal(far.first,0);
const kick=run({mode:'gravity',scenario:{dv:0,kick:.03,when:451/day}});
const pulse=kick.rows.find(r=>r.t===451);
assert(pulse&&pulse.v[0]===.03&&pulse.x===0);
for(const pitch of [-45,0,35]){
 const a=run({mode:'neutral',scenario:{pitch}}).rows[0],b=F.load(model.body,a.dir,1361,0);
 near(a.hit,b.hit,1e-10);
 near(a.torque[1],b.torque[1],1e-10);
 a.force.forEach((x,i)=>near(x,b.force[i],1e-10));
}
const locked=run({mode:'locked',days:1096,stop:true,record:false});
near(locked.first,969.57,.02);
assert.equal(locked.rate,0);
const free=run({days:365,stop:true,record:false});
assert(!free.cut&&free.first>215&&free.first<270);
const fine=E.compile(now,1440,8);
const trial=(mode,scenario=S.cases[0])=>E.run(now,{mode,scenario,model:fine,dt:15,days:1096,stop:true,record:false});
const live=trial('free'),frozen=trial('frozen'),reverse=trial('free',S.hold[0]);
assert(!live.cut&&!frozen.cut&&!reverse.cut);
assert(live.days===1096&&live.first===null&&live.max<10000&&live.tight<31);
assert(live.actionMin<-.9&&live.actionMax>.9);
assert.equal(frozen.actionMin,frozen.actionMax);
near(frozen.first,get(D.best,0,'frozen',15).first,2);
near(reverse.first,get(D.best,4,'free',15).first,2);
console.log('PASS #097 dynamics, 1,025 archived genomes, 130 trials and 4/8 split',
 {gravity:left,locked:locked.first,free:free.first,winner:live.days,frozen:frozen.first,reverse:reverse.first});
