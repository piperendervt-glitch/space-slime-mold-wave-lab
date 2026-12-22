function tick(t){
 if(playing){seek(fraction+max(0,t-last)*Number($('speed').value)/22000);last=t}
 requestAnimationFrame(tick)
}
function switchCase(k){
 const f=fraction,cam=[yaw,tilt,zoom],settings={...flags},j=member;
 select(stage.id,k);
 Object.assign(flags,settings);if(!space)flags.mode=false;
 if(single||(!frames[0].q&&!schematic()))flags.focus=false;
 if(frames[0].p.length>32)flags.depth=false;
 member=min(frames[0].p.length-1,j);$('member').value=member;
 updateFlags();camera(...cam);seek(f)
}
$('case').onchange=e=>switchCase(+e.target.value);
$('member').onchange=e=>{member=+e.target.value;refresh();paint()};
$('home').onclick=()=>camera();$('side').onclick=()=>camera(0,0);$('top').onclick=()=>camera(0,90);
$('play').onclick=()=>play(!playing);$('reset').onclick=()=>{play(false);seek(0)};
$('seek').oninput=e=>{play(false);seek(e.target.value/1000)};
const scrub=e=>{play(false);seek((e.clientX-chart.getBoundingClientRect().left-limits[0])/(limits[1]-limits[0]))};
chart.onpointerdown=e=>{chart.setPointerCapture(e.pointerId);scrub(e)};
chart.onpointermove=e=>{if(chart.hasPointerCapture(e.pointerId))scrub(e)};
const fingers=new Map();let moved=0;
function pinch(){const [a,b]=fingers.values();return max(2,hypot(a.x-b.x,a.y-b.y))}
sky.onpointerdown=e=>{sky.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});moved=0};
sky.onpointermove=e=>{
 const a=fingers.get(e.pointerId);if(!a)return;
 const dx=e.clientX-a.x,dy=e.clientY-a.y,old=fingers.size===2?pinch():1;
 a.x=e.clientX;a.y=e.clientY;moved+=abs(dx)+abs(dy);
 if(fingers.size===2)camera(yaw,tilt,zoom*pinch()/old);else camera(yaw+dx*.5,tilt+dy*.5,zoom)
};
sky.onlostpointercapture=e=>fingers.delete(e.pointerId);
sky.onpointerup=e=>{
 if(moved<6&&fingers.size===1){
  const box=sky.getBoundingClientRect(),dist=p=>hypot(e.clientX-box.left-p[0],e.clientY-box.top-p[1]);
  const a=hits.slice().sort((a,b)=>dist(a)-dist(b))[0];
  if(a&&dist(a)<24){member=a[2];$('member').value=member;refresh();paint()}
 }
 fingers.delete(e.pointerId)
};
sky.onwheel=e=>{e.preventDefault();camera(yaw,tilt,zoom*Math.exp(-.001*e.deltaY))};
