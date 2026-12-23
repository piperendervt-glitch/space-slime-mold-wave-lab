'use strict';
// 32 identifiers, two immediate neighbours, no transmitting at more than one hop per slot.
// A bit means the full record for that node and measurement cycle has arrived.
const n=32;
function makeNetwork({rounds=24,loss=.05,broken=[],resolution=.1,seed=3147,miss='local'}={}){
 if(rounds<1||rounds>100||resolution<0||loss<0||loss>1)throw Error('settings');
 let s=seed>>>0,transmitted=0,success=0,fresh=0,partial=0,all=0,epochs=0,ticks=0,latest=0;
 const rnd=()=>{s=(s+0x6d2b79f5)|0;let t=Math.imul(s^(s>>>15),1|s);t^=t+Math.imul(t^(t>>>7),61|t);return ((t^(t>>>14))>>>0)/4294967296};
 const quant=x=>resolution?Math.round(x/resolution)*resolution:x;
 const down=new Set(broken),cos=Math.cos(Math.PI/n);
 const sent=new Int32Array(n),next=new Int32Array(n);
 function aggregate(values,order){
  const gap=new Float64Array(n);
  let links=0,mean=0,harm=0;
  for(let i=0;i<n;i++){
   const d=values[(order+i)%n];
   links+=d[0]/n;mean+=d[1]/n;harm+=d[2];
  }
  for(let i=1;i<n;i++)gap[i]=gap[i-1]+(values[(order+i-1)%n][0]-links)/cos;
  const center=gap.reduce((s,v)=>s+v,0)/n;
  return mean+harm-center;
 }
 function apply(records){
  const payload=records.map(r=>r.map(quant));
  for(let i=0;i<n;i++)sent[i]=1<<i;
  epochs++;
  let used=0;
  for(;used<rounds;){
   used++;
   next.set(sent);
   for(let j=0;j<n;j++){
    if(down.has(j))continue;
    const k=(j+1)%n;
    // Send a full set of records in each direction with duplicate suppression by ID.
    for(let d=0;d<2;d++){
     const a=d?k:j,b=d?j:k;
     transmitted++;
     if(rnd()>=loss){next[b]|=sent[a];success++}
    }
   }
   sent.set(next);
   if(sent.every(x=>x===-1))break;
  }
  ticks+=used;latest=Math.max(latest,used);if(sent.every(x=>x===-1))all++;
  return payload.map((row,i)=>{
   if(sent[i]!==-1){
    partial++;return miss==='off'?null:row[1];
   }
   fresh++;
   return aggregate(payload,i);
  });
 }
 const metrics=()=>({transmitted,success,fresh,partial,all,epochs,ticks,latest,coverage:fresh/(fresh+partial||1)});
 return {apply,metrics};
}
module.exports={makeNetwork};