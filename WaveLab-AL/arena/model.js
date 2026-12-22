/* LUNA 60 · independent zero-g test benches. Optical forces in nN,
   times in s, coordinates in mm. Reuse Studio's passive two-screen model. */
const ArenaModel=(()=>{
'use strict';
const Plate=typeof ClayPlate==='undefined'?require('../clay/plate.js'):ClayPlate;
const clamp=x=>Math.max(0,Math.min(1,x));
function random(seed){
 let state=Math.imul(seed,2654435761)>>>0;
 return ()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296}
}

// Parameter sharing across 16 tiles. One 4×4 phase mask per layer.
// Keep the full 512-cell array so edits to individual cells survive training.
function mutate(h,rnd,step){
 const trial=h.slice();
 let gain=(rnd()-.5)*(step%8<4?1.8:.54),axis=rnd()>.5,offset=Math.floor(4*rnd());
 let layer=Math.floor(2*rnd()),kind=Math.floor(4*rnd());
 // Probe both signs along both axes on both layers. No target or force
 // information enters the proposal. Only a forward simulation can accept it.
 if(step<8){
  gain=(step%2?1:-1)*(.8+.2*rnd());
  axis=step%4<2;layer=step<4?1:0;kind=0;offset=0;
 }
 for(let k=0;k<16;k++){
  const column=axis?k%4:k>>2;
  const d=kind===0?(column-offset+4)%4/3-.5:
          kind===1?Number(column===offset):kind===2?rnd()-.5:Number(rnd()<.25);
  for(let j=256*layer+k;j<256*(layer+1);j+=16)trial[j]=clamp(trial[j]+d*gain);
 }
 return trial;
}

const MASS_G=10,ACCEL=1e-3/MASS_G;  // (nN/g) × 1e−3 = mm/s²
const missions=[
 {id:1,name:'横へ進む',angle:0,target:[90,0,200],radius:15},
 {id:2,name:'斜めの逆風',angle:-15,target:[40,-40,200],radius:6},
 {id:3,name:'精密通過',angle:25,target:[110,-65,200],radius:4}
].map(m=>Object.freeze({...m,target:Object.freeze(m.target),watts:2,duration:2400}));
Object.freeze(missions);
const expand=tile=>Array.from({length:512},(_,k)=>tile[(k>>8)*16+k%16]);
function seed(number=1,kind=0){
 if(![0,1,2].includes(kind))throw Error('個体の種類を確認してください。');
 const rnd=random(number);
 // Two weak stationary patterns and a nearly flat reference. All respond
 // to light through the same equations. Data sharing lives in the UI.
 const tile=Array.from({length:32},(_,k)=>{
  const x=k%4,y=(k%16)>>2,side=k<16?1:-1;
  const relief=kind===1?(2.5-(x-1.5)**2-(y-1.5)**2)*.035:
               kind===2?((x+y)%2?-.08:.08):0;
  return .5+side*relief+.03*(rnd()-.5);
 });
 return expand(tile);
}

function at(solution,t){
 if(!Number.isFinite(t)||t<0)throw Error('経過時間は 0 秒以上です。');
 const {start,load:{force}}=solution;
 const v=force.map(f=>f*ACCEL*t),p=v.map((speed,i)=>start[i]+speed*t/2);
 return {p,v,force};
}

function solve(h,mission=missions[0],start=[0,0,0]){
 const {angle,watts,target:offset,radius,duration}=mission;
 if(start?.length!==3||!start.every(Number.isFinite)||start[2]!==0||
    offset?.length!==3||!offset.every(Number.isFinite)||offset[2]<=0||
    !Number.isFinite(radius)||radius<=0||!Number.isFinite(duration)||duration<=0)
  throw Error('出発点・目標・制限時間を確認してください。');
 const load=Plate.simulate({h,angle,watts});
 const target=start.map((x,i)=>x+offset[i]);
 const solution={h,mission,start,target,load};
 const time=load.fz>0?Math.sqrt(2*offset[2]/(ACCEL*load.fz)):Infinity;
 // If the plate cannot reach the gate, measure the actual terminal miss.
 const reached=time<=duration;
 const cross=at(solution,Math.min(time,duration)).p;
 const error=Math.hypot(...target.map((x,i)=>x-cross[i]));
 return {...solution,cross,time,error,reached,passed:reached&&error<=radius};
}
function train(h,mission=missions[0],number=1,steps=40,offset=0,locks=0,observer=null){
 if(![0,1,2,3].includes(locks))throw Error('固定する層を確認してください。');
 if(!Number.isInteger(steps)||steps<0||steps>10000||!Number.isSafeInteger(offset)||offset<0)throw Error('探索回数を確認してください。');
 const rnd=random(number^0x9e3779b9),before=solve(h,mission);
 let after=before,nAccepted=0;
 for(let i=0;i<steps&&locks!==3;i++){
  const candidate=mutate(after.h,rnd,i+offset);
  if(locks){
   const first=locks===1?0:256;
   for(let k=first;k<first+256;k++)candidate[k]=h[k];
  }
  const trial=solve(candidate,mission);
  if(trial.reached!==after.reached?trial.reached:trial.error<after.error){
   after=trial;nAccepted++;
  }
  if(observer)observer(i+1,after,after===trial);
 }
 return {h:after.h,before,after,nAccepted};
}

// Frozen 2×4×4 motifs from the initial 40-proposal campaign. Each one
// is replayed with solve(), including under unfamiliar conditions.
const archive=Object.freeze([
 {name:'横へ進む',missionId:1,seed:2,steps:40,tile:[
  0.5049672654573806,0.49932473014574497,0.518235129925888,0.5114291725400836,0.5383623232622631,0.537331891390495,0.5477205366152339,0.5071569402422755,
  0.4535121529479511,0.47934599376749254,0.45323614085791636,0.4703218286205083,0.49789561401354154,0.4790343799209222,0.47941654479829593,0.4766051781643182,
  0.9927742267800111,0.7214225594065432,0.36710592316899493,0.029865291752214723,1,0.6932958315805413,0.32409283179059795,0.01978893199629734,
  0.9394550295497517,0.6229822216272514,0.2963539007956526,0,0.9955055376386013,0.6724352600321087,0.27513008177490544,0.02875326695642106
 ]},
 {name:'斜めの逆風',missionId:2,seed:3,steps:40,tile:[
  0.9263428055169061,0.6590441887492003,0.361097955883791,0.07996669297339393,0.9394891158072278,0.6311801864897522,0.36273704791752004,0.0696341356658377,
  0.929536755704321,0.6489798955099346,0.36339386717726785,0.07171246747719123,0.9447950489958747,0.6396210191903325,0.349787981438761,0.06475357925752179,
  0.3696052120998501,0.07645813416612014,0,0,0.7420269437941411,0.4350784349449289,0.14538648664485662,0,
  1,0.8551361195486971,0.5501997516692306,0.2425345799148393,1,1,0.8940778890655687,0.6024783668876625
 ]},
 {name:'精密通過',missionId:3,seed:4,steps:40,tile:[
  0.9362139119743369,0.6593124218067775,0.35656276435203227,0.05315940397325902,0.9522622317145579,0.6487280130075912,0.35350629869460437,0.06966097378637637,
  0.9477554109296762,0.6428610577775786,0.34985206207803765,0.061456782971508805,0.9270392934116536,0.6573493711153666,0.3496106436251042,0.06440641395281999,
  0.03464549658427202,0.017503616169614128,0,0.01733956993577038,0.05243915518142332,0.23267823036812713,0.005881625552773179,0.3658219151699236,
  0.7126829044244274,0.6169136944670994,0.7372289283181993,0.7861338348418391,1,0.9644654710885531,0.9564498963282323,0.9801142034912482
 ]}
].map(({tile,...meta})=>Object.freeze({...meta,h:Object.freeze(expand(tile))})));
return {missions,archive,seed,solve,at,train,MASS_G};
})();
if(typeof module!=='undefined')module.exports=ArenaModel;
