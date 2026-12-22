let orbitExtent,span,fullTrack,closeTrack;
function prepPaths(start=0){
 if(!start){
 orbitExtent=env.r;span=c.tol;
 fullTrack=[];closeTrack=[];}
 for(let j=start;j<rows.length;j++){let v=rows[j];
  orbitExtent=Math.max(orbitExtent,norm(v.x));span=Math.max(span,v.dist);
  fullTrack.push(V(...v.x).multiplyScalar(100/env.planet.R));
  closeTrack.push(V(...v.d).applyAxisAngle(Y,-env.n*v.t).multiplyScalar(1000))
 }
}
function ctxFor(cv,resize=true){
 let w=cv.clientWidth,y=cv.clientHeight;
 if(resize&&(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(y*dpr))){cv.width=Math.round(w*dpr);cv.height=Math.round(y*dpr)}
 let g=cv.getContext('2d');g.setTransform(cv.width/w,0,0,cv.height/y,0,0);g.clearRect(0,0,w,y);g.lineJoin=g.lineCap='round';return [g,w,y]
}
function line(g,p,col,width=1,dash=[]){
 if(!p.length)return;
 g.beginPath();g.moveTo(...p[0]);for(let i=1;i<p.length;i++)g.lineTo(...p[i]);
 g.setLineDash(dash);g.strokeStyle=col;g.lineWidth=width;g.stroke();g.setLineDash([])
}
function dot(g,p,col,r=4){
 g.beginPath();g.arc(...p,r,0,TAU);g.fillStyle=col;g.fill()
}
function words(g,s,x,y,col='#bcd2e4',size=11,align='left',w=500){
 g.font=w+' '+size+'px "Segoe UI","Yu Gothic UI",sans-serif';g.fillStyle=col;g.textAlign=align;g.fillText(s,x,y)
}
function ring(g,f,color,width=1,dash=[]){line(g,Array.from({length:181},(_,i)=>f(TAU*i/180)),color,width,dash)}
function pathPart(g,x,y,i,style='trace',color=mint){
 let pts=[],tail=endRow;
 function collect(a,b){
  let stride=Math.max(1,Math.ceil((b-a)/1450));pts=[];
  for(let j=a;j<b;j+=stride)pts.push([x(j),y(j)]);
  pts.push([x(b),y(b)])
 }
 let mini=style==='mini',t=mini?1.9:3;
 collect(i,tail);line(g,pts,'#06111bc0',t+2.5);line(g,pts,amber,t,[mini?4:8,mini?4:6]);
 collect(firstRow,i);line(g,pts,'#06111bc0',t+2.5);line(g,pts,color,t);
}
function at(t){
 let lo=0,hi=rows.length-1;
 while(lo<hi){let mid=Math.ceil((lo+hi)/2);if(rows[mid].t<=t+.000001)lo=mid;else hi=mid-1}
 return lo
}
function markers(g,point,mini=false,labels=false){
 let used=[];
 for(let [t,b] of events.filter(e=>e[0]>=band[0]&&e[0]<=band[1]).slice(0,120)){
  let p=point(at(t)),col=b?mint:coral,up=b?1:-1;
  let alpha=t<=time?1:.81;g.globalAlpha=alpha;
  dot(g,p,'#050f1c',mini?3.7:6);dot(g,p,col,mini?2.5:4.5);
  if(t>time)dot(g,p,'#071421',mini?1:2.4);
  if(labels&&used.length<7){
   let ax=clamp(p[0]+(p[0]>W*.72?-55:42),50,W-52),ay=p[1]+up*44;
   if(used.some(([x,y])=>Math.abs(ax-x)<94&&Math.abs(ay-y)<28))ay+=up*30;
   if(!used.some(([x,y])=>Math.abs(ax-x)<94&&Math.abs(ay-y)<28)&&ay>(W<660?260:H*.25)&&ay<H*.78&&Math.hypot(ax-point(index)[0],ay-point(index)[1])>41){
    line(g,[p,[ax,ay]],col+'b8');g.fillStyle='#071827ed';g.fillRect(ax-45,ay-11,90,22);
    words(g,(b?'再進入 ':'離脱 ')+fmt(t,0)+' s',ax,ay+4,col,11,'center');used.push([ax,ay])
   }
  }
  g.globalAlpha=1
 }
 let q=point(index);
 g.shadowBlur=12;g.shadowColor=mint;dot(g,q,'#102f44',mini?5.5:9);dot(g,q,'#ffffff',mini?4:6);g.shadowBlur=0;dot(g,q,rows[index].valid?'#138978':'#ec6540',mini?2.2:3.4)
}
function chart(cv,mini=false,other=null){
 let [g,w,y]=ctxFor(cv);if(!w||!y)return;
 let left=mini?10:48,right=w-(mini?11:17),top=mini?28:22,bottom=y-(mini?21:26),a=other?.res;
 let hi=Math.max(c.tol,a?sim.stats.max:span,a?.stats.max||0,other?.c.tol||0)*1.2;
 let [lo,end]=a?[0,Math.max(c.duration,other.c.duration)]:band;
 let scale=hi>=1e6?1e6:hi>=1e4?1000:1,unit=scale===1e6?'km':scale===1000?'m':'mm';
 let X=t=>left+(right-left)*(t-lo)/(end-lo),F=v=>bottom-(bottom-top)*v/hi;
 if(mini){
  words(g,'軌道偏差',left,16,'#ebf8ff',11);words(g,'┄ 予測  ↗',right,16,amber,11,'right')
 }else{
  words(g,'偏差  /  '+unit,left,12,blue,11);
  for(let i=0;i<=4;i++){
   let val=hi*i/4;
   line(g,[[left,F(val)],[right,F(val)]],'#8dc0dc21');
   words(g,fmt(val/scale,val/scale<10?2:0),left-6,F(val)+4,'#a4bbcd',10,'right')
  }
 }
 g.fillStyle='#51e5bf12';g.fillRect(left,F(c.tol),right-left,bottom-F(c.tol));
 line(g,[[left,F(c.tol)],[right,F(c.tol)]],blue,1.2,[4,4]);
 if(!mini)words(g,'許容 '+fmt(c.tol,c.tol<1?2:0)+' mm',left+5,F(c.tol)-5,blue);
 if(!a){
  g.save();g.beginPath();g.rect(left-4,top-9,right-left+8,bottom-top+16);g.clip();
  if(c.duration>=lo&&c.duration<=end){
   let x=X(c.duration);
   line(g,[[x,bottom],[x,top]],'#abc3e793',1.1,[3,3]);
   if(!mini)words(g,'判定 '+c.duration+' s',x>right-96?x-5:x+5,top+10,'#c4d8f5',11,x>right-96?'right':'left')
  }
  line(g,[[X(time),bottom],[X(time),top]],'#b9eeff99',1,[2,3]);
  pathPart(g,j=>X(rows[j].t),j=>F(rows[j].dist),index,mini?'mini':'trace');
  markers(g,j=>[X(rows[j].t),F(rows[j].dist)],mini,!mini);g.restore();
  if(!mini)words(g,'現在 '+fmt(time,0)+' s',right,12,mint,11,'right')
 }else{
  if(other.c.tol!==c.tol)line(g,[[left,F(other.c.tol)],[right,F(other.c.tol)]],amber,1,[2,4]);
  for(let [r,col] of [[a,amber],[sim,mint]])line(g,r.rows.map(u=>[X(u.t),F(u.dist)]),col,2.3)
 }

 for(let i=0;i<=(mini?1:4);i++){let k=mini?i:i/4;words(g,fmt(lo+k*(end-lo),end-lo<10?1:0)+' s',X(lo+k*(end-lo)),y-6,'#abc2d3',mini?10:11,!i?'left':k===1?'right':'center')}
}
function drawMap(){
 let [g]=ctxFor(overlay,false);if(!mode){inset();if($('miniPlot').clientWidth)chart($('miniPlot'),true);return}
 if(mode===3){chart($('detailChart'));return}
 let close=mode===2;
 let ctr=[W*.5,H*(W<660?.542:.5)],p=poses[mode];
 let radius=Math.min(W*.388,H*(W<660?.205:.325))*p[2];
 let pr=v=>{
  let a=v.clone();
  if(!close){a.project(globe);return [(.5+.5*a.x)*W,(.5-.5*a.y)*H]}
  a.applyQuaternion(globe.quaternion.clone().invert());
  return [ctr[0]+a.x*radius/span,ctr[1]-a.y*radius/span]
 };
 if(!close){
  let rad=100*env.r/env.planet.R;
  for(let i of [1,1.24,1.48])ring(g,a=>pr(V(Math.sin(a),0,Math.cos(a)).multiplyScalar(rad*i)),i===1?blue:'#99bdd62d',i===1?2:1,i===1?[7,6]:[]);
  for(let i=0;i<48;i++){
   let a=i*TAU/48,n=V(Math.sin(a),0,Math.cos(a));line(g,[pr(n.clone().multiplyScalar(rad*1.015)),pr(n.multiplyScalar(rad*(i%4?1.029:1.053)))],'#a0bee390')
  }
 }else{
  let limit=c.tol,k=radius*limit/span;
  let grad=g.createRadialGradient(...ctr,0,...ctr,k);grad.addColorStop(0,'#23679215');grad.addColorStop(.94,'#36a5d02e');grad.addColorStop(1,'#77e2fa4d');dot(g,ctr,grad,k);
  for(let i=-4;i<=4;i++)for(let axis=0;axis<2;axis++){
   let v=i*span/4;line(g,[-span,span].map(b=>pr(axis?V(v,b,0):V(b,v,0))),'#70aee82d')
  }
  ring(g,a=>[ctr[0]+k*Math.cos(a),ctr[1]+k*Math.sin(a)],'#7ebef78a');
  for(let j=0;j<3;j++){
   let f=a=>{let v=V(Math.cos(a),Math.sin(a),0).multiplyScalar(limit);if(j)v.applyAxisAngle(j===1?Y:V(1),Math.PI/2);return pr(v)};
   ring(g,f,'#8abee890',1,[5,5]);
   let end=pr([V(1),V(0,1),Z][j].clone().multiplyScalar(1.1*span));
   line(g,[ctr,end],'#badbff80',1);words(g,['進行','面外','径方向'][j],...end,'#b4c9e4',11,'center')
  }
  dot(g,ctr,blue,4.5);words(g,'目標',ctr[0]-8,ctr[1]-10,blue,12,'right')
 }
 const source=close?closeTrack:fullTrack,cache=new Map(),point=j=>{if(!cache.has(j))cache.set(j,pr(source[j]));return cache.get(j)};
 pathPart(g,i=>point(i)[0],i=>point(i)[1],index);
 markers(g,point,false,true);
 if(close){
  let v=span/3,xx=22,yy=H-(W<660?165:165);
  line(g,[[xx,yy-4],[xx,yy],[xx+radius/3,yy],[xx+radius/3,yy-4]],blue,1.6);
  words(g,fmt(v,v<10?2:1)+' mm',xx,yy-8,blue)
 }
}
function strip(){
 let [g,w,y]=ctxFor($('sfStrip'));let X=t=>6+(w-12)*((t-band[0])/(band[1]-band[0])),z=y*.5;
 line(g,[[6,z],[w-6,z]],'#354958',4);
 let start=band[0],inside=rows[firstRow].valid;
 for(let [t,b] of [...events.filter(e=>e[0]>band[0]&&e[0]<=band[1]),[band[1],0]]){
  if(t>start){line(g,[[X(start),z],[X(t),z]],inside?'#469c97':'#b56150',4);if(start<time)line(g,[[X(start),z],[X(Math.min(time,t)),z]],inside?mint:coral,4)}
  start=t;inside=b
 }
 if(c.duration>=band[0]&&c.duration<=band[1])line(g,[[X(c.duration),z-8],[X(c.duration),z+8]],blue,1.5);
 dot(g,[X(time),z],'white',6)
}

