'use strict';
const {base,flight}=require('./flight.cjs');
const {compare,spec,both,save,fixed}=require('./study.cjs');
async function main(){
 // The reference is a single precomputed, zero-offset, circular-orbit duration.
 // No simulated time after launch or true drift is given to either observer.
 const durationRef=flight({laps:10,offset:0,step:1},base).first;
 const cases=(name,settings,kicks=[])=>both(o=>settings.map((s,i)=>spec(name+i,o,kicks,80,s))).flat();
 const jitter=(amp,ppm=0)=>[133,8043,8917,71320,17].map(seed=>({jitter:amp,seed,ppm}));
 const sets={
   clean:cases('clean',[{}]),drift:cases('drift',[.1,-.1,1,-1].map(ppm=>({ppm}))),
   bias:cases('bias',[.5,-.5].map(clock=>({clock}))),
   jitter10us:cases('j10us',jitter(1e-5)),jitter1ms:cases('j1ms',jitter(.001)),
   jitter10ms:cases('j10ms',jitter(.01)),mixed:cases('mixed',jitter(.001,.1),[[40,1,0]]),
   calibrationError:cases('mistuned',[{ppm:.1,material:{web:.45}},{ppm:.1,material:{web:.55}}]),
   driftNoise:cases('driftNoise',jitter(.001,.1)),
   blind:cases('blind',[71,9923,62111,15094,21205].map(seed=>({jitter:.001,ppm:-.34,seed}))),
   early:cases('early',jitter(.001,.1),[[8.55,1,0]])
 };
 const methods={original:fixed(base),eclipse:s=>({s:{...s,cal:true,durationRef},genes:base}),smooth:fixed({...base,filter:.35})};
 methods.predict24=s=>({s:{...s,predict:24},genes:base});
 const {summary}=await compare('099',methods,sets);
 const result={durationRef,summary};save('summary099',result);console.log(JSON.stringify(result));
}
main().catch(e=>{console.error(e);process.exitCode=1});
