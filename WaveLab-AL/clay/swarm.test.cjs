'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const S=require('./swarm.js');
const {performance}=require('node:perf_hooks');
const presets=['cube','ring','plane','line','cloud','scatter'];
const reference=file=>JSON.parse(fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
const close=(actual,expected,atol=1e-9)=>assert.ok(Math.abs(actual-expected)<atol,[actual,expected,atol].join(' / '));

function* configs(){
  for(const id of presets) for(const kind of ['cross3','cube']) for(const policy of ['sw36','sw43']) for(const h of [60,30])
    yield {id,...S.seed(id),kind,policy,h,sun:1,watts:.25};
  const base={...S.seed('cube'),kind:'cross3',policy:'sw36',h:60,sun:1,watts:.25};
  yield {...base,id:'silent',policy:'off'};
  yield {...base,id:'weak',watts:.01};
  yield {...base,id:'bright',sun:2};
  yield {...base,id:'dark',sun:0};
  const shadow=structuredClone(base);
  shadow.p[0]=[shadow.p[1][0]+.0125,shadow.p[1][1],shadow.p[1][2]-6];
  yield {...shadow,id:'partial-shadow'};
  const approach=structuredClone(base);
  approach.p[0]=[approach.p[1][0]+2,approach.p[1][1],approach.p[1][2]];
  yield {...approach,id:'near-miss'};
  const isolated=structuredClone(base);
  isolated.p[7][0]+=26;
  yield {...isolated,id:'separated'};
}

function checks() {
  assert.deepEqual(S.BASE,reference('compact/school.json').params);
  assert.deepEqual(S.INHERITED,reference('adaptive/inherited.json').params);
  const cube=S.seed('cube'),serialized=JSON.stringify(cube);
  for(const bad of [{p:[]},{p:[[0,0,0]]},{p:[[0,0,0],[0,1]]},{v:[]},{h:0},{watts:-1},{sun:3},{policy:'foo'},{kind:'flat'}])
    assert.throws(()=>S.simulate({...cube,...bad}));
  assert.throws(()=>S.seed('bogus'));
  const day=S.simulate(cube);
  assert.equal(serialized,JSON.stringify(cube));
  assert.deepEqual(day.frames[0],S.inspect(cube));
  assert.deepEqual(day.frames.at(-1),S.simulate(cube).frames.at(-1));
  close(day.txJ,86400*8*.00025);
  const F=1361*.025**2/299792458*1e9;
  const expected=1361*.025**2;
  const union=S.inspect({p:[[.0125,0,-9],[.0125,0,-6],[0,.0125,-3],[0,0,0]]});
  close(union.light[0],expected);
  close(union.light[1],0);
  close(union.light[2],.75*expected);
  close(union.light[3],.25*expected);
  assert.equal(union.tx[1],0);
  assert.ok(union.links.every(pair=>!pair.includes(1)));
  const cap=S.inspect({...cube,watts:100});
  for(const tx of cap.tx)close(tx,.01*expected*1000);
  const gravity=S.simulate({policy:'off',p:[[-3,0,0],[3,0,0]],sun:0});
  assert.equal(gravity.frames[0].connected,1);
  assert.ok(gravity.frames.at(-1).v[0][0]>0);
  for(const frame of gravity.frames){
    close(frame.p[0][0],-frame.p[1][0],1e-15);
    close(frame.v[0][0],-frame.v[1][0],1e-20);
    assert.ok(frame.f.flat().every(x=>x===0));
  }
  const exact=S.simulate({p:[[0,0,0],[0,0,0]]});
  assert.equal(exact.gap,0);
  assert.ok(!exact.passed&&exact.frames.every(f=>f.p.flat().every(Number.isFinite)));
  const capped=S.inspect({p:[[0,0,0],[S.BASE[0],0,0]],v:[[0,.001,0],[0,-.001,0]]});
  close(capped.f[0][1],-.12*F);close(capped.f[1][1],.12*F);
  assert.equal(S.inspect({p:[[0,0,0],[12.54,0,0]]}).links.length,1);
  assert.equal(S.inspect({p:[[0,0,0],[12.55,0,0]]}).links.length,0);
  let count=0,success=0;
  const verdicts=new Map();
  for(const c of configs()){
    const result=S.simulate(c);
    count++;success+=Number(result.passed);
    assert.equal(result.frames.length,73);
    assert.equal(result.frames[0].t,0);
    assert.equal(result.frames.at(-1).t,86400);
    assert.ok(result.peakShare<=.12+1e-13&&result.minLit>=0&&result.minLit<=1);
    if(presets.includes(c.id)){
      const tag=[c.id,c.kind,c.policy].join('.');
      if(verdicts.has(tag))assert.equal(result.passed,verdicts.get(tag),tag);
      verdicts.set(tag,result.passed);
      assert.equal(result.passed,c.id!=='scatter'||c.policy==='sw43');
    } else if(['dark','weak','silent','near-miss','separated'].includes(c.id))assert.ok(!result.passed);
    for(const frame of result.frames){
      for(const [i,[x,y,z]] of frame.f.entries()){
        const input=frame.light[i],steer=(Math.abs(x)+Math.abs(y)+Math.abs(z-input/299792458*1e9))*299792458*1e-9;
        assert.ok(z>=0);
        assert.ok(steer<=.12*input+1e-13);
        assert.ok(frame.tx[i]*1e-3+steer+.10*input<=input+1e-13);
      }
    }
  }
  console.log('ClaySwarm',count,'complete flights,',success,'passed. Units, energy, momentum, gravity, masking and guardrails OK.');
}

function speed(){
  const full={p:[],v:[]};
  for(let x=0;x<4;x++)for(let y=0;y<4;y++)for(let z=0;z<4;z++){
    full.p.push([x*6+.3*z,y*6+.4*z,z*6]);full.v.push([Math.sin(x+z)*.00001,Math.cos(y)*.00001,0]);
  }
  for(const c of [S.seed('cube'),S.seed('cloud'),full]){
    S.simulate(c);
    const times=[];
    for(let j=0;j<9;j++){
      const begin=performance.now();
      S.simulate(c);
      times.push(performance.now()-begin);
    }
    console.log(c.p.length,'bodies, 60 s step, median of 9 runs',times.sort((a,b)=>a-b)[4].toFixed(2),'ms');
  }
}
if(process.argv.includes('--json')){
  for(const c of configs()) console.log(JSON.stringify([c,S.simulate(c)]));
} else {
  checks();
  if(process.argv.includes('--benchmark')) speed();
}
