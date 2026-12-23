// Phase 107. Rear mesh alone in the body frame. mm, X along nominal incident
// photons. The strand density, thickness and sensor icons are illustrative.
// The simulated modules are points at R=24.8 mm. Only the displacement of
// the absorption centroid is magnified (30:1), never its numerical readout.
const Web107=(()=>{
 'use strict';
 const {PI,cos,sin,tan,hypot,round,min,max,abs}=Math;
 const clip=(v,l,h)=>max(l,min(h,v));
 const mix=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
 const css=(a,k=1)=>'rgba('+a.map(Math.round).join(',')+','+k+')';
 const R=25.6,r=24.8,mag=30;
 const edges=[[-1,-1],[1,-1],[1,1],[-1,1]],nodes=[[1,0],[-1,0],[0,1],[0,-1]];
 const silver=['#1d3b50','#cae5e9','#9acee2','#51879b','#224657'];
 const copper=['#724128','#f5b561','#fff7d9','#bc8348','#653d2d'];
 function create(canvas,redraw=()=>{}){
  const c=canvas.getContext('2d'),fingers=new Map();
  let az,el,zoom;
  function reset(){az=.36;el=-.96;zoom=1}
  function magnify(k){zoom=clip(zoom*k,.52,4.2);redraw()}
  reset();
  canvas.style.touchAction='none';canvas.style.cursor='grab';
  if(canvas.tabIndex<0)canvas.tabIndex=0;
  function span(){const [p,q]=fingers.values();return hypot(p[0]-q[0],p[1]-q[1])}
  canvas.addEventListener('pointerdown',e=>{
   if(e.button!==0)return;
   canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,[e.clientX,e.clientY]);
   canvas.style.cursor='grabbing';
  });
  canvas.addEventListener('pointermove',e=>{
   const prev=fingers.get(e.pointerId);if(!prev)return;
   const d=fingers.size===2?span():0;
   fingers.set(e.pointerId,[e.clientX,e.clientY]);
   if(d>1){magnify(span()/d);return}
   az+=(e.clientX-prev[0])*.009;el+=(e.clientY-prev[1])*.009;redraw();
  });
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,e=>{
   fingers.delete(e.pointerId);if(!fingers.size)canvas.style.cursor='grab';
  });
  canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0012))},{passive:false});
  canvas.addEventListener('keydown',e=>{
   const actions={ArrowLeft:()=>az-=.12,ArrowRight:()=>az+=.12,ArrowUp:()=>el+=.12,
    ArrowDown:()=>el-=.12,Home:reset,'+':()=>magnify(1.12),'-':()=>magnify(1/1.12)};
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
   const lit=state.lit!==false,rays=lit&&state.rays!==false,labels=state.labels!==false;
   const center=lit&&Number.isFinite(state.center)?state.center:null;
   const angle=clip(+state.angle||0,-85,85),travel=clip(+state.travel||0,-.16,.16);
   const dt=(state.tP||0)-(state.tM||0),phi=tan(angle*PI/180);
   const off=state.explode?-9:-.25;
   const u=sin(az),v=cos(az),p=sin(el),q=cos(el);
   const rot=(x,y,z)=>[u*x+v*y,(-v*x+u*y)*p-q*z,(-v*x+u*y)*q+p*z];
   const bounds=edges.map(([y,z])=>rot(0,R*y,R*z));
   for(const [y,z] of nodes)bounds.push(rot(off,y*r,z*r));
   const lx=max(...bounds.map(a=>abs(a[0]))),ly=max(...bounds.map(a=>abs(a[1])));
   const compact=W<470,margin=min(W*.255,134);
   const S=zoom*min((W-margin)/max(41,lx*2+3.2),(H-min(85,H*.25))/max(30,ly*2+3.2));
   const O=[.5*W,.50*H];
   function P(x,y,z){const a=rot(x,y,z);return [O[0]+S*a[0],O[1]+S*a[1],a[2]]}
   const unit=clip(S/7,.65,2.4),font=clip(round(W*.022),11,14);
   function path(pts,closed=false){
    c.beginPath();c.moveTo(pts[0][0],pts[0][1]);
    for(let j=1;j<pts.length;j++)c.lineTo(pts[j][0],pts[j][1]);
    if(closed)c.closePath();
   }
   function line(a,b,color,w=1){path([a,b]);c.lineWidth=w;c.strokeStyle=color;c.stroke()}
   function fill(pts,color,edge,w=1){
    path(pts,true);c.fillStyle=color;c.fill();
    if(edge){c.lineWidth=w;c.strokeStyle=edge;c.stroke()}
   }
   function dot(a,r,color){
    c.beginPath();c.arc(a[0],a[1],r,0,2*PI);c.fillStyle=color;c.fill();
   }
   function ring(a,r,color,width){
    c.beginPath();c.arc(a[0],a[1],r,0,2*PI);c.lineWidth=width;c.strokeStyle=color;c.stroke();
   }
   function glow(a,r,hue,power){
    const g=c.createRadialGradient(a[0],a[1],0,a[0],a[1],r);
    g.addColorStop(0,css(hue,power));g.addColorStop(.44,css(hue,.36*power));g.addColorStop(1,css(hue,0));
    dot(a,r,g);
   }
   function grad(a,b,cols){
    const g=c.createLinearGradient(a[0],a[1],b[0],b[1]);
    cols.forEach((col,j)=>g.addColorStop(j/(cols.length-1),col));return g;
   }
   function wire(a,b,w,palette=silver){
    const dx=b[0]-a[0],dy=b[1]-a[1],f=.5*w/(hypot(dx,dy)||1);
    line(a,b,'#04141e',w+1.3*unit);
    line(a,b,grad([a[0]-f*dy,a[1]+f*dx],[a[0]+f*dy,a[1]-f*dx],palette),w);
   }
   function text(a,s,col,align='center',size=font){
    c.textAlign=align;c.textBaseline='middle';
    c.font='600 '+size+'px "Segoe UI","Yu Gothic UI",Meiryo,sans-serif';
    c.lineWidth=3.3;c.strokeStyle='#061320ed';c.strokeText(s,a[0],a[1]);c.fillStyle=col;c.fillText(s,a[0],a[1]);
   }
   function arrow(a,b,w,col){
    const x=b[0]-a[0],y=b[1]-a[1],L=hypot(x,y);
    if(L<2*w)return;
    const dx=w*x/L,dy=w*y/L;
    fill([b,[b[0]-2.8*dx-dy,b[1]-2.8*dy+dx],[b[0]-2.8*dx+dy,b[1]-2.8*dy-dx]],col);
   }
   // The port's coverage controls the absorption tint. In this Y-only
   // experiment the opposite edge has the reversed travel, and Z remains neutral.
   function hue(i){
    const t=lit?Math.tanh(i*travel*24):0;
    return mix([98,207,207],t>0?[255,147,53]:[67,161,248],abs(t));
   }
   function net(){
    const rim=edges.map(([a,b])=>P(0,R*a,R*b));
    const neg=hue(-1),pos=hue(1);
    const wash=grad(P(0,-R,0),P(0,R,0),[css(neg,.15),css(neg,.05),'#63c3d509',css(pos,.05),css(pos,.15)]);
    fill(rim,wash);
    for(const i of [-1,1]){
     const edge=P(0,i*r,0);
     glow(edge,12*S,hue(i),lit?.38:.08);
    }
    // Fine fibres in two directions. Reduce the number of lines when the
    // projection is nearly edge-on, to prevent the mesh turning into a wall.
    const pitch=2.56*S*abs(q*v);
    const step=pitch<1?4:pitch<2?2:1;
    for(let n=-10+step;n<10;n+=step){
     const j=n/10*R,a=P(0,-R,j),b=P(0,R,j),d=P(0,j,-R),e=P(0,j,R);
     const cross=grad(a,b,[css(neg,.87),'#8cc9da70','#c2f7fbb8','#8cc9da70',css(pos,.87)]);
     const down=grad(d,e,[css(hue(j/R),.84),'#9ccfe681','#d8f6f8aa','#87c4d262',css(hue(j/R),.8)]);
     const w=(n%5===0?1.05:.74)*unit;
     line(a,b,cross,w);line(d,e,down,w);
     if(pitch>3)for(let l=-9;l<10;l++){
      if(l%5!==0&&n%5!==0)continue;
      dot(P(0,l/10*R,j),.85*unit,'#b1e5eaab');
     }
    }
    for(let i=0;i<4;i++){
     const a=rim[i],b=rim[(i+1)%4];
     wire(a,b,2.9*unit);line(a,b,'#e3ffff93',.72*unit);
     for(const t of [.09,.24,.38,.62,.76,.91]){
      wire(mix(a,b,t-.007),mix(a,b,t+.007),3.9*unit);
     }
    }
    for(const a of rim){
     dot(a,4.4*unit,'#132a36');ring(a,3.5*unit,'#9abfce',1.25*unit);
     dot(a,1.8*unit,'#c3f5f9');
    }
   }
   function chip(i,j){
    const shade=hue(i),z=off,anchor=P(0,i*r,j*r);
    // The module glyph is enlarged on all four edges for legibility.
    const F=(m,n,h=0)=>P(z+h,i*(r+m)-j*n,j*(r+m)+i*n);
    const rect=(a,b,A,B,h=0)=>[F(a,b,h),F(A,b,h),F(A,B,h),F(a,B,h)];
    const whole=h=>[[-1.55,-3.7],[1.55,-3.7],[2,-3.24],[2,3.24],[1.55,3.7],[-1.55,3.7],[-2,3.24],[-2,-3.24]].map(([m,n])=>F(m,n,h));
    const f=q*v>=0?-1:1;
    const far=whole(-.58*f),near=whole(.58*f);
    if(state.explode){
     c.setLineDash([3*unit,4*unit]);line(anchor,F(0,0),'#afefefad',unit);c.setLineDash([]);
     ring(anchor,2.5*unit,'#bbf9f9',unit);
    }
    fill(far,'#112537');
    for(let h=0;h<8;h++){
     const k=(h+1)%8;
     fill([far[h],far[k],near[k],near[h]],grad(far[h],near[k],['#172e48','#799eb1','#203b54']),'#112435',.64*unit);
    }
    fill(near,grad(near[0],near[4],['#1c3c51','#85adc2','#2a4d68','#15354d']),css(shade),unit*1.1);
    const face=(m,n)=>F(m,n,.60*f);
    fill(rect(-1.65,-2.9,1.64,2.9,.60*f),'#031420','#a7d5dfb5',.82*unit);
    // Two local thermal pads and one black blade. This icon shows relative
    // exposure and is not used in the force or thermal solver.
    const t=Math.tanh(dt*i*.18);
    for(const sgn of [-1,1]){
     const col=mix([120,190,205],t*sgn>0?[255,158,52]:[64,156,249],abs(t));
     fill(rect(-1.36,sgn*.10,-.36,sgn*2.56,.62*f),css(col,.83),css(col),.8*unit);
    }
    const reach=-.05+1.42*(.5+i*travel/.32);
    fill(rect(-.05,-2.58,1.37,2.58,.62*f),'#326274');
    fill(rect(-.05,-2.58,reach,2.58,.62*f),'#07121c');
    wire(face(reach,-2.57),face(reach,2.57),1.9*unit,copper);
    for(const sign of [-1,1]){
     const aa=face(-1.30,3.28*sign),bb=face(1.30,3.28*sign);
     line(aa,bb,css(shade),1.5*unit);dot(aa,1.36*unit,'#d5eae9');
    }
    if(lit)glow(face(-.91,0),2.75*S,shade,.27);
   }
   function beam(){
    if(!rays)return;
    for(const y of [-15.36,-5.12,10.24]){
     const z=10.24;
     const run=min(21,18/max(.1,abs(phi)));
     const from=P(-run,y-run*phi,z),to=P(0,y,z);
     const g=grad(from,to,['#ffd87600','#ffda76cc','#fff1bb','#ffbe4b93']);
     line(from,to,grad(from,to,['#fbc34c00','#ffda771a','#ffb74609']),6*unit);
     line(from,to,g,unit*1.55);
     arrow(from,mix(from,to,.67),3.8*unit,'#ffe59f');
     glow(to,1.95*S,[255,188,84],.45);dot(to,1.7*unit,'#fff1b5');
    }
   }
   if(q*v<0)beam();
   net();
   const series=nodes.slice().sort(([i,j],[a,b])=>P(off,i*r,j*r)[2]-P(off,a*r,b*r)[2]);
   for(const [i,j] of series)chip(i,j);
   if(q*v>=0)beam();
   if(!lit){c.fillStyle='#03122563';c.fillRect(0,0,W,H)}
   function origin(){
    const size=clip(S/7,.70,1.5);
    const a=P(0,0,0),b=P(0,(center||0)*mag,0);
    if(center!==null){
     line(a,b,'#050e1a',4.95*size);line(a,b,'#fef6c8',2.1*size);
    }
    dot(a,6*size,'#041727');ring(a,5*size,'#b0dbdf',1.45*size);
    for(let i=0;i<2;i++)line([a[0]-8*i*size,a[1]-8*(1-i)*size],[a[0]+8*i*size,a[1]+8*(1-i)*size],'#dbf7fd',1.25*size);
    if(center!==null){
     glow(b,20*size,[255,198,62],.75);dot(b,7*size,'#372410');
     ring(b,6.2*size,'#fff7c4',1.45*size);dot(b,4.6*size,'#ffcd56');
    }
   }
   origin();
   const edge=clip(.038*W,12,24),ft=font-1;
   if(labels&&zoom<1.6){
    const used=[];
    for(const [i,j] of nodes){
     const a=P(off,i*r,j*r),x=a[0]-O[0],y=a[1]-O[1],n=hypot(x,y)||1;
     const dx=x/n,dy=y/n;
     const dist=font*(compact?2.5:3);
     const b=[clip(a[0]+dist*dx,edge+10,W-edge-10),clip(a[1]+dist*dy,25,H-43)];
     for(const last of used)if(abs(last[0]-b[0])<32&&abs(last[1]-b[1])<21)b[1]+=21;
     if(hypot(a[0]-b[0],a[1]-b[1])<dist*.69)continue;
     used.push(b);
     const col=css(mix(hue(i),[255,255,255],.42));
     const id=(i+j>0?'+':'−')+(i?'Y':'Z');
     if(a[0]>0&&a[0]<W&&a[1]>0&&a[1]<H){
      line(mix(a,b,.32),mix(a,b,.71),col,1.1);
      text(b,id,col,'center',font+1);
     }
    }
    const origin=[edge+(compact?16:29),H-(compact?32:44)],size=compact?18:31;
    const axisText=[];
    if(zoom<1.12){
    for(const [n,vec,color] of [['X',[1,0,0],'#ffd584'],['Y',[0,1,0],'#79edcd'],['Z',[0,0,1],'#a1ccff']]){
     const [x,y]=rot(...vec),a=[origin[0]+x*size,origin[1]+y*size];
     line(origin,a,color,1.4);arrow(origin,a,2.3,color);
     const r=hypot(x,y)||1;
     const pos=[a[0]+8*x/r,a[1]+8*y/r];
     if(axisText.some(b=>hypot(pos[0]-b[0],pos[1]-b[1])<ft))pos[0]+=ft;
     axisText.push(pos);text(pos,n,color,'center',ft);
    }
    dot(origin,1.9,'#d7e8f6');
    }
    if(rays)text([edge,edge+5],'入射光  '+(angle>0?'+':'')+angle.toFixed(2)+'°','#ffe3a2','left');
    else if(!lit)text([edge,edge+5],'日陰','#9bb7cf','left');
    text([W-edge,edge+5],'51.2 mm 角','#b7d6e5','right',ft);
    if(!compact)text([W-edge,edge+ft+10],'繊維・受光部は模式図','#91aebf','right',ft-1);
   }
   const bx=W-edge,by=H-edge-1;
   const delta=center===null?(lit?'—':'日陰のため未定義'):(center>=.0005?'+':'')+(abs(center)<.0005?0:center).toFixed(3)+' mm';
   text([bx,by-font-4],'受光中心　移動 ×30',center===null?'#a6bdcf':'#ffdf85','right',ft);
   const mark=bx-c.measureText('受光中心　移動 ×30').width-9;
   if(center!==null)dot([mark,by-font-4],4,'#ffce6e');
   text([bx,by],delta,'#e4f2fb','right',font);
  }
  return {draw,magnify,reset};
 }
 return {create};
})();
