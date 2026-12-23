// Phase 107. Orthographic section in mm. In this view local (x,y,z) = body (+Y,+Z,-X).
// Geometry outside the slit and the active port is illustrative. Layer spacing, leaders,
// thermal tint, the shape of the linkage and wire diameters are illustration aids.
const Micro107=(()=>{
 'use strict';
 const {min,max,round,hypot,abs,PI,cos,sin,tan}=Math;
 const mix=(x,y,t)=>x+(y-x)*t,clip=(v,a,b)=>max(a,min(b,v));
 const blend=(a,b,t)=>a.map((x,i)=>mix(x,b[i],t));
 const css=(arr,k=1)=>'rgba('+arr.map(v=>round(clip(v,0,255))).join(',')+','+k+')';
 const alloy=['#18334b','#7ba5ba','#e2f6ff','#698594','#91bcd1','#305368','#7297a7','#c3e1ed','#2b4759'];
 const trim=['#0f2438','#345770','#6494a9','#203a53','#2e556c','#123148'];
 const gold=['#78572d','#f5c16f','#ffefc1','#d6974e','#79502c','#ffdf93','#c69047'];
 const fibre=['#276174','#a0deea','#f8ffff','#5dabbc','#185272'];
 function create(canvas,redraw=()=>{}){
  const c=canvas.getContext('2d'),touches=new Map();
  let yaw,elev,zoom;
  function reset(){yaw=.53;elev=.65;zoom=1}
  function magnify(k){zoom=clip(zoom*k,.55,4.2);redraw()}
  reset();
  canvas.style.touchAction='none';canvas.style.cursor='grab';
  if(canvas.tabIndex<0)canvas.tabIndex=0;
  function span(){const [p,q]=touches.values();return hypot(p[0]-q[0],p[1]-q[1])}
  canvas.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;
   canvas.setPointerCapture(e.pointerId);touches.set(e.pointerId,[e.clientX,e.clientY]);
   canvas.style.cursor='grabbing';
  });
  canvas.addEventListener('pointermove',e=>{
   if(!touches.has(e.pointerId))return;
   const d=touches.size===2?span():0,[x,y]=touches.get(e.pointerId);
   touches.set(e.pointerId,[e.clientX,e.clientY]);
   if(d>0){magnify(span()/d);return}
   yaw+=(e.clientX-x)*.009;elev+=(e.clientY-y)*.009;redraw();
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,e=>{
   touches.delete(e.pointerId);if(!touches.size)canvas.style.cursor='grab';
  });
  canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0012))},{passive:false});
  canvas.addEventListener('keydown',e=>{
   const actions={ArrowLeft:()=>yaw-=.12,ArrowRight:()=>yaw+=.12,ArrowUp:()=>elev+=.12,
    ArrowDown:()=>elev-=.12,Home:reset,'+':()=>magnify(1.12),'-':()=>magnify(1/1.12)};
   if(!Object.hasOwn(actions,e.key))return;
   e.preventDefault();actions[e.key]();if(e.key!=='+'&&e.key!=='-')redraw();
  });
  function draw(state={}){
   const W=canvas.clientWidth,H=canvas.clientHeight;
   if(W<10||H<10)return;
   const k=clip(window.devicePixelRatio||1,1.5,2.5),pw=round(W*k),ph=round(H*k);
   if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph}
   c.setTransform(pw/W,0,0,ph/H,0,0);c.clearRect(0,0,W,H);
   c.lineJoin='round';c.lineCap='round';
   const num=(v,d)=>Number.isFinite(v)?v:d;
   const angle=num(state.angle,0),h=max(.05,num(state.h,1.25)),w=max(.02,num(state.w,.30)),L=max(.02,num(state.length,.30));
   const d=clip(num(state.travel,0),-.16,.16),lit=state.lit!==false,ray=lit&&state.rays!==false,labels=state.labels!==false;
   const E=state.explode?1:0,up=.31*E,mask=h+.62*E,slip=h*tan(clip(angle,-85,85)*PI/180);
   const width=.30,depth=max(.24,.5*L+.082),mx=width+.109,my=depth+.070;
   const gate=1.35+width-.29+.35*E,zBlade=.068+.29*E;
   const tP=num(state.tP,250),tM=num(state.tM,250);
   const a=cos(yaw),b=sin(yaw),p=sin(elev),q=cos(elev);
   const raw=(x,y,z)=>[a*x-b*y,-p*(b*x+a*y)-q*z,-q*(b*x+a*y)+p*z];
   const extent=[];
   for(const u of [-1,1])for(const v of [-1,1]){
    for(const z of [-.12,mask])extent.push(raw(u*mx,v*my,z));
    for(const z of [-.085,zBlade+.04])extent.push(raw(gate+u*.34,v*.607,z));
   }
   for(const u of [-1,1])extent.push(raw(u*w/2,0,mask+.235));
   const low=i=>min(...extent.map(t=>t[i])),high=i=>max(...extent.map(t=>t[i]));
   const pad=labels?min(.32*W,194):.11*W,top=min(91,.23*H);
   const s=zoom*min((W-pad)/max(1.25,high(0)-low(0)),(H-top)/max(1.28,high(1)-low(1)));
   const X=(W-s*(high(0)+low(0)))/2,Y=(H-s*(high(1)+low(1)))/2;
   const P=(x,y,z)=>{const pt=raw(x,y,z);return [X+s*pt[0],Y+s*pt[1],pt[2]]};
   const unit=clip(s/234,.63,2.30);
   function path(pts,closed=false){
    c.beginPath();c.moveTo(pts[0][0],pts[0][1]);
    for(let i=1;i<pts.length;i++)c.lineTo(pts[i][0],pts[i][1]);
    if(closed)c.closePath();
   }
   function stroke(pts,col,line=1){
    path(pts);c.lineWidth=line;c.strokeStyle=col;c.stroke();
   }
   const segment=(i,j,col,line=1)=>stroke([i,j],col,line);
   function face(pts,col,line='',wt=1){
    path(pts,true);c.fillStyle=col;c.fill();
    if(line){c.strokeStyle=line;c.lineWidth=wt;c.stroke()}
   }
   function disc(pt,r,col){
    c.beginPath();c.arc(pt[0],pt[1],r,0,2*PI);c.fillStyle=col;c.fill();
   }
   function halo(pt,r,col,alpha=1){
    const g=c.createRadialGradient(...pt.slice(0,2),0,...pt.slice(0,2),r);
    g.addColorStop(0,css(col,alpha));g.addColorStop(.50,css(col,.31*alpha));g.addColorStop(1,css(col,0));
    disc(pt,r,g);
   }
   function grad(i,j,palette){
    const g=c.createLinearGradient(i[0],i[1],j[0],j[1]);
    palette.forEach((v,n)=>g.addColorStop(n/(palette.length-1),v));return g;
   }
   function chrome(i,j,w,colors=alloy){
    const dx=j[0]-i[0],dy=j[1]-i[1],f=.5*w/(hypot(dx,dy)||1);
    segment(i,j,'#020b15d0',w+1.45*unit);
    segment(i,j,grad([i[0]-f*dy,i[1]+f*dx],[i[0]+f*dy,i[1]-f*dx],colors),w);
   }
   function washer(pt,r,col=alloy){
    disc(pt,r+unit,'#051a28');disc(pt,r,grad([pt[0]-r,pt[1]-r],[pt[0]+r,pt[1]+r],col));
    disc(pt,r*.5,'#152732');disc([pt[0]+.06*r,pt[1]+.10*r],r*.25,'#abc8d5');
   }
   const quad=(x1,y1,x2,y2,z)=>[P(x1,y1,z),P(x2,y1,z),P(x2,y2,z),P(x1,y2,z)];
   function beveled(x,y,rx,ry,z,crop){
    const k=min(crop,rx*.62,ry*.62);
    return [[-rx+k,-ry],[rx-k,-ry],[rx,-ry+k],[rx,ry-k],[rx-k,ry],[-rx+k,ry],[-rx,ry-k],[-rx,-ry+k]].map(([i,j])=>P(x+i,y+j,z));
   }
   function sides(top,bottom,inward=false){
    for(let i=0;i<top.length;i++){
     const j=(i+1)%top.length,A=top[i],B=top[j],C=bottom[j],D=bottom[i];
     const cross=(B[0]-A[0])*(D[1]-A[1])-(B[1]-A[1])*(D[0]-A[0]);
     if((inward?cross:-cross)>0)continue;
     face([A,B,C,D],grad(A,C,i%2?trim:['#132538','#2e5770','#708b9e','#253f57']),'#081624',.65*unit);
     segment(A,B,'#aacdda',.72*unit);
    }
   }
   function block(x,y,rx,ry,z0,z1,palette=trim,crop=.03){
    const top=beveled(x,y,rx,ry,z1,crop),bottom=beveled(x,y,rx,ry,z0,crop);
    sides(top,bottom);
    const near=p>=0?top:bottom;
    face(near,grad(near[0],near[4],palette),'#92c7db',.9*unit);
   }
   function rim(x,y,rx,ry,hx,hy,z0,z1,col=alloy){
    const OUT=z=>beveled(x,y,rx,ry,z,.047);
    const inn=z=>quad(x-hx,y-hy,x+hx,y+hy,z);
    sides(OUT(z1),OUT(z0));sides(inn(z1),inn(z0),true);
    const near=p>=0?z1:z0;
    const a=OUT(near),b=inn(near);
    path(a,true);
    c.moveTo(b[0][0],b[0][1]);for(let i=1;i<b.length;i++)c.lineTo(b[i][0],b[i][1]);c.closePath();
    c.fillStyle=grad(a[7],a[3],col);c.fill('evenodd');
    c.lineWidth=unit;c.strokeStyle='#acd7e7';c.stroke();
    stroke([...b,b[0]],'#ffe29c',unit*1.7);
   }
   // A pair of optically isolated receiving pixels. The clipped rectangle is the
   // geometrical footprint before diffraction, scattered light and thermal leakage.
   const pixelHue=sign=>{
    const delta=Math.tanh((tP-tM)*sign*.6);
    return blend([148,195,210],delta<0?[75,187,255]:[255,134,55],abs(delta));
   };
   function detector(){
    block(0,0,mx,my,-.12,-.047,alloy,.065);
    block(0,0,mx-.016,my-.016,-.048,-.039,trim,.060);
    if(E){
     c.setLineDash([3*unit,5*unit]);
     for(const i of [-1,1])for(const j of [-1,1])
      segment(P(i*width,j*depth,-.04),P(i*width,j*depth,up),'#8aaab28c',unit);
     c.setLineDash([]);
    }
    for(const sign of [-1,1]){
     const hcol=pixelHue(sign);
     const x=sign*width/2;
     block(x,0,width/2-.003,depth,up-.034,up,
       [css(hcol.map(a=>a*.54)),css(hcol.map(a=>a*.25)),css(hcol.map(a=>a*.50)),css(hcol.map(a=>a*.22))],.019);
     const pad=beveled(x,0,width/2-.018,depth-.019,up,.014);
     face(pad,'#071a29c1',css(hcol),1.08*unit);
     for(let j=0;j<=12;j++){
      const y=depth*1.6*(j/12-.5);
      segment(P(x-width*.40,y,up),P(x+width*.40,y,up),css(hcol,.42),max(.53,.68*unit));
     }
     if(lit){
      const lo=max(x-width/2,slip-w/2),hi=min(x+width/2,slip+w/2);
      if(hi>lo){
       const box=quad(lo,-L/2,hi,L/2,up);
       face(box,grad(box[0],box[2],[css(hcol,.81),css(hcol,.47),css(hcol,.85)]),css(hcol,.96),unit);
       halo(P((lo+hi)*.5,0,up),s*(.06+hi-lo),hcol,.36);
      }
     }
     for(const j of [-1,1])washer(P(x,j*(depth-.025),up),s*.012,gold);
    }
    segment(P(0,-depth,up),P(0,depth,up),'#03121d',max(1.7,unit*2.2));
    segment(P(0,-depth,up),P(0,depth,up),'#f2ffffa4',unit*.71);
    // Schematic heat paths to the respective halves, routed clear of the aperture.
    for(const sign of [-1,1]){
     const route=[P(sign*width/2,sign*(depth-.025),up),P(sign*width/2,sign*(depth+.012),up),
      P(width+.027,sign*(depth+.012),up),P(mx-.047,sign*.13,up-.012)];
     stroke(route,'#061723',3.4*unit);stroke(route,css(pixelHue(sign)),1.55*unit);
    }
   }
   function guides(front){
    for(const i of [-1,1])for(const j of [-1,1]){
     const x=(mx-.052)*i,y=(my-.052)*j;
     const o=P(x,y,-.033),m=P(x,y,mask-.043);
     if((o[2]>P(0,0,-.033)[2])!==front)continue;
     chrome(o,m,max(2.2*unit,.016*s),fibre);
     segment(o,m,'#aef5fcaf',unit*.78);
     washer(o,.021*s);
    }
   }
   function slit(){
    rim(0,0,mx,my,w/2,L/2,mask-.046,mask,trim);
    const z=p>=0?mask:mask-.046;
    const contour=beveled(0,0,mx-.013,my-.013,z,.04);
    stroke([...contour,contour[0]],'#c5e7fa',1.11*unit);
    const line=quad(-w/2-.019,-L/2-.019,w/2+.019,L/2+.019,z);
    stroke([...line,line[0]],'#a88247',unit);
    for(let j=0;j<4;j++)chrome(line[j],line[(j+1)%4],2.15*unit,gold);
    for(const i of [-1,1])for(const j of [-1,1]){
     washer(P(i*(mx-.052),j*(my-.052),z),.022*s);
    }
    for(let j=-4;j<=4;j++){
     for(const i of [-1,1]){
      const y=j*my*.15;
      segment(P(i*(mx-.09),y,z),P(i*(mx-.047+(j===0?.016:0)),y,z),'#8fb8c493',unit*.8);
     }
    }
   }
   function rays(){
    if(!ray)return;
    function beam(t,x,y){return P(x+t*slip,y,mask-(mask-up)*t)}
    const ring=t=>[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]].map(([x,y])=>beam(t,x*w,y*L));
    const f=ring(0),g=ring(1);
    for(let i=0;i<4;i++){
     const j=(i+1)%4;
     face([f[i],f[j],g[j],g[i]],grad(f[i],g[i],['#ffe49918','#ffbd5018','#ffd97406','#f9de9517']));
    }
    for(const v of [-.46,0,.46])for(const j of [-.43,0,.43]){
     const x=v*w,y=j*L,k=beam(-.26/h,x,y),a=beam(0,x,y),b=beam(1,x,y);
     segment(k,a,grad(k,a,['#ffe58800','#ffce68d6']),unit*1.2);
     segment(a,b,grad(a,b,['#fff7c0d0','#ffc76085','#f7cc7682','#fff1abdf']),unit*(j===0&&v===0?1.6:.82));
     if(j===0&&v===0){
      const dx=b[0]-a[0],dy=b[1]-a[1],U=blend(a,b,.52),V=blend(a,b,.46);
      const n=hypot(dx,dy);
      if(n>40)face([U,[V[0]-4*unit*dy/n,V[1]+4*unit*dx/n],[V[0]+4*unit*dy/n,V[1]-4*unit*dx/n]],'#ffdb86');
     }
    }
    halo(P(0,0,mask),.22*s,[255,177,63],.21);
   }
   // Two laminated strips and their equalizer. Curvature illustrates the linkage;
   // only the final blade position is the travel used by the dynamics.
   function flex(sign){
    const color=pixelHue(sign);
    const axis=[];
    for(let i=0;i<=32;i++){
     const u=i/32;
     axis.push(P(mix(mx-.047,gate-.185+d*.28,u),
      sign*(.13+.15*sin(u*PI))+.16*d*sin(u*PI),
      mix(up-.012,zBlade-.005,u)+(.055+.8*d*sign)*sin(u*PI)));
    }
    stroke(axis,'#020913',s*.056);
    stroke(axis,grad(axis[0],axis[32],alloy),s*.047);
    stroke(axis,grad(axis[0],axis[32],[css(color),css(color,.6),'#ffdf8c',css(color)]),s*.027);
    stroke(axis,'#fff8ee91',.94*unit);
    washer(axis[0],.025*s,gold);washer(axis.at(-1),.025*s,gold);
    return axis;
   }
   function port(){
    rim(gate,0,.296,.601,.16,.50,-.065,.022,trim);
    const z=p>0?.023:-.066;
    for(const sign of [-1,1]){
     chrome(P(gate+sign*.205,-.536,z),P(gate+sign*.205,.536,z),s*.028);
     for(const v of [-1,1]){
      washer(P(gate+sign*.243,v*.543,z),.023*s);
     }
    }
    for(let j=-6;j<=6;j++){
     segment(P(gate+j*.025,-.55,z),P(gate+j*.025,-.55+.017+(j%3===0?.018:0),z),'#b5dcdf',.9*unit);
    }
   }
   function blade(){
    const edge=gate+d;
    if(E){
     c.setLineDash([4*unit,5*unit]);
     for(const j of [-1,1])for(const x of [gate-.16,edge])segment(P(x,j*.5,.025),P(x,j*.5,zBlade),'#8bdde093',unit);
     c.setLineDash([]);
    }
    if(d>-.16){
     const v=quad(gate-.16,-.5,edge,.5,zBlade);
     face(v,grad(v[0],v[2],['#030910','#112338','#060d19','#253141','#030914']),'#86c8dc',.85*unit);
     for(let i=0;i<36;i++){
      const y=i/36-.5;
      segment(P(gate-.16,y,zBlade),P(edge,y,zBlade),'#6a879849',.60*unit);
     }
    }
    for(const j of [-1,1]){
     chrome(P(gate-.21,j*.486,zBlade),P(edge,j*.486,zBlade),s*.013,gold);
     washer(P(edge,j*.486,zBlade),s*.018);
    }
    chrome(P(edge,-.506,zBlade),P(edge,.506,zBlade),s*.017,gold);
    segment(P(edge,-.505,zBlade),P(edge,.505,zBlade),'#fff0bc',unit*.9);
   }
   guides(false);
   if(p>=0){detector();port();flex(1);flex(-1);blade();rays();guides(true);slit()}
   else{slit();rays();guides(true);blade();flex(1);flex(-1);port();detector()}
   if(!lit){c.fillStyle='#05112972';c.fillRect(0,0,W,H)}
   if(labels&&zoom<1.6){
    const sign=a>=0?1:-1,margin=clip(W*.038,11,27);
    const font=clip(round(W*.021),11,14);
    c.font='600 '+font+'px "Segoe UI","Yu Gothic UI",Meiryo,sans-serif';c.textBaseline='middle';
    function label(pt,side,ty,text,col){
     if(pt[0]<0||pt[0]>W||pt[1]<0||pt[1]>H)return;
     const tx=side<0?margin:W-margin,sy=clip(ty,38,H-40),x=tx-side*(c.measureText(text).width+6);
     const guide=[[x,sy],[x-side*min(18,W*.035),sy],pt];
     stroke(guide,'#061120d9',2.6);stroke(guide,col,.89);
     disc(pt,3.1,'#081421');disc(pt,2,col);
     c.textAlign=side<0?'left':'right';
     c.lineWidth=3;c.strokeStyle='#020c1ae0';c.strokeText(text,tx,sy);c.fillStyle=col;c.fillText(text,tx,sy);
    }
    label(P(-.5*w,-.5*L,mask),-sign,H*.22,'スリット','#ffda8b');
    const textHue=i=>css(blend(pixelHue(i),[255,255,255],.40));
    label(P(-.6*width,-.25*depth,up),-sign,H*.66,'受光部 −Y',textHue(-1));
    label(P(.55*width,-.53*depth,up),-sign,H*.86,'受光部 +Y',textHue(1));
    label(P(gate+d,.30,zBlade),sign,H*.27,'吸収板','#ffdd8c');
    label(P(mix(mx-.047,gate-.185+d*.28,.5),-.28+.16*d,mix(up-.012,zBlade-.005,.5)+.055-.8*d),
           sign,H*.86,'熱膨張片','#a1eedf');
   }
  }
  return {draw,magnify,reset};
 }
 return {create};
})();
