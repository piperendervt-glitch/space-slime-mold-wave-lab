// Thermal scales on a lunar orbiter. SI units internally, angles in radians.
const ScaleModel = ((orb) => {
  'use strict';
  const c = 299792458, sigma = 5.670374419e-8, rad = Math.PI/180;
  const area = .0512**2, mass = .010;
  // Model parameters, not a fit to a material. UI units: percent, ppm/K, µm, mm, seconds.
  const defaults = Object.freeze({sun:1361, web:1.2, route:68, efficiency:78, cover:42,
    rho:86, alpha:15, h:6, length:2, capacity:20, ea:28, contact:20, lag:8, cold:0, fixed:45, laps:1});
  const limits = {sun:[0,1600],web:[0,8],route:[0,100],efficiency:[0,100],cover:[0,64],
    rho:[0,100],alpha:[0,25],h:[3,15],length:[.5,3],capacity:[5,80],lag:[0,180],
    ea:[3,60],contact:[0,100],cold:[0,90],fixed:[0,90],laps:[1,30]};
  const env=150, Tref=215, Tstart=190, bankEA=defaults.ea*1e-6, baseEA=.0009;
  const Cbase=6, Gbase=defaults.contact*1e-6, Gcross=10e-6;
  const clamp=(x,l,u)=>Math.min(u,Math.max(l,x));
  function prepare(values={}) {
    const p={...defaults,...values};
    for(const [k,[a,b]] of Object.entries(limits)) {
      if (!Number.isFinite(p[k]) || p[k]<a || p[k]>b) throw new RangeError(k);
    }
    if (!Number.isInteger(p.laps)) throw new RangeError('laps');
    const power=area*p.sun, webP=power*p.web/100;
    return {p,power,webP,baseFoil:(power-webP)*p.cover/200,r:p.rho/100,
      ea:p.ea*1e-6, contact:p.contact*1e-6,
      C:p.capacity/1000, gain:1.5*p.alpha*1e-6*(p.length*1e-3)/(p.h*1e-6),
      heatA:webP*p.efficiency*.01*p.route*.01, heatB:webP*p.efficiency*.01*(1-p.route*.01)};
  }
  const target=(k,T)=>clamp(k.p.cold*rad+k.gain*(T-Tref),0,Math.PI/2);
  function initial(k) {
    return {ta:Tstart,tb:Tstart,tc:Tstart,a:target(k,Tstart),b:target(k,Tstart)};
  }
  // Sun rays travel along +X. The two banks have normals (sin q, +/-cos q).
  // The web absorbs its share, the plates are opaque; unused area transmits straight through.
  function optics(k,a,b,light=1) {
    const sa=Math.sin(a),sb=Math.sin(b),pa=light*k.baseFoil*sa,pb=light*k.baseFoil*sb;
    const web=light*k.webP, foilAbs=(1-k.r)*(pa+pb), absorbed=web+foilAbs;
    const fx=(absorbed+2*k.r*(pa*sa*sa+pb*sb*sb))/c;
    const fy=2*k.r*(pa*sa*Math.cos(a)-pb*sb*Math.cos(b))/c;
    return {fx,fy,web,foilAbs,absorbed,reflected:k.r*(pa+pb),passed:light*k.power-web-pa-pb,
      ha:light*k.heatA,hb:light*k.heatB};
  }
  function rates(k,s,q) {
    const ac=k.contact*(s.ta-s.tc),bc=k.contact*(s.tb-s.tc),ab=Gcross*(s.ta-s.tb);
    const ra=sigma*k.ea*(s.ta**4-env**4), rb=sigma*k.ea*(s.tb**4-env**4);
    const rc=sigma*baseEA*(s.tc**4-env**4);
    return {ta:(q.ha-ac-ab-ra)/k.C, tb:(q.hb-bc+ab-rb)/k.C,
      tc:(q.absorbed-q.ha-q.hb+ac+bc-rc)/Cbase, radiated:ra+rb+rc};
  }
  // Explicit midpoint for heat; exact first-order relaxation for a frozen angle command.
  function advance(k,s,light,dt) {
    const start=optics(k,s.a,s.b,light), d=rates(k,s,start);
    const ta=s.ta+d.ta*dt/2,tb=s.tb+d.tb*dt/2,tc=s.tc+d.tc*dt/2;
    const relax=k.p.lag>0?-Math.expm1(-dt/(2*k.p.lag)):1;
    const da=target(k,ta)-s.a,db=target(k,tb)-s.b;
    const a=s.a+da*relax,b=s.b+db*relax;
    const mid=optics(k,a,b,light), v=rates(k,{ta,tb,tc},mid);
    s.ta+=dt*v.ta;s.tb+=dt*v.tb;s.tc+=dt*v.tc;
    s.a=k.p.lag>0?s.a+da*relax*(2-relax):target(k,s.ta);
    s.b=k.p.lag>0?s.b+db*relax*(2-relax):target(k,s.tb);
    return mid;
  }
  function run(values={}, maxStep=2) {
    if (!(maxStep>=.1 && maxStep<=2)) throw new RangeError('step');
    const k=prepare(values), p=k.p, sim=orb.init(), ctrl=orb.init(), body=initial(k);
    const period=orb.period, end=p.laps*period;
    // At most 18k recorded samples, independent of the internal integration step.
    const count=Math.ceil(period/maxStep), dt=period/count;
    const skip=Math.max(1,Math.ceil(count*p.laps/18000));
    const series=[], events=[];
    const fixed=optics(k,rad*p.fixed,rad*p.fixed);
    let peak=0, peakFixed=0, maxA=0, maxB=0, maxT=0, lastLight=true;
    for (let j=0;j<=count*p.laps;j++) {
      const t=j*dt, lit=orb.isLit(sim,t),sunCtrl=orb.isLit(ctrl,t);
      const changed=lastLight!==lit;
      if (changed) events.push({lit,t});
      lastLight=lit;
      const dyn=orb.sample(sim,t), ref=orb.sample(ctrl,t);
      peak=Math.max(peak,dyn.error);peakFixed=Math.max(peakFixed,ref.error);
      maxA=Math.max(maxA,body.a);maxB=Math.max(maxB,body.b);maxT=Math.max(maxT,body.ta,body.tb);
      if (!(j%skip) || changed || j===count*p.laps) {
        const q=optics(k,body.a,body.b,Number(lit));
        series.push({t,lit:Number(lit),...body,...q, ...dyn, control:ref.error, ctrlAlong:ref.along,
          ctrlRadial:ref.radial, ctrlSpeed:ref.speed, ctrlLit:Number(sunCtrl), ctrlFx:sunCtrl?fixed.fx:0,
          sep:Math.hypot(dyn.along-ref.along,dyn.radial-ref.radial)});
      }
      if(j===count*p.laps) break;
      // Split at each eclipse boundary. Both trajectories have their own shadow times.
      const f=orb.lightFraction(sim,t,dt), fc=orb.lightFraction(ctrl,t,dt);
      function move(time,h,litNow) {
        if(h<=0)return;
        const m=advance(k,body,Number(litNow),h);
        orb.step(sim,time,h,m.fx/mass,m.fy/mass);
      }
      const first=dt*(lit?f:1-f);
      move(t,first,lit); move(t+first,dt-first,!lit);
      const head=dt*(sunCtrl?fc:1-fc);
      if(head>0)orb.step(ctrl,t,head,sunCtrl?fixed.fx/mass:0,0);
      if(dt>head)orb.step(ctrl,t+head,dt-head,sunCtrl?0:fixed.fx/mass,0);
    }
    return {series,events,p,end,period,dt,peak,peakFixed,maxA,maxB,maxT};
  }
  return {defaults,limits,prepare,initial,advance,optics,rates,run,target,area,mass,c,rad,Cbase,Gbase,Gcross,env,Tref,Tstart,bankEA,baseEA};
})(typeof module!=='undefined' && module.exports ? require('./orbit.js'):LunarOrbit);
if(typeof module!=='undefined' && module.exports)module.exports=ScaleModel;