function inset(){
 let [g,w,y]=ctxFor($('miniOrbit'));if(!w||!y)return;
 let x=w*.313,z=y*.5,r=y*.376,d=r*env.planet.R/orbitExtent,lim=r*env.r/orbitExtent;
 let bg=g.createRadialGradient(x-d*.55,z-d*.73,0,x,z,d);
 bg.addColorStop(0,c.planet==='earth'?'#3b8eb8':'#9ba8b4');bg.addColorStop(.53,c.planet==='earth'?'#1d466c':'#374d61');bg.addColorStop(1,'#091426');
 dot(g,[x,z],bg,d);g.save();g.beginPath();g.arc(x,z,d,0,TAU);g.clip();
 for(let j of [-.76,-.4,0,.4,.76]){
  line(g,[[x-d,z+d*j],[x+d,z+d*j]],'#b7e2ec2d');
  ring(g,a=>[x+j*d*Math.cos(a),z+d*Math.sin(a)],'#cae9ff11')
 }
 g.restore();let project=j=>[x+r*rows[j].x[0]/orbitExtent,z-r*rows[j].x[2]/orbitExtent];
 ring(g,a=>[x+lim*Math.sin(a),z-lim*Math.cos(a)],blue,1.2,[2,3]);
 pathPart(g,j=>project(j)[0],j=>project(j)[1],index,'mini');markers(g,project,true);
 let bx=w*.61;words(g,'全体マップ',bx,z-14,'#e3f0fb',w<192?10:12,'left',600);
 line(g,[[bx,z+3],[bx+16,z+3]],mint,2);words(g,'軌跡',bx+22,z+7,mint,10);
 line(g,[[bx,z+19],[bx+16,z+19]],amber,2,[3,3]);words(g,'予測',bx+22,z+23,amber,10)
}

