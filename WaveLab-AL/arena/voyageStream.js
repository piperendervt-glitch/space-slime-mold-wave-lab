/* Keep the interactive timeline bounded. A single worker prepares only the
   next orbit. Neither the controller nor the fixed reference is re-launched. */
function voyageStream(q,before,ready,fail){
 'use strict';
 function compute({q,before,resume,priorResume}){
  const now=Orbital.run({...q,resume});
  const prior=before?Orbital.run({...q,units:before,resume:priorResume}):null;
  return {now,prior:prior?.summary,priorResume:prior?.resume};
 }
 let worker=null,dead=false,busy=false,queued=null,error=null;
 function stop(){
  dead=true;worker?.terminate();worker=null;queued=null;
 }
 function receive(packet){
  if(dead)return;
  busy=false;
  if(packet.error){error=packet.error;fail(error);return}
  if(packet.now.lap===1)ready(packet);
  else queued=packet;
 }
 function local(input){
  setTimeout(()=>{
   if(dead)return;
   try{receive(compute(input))}catch(e){receive({error:e.message})}
  },0);
 }
 let inflight;
 function fallback(){
  worker?.terminate();worker=null;
  if(!dead&&busy)local(inflight);
 }
 try{
  const src=['physics','plate','orbital'].map(k=>document.getElementById(k).textContent).join('\n')+
   '\nonmessage=e=>{try{postMessage(('+compute.toString()+')(e.data))}catch(x){postMessage({error:x.message})}}';
  const url=URL.createObjectURL(new Blob([src],{type:'text/javascript'}));
  try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
  worker.onmessage=e=>receive(e.data);
  worker.onerror=e=>{e.preventDefault();fallback()};
  worker.onmessageerror=fallback;
 }catch{worker=null}
 function request(packet){
  if(dead||busy||error||queued)return;
  busy=true;
  inflight={q,before,resume:packet?.now.resume,priorResume:packet?.priorResume};
  if(worker){
   try{worker.postMessage(inflight)}catch{fallback()}
  }else local(inflight);
 }
 request(null);
 return {request,stop,get error(){return error},get busy(){return busy},
  take(){const one=queued;queued=null;return one}};
}
