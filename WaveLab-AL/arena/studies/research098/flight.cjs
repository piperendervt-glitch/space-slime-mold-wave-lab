'use strict';
// Phase 098–100. Reuse the original thermal model and rotating-frame nonlinear integrator.
const M=require('../scales097/model.js'),O=require('../scales097/orbit.js'),P=require('../scales097/phase097.cjs');
const {period:T,radius:R}=O, n=2*Math.PI/T;
const base={bias:52,gain:.026,damp:.36,span:40,unit:5,web:.5};
function flight(spec={},genes={},capture=false){
 const opt={offset:2000,laps:80,step:2,kicks:[],ppm:0,jitter:0,clock:0,seed:8043,cal:false,...spec};
 const {offset,laps,step,kicks}=opt, g={...base,...genes};
 if(!Number.isInteger(laps)||laps<10||!(step>0&&step<=8)||!Number.isFinite(offset))throw Error('scenario');
 let prev=-1;
 for(const [lap,at,rad] of kicks){if(!(lap>=0&&lap<laps&&lap>prev&&Number.isFinite(at+rad)))throw Error('kick');prev=lap}
 const N=Math.ceil(T/step),dt=T/N,frac=offset/R, st={r:-2*R*Math.sin(frac/2)**2,s:R*Math.sin(frac),u:0,v:0};
 const k=M.prepare({web:g.web,route:g.bias,...(opt.material||{})}), v=M.initial(k);
 const watts=k.webP*k.p.efficiency*.01;
 let estimate=P.estimator({...P.nominal,...g});
 const logs=[],commands=[];
 let seed=opt.seed,scale=1;
 const stamp=t=>{seed=(Math.imul(1664525,seed)+1013904223)>>>0;return t*(1+opt.ppm*1e-6)+opt.clock+(seed/2147483648-1)*opt.jitter};
 let tin=null,noon=null,route=g.bias,first=0,count=0,peak=0,speed=0,vr=0,vt=0,peakAt=0,speedAt=0,furthest=0,lastBad=-1;
 let im=0,turn=0,energy=0,temp=0,power=0,leaky=0,prevMeasure=null,prevFilt=null;
 const shots=[],events=[],samples=[];
 const phys=g.physical||null;
 function observe(tout){
   if(!count){
     first=tout-tin;
     if(opt.cal)scale=first/opt.durationRef;
   }
   if(opt.predict&&count===opt.predict){
     // Timestamp-only rate estimation. Replay ONLY already-issued commands in a nominal digital model.
     // Approximate the launch phase from the first midpoint. Fit a line with a free intercept.
     const phase=P.circularSpeed*(T-logs[0][0]-logs[0][1])/2;
     const ref=flight({offset:phase,laps:count,step:2,replay:commands},genes,true).events;
     let xx=0,xy=0;
     const xs=ref.map(z=>(z.tin+z.tout)/2),mean=xs.reduce((a,b)=>a+b,0)/count;
     for(let j=0;j<count;j++){
       const h=xs[j]-mean;
       xx+=h*h;xy+=h*((logs[j][0]+logs[j][1])/2-xs[j]);
     }
     scale=1+xy/xx;
     estimate=P.estimator({...P.nominal,...g});
     for(const [a,b,c] of logs)prevMeasure=prevFilt=estimate(a/scale,b/scale,c===null?null:c/scale).e;
   }
   const time=x=>x===null?null:x/scale;
   const z=estimate(time(tin),time(tout),time(noon));
   let e=z.e;
   if(g.filter&&prevMeasure!==null)e=g.filter*prevMeasure+(1-g.filter)*z.e;
   const delta=prevFilt===null?0:e-prevFilt;
   prevFilt=e;prevMeasure=z.e;
   let cmd=g.filter?g.bias-g.span*Math.tanh((g.gain*e+g.damp*delta)/g.unit):z.u;
   if(phys){
     // Complementary optical channels. Bounded transmission, passive splitting and one leaky memory cell.
     const pos=Math.tanh(e/phys.width),vel=Math.tanh(delta/phys.slope);
     const x=phys.mix*pos+(1-phys.mix)*vel;
     leaky=leaky*phys.keep+(1-phys.keep)*x;
     cmd=g.bias-g.span*Math.tanh(phys.nonlinear*leaky);
   }
   if(!Number.isFinite(cmd))throw Error('invalid command');
   cmd=Math.min(100,Math.max(0,cmd));
   if(g.fixed!==undefined)cmd=g.fixed;
   if(g.memoryOnly)cmd=g.bias-g.span*Math.tanh(g.gain*e/g.unit);
   if(opt.replay)cmd=opt.replay[count];
   turn+=Math.abs(cmd-route);route=cmd;
   if(opt.predict){logs.push([tin,tout,noon]);commands.push(route)}
   if(!Number.isFinite(route))throw Error('route');
   k.heatA=watts*route*.01;k.heatB=watts-k.heatA;
   if(phys){
     k.heatA*=1-phys.loss;k.heatB*=1-phys.loss;
   }
   if(capture)events.push({turn:count+1,tin,tout,noon,route,e,delta,scale});
   count++;tin=null;noon=null;
 }
 if(phys){k.heatA*=1-phys.loss;k.heatB*=1-phys.loss}
 function move(t,h,lit){
   if(h<=0)return;
   const m=M.advance(k,v,+lit,h);
   O.step(st,t,h,m.fx/M.mass,m.fy/M.mass);
   if(capture){energy+=(m.ha+m.hb)*h;power+=m.web*h;temp=Math.max(temp,v.ta,v.tb)}
 }
 function advance(t,h){
   const a=O.sample(st,t),lit=a.x<=0||Math.abs(a.y)>=1737400,f=O.lightFraction(st,t,h);
   const w=h*(lit?f:1-f);
   move(t,w,lit);
   if(w<h||O.isLit(st,t+w)!==lit){
     if(lit)tin=stamp(t+w);
     else if(tin!==null)observe(stamp(t+w));
   }
   move(t+w,h-w,!lit);
   const b=O.sample(st,t+h);
   if(b.x<0&&b.y<=0&&a.y>0)noon=stamp(t+h*a.y/(a.y-b.y));
 }
 function impulse(q){
   const a=Math.atan2(st.s,R+st.r),c=Math.cos(a),d=Math.sin(a);
   st.u+=.001*(q[2]*c-q[1]*d);st.v+=.001*(q[1]*c+q[2]*d);
 }
 function measure(lap){
   const err=Math.hypot(st.r,st.s),ur=1000*(st.u-n*st.s),ut=1000*(st.v+n*st.r),vel=Math.hypot(ur,ut);
   furthest=Math.max(furthest,err);
   if(err>1000||vel>50)lastBad=lap;
   if(lap>=laps-10){
     if(err>peak){peak=err;peakAt=lap}
     if(vel>speed){speed=vel;vr=ur;vt=ut;speedAt=lap}
   }
   if(capture&&Number.isInteger(lap))shots.push([lap,err,vel,st.s,st.r,route,v.ta,v.tb]);
   if(capture==='view'&&(Number.isInteger(lap)||Math.round(lap*N)%Math.round(N/48)===0)){
     samples.push([lap,err,vel,st.s,st.r,route,v.ta,v.tb,v.a,v.b,+O.isLit(st,lap*T)].map(x=>+x.toFixed(6)));
   }
 }
 for(let j=0;j<=laps*N;j++){
   const t=j*dt;
   if(im<kicks.length&&kicks[im][0]*N===j)impulse(kicks[im++]);
   measure(j/N);
   if(j===laps*N)break;
   let h0=0;
   while(im<kicks.length&&kicks[im][0]*N<j+1){
     const h1=(kicks[im][0]*N-j)*dt;
     advance(t+h0,h1-h0);h0=h1;impulse(kicks[im++]);measure(kicks[im-1][0]);
   }
   advance(t+h0,dt-h0);
 }
 if(count!==laps||!Number.isFinite(peak+speed+furthest+turn)||im!==kicks.length)throw Error('incomplete trial '+JSON.stringify({count,laps,peak,speed,im}));
 return {peak,speed,pass:peak<=1000&&speed<=50,peakAt,speedAt,vr,vt,lastBad,furthest,turn,first,dt,driftEstimate:(scale-1)*1e6,...(capture?{shots,events,energy,power,temp,samples}:{})};
}
module.exports={flight,base,T};
