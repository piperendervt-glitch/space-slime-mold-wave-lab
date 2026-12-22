function surface(canvas){
 const ratio=min(2,devicePixelRatio||1),w=canvas.clientWidth,h=canvas.clientHeight;
 if(canvas.width!==Math.round(w*ratio)||canvas.height!==Math.round(h*ratio)){
  canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
 }
 const c=canvas.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,w,h);return [c,w,h]
}
function line(c,a,b,col,width=1,dash=[]){
 c.beginPath();c.strokeStyle=col;c.lineWidth=width;c.setLineDash(dash);c.moveTo(a[0],a[1]);c.lineTo(b[0],b[1]);c.stroke();c.setLineDash([])
}
function dot(c,p,rad,color,fill=true,w=1){
 c.beginPath();c.arc(p[0],p[1],rad,0,2*PI);if(fill){c.fillStyle=color;c.fill()}else{c.strokeStyle=color;c.lineWidth=w;c.stroke()}
}
function text(c,s,p,col=dim,size=11,align='center'){
 c.font='600 '+size+'px "Segoe UI",sans-serif';c.fillStyle=col;c.textAlign=align;c.textBaseline='middle';c.fillText(s,p[0],p[1])
}
function arrow(c,a,b,col,width=1.6){
 line(c,a,b,col,width);
 const ang=Math.atan2(b[1]-a[1],b[0]-a[0]);
 for(const da of [-.55,.55])line(c,b,[b[0]-6*cos(ang+da),b[1]-6*sin(ang+da)],col,width)
}
const dot3=(a,b)=>a.reduce((sum,x,j)=>sum+x*b[j],0);
const unitAxes=[[1,0,0],[0,1,0],[0,0,1]],axisInk=['#ff9977','#6ce5c7','#7ec5ff'];
function slerp(a,b,u){
 a=norm(a);b=norm(b);let d=dot3(a,b);
 if(d<0){b=scale3(b,-1);d=-d}
 if(d>.9995)return norm(blend(a,b,u));
 const w=Math.acos(d);
 return scale3(add(scale3(a,sin((1-u)*w)),scale3(b,sin(u*w))),1/sin(w))
}
// Columns of the rotation from material coordinates to the recorded frame.
function basis(q){
 const [x,y,z,w]=norm(q);
 return [[1-2*(y*y+z*z),2*(x*y+z*w),2*(x*z-y*w)],
         [2*(x*y-z*w),1-2*(x*x+z*z),2*(y*z+x*w)],
         [2*(x*z+y*w),2*(y*z-x*w),1-2*(x*x+y*y)]]
}
function axisName(n){
 const j=n.findIndex(v=>abs(v)>.999999);
 return j<0?'斜め':(n[j]<0?'−':'+')+'XYZ'[j]
}
// Texture only, no synthetic optical or training data.
function panelTexture(j,positive){
 const el=document.createElement('canvas');el.width=el.height=384;
 const c=el.getContext('2d'),col=axisInk[j],base=['#6b412e','#12615f','#214e79'][j];
 const rim=c.createLinearGradient(16,0,330,384);
 [col,'#e8f5ff','#506675','#233346',col,'#deeff7'].forEach((v,i)=>rim.addColorStop(i/5,v));
 c.fillStyle=rim;c.fillRect(0,0,384,384);c.fillStyle='#132634';c.fillRect(6,6,372,372);
 const g=c.createLinearGradient(0,45,344,284);
 g.addColorStop(0,base);g.addColorStop(.45,col);g.addColorStop(.68,base);g.addColorStop(1,'#162c42');
 c.fillStyle=g;c.fillRect(10,10,364,364);
 for(let y=0;y<6;y++)for(let x=0;x<6;x++){
  const u=12+x*60,v=12+y*60;
  c.fillStyle='#061521bd';c.fillRect(u,v,60,60);
  c.fillStyle=col+'85';c.fillRect(u+1,v+1,58,58);
  c.fillStyle=(x+y)%2?'#0b22399e':'#0a192fa4';c.fillRect(u+2,v+2,56,56);
  c.strokeStyle=col+'60';c.lineWidth=1.5;
  for(let i=0;i<5;i++)line(c,[u+6,v+9+i*10],[u+54,v+9+i*10],col+'47',1.1);
  line(c,[u+29,v+3],[u+29,v+56],col+'6a',1.5)
 }
 c.fillStyle=rim;c.fillRect(191,7,3,370);c.fillRect(7,191,370,3);
 for(const x of [12,192,372])for(const y of [12,192,372]){
  dot(c,[x,y],6,'#0c2032');dot(c,[x,y],4,col);dot(c,[x,y],2,'#3a5265')
 }
 c.fillStyle='#091828';c.fillRect(19,19,48,36);
 text(c,(positive?'+':'−')+'XYZ'[j],[43,37],col,24);
 return el
}
const tiles=unitAxes.map((_,i)=>[panelTexture(i,false),panelTexture(i,true)]);
function plate(c,origin,U,V,j,sign,rect,light,small){
 const [x0,y0,x1,y1]=rect,[x,y]=origin;
 const point=(x,y)=>add(origin,add(scale3(U,x),scale3(V,y)));
 const poly=[point(x0,y0),point(x1,y0),point(x1,y1),point(x0,y1)];
 c.save();
 c.beginPath();for(const p of poly)c.lineTo(p[0],p[1]);c.closePath();
 if(!small&&flags.glass)c.globalAlpha=.46;
 const col=axisInk[j];
 if(small){
  c.fillStyle=['#74433a','#266863','#295981'][j];c.fill()
 }else if(abs(U[0]*V[1]-U[1]*V[0])>1.e-6){
  const n=384,w=x1-x0,h=y1-y0;
  c.save();c.transform(U[0],U[1],V[0],V[1],x,y);
  c.drawImage(tiles[j][+sign],n*(.5+x0),n*(.5+y0),n*w,n*h,x0,y0,w,h);
  c.restore();
  c.fillStyle='rgba(255,229,170,'+(.18*light)+')';c.fill()
 }
 c.strokeStyle=col;c.lineWidth=small?.8:1.2;c.stroke();
 if(!small){
  line(c,poly[0],poly[1],'#ecf8ffac',1.1);
  line(c,poly[1],poly[2],'#ecf8ff6c',1)
 }
 c.restore()
}
// A ray traverses the cross in increasing number of camera-facing half spaces.
// Splitting its three full panels into twelve quarters gives exact occlusion.
function drawBody(c,anchor,q,rotate,pixels,beam,small=false){
 const R=basis(q),B=R.map(a=>scale3(rotate(a),pixels));
 const cube=trial.shape==='cube',faces=[];
 for(let j=0;j<3;j++){
  const u=(j+1)%3,v=(j+2)%3,near=B[j][2]>=0,light=beam?dot3(R[j],beam):0;
  if(cube){
   for(const s of [-1,1]){
    const front=s*B[j][2]>=0;
    if(!front&&(!flags.glass||small))continue;
    faces.push({depth:s*B[j][2],draw:()=>plate(c,add(anchor,scale3(B[j],s*.5)),B[u],B[v],j,s>0,[-.5,-.5,.5,.5],max(0,-s*light),small)})
   }
  }else{
   for(const a of [-1,1])for(const b of [-1,1]){
    const x=(a-1)*.25,y=(b-1)*.25;
    faces.push({depth:+(a*B[u][2]>=0)+ +(b*B[v][2]>=0),draw:()=>plate(c,anchor,B[u],B[v],j,near,[x,y,x+.5,y+.5],abs(light),small)})
   }
  }
 }
 faces.sort((a,b)=>a.depth-b.depth).forEach(f=>f.draw())
}
// Sparse representative parallel rays. Stop each at its first actual panel,
// independently of whether the underlying optical port network is enabled.
function rays(c,project,rotate,beam,q,side,anchor){
 const R=q?basis(q):unitAxes;
 const dir=R.map(a=>dot3(beam,a)),cube=trial.shape==='cube';
 const u=norm(cross(abs(beam[1])<.9?[0,1,0]:[1,0,0],beam)),v=cross(beam,u);
 for(let i=-3;i<=3;i++)for(let j=-3;j<=3;j++){
  const o=add(scale3(u,(i+.19)*.185),scale3(v,(j-.17)*.185));
  const p=R.map(a=>dot3(o,a));let first=Infinity;
  for(let k=0;k<3;k++)if(abs(dir[k])>1.e-7){
   const t=((cube?-.5*Math.sign(dir[k]):0)-p[k])/dir[k];
   if(t<first&&p.every((x,m)=>m===k||abs(x+dir[m]*t)<=.5))first=t
  }
  if(!Number.isFinite(first))continue;
  const point=t=>project(add(anchor,scale3(add(o,scale3(beam,t)),side)));
  const a=point(-1.7),b=point(first);
  if(hypot(a[0]-b[0],a[1]-b[1])<1)continue;
  const g=c.createLinearGradient(...a.slice(0,2),...b.slice(0,2));
  g.addColorStop(0,'#ffc97100');g.addColorStop(.65,'#ffd18a79');g.addColorStop(1,'#fff6cfb8');
  line(c,a,b,g,1.05);
  const t=((fraction*16+(i*11+j*7+100)*.177)%1);
  line(c,blend(a,b,max(0,t-.085)),blend(a,b,t),'#ffdda288',1.7);
  dot(c,blend(a,b,t),1.3,'#fff0bd');
 }
}
function vector(c,xy,delta,pixels,caption,ink,w,h,width=2){
 const d=scale3(norm(delta),pixels),to=add(xy,d);
 if(hypot(d[0],d[1])<6){
  dot(c,xy,7,ink,false,1.5);
  if(d[2]>=0)dot(c,xy,2,ink);
  else{line(c,add(xy,[-4,-4]),add(xy,[4,4]),ink);line(c,add(xy,[-4,4]),add(xy,[4,-4]),ink)}
 }else{
  c.save();c.shadowColor='#02070c';c.shadowBlur=5;
  arrow(c,xy,to,'#01070c9c',width+2.5);arrow(c,xy,to,ink,width);c.restore()
 }
 const x=clamp(to[0]+(d[0]>0?20:-20),32,w-32),y=clamp(to[1]+(d[1]>0?10:-10),w<500?76:83,h-48);
 const pad=caption.length*6+5;
 c.fillStyle='#04111cd9';c.fillRect(x-pad,y-9,pad*2,18);text(c,caption,[x,y],ink,11)
}

