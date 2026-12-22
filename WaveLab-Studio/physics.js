/* LUNA 60 Flight. SI. Right handed inertial axes at t0: along-track, orbit normal, radial.
   The reference orbit is an analytic two-body circle. Integrate the inertial difference to
   preserve millimetre accuracy. The optical response depends only on local incident fields. */
const FlightPhysics=(()=>{
'use strict';
const PI=Math.PI,deg=PI/180,C=299792458,AU=149597870700,cos=Math.cos,sin=Math.sin,sqrt=Math.sqrt;
// SI except alt (km), au (astronomical units). See worlds.md for data sources.
// A preset is a comparison scenario, not a measured or date-specific ephemeris.
const planets={
 earth:{name:'地球',R:6371000,mu:3.98600435507e14,period:86164.09054,alt:550,au:1,info:'低軌道の食を計算。一様な気体抵抗は任意。天候・電離圏・地球の扁平は未反映。'},
 moon:{name:'月',R:1737000,mu:4.902800118e12,period:2360591.5,alt:100,au:1,info:'入射日射は地球付近と同じ近似。月の影を計算し、地球の影と局所的な重力異常は除外。'},
 bennu:{name:'ベンヌ',R:245,mu:4.892,period:15466,alt:.8,au:1.126,info:'太陽距離には軌道長半径を使用。球状の弱い重力場を仮定。実形状や離心率の効果は除外。'},
 mars:{name:'火星',R:3389500,mu:4.282837362069909e13,period:1.02595676*86400,alt:400,au:1.52371034,info:'地球付近の約43%の日射。火星による食を計算。上層大気や砂塵の影響は自動推定しません。'},
 jupiter:{name:'木星',R:69911000,mu:1.266865319003704e17,period:.41354*86400,alt:10000,au:5.202887,info:'地球付近の約3.7%の日射。平均半径が高度の基準。扁平・磁場・放射線帯・自然電波は未反映。'},
 europa:{name:'エウロパ',R:1560800,mu:3.202712099607295e12,period:360*86400/101.3747235,alt:100,au:5.202887,info:'木星付近の日射。食 ON で衛星と木星の影を計算。約1200秒後に木星の影へ入る仮想配置。木星の潮汐力と放射線は未反映。'},
 sun:{name:'太陽',R:695700000,mu:1.32712440041279419e20,period:360*86400/14.18440,alt:AU/1000-695700,au:1,info:'太陽中心からの距離で日射を更新。光は半径方向に伝搬し、中心天体による食は発生しません。太陽風・熱破壊は未反映。'}
};
const defaults={planet:'earth',alt:550,incl:51.6,gravity:true,gravScale:1,gg:true,solar:true,irr:1361,au:1,eclipse:true,sunEl:42,sunAz:138,reflect:.28,sAbs:.42,
 beam:true,watts:2,ghz:60,sigma:21,bx:0,by:0,move:0,cycle:300,blink:false,duty:65,tilt:0,beamAz:0,absorb:.08,refl:.08,eff:.84,n:1.7,gap:5.6,depth:3.2,
 mass:10,side:51.2,thick:8,inertia:1,comX:.12,comY:-.06,comZ:0,
 free:true,torque:true,torqueScale:1,drag:false,rho:1e-13,cd:2.2,
 roll:4,pitch:-8,yaw:-16,wx:0,wy:0,wz:0,dx:0,dy:0,dz:0,vx:0,vy:0,vz:0,kick:false,kickTime:300,dv:.15,dw:.06,
 duration:900,dt:1,tol:150,strict:true,minStay:95,goal:'track',seed:603,iterations:40,pop:8,mutation:.18,levels:9,robust:true,upLayer:true,lowLayer:true};
function world(key,c=defaults){
 if(!Object.hasOwn(planets,key))throw Error('未知の天体です。');
 let {alt,au}=planets[key];
 return {...defaults,...c,planet:key,alt,au,drag:false}
}
function rng(seed){let z=seed>>>0;return ()=>{z=(z+0x6D2B79F5)|0;let u=Math.imul(z^(z>>>15),1|z);u^=u+Math.imul(u^(u>>>7),61|u);return ((u^(u>>>14))>>>0)/4294967296}}
function make(kind,seed=603,levels=9){
 let r=rng(seed);
 return Array.from({length:512},(_,i)=>{
  const k=i%16,x=k%4,y=k>>2,t=i>>4,u=t%4,v=(t>>2)%4;
  let h=kind==='flat'?0:kind==='random'?r():kind==='grating'?x/3:kind==='sectors'?(Math.abs(u-1.5)>Math.abs(v-1.5)?(u<2?x:3-x):(v<2?y:3-y))/3:
    (.08+.78*((3-x+Math.floor(t/16)+Number(v>1))%4)/3+.10*r());
  return Math.round(h*(levels-1))/(levels-1)
 })
}
const len=a=>sqrt(a[0]**2+a[1]**2+a[2]**2),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],scale=(a,k)=>[a[0]*k,a[1]*k,a[2]*k],unit=a=>scale(a,1/(len(a)||1));
const quat=(a,b,c)=>{a*=deg*.5;b*=deg*.5;c*=deg*.5;return [sin(a)*cos(b)*cos(c)+cos(a)*sin(b)*sin(c),cos(a)*sin(b)*cos(c)-sin(a)*cos(b)*sin(c),cos(a)*cos(b)*sin(c)+sin(a)*sin(b)*cos(c),cos(a)*cos(b)*cos(c)-sin(a)*sin(b)*sin(c)]};
function rot(q,u,inv=false){
 let a=2*(q[1]*u[2]-q[2]*u[1]),b=2*(q[2]*u[0]-q[0]*u[2]),c=2*(q[0]*u[1]-q[1]*u[0]),w=inv?-q[3]:q[3];
 return [u[0]+w*a+q[1]*c-q[2]*b,u[1]+w*b+q[2]*a-q[0]*c,u[2]+w*c+q[0]*b-q[1]*a]
}
function drift(q,w,dt){
 const mag=len(w),t=mag*dt/2,k=mag>1e-14?sin(t)/mag:.5*dt,c=cos(t);
 let a=cross(q,w),r=[q[0]*c+(q[3]*w[0]+a[0])*k,q[1]*c+(q[3]*w[1]+a[1])*k,q[2]*c+(q[3]*w[2]+a[2])*k,q[3]*c-dot(q,w)*k];
 const n=sqrt(dot(r,r)+r[3]*r[3]);return r.map(x=>x/n)
}
const cosDF=[],sinDF=[];
for(let a=0;a<16;a++)for(let b=0;b<16;b++){
 let ph=PI/2*((a%4)*(b%4)+(a>>2)*(b>>2));cosDF.push(cos(ph)*.25);sinDF.push(sin(ph)*.25)
}
function fft(v,sign){
 let out=new Float64Array(32);
 for(let j=0;j<16;j++)for(let k=0;k<16;k++){
  let m=j*16+k,p=cosDF[m],q=sign*sinDF[m];
  out[j*2]+=p*v[k*2]-q*v[k*2+1];out[j*2+1]+=p*v[k*2+1]+q*v[k*2]
 }
 return out
}
// 16 tiles. Each has two 4×4 phase screens with a unitary transverse mode basis.
// Intra-tile propagation uses a normal-incidence transfer, with final directions shifted by incidence.
function spectrum(c,h){
 const wave=299.792458/c.ghz,d=wave/(c.side*.25),phi=2*PI*(c.n-1)*c.depth/wave;
 const dx=[],dy=[],gate=[],coeff=[],nodes=[];
 for(let j=0;j<16;j++){
  let a=[0,1,-2,-1][j%4]*d,b=[0,1,-2,-1][j>>2]*d;
  dx.push(a);dy.push(b);let z=1-a*a-b*b;
  gate.push(z>0?2*PI*c.gap*sqrt(z)/wave:NaN)
 }
 for(let i=0;i<16;i++){
  const x=(i%4-1.5)*c.side/4000-c.comX*.001,y=((i>>2)-1.5)*c.side/4000-c.comY*.001;
  nodes.push([x,y,-c.comZ*.001]);
  for(let side=0;side<2;side++){
   let v=new Float64Array(32);
   for(let k=0;k<16;k++)v[2*k]=.25;
   for(let layer=0;layer<2;layer++){
    let base=(layer^side)*256+i*16;
    for(let k=0;k<16;k++){
     const t=h[base+k]*phi,u=v[2*k],w=v[2*k+1];
     v[2*k]=u*cos(t)-w*sin(t);v[2*k+1]=u*sin(t)+w*cos(t)
    }
    v=fft(v,-1);
    if(!layer){
     for(let k=0;k<16;k++){
      let t=gate[k],u=v[k*2],w=v[k*2+1];
      if(!Number.isFinite(t)){v[2*k]=v[2*k+1]=0;continue}
      v[2*k]=u*cos(t)-w*sin(t);v[2*k+1]=u*sin(t)+w*cos(t)
     }
     v=fft(v,1)
    }
   }
   let p=Float64Array.from(dx,(_,k)=>v[2*k]**2+v[2*k+1]**2);
   if(p.reduce((s,x)=>s+x,0)>1+1e-8)throw Error('passivity');
   coeff.push(p)
  }
 }
 return {dx,dy,nodes,coeff}
}
function env(c,h){
 let planet=planets[c.planet],r=planet.R+c.alt*1000,n=sqrt(planet.mu/r**3),m=c.mass*.001,l=c.side*.001,
 ix=(l*l+(c.thick*.001)**2)*m*c.inertia/12,iz=l*l*m*c.inertia/6;
 let axis=(el,az)=>[cos(el*deg)*cos(az*deg),cos(el*deg)*sin(az*deg),sin(el*deg)];
 let sun=c.planet==='sun'?[0,0,-1]:axis(c.sunEl,c.sunAz),pole=[sin(c.incl*deg),cos(c.incl*deg),0];
 let parent=null;
 if(c.planet==='europa'){
  // Hypothetical equinox. The Sun lies in the plane of Europa's ideal parent orbit.
  // At t=1200 s Europa's centre enters a cylindrical Jovian shadow.
  const rad=671100000,perp=cross(pole,sun);
  parent={rad,rate:2*PI/planet.period,phase:-Math.asin(planets.jupiter.R/rad),tangent:unit(len(perp)>1e-8?perp:cross([0,0,1],sun))}
 }
 return {c,planet,r,n,m,I:[ix,ix,iz],l,opt:spectrum(c,h),sun,beam:axis(90-c.tilt,c.beamAz),pole,parent}
}
function reference(e,t){return [sin(e.n*t)*e.r,0,cos(e.n*t)*e.r]}
function shadow(e,t,x,sun){
 if(!e.c.eclipse||e.c.planet==='sun')return '';
 if(e.parent){
  let {rate,rad,phase,tangent}=e.parent,phi=phase+rate*(t-1200);
  const toJ=add(add(scale(sun,rad*cos(phi)),scale(tangent,rad*sin(phi))),scale(x,-1));
  if(dot(toJ,sun)>0&&len(cross(toJ,sun))<planets.jupiter.R)return 'jupiter'
 }
 return dot(x,sun)<0&&len(cross(x,sun))<e.planet.R?'primary':''
}
function relativeGravity(c,n,r,planet,R,d,rad,dist){
 // Retain the original evaluation order on the historical Earth tests, including
 // rounding. At large radii express the small difference in terms of d itself.
 const g=c.gravity?c.gravScale:0;
 if(c.planet==='earth'&&r<1e9&&dist>0)return add(scale(R,n*n),scale(rad,c.gravity?-planet.mu*c.gravScale/(dist*dist):0));
 if(!g||!dist)return scale(R,n*n);
 const eta=(2*dot(R,d)+dot(d,d))/(r*r);
 if(eta<-.5)return add(scale(R,n*n),scale(rad,-planet.mu*g/(dist*dist)));
 const delta=Math.expm1(-1.5*Math.log1p(eta));
 return add(scale(R,n*n*((1-g)-g*delta)),scale(d,-n*n*g*(1+delta)))
}
function loads(e,t,d,v,q,w,full=false){
 let rays=full?[]:null,spot=[0,0,0];
 let {c,n,r,m,I,opt,l,planet,sun,beam}=e,R=reference(e,t),x=add(R,d),dist=len(x),rad=unit(x);
 let a=relativeGravity(c,n,r,planet,R,d,rad,dist),au=c.au;
 if(c.planet==='sun'){sun=scale(rad,-1);au=Math.max(1,dist)/AU}
 let force=[0,0,0],tor=[0,0,0],tgg=[0,0,0],S=0,B=0,abs=0,scattered=0,beamForce=[0,0,0],solarForce=[0,0,0],dragForce=[0,0,0];
 let shadowBy=shadow(e,t,x,sun),inShadow=!!shadowBy,irradiance=c.solar&&!inShadow?c.irr/(au*au):0;
 if(c.solar&&!inShadow){
  const u=rot(q,scale(sun,-1),true);
  S=irradiance*l*l*Math.abs(u[2]);
  // Specular and absorbed light transfer momentum. The balance transmits undeflected.
  let f=scale(u,c.sAbs*S/C);f[2]+=2*c.reflect*u[2]*S/C;
  solarForce=f;force=add(force,f);tor=add(tor,cross([-c.comX*.001,-c.comY*.001,-c.comZ*.001],f));abs=S*c.sAbs
 }
 let center=[.001*(c.bx+c.move*sin(2*PI*t/c.cycle)),.001*c.by,0],on=c.beam&&(!c.blink||((t/c.cycle)%1)<c.duty/100);
 if(on&&c.watts>0){
  const u=rot(q,beam,true),sg=u[2]>0?1:-1;
  const from=rot(q,add(d,scale(center,-1)),true),sig=c.sigma*.001;
  const fac=Math.abs(u[2])*l*l/(16*2*PI*sig*sig),inv=.5/(sig*sig);
  let T=1-c.refl-c.absorb;
  let sx=new Float64Array(16),sy=new Float64Array(16),sz=new Float64Array(16),gain=new Float64Array(16);
  for(let k=0;k<16;k++){
   let X=u[0]+opt.dx[k],Y=u[1]+opt.dy[k],z=1-X*X-Y*Y;
   if(z>0){sx[k]=X;sy[k]=Y;sz[k]=sg*sqrt(z);gain[k]=1}
  }
  if(full){for(let k=0;k<16;k++)rays.push({dir:[sx[k],sy[k],sz[k]],power:0,k});rays.push({dir:[u[0],u[1],-u[2]],power:0,k:16})}
  let wt=new Float64Array(16),tot=0;
  for(let i=0;i<16;i++){
   const pos=add(from,opt.nodes[i]),along=dot(pos,u);
   wt[i]=Math.exp(-Math.max(0,dot(pos,pos)-along*along)*inv)*fac;tot+=wt[i]
  }
  for(let i=0;i<16;i++){
   const p=c.watts*wt[i]/Math.max(1,tot);if(p<1e-16)continue;
   const spec=opt.coeff[2*i+Number(sg<0)];
   let ax=0,ay=0,az=0,open=0;
   for(let k=0;k<16;k++){let h=spec[k];ax+=sx[k]*h;ay+=sy[k]*h;az+=sz[k]*h;open+=gain[k]*h}
   let dif=T*c.eff,und=T*(1-c.eff);
   if(full){for(let k=0;k<16;k++)rays[k].power+=p*dif*spec[k]*gain[k];rays[0].power+=p*und;rays[16].power+=p*c.refl;spot=add(spot,scale(opt.nodes[i],p))}
   let f=[(1-c.refl-und)*u[0]-dif*ax,(1-c.refl-und)*u[1]-dif*ay,(1+c.refl-und)*u[2]-dif*az];
   f=scale(f,p/C);B+=p;abs+=p*c.absorb;scattered+=dif*p*Math.max(0,1-open);
   beamForce=add(beamForce,f);tor=add(tor,cross(opt.nodes[i],f))
  }
  force=add(force,beamForce)
 }
 if(c.drag){
  const vel=add(v,[n*R[2],0,-n*R[0]]),relative=add(vel,scale(cross(e.pole,x),-2*PI/planet.period));
  const u=rot(q,relative,true);
  let f=scale(u,-.5*c.cd*c.rho*l*l*Math.abs(u[2]));dragForce=f;force=add(force,f);
  tor=add(tor,cross([-c.comX*.001,-c.comY*.001,0],f))
 }
 const world=rot(q,force);a=add(a,scale(world,1/m));
 if(c.gg&&c.gravity&&dist>0){
  let rb=rot(q,rad,true);tgg=scale(cross(rb,rb.map((x,i)=>x*I[i])),3*planet.mu*c.gravScale/dist**3)
 }
 let tau=add(c.torque?scale(tor,c.torqueScale):[0,0,0],tgg);
 return {rays,spot:full&&B>0?scale(spot,1/B):spot,a,tau,world,tor,tgg,B,S,abs,scattered,inShadow,on,center,x,R,dist,beamForce,solarForce,dragForce,force,irradiance,au,shadowBy,sunDir:sun,beamDir:beam}
}
function advanceW(w,tau,I,h){
 // axisymmetric inertia, midpoint torque-free precession preserves spin and transverse speed
 let z=w[2]+.5*h*tau[2]/I[2],x=w[0]+.5*h*tau[0]/I[0],y=w[1]+.5*h*tau[1]/I[1];
 let angle=(I[2]-I[0])/I[0]*z*h;
 return [cos(angle)*x-sin(angle)*y+.5*h*tau[0]/I[0],sin(angle)*x+cos(angle)*y+.5*h*tau[1]/I[1],z+.5*h*tau[2]/I[2]]
}
function initial(c){return {t:0,d:[c.dx,c.dy,c.dz].map(x=>x*.001),v:[c.vx,c.vy,c.vz].map(x=>x*.001),q:quat(c.roll,c.pitch,c.yaw),w:c.free?[c.wx*deg,c.wy*deg,c.wz*deg]:[0,0,0],hit:false}}
function simulate(c,h,options={}){
 let e=env(c,h),{I}=e;
 let {t,d,v,q,w,hit}=options.state||initial(c);
 let max=0,sq=0,torSq=0,loss=0,inside=0,first=null,back=0,prev=true,events=[],rows=[],impact=false;
 let last=t,elapsed=0,steps=0,stop=options.end||c.duration,step=options.step||c.dt;
 let bestAngle=0,totalEnergy=0;
 // A recovery trial may start outside the tolerance. Evaluate the complete
 // final hold window, including its boundaries, even on a coarse training grid.
 const recover=c.goal==='recover',hold=c.recoverHold??Math.min(120,c.duration);
 const tailStart=c.duration-hold,startTime=t;
 let tailMax=0,tailSq=0,tailTime=0,final=0,entry=null,settle=null;
 while(true){
  let A=loads(e,t,d,v,q,w),dist=len(d)*1000,valid=dist<=c.tol,dt=t-last,spin=len(w)/deg;
  if(recover){
   final=dist;
   if(valid){entry??=t;settle??=t}else settle=null;
   if(t>=tailStart-1e-8&&t<=c.duration+1e-8){
    const weight=Math.max(0,t-Math.max(tailStart,last));
    tailMax=Math.max(tailMax,dist);tailSq+=dist*dist*weight;tailTime+=weight
   }
  }
  let theta=2*Math.acos(Math.min(1,Math.abs(q[3])))/deg;
  bestAngle=Math.max(bestAngle,theta);max=Math.max(max,dist);
  if(!valid&&prev){if(first===null)first=t;events.push([t,0,...d])}
  if(valid&&!prev){back++;events.push([t,1,...d])}
  inside+=(Number(valid)+Number(prev))*.5*dt;prev=valid;elapsed+=dt;
  sq+=dist*dist*dt;torSq+=(len(A.tau)*1e12)**2*dt;loss+=Math.min(1e6,(dist/c.tol)**2)*dt;totalEnergy+=A.abs*dt;
  impact=A.dist<=e.planet.R;
  if(!options.fast){
   const Fsolar=rot(q,A.solarForce),Fbeam=rot(q,A.beamForce),Fdrag=rot(q,A.dragForce);
   // Momentums per second in inertial coordinates. The net outgoing vector is
   // the sum over all outgoing directions, not a single ray carrying all power.
   const outSun=add(scale(A.sunDir,-A.S/C),scale(Fsolar,-1)),outBeam=add(scale(A.beamDir,A.B/C),scale(Fbeam,-1));
   rows.push({t,d,v,q,w,hit,R:A.R,x:A.x,dist,valid,inside,first,back,max,theta,spin,tau:A.tau,tor:A.tor,gg:A.tgg,F:A.world,sun:A.S,beam:A.B,abs:A.abs,shade:A.inShadow,
   Fsolar,Fbeam,Fdrag,outBeam,outSun,sunDir:A.sunDir,beamDir:A.beamDir,irradiance:A.irradiance,au:A.au,shadowBy:A.shadowBy,
   alt:A.dist-e.planet.R,speed:len(add(v,[e.n*A.R[2],0,-e.n*A.R[0]])),center:A.center,scattered:A.scattered,beamF:A.beamForce})
  }
  if(impact||t>=stop-1e-8||steps>=options.segmentSteps)break;
  if(++steps>100000)throw Error('積分回数が上限を超えました。時間刻みを大きくしてください。');
  let delta=Math.min(step,stop-t);
  if(recover){
   if(t<tailStart-1e-8)delta=Math.min(delta,tailStart-t);
   if(t<c.duration-1e-8)delta=Math.min(delta,c.duration-t)
  }
  if(c.kick&&!hit&&t<c.kickTime)delta=Math.min(delta,c.kickTime-t);
  if(c.blink&&c.beam&&c.duty>0&&c.duty<100){
   let a=t%c.cycle,b=c.duty*c.cycle/100,rem=a<b-1e-8?b-a:c.cycle-a;if(rem>1e-8)delta=Math.min(delta,rem)
  }
  last=t;
  let pv=add(v,scale(A.a,delta*.5)),pw=c.free?advanceW(w,A.tau,I,delta*.5):w;
  let pd=add(d,scale(v,delta*.5)),pq=c.free?drift(q,w,delta*.5):q;
  let mid=loads(e,t+delta*.5,pd,pv,pq,pw);
  d=add(d,scale(pv,delta));v=add(v,scale(mid.a,delta));
  if(c.free){q=drift(q,pw,delta);w=advanceW(w,mid.tau,I,delta)}
  t+=delta;
  if(c.kick&&!hit&&t>=c.kickTime-1e-8){hit=true;v=add(v,[.001*c.dv,0,0]);if(c.free)w=add(w,[0,c.dw*deg,0])}
 }
 let stay=elapsed?inside/elapsed*100:100*Number(prev);
 let ok=!impact&&t>=stop-1e-6&&(c.strict?first===null:stay>=c.minStay&&prev);
 if(recover)ok=!impact&&hold>0&&startTime<=tailStart+1e-8&&t>=c.duration-1e-8&&tailMax<=c.tol;
 const norm=Math.max(.01,elapsed),rms=sqrt(sq/norm),torque=sqrt(torSq/norm);
 let score=c.goal==='torque'?torque+.05*max/c.tol:c.goal==='stay'?(100-stay)+.06*rms/c.tol:
  .6*sqrt(loss/norm)+.4*max/c.tol+.04*torque;
 if(recover)score=(.60*tailMax+.25*sqrt(tailSq/Math.max(1e-8,tailTime))+.15*final+.03*rms)/c.tol;
 score+=impact?1e7:0;
 const stats={ok,stay,first,back,max,rms,torque,score,impact,theta:bestAngle,totalEnergy,t,events};
 if(recover)Object.assign(stats,{tailMax:t<tailStart-1e-8?null:tailMax,entry,settle,final});
 return {rows,stats}
}
function mutate(parent,c,locked,random,rate){
 let result=parent.slice(),steps=c.levels-1,region=Math.floor(random()*16),layer=c.upLayer&&c.lowLayer?Math.floor(random()*2):c.upLayer?1:0;
 let flip=random(),a=Math.floor(random()*4),b=Math.floor(random()*4);
 for(let k=0;k<512;k++){
  let j=k%16,i=(k>>4)%16,plane=k>>8;
  if(locked[k]||!((plane===0&&c.lowLayer)||(plane===1&&c.upLayer)))continue;
  let h=result[k];
  if(flip<.42&&i===region&&plane===layer){
   h=((j%4)*a+(j>>2)*b)%4/3;
  }else if(flip<.42||random()>rate*(plane===layer?1:.15))continue;
  else h+=((random()-.5)*.9);
  result[k]=Math.max(0,Math.min(1,Math.round(h*steps)/steps))
 }
 return result
}
function trainer(c,h,locks){
 const random=rng(c.seed),stride=Math.max(c.dt,c.duration/230);
 let cases=[c];
 if(c.robust)for(let s of [-1,1])cases.push({...c,dx:c.dx+s*2.5,dy:c.dy-s*2,roll:c.roll+s*1.4,watts:c.watts*(1+.04*s)});
 const metric=body=>cases.reduce((r,g)=>r+simulate(g,body,{fast:true,step:stride}).stats.score,0)/cases.length;
 let best=h.slice(),loss=metric(h),start=loss,iter=0;
 return ()=>{for(let j=0;j<c.pop;j++){
  let trial=mutate(best,c,locks,random,c.mutation*(1-.7*iter/c.iterations)),v=metric(trial);
  if(v<loss){loss=v;best=trial}
 }iter++;return {best,loss,start,iter,stride}}
}
return {defaults,planets,world,make,env,rot,len,cross,reference,initial,simulate,trainer,loads,spectrum}
})();
if(typeof module!=='undefined')module.exports=FlightPhysics;

