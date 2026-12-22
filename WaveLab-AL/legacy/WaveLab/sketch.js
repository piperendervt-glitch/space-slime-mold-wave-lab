// XY aperture editor. One sample is 0.8 mm, positive Y points up.
// These are aperture silhouettes, not simulations of guided modes in a ring.
const LabSketch=(()=>{
 'use strict';
 const N=64, count=N*N, pi=Math.PI;
 const clip=(x,low=0,high=1)=>Math.max(low,Math.min(high,x));
 const motifs=[['cross','交差'],['ring','リング'],['branch','三分岐'],['taper','テーパー'],
   ['discs','円柱列'],['organic','自由曲面'],['arcs','分割弧'],['open','全面'],['blank','白紙']];
 const shapes={
   open:()=>-1,blank:()=>1,
   cross(x,y){
     // Crossed guides with smooth tapers between each narrow end and junction.
     const r=t=>1.55+3.6*Math.sin(pi*t/32)**2;
     return Math.min(Math.abs(y)-r(x),Math.abs(x)-r(y));
   },
   ring(x,y){
     return Math.min(Math.abs(Math.hypot(x,y)-17)-1.65,Math.abs(Math.abs(y)-23)-1.7);
   },
   branch(x,y){
     const u=clip((x+18)/38), t=u*u*(3-2*u), w=Math.sin(pi*u);
     return Math.min(Math.abs(y)-2.1-1.1*w,
       Math.abs(Math.abs(y)-19*t)-2.1-1.6*w);
   },
   taper(x,y){
     const stem=Math.max(x+3,Math.abs(y)-2-15*clip((x+28)/25));
     const fingers=Math.max(Math.abs(y)-17,Math.abs(x-5*Math.round(x/5))-1.2, -1.5-x,x-31);
     return Math.min(stem,fingers);
   },
   discs(x,y){
     return Math.hypot(x-11*clip(Math.round(x/11),-2,2),y-11*clip(Math.round(y/11),-2,2))-4.1;
   },
   organic(x,y){
     const v=Math.abs(y), a=x+.9*Math.sin(.63*v)+2.4*Math.cos(.35*x+.27*v);
     const wave=Math.sin(.5*a+.2*v)+Math.cos(.53*v-.08*a)+.65*Math.cos(.9*a-.87*v);
     const outline=Math.max(Math.abs(x)-24 + 2*Math.sin(.55*v),v-21+.026*x*x+1.4*Math.cos(.7*x));
     return Math.min(Math.max(outline,-1.8*(wave+.5)),v-1.9);
   },
   arcs(x,y){
     const r=Math.hypot(x+34,y), phase=r+.6*Math.sin(.8*y+.32*x)+.55*Math.cos(.5*x-.43*y);
     const gates=Math.sin(.39*x+.23*y)+Math.cos(.89*y-.31*x);
     return Math.min(Math.max(Math.abs(phase-5*Math.round(phase/5))-1.35,
       (gates-1.26)*2,Math.abs(y)-.75*(x+36)),Math.max(Math.abs(y)-1.8,x+22));
   }
 };
 function preset(key){
   if(!Object.hasOwn(shapes,key))throw RangeError('Unknown aperture motif');
   return Float64Array.from({length:count},(_,i)=>clip(.5-shapes[key](i%N-31.5,(i>>6)-31.5)));
 }

 const tools=[['brush','ペン'],['erase','消しゴム'],['line','直線'],['curve','曲線'],
   ['taper','テーパー'],['ring','リング'],['disc','円板'],['grating','格子']];
 const limit=(a,low,high,fallback)=>Number.isFinite(a)?clip(a,low,high):fallback;
 function parameters(opts){
   const {tool='brush',width,bend,pitch,count,value}=opts;
   if(!tools.some(([k])=>k===tool)) throw RangeError('Unknown drawing tool');
   return {tool,width:limit(width,1,16,3),bend:limit(bend,-20,20,7),pitch:limit(pitch,2,16,6),
     count:Math.round(limit(count,1,12,5)),value:tool==='erase'?0:limit(value,0,1,1)};
 }
 // Points are measured in cells from the bottom left. The first sample is
 // (.5,.5). Accumulate maximum coverage so extra events don't darken a stroke.
 function segment(ink,ax,ay,bx,by,r0,r1=r0){
   const vx=bx-ax,vy=by-ay,len2=vx*vx+vy*vy,r=Math.max(r0,r1)+.5;
   const right=Math.min(N,Math.ceil(Math.max(ax,bx)+r));
   const top=Math.min(N,Math.ceil(Math.max(ay,by)+r));
   const left=Math.max(0,Math.floor(Math.min(ax,bx)-r));
   for(let y=Math.max(0,Math.floor(Math.min(ay,by)-r));y<top;y++){
     for(let x=left;x<right;x++){
       const dx=x+.5-ax,dy=y+.5-ay,t=len2?clip((dx*vx+dy*vy)/len2):1;
       const strength=.5+r0+t*(r1-r0)-Math.hypot(dx-t*vx,dy-t*vy),i=x+N*y;
       if(strength>ink[i])ink[i]=Math.min(1,strength);
     }
   }
 }
 function imprint(ink,settings,a,b){
   const {tool,width,bend,pitch,count:repetitions}=settings,[ax,ay]=a,[bx,by]=b;
   const dx=bx-ax,dy=by-ay,r=Math.hypot(dx,dy),h=width/2;
   if(tool==='ring'||tool==='disc'){
     for(let i=0;i<count;i++){
       const d=Math.hypot((i%N)+.5-ax,(i>>6)+.5-ay);
       ink[i]=clip(.5+(tool==='disc'?Math.max(1,r)-d:h-Math.abs(d-r)));
     }
   }else if((tool==='curve'||tool==='grating')&&r>0){
     // Uniformly translate a quadratic curve along the normal of its chord.
     const n=tool==='curve'?1:repetitions, nx=-dy/r,ny=dx/r;
     const steps=bend===0?1:Math.max(4,Math.ceil(Math.sqrt(Math.abs(bend)/.025)));
     for(let k=0;k<n;k++){
       const offset=(k-(n-1)*.5)*pitch;
       let x=ax+nx*offset,y=ay+ny*offset;
       for(let i=1;i<=steps;i++){
         const t=i/steps,z=offset+4*bend*t*(1-t);
         const u=ax+dx*t+nx*z,v=ay+dy*t+ny*z;
         segment(ink,x,y,u,v,h);
         x=u;y=v;
       }
     }
   }else segment(ink,ax,ay,bx,by,tool==='taper'?.5:h,h);
 }
 function stroke(mask,opts,origin){
   if(mask.length!==count)throw RangeError('Expected a 64×64 aperture');
   const settings=parameters(opts),base=Float64Array.from(mask),ink=new Float64Array(count);
   const continuous=settings.tool==='brush'||settings.tool==='erase';
   let last=origin;
   return point=>{
     if(!continuous)ink.fill(0);
     imprint(ink,settings,continuous?last:origin,point);
     last=point;
     return base.map((v,i)=>v*(1-ink[i])+settings.value*ink[i]);
   };
 }

 // Reuse a pixel surface for thumbnails and drag previews.
 const buffers=new WeakMap();
 function preview(canvas,mask,before){
   let buf=buffers.get(canvas);
   if(!buf){
     const plate=canvas.ownerDocument.createElement('canvas');
     plate.width=plate.height=N;
     const surface=plate.getContext('2d');
     buf={plate,surface,im:surface.createImageData(N,N)};
     buffers.set(canvas,buf);
   }
   const {im,plate,surface}=buf,rgba=im.data;
   for(let i=0;i<count;i++){
     const x=i%N,y=i>>6,k=4*((63-y)*N+x),v=mask[i];
     const shade=1-Math.hypot(x-31.5,y-31.5)/46;
     const edge= v*(.32*((x<63?mask[i+1]:v)-(x?mask[i-1]:v))+
                     .47*((y?mask[i-N]:v)-(y<63?mask[i+N]:v)));
     rgba[k]=5+6*shade+99*v+80*edge;
     rgba[k+1]=13+13*shade+179*v+60*edge;
     rgba[k+2]=23+15*shade+176*v+52*edge;
     if(before&&v!==before[i]){
       // Highlight only the changed cells until the pointer is released.
       const add=v>before[i],a=Math.sqrt(Math.abs(v-before[i]));
       rgba[k]+=a*((add?200:255)-rgba[k]);
       rgba[k+1]+=a*((add?255:154)-rgba[k+1]);
       rgba[k+2]+=a*((add?236:91)-rgba[k+2]);
     }
     rgba[k+3]=255;
   }
   surface.putImageData(im,0,0);
   const g=canvas.getContext('2d');
   g.imageSmoothingEnabled=false;
   g.drawImage(plate,0,0,canvas.width,canvas.height);
 }
 function grid(canvas,mask,drag,p,opts){
   preview(canvas,mask,drag?.base);
   const g=canvas.getContext('2d'),s=canvas.width/N;
   g.save();g.scale(s,s);
   const line=(x,y,u,v)=>{g.moveTo(x,N-y);g.lineTo(u,N-v)};
   g.lineWidth=1/s;
   for(const step of [1,8,32]){
     if(step===1&&s<6)continue;
     g.beginPath();
     for(let i=step;i<N;i+=step){
       if((step===1&&!(i%8))||(step===8&&i===32))continue;
       line(i,0,i,N);line(0,i,N,i);
     }
     g.strokeStyle=step===1?'#789bd126':step===8?'#a1c6e45a':'#badef4ae';
     g.stroke();
   }
   // Registration ticks on the axes remain small at phone screen sizes.
   g.strokeStyle='#d0f6ffab';g.lineWidth=.16;g.beginPath();
   for(let i=4;i<N;i+=4){
     const d=i%8?.34:.65;
     line(i,0,i,d);line(i,N,i,N-d);line(0,i,d,i);line(N,i,N-d,i);
   }
   g.stroke();
   if(p){
     const [x,y]=p,{width,tool,value}=drag?drag.settings:parameters(opts);
     const backing='#07111de6',pen=value>0?'#eaffef':'#ffbe7e';
     const outline=()=>{
       g.lineWidth=.52;g.strokeStyle=backing;g.stroke();
       g.lineWidth=.23;g.strokeStyle=pen;g.stroke();
     };
     if(drag&&!['brush','erase'].includes(tool)){
       g.setLineDash([.7,.6]);g.beginPath();line(...drag.origin,x,y);outline();g.setLineDash([]);
       g.beginPath();g.arc(drag.origin[0],N-drag.origin[1],.66,0,2*pi);outline();
     }
     g.beginPath();g.arc(x,N-y,tool==='disc'?.65:width/2,0,2*pi);outline();
     const text=drag&&!['brush','erase'].includes(tool)
       ?(Math.hypot(x-drag.origin[0],y-drag.origin[1])*.8).toFixed(1)+' mm'
       :'X '+((x-32)*.8).toFixed(1)+'   Y '+((y-32)*.8).toFixed(1)+' mm';
     g.font='500 2.15px Consolas,monospace';g.textBaseline='middle';
     const w=g.measureText(text).width+2,tx=x>32?1:63-w,ty=y>32?60.8:3.2;
     g.fillStyle=backing;g.fillRect(tx,ty-1.9,w,3.8);
     g.fillStyle=pen;g.fillText(text,tx+1,ty);
   }
   g.restore();
 }

 // A transform always samples the original plane once; outside the
 // editable aperture the value is zero, never wrapped to the other side.
 function transform(v,operation,dx=0,dy=0){
   if(!['move','cw','flipX','flipY','clear'].includes(operation))throw RangeError('Unknown plane transform');
   const out=new Float64Array(count);
   if(operation==='clear')return out;
   for(let i=0;i<count;i++){
     const x=i%N,y=i>>6;
     let u=x,vv=y;
     if(operation==='move'){u-=Math.round(dx);vv-=Math.round(dy)}
     if(operation==='cw'){u=N-1-y;vv=x}
     if(operation==='flipX')u=N-1-x;
     if(operation==='flipY')vv=N-1-y;
     if(u>=0&&u<N&&vv>=0&&vv<N)out[i]=v[u+N*vv]
   }
   return out
 }
 function create(canvas,{read,settings,preview:live=()=>{},commit}){
   let drag=null,point=null;
   const touch=canvas.style.touchAction,cursor=canvas.style.cursor;
   canvas.style.touchAction='none';canvas.style.cursor='crosshair';
   function redraw(){
     const opts=settings();
     grid(canvas,drag?drag.current:read(),drag,opts.tool==='move'?null:point,opts);
   }
   function resize(){
     const rect=canvas.getBoundingClientRect();
     if(!rect.width)return;
     // Size the backing store in whole samples so the grid stays registered.
     const side=N*clip(Math.round(rect.width*(window.devicePixelRatio||1)/N),6,24);
     if(canvas.width!==side||canvas.height!==side)canvas.width=canvas.height=side;
     redraw();
   }
   function locate(e){
     const b=canvas.getBoundingClientRect();
     const x=clip((e.clientX-b.left)/b.width)*N,y=clip(1-(e.clientY-b.top)/b.height)*N;
     const opts=drag?drag.settings:settings();
     if(opts.width===1&&opts.tool!=='disc'){
       const snap=v=>Math.min(N-1,Math.floor(v))+.5;
       return [snap(x),snap(y)];
     }
     return [x,y];
   }
   function move(e){
     if(drag&&drag.id!==e.pointerId)return;
     point=locate(e);
     if(drag){
       drag.current=drag.draw(point);
       live(drag.current);
     }
     redraw();
   }
   function start(e){
     if(drag||e.button!==0||e.isPrimary===false)return;
     e.preventDefault();canvas.setPointerCapture(e.pointerId);
     const origin=locate(e),opts=settings(),moving=opts.tool==='move';
     const params=moving?opts:parameters(opts),base=Float64Array.from(read());
     drag={id:e.pointerId,origin,settings:params,base,draw:moving?
       ([x,y])=>transform(base,'move',x-origin[0],y-origin[1]):stroke(base,params,origin)};
     move(e);
   }
   function end(e){
     if(!drag||drag.id!==e.pointerId)return;
     if(e.type==='pointerup')move(e);
     const {base,current,id}=drag;
     drag=null;point=null;
     if(canvas.hasPointerCapture(id))canvas.releasePointerCapture(id);
     if(e.type!=='pointerup')live(base);
     else if(current.some((v,i)=>v!==base[i]))commit(current);
     redraw();
   }
   function leave(){if(!drag){point=null;redraw()}}
   const handlers={pointerdown:start,pointermove:move,pointerup:end,pointercancel:end,
     lostpointercapture:end,pointerleave:leave};
   for(const [type,handler] of Object.entries(handlers))canvas.addEventListener(type,handler);
   const watcher=new ResizeObserver(resize);
   watcher.observe(canvas);resize();
   function destroy(){
     watcher.disconnect();
     for(const [type,handler] of Object.entries(handlers))canvas.removeEventListener(type,handler);
     if(drag)end({type:'pointercancel',pointerId:drag.id});
     canvas.style.touchAction=touch;canvas.style.cursor=cursor;
   }
   return {redraw,destroy};
 }
 return {motifs,tools,preset,stroke,preview,transform,create};
})();
if(typeof module==='object'&&module.exports)module.exports=LabSketch;
