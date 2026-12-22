/* One palette, usable as a floating tool panel or in a separate OS window.
   Only a session token & a type index cross the drag boundary, never code. */
function arenaDeck(host,api){
 const d=host.ownerDocument,w=d.defaultView,out=w!==window;
 const names=['平面型','集光型','通信型'],hints=['均一な初期面','中心に浅い起伏','近くの個体と共有'];
 host.innerHTML='<div class="handle"><b>個体ライブラリ</b><button class="pop">'+(out?'戻す':'別窓 ↗')+'</button><button class="quiet quit" aria-label="閉じる">×</button></div>'+
  '<div class="batch">'+[1,5,10].map(n=>'<button data-n="'+n+'">×'+n+'</button>').join('')+'</div>'+
  '<div class="cards">'+names.map((n,i)=>'<button class="deckcard" data-kind="'+i+'" draggable="true"><canvas width="176" height="146"></canvas><span><b>'+n+'</b><small>'+hints[i]+'</small></span></button>').join('')+'</div>'+
  '<small class="decktip">未学習の個体を空間にドラッグ</small><button class="liblink">スキルツリー・自作の重み　›</button>';
 const get=q=>host.querySelector(q);
 function paint(){
  for(const b of host.querySelectorAll('[data-n]'))b.setAttribute('aria-pressed',+b.dataset.n===api.count());
 }
 paint();
 for(const b of host.querySelectorAll('[data-n]'))b.onclick=()=>{api.setCount(+b.dataset.n);paint()};
 get('.pop').onclick=out?api.dock:api.pop;
 get('.quit').onclick=api.hide;
 get('.liblink').onclick=()=>{window.focus();api.skills()};
 if(!out){
  const head=get('.handle');
  head.onpointerdown=e=>{
   if(e.target.closest('button'))return;
   const r=host.getBoundingClientRect(),dx=r.left-e.clientX,dy=r.top-e.clientY;
   head.setPointerCapture(e.pointerId);
   head.onpointermove=e=>{
    host.style.left=Math.max(0,Math.min(innerWidth-r.width,dx+e.clientX))+'px';
    host.style.top=Math.max(0,Math.min(innerHeight-r.height,dy+e.clientY))+'px';
    host.style.bottom='auto';
   };
   head.onlostpointercapture=()=>head.onpointermove=null;
  };
 }
 for(const b of host.querySelectorAll('[data-kind]')){
  const kind=+b.dataset.kind;
  draw(b.querySelector('canvas'),kind);
  b.onclick=()=>{window.focus();api.arm(kind)};
  if(out){
   b.ondragstart=e=>{
    e.dataTransfer.effectAllowed='copy';e.dataTransfer.setData('text/plain',api.token+kind);
    api.native(true);
   };
   b.ondragend=()=>api.native(false);
  }else{
   b.draggable=false;
   b.onpointerdown=e=>{
    if(e.button!==0)return;
    const x=e.clientX,y=e.clientY;
    let moving=false;
    b.setPointerCapture(e.pointerId);
    b.onpointermove=e=>{
     if(!moving&&Math.hypot(e.clientX-x,e.clientY-y)<5)return;
     moving=true;api.preview(e.clientX,e.clientY);
    };
    b.onpointerup=e=>{
     if(!moving)return;
     b.onclick=null;
     setTimeout(()=>b.onclick=()=>api.arm(kind),100);
     api.drop(e.clientX,e.clientY,kind);
    };
    b.onlostpointercapture=()=>{b.onpointermove=b.onpointerup=null;api.clear()};
   };
  }
 }
 function draw(cv,k){
  const ctx=cv.getContext('2d'),col=['#f5c984','#73eeed','#c6a0ff'][k];
  ctx.translate(88,80);
  const sides=(x,y,z)=>[(x-y)*8,(x+y)*4-z];
  const polygon=(points,fill,stroke)=>{
   ctx.beginPath();for(const p of points)ctx.lineTo(...p);
   ctx.closePath();ctx.fillStyle=fill;ctx.fill();
   if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.8;ctx.stroke()}
  };
  for(const z of [0,24]){
   polygon([[-72,0-z],[0,-36-z],[72,-z],[0,36-z]],'#122f48',col);
   for(let x=-4;x<4;x++)for(let y=-4;y<4;y++){
    const d=Math.hypot(x+.5,y+.5),h=z+(k===1?17*Math.max(0,1-d/5):k===2?6*((x+y+8)%2):1);
    const cell=[sides(x,y,h),sides(x+.9,y,h),sides(x+.9,y+.9,h),sides(x,y+.9,h)];
    if(h>z)polygon([cell[1],cell[2],cell[3],sides(x,y+.9,z),sides(x+.9,y+.9,z),sides(x+.9,y,z)],'#30536b');
    ctx.globalAlpha=.56+.41*Math.cos((x-y)*.57+k*z);
    polygon(cell,col);ctx.globalAlpha=1;
   }
  }
  if(k===2)for(let r of [8,16,24]){
   ctx.beginPath();ctx.arc(37,-46,r,-1.57,0);ctx.strokeStyle=col;ctx.lineWidth=3;ctx.stroke();
  }
 }
}