// Orthographic projection leaves a sphere's radius invariant in all camera poses.
function hazard(c,project,scale,o){
 const [x,y]=project(o.p),a=o.r*scale;
 if(a<.15)return;
 const g=c.createRadialGradient(x-a*.42,y-a*.5,0,x,y,a);
 g.addColorStop(0,'#ffbc7a7e');g.addColorStop(.55,'#ff78483e');g.addColorStop(.9,'#d44f3c38');g.addColorStop(1,'#fb866f61');
 dot(c,[x,y],a,g);dot(c,[x,y],a,'#ff8d70e3',false,1.5);
 c.save();c.beginPath();c.ellipse(x,y,a,a*.31,0,0,2*PI);
 c.moveTo(x+a*.39,y);c.ellipse(x,y,a*.39,a,0,0,2*PI);
 c.strokeStyle='#ffac8686';c.setLineDash([3,3]);c.stroke();c.restore();
 if(a>=38)text(c,'進入禁止',[x,y],'#ffcab7',11)
}
// Keep a fixed, full-range XY overview even while following a member.
function overview(c,w,h){
 const side=min(w<540?104:158,w*.275,h*.33);
 if(side<56)return;
 const x=w-side-11,y=w<540?43:59;
 const s=(side-16)/max(.01,box.radius*2),a=x+side/2,b=y+side/2+5;
 const xy=([u,v])=>[a+s*(u-box.center[0]),b-s*(v-box.center[1])];
 c.save();c.beginPath();c.roundRect(x,y,side,side,9);c.fillStyle='#05121ee8';c.fill();
 c.strokeStyle='#385269';c.lineWidth=1;c.stroke();c.clip();
 text(c,'XY  全体図',[x+8,y+11],dim,10,'left');
 line(c,[x,b],[x+side,b],'#37566e94');line(c,[a,y+17],[a,y+side],'#37566e94');
 for(const o of now.obstacles){dot(c,xy(o.p),o.r*s,'#ff7e6d66');dot(c,xy(o.p),o.r*s,red,false)}
 function route(point,col){
  c.beginPath();
  for(const f of frames)c.lineTo(...xy(point(f)));
  c.strokeStyle=col+'9c';c.lineWidth=1;c.setLineDash([2,3]);c.stroke();
  c.beginPath();for(let i=0;i<=now.i;i++)c.lineTo(...xy(point(frames[i])));
  c.lineTo(...xy(point(now)));c.strokeStyle=col;c.setLineDash([]);c.lineWidth=1.45;c.stroke()
 }
 if(now.ref){route(f=>f.ref,gold);dot(c,xy(now.ref),3,gold,false)}
 route(f=>f.p[member],mint);
 const d=now.p.length>50?.8:1.85;
 now.p.forEach((p,j)=>dot(c,xy(p),d,now.alive[j]?(roleColor(now,j)||blue):red));
 dot(c,xy(now.p[member]),3.3,mint,false,1.5);c.restore()
}
