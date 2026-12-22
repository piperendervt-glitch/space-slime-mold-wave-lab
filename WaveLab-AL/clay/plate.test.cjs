'use strict';
const A=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const P=require('./plate.js');
const near=(a,b,tol=2e-11)=>A.ok(Math.abs(a-b)<tol,`${a} != ${b}`);
const {idx,simulate,seed,brush}=P;
function mirror(d){
 const h=d.h.slice();
 for(let l=0;l<2;l++)for(let y=0;y<16;y++)for(let x=0;x<16;x++)
  h[idx(x,y,l)]=d.h[idx(15-x,y,l)];
 return {...d,h,angle:-d.angle,target:-d.target};
}
function balance(d){
 const z=simulate(d),r=simulate(mirror(d));
 A.deepEqual(d.h.length,512);
 A.ok(z.hit>=0&&z.hit<=d.watts+1e-12);
 A.ok(z.scatter>=0&&z.rays.every(m=>m.power>=0));
 near(z.abs+z.scatter+z.out+z.reflect,z.hit);
 near(z.abs,.08*z.hit);near(z.reflect,.08*z.hit);
 near(z.hit,r.hit);near(z.fx,-r.fx);near(z.fy,r.fy);near(z.fz,r.fz);
 near(z.torque[0],r.torque[0]);near(z.torque[1],-r.torque[1]);near(z.torque[2],-r.torque[2]);
 for(const m of z.rays)near(Math.hypot(...m.dir),1);
 for(let i=0;i<3;i++){
  const directed=z.rays.reduce((a,m)=>a+m.power*m.dir[i],0);
  near(z.force[i],(z.hit*z.incident[i]-directed)*1e9/299792458);
 }
 A.ok(Math.hypot(...z.force)<=z.hit*2e9/299792458+1e-12);
 return z;
}
const names=['flat','lens','ring','wave','random','blaze'];
for(const name of names){
 const d=seed(name),r=simulate(d);
 if(['flat','lens','ring'].includes(name)){near(r.fx,0);near(r.fy,0)}
 if(name==='flat')near(r.fz,r.hit*.24*1e9/299792458);
 if(name==='blaze')A.ok(r.passed&&r.fx>.7&&r.rays[0].dir[0]<0);
 if(name==='wave')A.ok(!r.passed&&r.fx<-.6&&simulate({...d,target:-1}).passed);
 console.log(name,r.reason,'F/nN',r.force.map(x=>x.toFixed(5)).join(', '));
 for(const watts of [0,.25,2,5])for(const angle of [-60,-39,-7,0,10,34,60])
  balance({...d,watts,angle});
}
for(let k=0;k<100;k++){
 const z=seed('random',100+k);z.angle=(k%121)-60;balance(z);
}
const inc=simulate(seed('blaze'));
near(inc.fx*2,simulate({...seed('blaze'),watts:4}).fx);
near(inc.hit*2,simulate({...seed('blaze'),watts:4}).hit);
for(const bad of [{angle:61},{watts:-2},{target:0},{h:Array(512).fill(2)},{h:[]},{h:Array(512).fill(NaN)}])
 A.throws(()=>simulate({...seed('flat'),...bad}));
