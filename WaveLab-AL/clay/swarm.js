/* 24 h local flight in the accelerating frame of an illuminated plate.
   JS port of adaptive/core.py. This model has no external formation target.
   Positions m, velocities m/s, light W, tx mW, forces nN, rms µm/s. */
const ClaySwarm=(()=>{
'use strict';
const BASE=Object.freeze([5.9227071452476645,8.450745156022684e-8,2.320236220273514e-9,.00013024889834338497,12.5]);
const INHERITED=Object.freeze([5.9227071452476645,1.687586449124417e-7,4.633436616309114e-9,.00026010283329988776,12.5]);
const SIDE=.025, SUN=1361, C=299792458, G=6.67430e-11, MOVE=.12, ARM=.10;
const APERTURE=(C/60e9)**2/(4*Math.PI), DETECT=1e-3*10**(-96/10);
const DAY=86400, TAIL=DAY-7200, STRIDE=1200;

function seed(id='cube') {
  // Deterministic layouts. No controller has access to initial slots.
  // Scatter seed is selected to illustrate a speed verdict changing with policy.
  let s=id==='scatter'?91519:91517;
  function random() { s=(Math.imul(1664525,s)+1013904223)>>>0; return s/4294967296; }
  const jitter=a=>(random()*2-1)*a;
  const p=[];
  if(id==='cube'||id==='cloud') {
    const n=id==='cube'?2:3;
    for(let i=0;i<n;i++) for(let j=0;j<n;j++) for(let k=0;k<n;k++){
      const x=6*(i-(n-1)*.5), y=6*(j-(n-1)*.5), z=6*(k-(n-1)*.5);
      const X=x*Math.cos(.37)+z*Math.sin(.37),Z=-x*Math.sin(.37)+z*Math.cos(.37);
      p.push([X*Math.cos(.27)-y*Math.sin(.27),X*Math.sin(.27)+y*Math.cos(.27),Z].map(a=>a+jitter(.35)));
    }
  } else if(id==='scatter'){
    while(p.length<8){
      const q=[jitter(10),jitter(10),jitter(10)];
      if(p.every(x=>Math.hypot(x[0]-q[0],x[1]-q[1],x[2]-q[2])>3.5)) p.push(q);
    }
  } else for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    if(id==='ring') p.push([8*Math.cos(a),8*Math.sin(a),0]);
    else if(id==='plane') p.push([6*((i%4)-1.5),i<4?-3:3,0]);
    else if(id==='line') p.push([6*(i-3.5),0,0]);
    else throw RangeError('未知の群れの種類');
  }
  const v=p.map(q=>q.map(()=>jitter(id==='scatter' ? .00013 : .000025)));
  for(const points of [p,v]) for(let j=0;j<3;j++){
    const mean=points.reduce((sum,q)=>sum+q[j],0)/points.length;
    for(const q of points) q[j]-=mean;
  }
  return {p,v};
}

function points(x) {
  const p=[];
  for(let i=0;i<x.length;i+=3) p.push([x[i],x[i+1],x[i+2]]);
  return p;
}

function input(data,n) {
  if(!Array.isArray(data)||data.length!==n) throw RangeError('個体数が一致しません');
  const result=new Float64Array(n*3);
  for(let i=0;i<n;i++) {
    const q=data[i];
    if(!Array.isArray(q)||q.length!==3) throw TypeError('三次元の値を指定してください');
    for(let k=0;k<3;k++){
      if(!Number.isFinite(q[k])||Math.abs(q[k])>1e8) throw RangeError('位置・速度が範囲外です');
      result[3*i+k]=q[k];
    }
  }
  return result;
}

// Every occluder clips the square to an axis-aligned rectangle. Integrate
// the union in X strips, merging any Y overlaps (never count shade twice).
function lightField(n,p,light,irradiance) {
  const full=irradiance*SIDE**2;
  let rects,xs;
  if(!irradiance){ light.fill(0); return; }
  for(let i=0;i<n;i++) {
    const ix=3*i;
    let shaded=0;
    if(rects) { rects.length=0; xs.length=0; }
    for(let j=0;j<n;j++) {
      const jx=3*j;
      if(j===i||p[jx+2]>p[ix+2]||(p[jx+2]===p[ix+2]&&j>i)) continue;
      const dx=p[jx]-p[ix], dy=p[jx+1]-p[ix+1];
      if(Math.abs(dx)>=SIDE||Math.abs(dy)>=SIDE) continue;
      const a=Math.max(0,dx), b=Math.min(SIDE,SIDE+dx);
      if(!rects) { rects=[]; xs=[]; }
      rects.push([a,b,Math.max(0,dy),Math.min(SIDE,SIDE+dy)]);
      xs.push(a,b);
      if(dx===0&&dy===0){shaded=SIDE**2;break;}
    }
    if(rects&&rects.length&&!shaded) {
      xs.sort((a,b)=>a-b);
      rects.sort((a,b)=>a[2]-b[2]);
      for(let j=1;j<xs.length;j++) if(xs[j]>xs[j-1]) {
        let end=0, length=0;
        for(const r of rects) if(r[0]<=xs[j-1]&&r[1]>=xs[j]) {
          length+=Math.max(0,r[3]-Math.max(end,r[2]));
          end=Math.max(end,r[3]);
        }
        shaded+=(xs[j]-xs[j-1])*length;
      }
    }
    light[i]=Math.max(0,full-irradiance*shaded);
  }
}

function root(group,i){
  while(group[i]>=0) i=group[i];
  return i;
}

function run({p:initial,v:velocity,kind='cross3',policy='sw36',watts=.25,sun=1,h=60},single) {
  const n=initial?.length;
  if(!Number.isInteger(n)||n<2||n>64) throw RangeError('群れは 2〜64 体です');
  if(!['cross3','cube'].includes(kind)||!['sw36','sw43','off'].includes(policy)) throw RangeError('未知の形状または制御則です');
  if(![30,60].includes(h)||!Number.isFinite(sun)||sun<0||sun>2||!Number.isFinite(watts)||watts<0) throw RangeError('計算条件が範囲外です');
  const mass=kind==='cube' ? .015 : .0075, irradiance=SUN*sun, neutral=irradiance*SIDE**2/(C*mass);
  const requested=policy==='off'?0:watts/1000;
  const [rest,repel,attract,align,reach]=policy==='sw43'?INHERITED:BASE;
  const p=input(initial,n), v=velocity===undefined?new Float64Array(n*3):input(velocity,n);
  const local=()=>new Float64Array(n), light=local(),tx=local(),near=local(),count=local();
  const group=new Int32Array(n);
  const acc=new Float64Array(n*3), cmd=new Float64Array(n*3), force=new Float64Array(n*3);
  const frames=[];
  let gap=Infinity,closest,closestTime=0,rms=0,err=0,connected=n,peakShare=0,txJ=0,minLit=1;
  for(let t=0;t<=DAY;t+=h) {
    const sample=t%STRIDE===0, grade=t>=TAIL, record=sample||grade;
    const links=sample?[]:null;
    lightField(n,p,light,irradiance);
    for(let i=0;i<n;i++) {
      tx[i]=Math.min(requested,.01*light[i]);
      minLit=Math.min(minLit,irradiance?light[i]/(irradiance*SIDE**2):0);
      if(t<DAY)txJ+=tx[i]*h;
    }
    cmd.fill(0);acc.fill(0);count.fill(0);
    if(record){group.fill(-1);near.fill(Infinity);}
    let nowGap=Infinity,largest=1;
    for(let i=0;i<n;i++) for(let j=0;j<i;j++) {
      const a=i*3,b=j*3, dx=p[b]-p[a],dy=p[b+1]-p[a+1],dz=p[b+2]-p[a+2];
      const r2=dx*dx+dy*dy+dz*dz, d=Math.sqrt(r2), safe2=Math.max(.05**2,r2);
      nowGap=Math.min(nowGap,d);
      if(d<gap){gap=d;closest=[j,i];closestTime=t;}
      if(record){near[i]=Math.min(near[i],d);near[j]=Math.min(near[j],d);}
      const grav=G*mass/(safe2*Math.sqrt(safe2));
      for(let k=0;k<3;k++) {
        const g=grav*(p[b+k]-p[a+k]);
        acc[a+k]+=g;
        acc[b+k]-=g;
      }
      if(Math.min(tx[i],tx[j])*APERTURE/(4*Math.PI*safe2)<DETECT)continue;
      if(sample)links.push([j,i]);
      if(record) {
        let ri=root(group,i), rj=root(group,j);
        if(ri!==rj) {
          if(group[ri]>group[rj]){const temp=ri;ri=rj;rj=temp;}
          group[ri]+=group[rj];group[rj]=ri;
          largest=Math.max(largest,-group[ri]);
        }
      }
      const weight=Math.min(1,Math.max(0,(reach+.75-d)/1.5));
      const gain=(d<rest?repel:attract)*(d-rest)/Math.max(d,1e-9);
      count[i]+=weight;
      count[j]+=weight;
      for(let k=0;k<3;k++) {
        const u=weight*(gain*(p[b+k]-p[a+k])+align*(v[b+k]-v[a+k]));
        cmd[a+k]+=u;
        cmd[b+k]-=u;
      }
    }
    let e=0,s=0;
    if(record) {
      for(let i=0;i<n;i++)e=Math.max(e,Math.abs(near[i]-6));
      for(let k=0;k<3;k++) {
        let mean=0;
        for(let i=0;i<n;i++)mean+=v[i*3+k];
        mean/=n;
        for(let i=0;i<n;i++)s+=(v[i*3+k]-mean)**2;
      }
      s=Math.sqrt(s/n)*1e6;
      if(grade) {
        err=Math.max(err,e);
        rms=Math.max(rms,s);
        connected=Math.min(connected,largest);
      }
    }
    // Convert the local feedback request to physically capped outgoing power.
    // The unsteered beam has a positive Z force even in the accelerating frame.
    for(let i=0;i<n;i++) {
      const index=3*i, a=light[i]/(C*mass);
      const weight=Math.max(1,count[i]);
      let demand=0;
      for(let k=index;k<index+3;k++)demand+=Math.abs(cmd[k]/=weight);
      const scale=Math.min(1,MOVE*a/Math.max(1e-30,demand)),used=scale*demand;
      peakShare=Math.max(peakShare,used/Math.max(a,1e-30));
      if(used*mass*C+tx[i]+ARM*light[i]>light[i]+1e-13)throw Error('放射電力の収支を確認してください');
      for(let k=index;k<index+3;k++) {
        const external=scale*cmd[k]+(k===index+2?a:0);
        force[k]=external*mass*1e9;
        acc[k]+=external-(k===index+2?neutral:0);
      }
    }
    if(sample){
      const frame={t,p:points(p),v:points(v),f:points(force),gap:nowGap,err:e,rms:s,connected:largest,links,
        tx:Array.from(tx,x=>x*1000),light:Array.from(light)};
      if(single)return frame;
      frames.push(frame);
    }
    if(t<DAY)for(let k=0;k<n*3;k++){
      p[k]+=h*(v[k]+.5*h*acc[k]);
      v[k]+=h*acc[k];
    }
  }
  const issues=[];
  let hint='通信電力を下げても群れを保てるか試そう。';
  if(gap<2.5){
    issues.push('接近しすぎ');
    hint=(closest[0]+1)+' 号と '+(closest[1]+1)+' 号が '+(closestTime/3600).toFixed(1)+' 時間に最接近。初期位置を離そう。';
  }
  if(connected<n){
    if(!issues.length)hint=!irradiance?'日照を上げて送信と光圧を確保しよう。':!requested?'通信を有効にして同じ配置を試そう。':'離れた個体を近づけるか、送信電力を上げよう。';
    issues.push('通信網が分断');
  }
  if(err>1.25){
    if(!issues.length)hint='隣り合う個体を約 6 m 間隔にそろえよう。';
    issues.push('間隔が未収束');
  }
  if(rms>30){
    if(!issues.length)hint='速度差が残っている。初速や継承した応答を見直そう。';
    issues.push('速度差が大きい');
  }
  return {passed:!issues.length,reason:issues[0]||'群れを維持',issues,hint,gap,closest,closestTime,
    err,rms,connected,frames,peakShare,minLit,txJ,h};
}
return Object.freeze({BASE,INHERITED,seed,simulate:options=>run(options,false),inspect:options=>run(options,true)});
})();
if(typeof module!=='undefined'&&module.exports)module.exports=ClaySwarm;
