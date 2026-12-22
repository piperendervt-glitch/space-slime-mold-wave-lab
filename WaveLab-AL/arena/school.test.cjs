/* Recompute the on/off comparison using the same evolution function as the UI.
   All positions are launch coordinates (mm). Captured missions last 2400 s. */
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const M=require('./model.js'),School=require('./school.js');
const studio=Object.freeze(require('../../WaveLab-Studio/checks/benchmark.json').best);
const archived=JSON.stringify(M.archive);
assert.equal(School.range,106);
assert.equal(School.attempts,4);
assert.ok(School.valid(studio));
const unit=(id,x,y=0,kind=2,h=M.seed(id,kind))=>({
 id,kind,p:[x,y,0],generation:0,h:Object.freeze(h),active:true,locks:0
});
const packet=(x,from=2,to=2,locks=0)=>[
 {...unit(1,0,0,from,M.archive[2].h),active:false},
 {...unit(2,x,0,to),locks}
];
const evolve=(units,radio=true)=>School.evolve({missionId:3,units,radio});
for(const x of [72,106,106.00001,144])for(const from of [0,1,2])for(const to of [0,1,2]){
 const u=packet(x,from,to);
 const reachable=from===2&&to===2&&x<=106;
 assert.deepEqual(School.neighbours(u),reachable?[[1,2]]:[]);
 assert.equal(evolve(u)[0].source,reachable?1:null);
 assert.equal(evolve(u,false)[0].source,null);
}
// Only one edge per generation. Receiver 3 cannot use 1's shape until
// the following generation. Reversing iteration order must not relay it.
const chain=packet(72).concat(unit(3,144));
const first=evolve(chain);
assert.deepEqual(first,[...evolve([...chain].reverse())].reverse());
assert.equal(first[0].source,1);
assert.equal(first[1].source,2);
assert.equal(M.solve(first[0].h,M.missions[2]).passed,true);
assert.equal(M.solve(first[1].h,M.missions[2]).passed,false);
for(const r of first){
 const a=chain[r.id-1];a.generation++;a.h=r.h;a.active=!M.solve(a.h,M.missions[2]).passed;
}
const second=evolve(chain);
assert.equal(second.length,1);
assert.equal(second[0].source,2);
assert.deepEqual(second[0].h,M.archive[2].h);
for(const locks of [1,2,3]){
 const group=packet(72,2,2,locks);
 group[0].h=M.archive[0].h;
 const r=School.evolve({missionId:1,units:group})[0];
 const before=group[1].h;
 for(let k=0;k<512;k++)if(locks&(1<<(k>>8)))assert.equal(r.h[k],before[k]);
 assert.equal(r.source,locks===3?null:1);
 for(let k=0;k<512;k++)if(!(locks&(1<<(k>>8))))assert.equal(r.h[k],group[0].h[k]);
}
const lines=[['test','mission','radio','first_id','generation','pass','n','unique_passing_shapes','new_pass_ids',
 'received_id_from_id','mean_miss_mm','max_miss_mm',...Array.from({length:10},(_,i)=>'miss_'+(i+1)+'_mm')].join(',')];
const rounded=x=>+x.toFixed(9);
for(const m of M.missions){
 const trial=M.solve(studio,m);
 assert.ok(!trial.passed);
 console.log('Studio best →',m.id,trial.error.toFixed(3),'mm');
 const error=rounded(trial.error);
 lines.push(['studio',m.id,'','',0,+trial.passed,1,+trial.passed,'','',error,error,error,...Array(9).fill('')].join(','));
}

function compare(m,radio,start){
 const units=Array.from({length:10},(_,i)=>unit(start+i,
  72*((i%4)-(i<8?1.5:.5)),72*(Math.floor(i/4)-1)));
 const links=School.neighbours(units);
 assert.equal(links.length,23);
 const curve=[];
 let adopted=0,unique=0;
 for(let gen=0;gen<=10;gen++){
  const changes=gen===0?[]:School.evolve({missionId:m.id,units,radio});
  const received=[],passed=[],errors=[];
  for(const a of units){
   const next=changes.find(r=>r.id===a.id);
   assert.equal(Boolean(next),gen>0&&a.active);
   if(next){
    const before=M.solve(a.h,m,a.p);
    if(next.source!==null){
     assert.ok(radio);
     assert.ok(links.some(edge=>edge.includes(a.id)&&edge.includes(next.source)));
     received.push(a.id+'<-'+next.source);
     adopted++;
    }
    a.h=Object.freeze(next.h);
    a.generation++;
    assert.ok(M.solve(a.h,m,a.p).error<=before.error+1e-9);
   }
   const trial=M.solve(a.h,m,a.p);
   if(a.active&&trial.passed)passed.push(a.id);
   a.active=!trial.passed;
   errors.push(trial.error);
  }
  const wins=units.filter(a=>!a.active).length;
  if(gen===0)assert.equal(wins,0);
  curve.push(wins);
  unique=new Set(units.filter(a=>!a.active).map(a=>JSON.stringify(a.h))).size;
  lines.push(['school',m.id,+radio,start,gen,wins,10,unique,passed.join('|'),received.join('|'),
   rounded(errors.reduce((s,e)=>s+e,0)/10),rounded(Math.max(...errors)),...errors.map(rounded)].join(','));
 }
 return {curve,adopted,unique};
}
const cohorts=10;
for(const m of M.missions)for(const radio of [false,true]){
 let total=0,adopted=0,full=0;
 for(let group=0;group<cohorts;group++){
  const r=compare(m,radio,group*10+1);
  if(!group)console.log('mission',m.id,'radio',radio,'IDs 1–10',r.curve.join(' '),'adopted',r.adopted,'unique',r.unique);
  total+=r.curve[10];adopted+=r.adopted;full+=+(r.curve[10]===10);
 }
 console.log('IDs 1–100',total+'/100','all ten passed',full+'/10','adopted',adopted);
 assert.equal(adopted>0,radio);
}
assert.equal(JSON.stringify(M.archive),archived);
const csv=lines.join('\n')+'\n',file=path.join(__dirname,'radio.csv');
if(process.argv.includes('--check'))
 assert.ok(fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')===csv,'radio.csv has changed');
else fs.writeFileSync(file,csv);