for(const layer of [0,1]){
 const d=seed('flat'),point={x:3.125,y:.625,z:0},i=idx(10,8,layer),j=idx(5,8,layer);
 const opts={tool:'raise',radius:2,strength:.7,layer,mirror:true};
 const other=layer===1?0:256;
 A.ok(brush(d,opts,point,null));
 A.ok(d.h[i]>0&&d.h[i]>d.h[idx(9,8,layer)]);
 near(d.h[i],d.h[j]);
 A.ok(d.h.slice(other,other+256).every(h=>h===0));
 const before=d.h[i];brush(d,{...opts,tool:'smooth'},point,null);
 A.ok(d.h[i]<before);near(d.h[i],d.h[j]);
 const adjacent=idx(9,8,layer),edge=d.h[adjacent];
 brush(d,{...opts,tool:'flatten'},point,null);
 A.ok(d.h[adjacent]>edge);near(d.h[i],d.h[j]);
 const next=idx(11,8,layer),n=d.h[next];
 brush(d,{...opts,tool:'drag'},{...point,x:4.375},point);
 A.ok(d.h[next]>n);
 A.ok(d.h[i]<d.h[next]);
 const reflected=idx(4,8,layer);near(d.h[reflected],d.h[next]);
 for(let k=0;k<100;k++)brush(d,{...opts,tool:'lower'},point,null);
 near(d.h[i],0);near(d.h[j],0);
 const seam=seed('flat'),single=seed('flat');
 brush(seam,opts,{x:0,y:0});brush(single,{...opts,mirror:false},{x:0,y:0});
 A.deepEqual(seam.h,single.h);
 // A continuous fast sweep must paint every cell traversed once.
 const stroke=seed('flat'),o={...opts,radius:1,mirror:false};
 brush(stroke,o,{x:-9.85,y:.625});
 brush(stroke,o,{x:9.85,y:.625},{x:-9.85,y:.625});
 for(let x=0;x<16;x++)A.ok(stroke.h[idx(x,8,layer)]>0);
 A.ok(stroke.h.every(x=>x>=0&&x<=1));
 A.ok(stroke.h.slice(other,other+256).every(h=>h===0));
 balance(stroke);
}
// Run the actual vendored Three.js geometry and raycaster without WebGL.
const src=fs.readFileSync(path.join(__dirname,'../legacy/WaveLab/three.min.js'),'utf8');
const T=vm.runInNewContext(src+';T'),group=new T.Group(),tool=P.create(T,group);
const data=seed('ring'),result=simulate(data);
for(const layer of [1,0,1]){
 const opts={layer,arrows:true,result,tool:'drag',radius:2.5,strength:.65,mirror:true};
 tool.render(data,opts);
 const hit=tool.pick(new T.Raycaster(new T.Vector3(.625,.625,22),new T.Vector3(0,0,-1)),data,opts);
 A.ok(hit&&Math.sign(hit.z)===(layer?1:-1));
 near(hit.x,.625);near(hit.y,.625);
 A.equal(tool.pick(new T.Raycaster(new T.Vector3(11,11,22),new T.Vector3(0,0,-1)),data,opts),null);
 tool.hover(data,opts,hit);tool.tick(2.3);tool.hover(data,opts,null);
 tool.render(data,{...opts,arrows:false});tool.tick(4);
}
const times=[];
for(let i=0;i<350;i++){
 const d=seed('random',i),start=performance.now();simulate(d);
 if(i>=50)times.push(performance.now()-start);
}
times.sort((a,b)=>a-b);
console.log('PASS plate, symmetry, budget, momentum, sculpt, pick. Node simulation median/p95 (ms)',times[150].toFixed(3),times[285].toFixed(3));

function sweep(layer,repeat,x,steps=20){
 const d=seed('flat');
 const o={tool:'raise',radius:1,strength:.7,repeat,layer};
 let previous=null;
 for(let a=0;a<=steps;a++){
  const point={x,y:-2.5+5*a/steps};brush(d,o,point,previous);previous=point;
 }
 return d;
}
for(const layer of [0,1]){
 const center=sweep(layer,true,.625),right=sweep(layer,true,.9375),left=sweep(layer,true,-.9375);
 near(simulate(center).fx,0);
 const rightF=balance(right).fx,leftF=balance(left).fx;
 near(leftF,-rightF);A.ok(rightF>.40&&rightF<.43);
 const singleF=balance(sweep(layer,false,.9375)).fx;
 A.ok(singleF>0&&singleF<.05);
 for(const steps of [1,5,10,25,55,100])A.ok(Math.abs(simulate(sweep(layer,true,.9375,steps)).fx-rightF)<.002);
 console.log('Repeated +X stroke on layer',layer,'Fx[nN]',rightF,'unrepeated',singleF);
 // A horizontal path through a seam must stay continuous in every tile.
 const d=seed('flat');
 for(const op of ['raise','flatten','drag','smooth','lower']){
  brush(d,{tool:op,repeat:true,layer,radius:1.75,strength:.63},{x:1.1,y:.625},{x:-1,y:.3});
  for(let y=0;y<16;y++)for(let x=0;x<16;x++)
   near(d.h[idx(x,y,layer)],d.h[idx(x%4,y%4,layer)]);
 }
 // The active tile cannot import a neighbour's shape across the boundary.
 const only=seed('flat');only.h.fill(1,256*layer,256*layer+16);
 const point={x:-9.9,y:-9.9};
 for(const tool of ['smooth','flatten','drag']){
  const before=only.h.slice();
  brush(only,{layer,tool,radius:2,strength:1,repeat:true},point,{x:-8,y:-8});
  before.forEach((v,i)=>near(only.h[i],v));
 }
}
console.log('PASS periodic brush, layer isolation, directional response, event spacing');
