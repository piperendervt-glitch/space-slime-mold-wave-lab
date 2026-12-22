/* The translucent iso-surface is only a visual aid. No mass or optical area is assigned to it. */
function clayView(canvas){
 const vec=(...p)=>new T.Vector3(...p), v=a=>vec(...a), by=id=>document.getElementById(id);
 const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,powerPreference:'high-performance'});
 const scene=new T.Scene(),camera=new T.OrthographicCamera(-12,12,12,-12,.1,4000);
 camera.up.set(0,0,1);
 const sun=new T.DirectionalLight(0xfff0d4,2.05);sun.position.set(6,-9,21);
 const rim=new T.DirectionalLight(0x92dbff,2.4);rim.position.set(-9,12,7);
 scene.add(sun,rim,new T.HemisphereLight(0xe6f4ff,0x53647f,1.36));
 const sky=new T.Group(),cluster=new T.Group(),board=new T.Group();scene.add(sky,cluster,board);
 const plate=ClayPlate.create(T,board);
 const mat=(color,opacity)=>new T.LineBasicMaterial({color,opacity,transparent:true,depthWrite:false});
 function lines(parent,color,opacity){
  const line=new T.LineSegments(new T.BufferGeometry(),mat(color,opacity));line.frustumCulled=false;
  parent.add(line);return arr=>{
   line.visible=arr.length>0;
   if(!line.visible)return;
   const attr=line.geometry.getAttribute('position');
   if(!attr||attr.array.length<arr.length){
    line.geometry.dispose();line.geometry=new T.BufferGeometry();
    line.geometry.setAttribute('position',new T.BufferAttribute(new Float32Array(Math.max(102,arr.length*2)),3));
   }
   const pos=line.geometry.getAttribute('position');pos.array.set(arr);pos.needsUpdate=true;
   line.geometry.setDrawRange(0,arr.length/3);
  };
 }
 const thin=lines(sky,0x568aa1,.132),bold=lines(sky,0x67a0b8,.225);
 const major=[],minor=[];
 for(let i=-48;i<=48;i++){
  const a=i%5===0?major:minor;
  a.push(-48,i,0,48,i,0,i,-48,0,i,48,0);
 }
 thin(minor);bold(major);
 const links=lines(cluster,0x62d9d2,.30),risk=lines(cluster,0xff9855,.94),trails=lines(cluster,0x9cc7ff,.65),stems=lines(cluster,0x77b4cf,.28);
 const hull=new T.Mesh(new T.BufferGeometry(),new T.MeshPhongMaterial({color:0x239a9b,transparent:true,opacity:.215,depthWrite:false,specular:0x81ffef,shininess:39,side:T.DoubleSide}));
 hull.renderOrder=-1;cluster.add(hull);
 // Surface nets over compact radial kernels. Construct only for the current visible swarm.
 function shape(P){
  const bounds=new T.Box3().setFromPoints(P.map(v)).expandByScalar(5.4);
  const a=bounds.min,size=bounds.getSize(vec());
  const h=Math.max(.72,Math.max(size.x,size.y,size.z)/32);
  if(h>3){hull.visible=false;return}
  const X=1+Math.ceil(size.x/h),Y=1+Math.ceil(size.y/h),Z=1+Math.ceil(size.z/h),stride=[1,X,X*Y];
  const offsets=[0,1,X,X+1,X*Y,X*Y+1,X*Y+X,X*Y+X+1],field=new Float32Array(X*Y*Z),idx=new Int32Array(field.length);
  for(const q of P){
   const x0=(q[0]-a.x)/h,y0=(q[1]-a.y)/h,z0=(q[2]-a.z)/h,R=5.15/h;
   for(let z=Math.max(0,Math.ceil(z0-R));z<=Math.min(Z-1,z0+R);z++)
   for(let y=Math.max(0,Math.ceil(y0-R));y<=Math.min(Y-1,y0+R);y++)
   for(let x=Math.max(0,Math.ceil(x0-R));x<=Math.min(X-1,x0+R);x++){
    const t=1-((x-x0)**2+(y-y0)**2+(z-z0)**2)/(R*R);
    if(t>0)field[x+y*X+z*X*Y]+=t*t*t;
   }
  }
  const vertices=[],faces=[],iso=.28;
  for(let z=0;z<Z-1;z++)for(let y=0;y<Y-1;y++)for(let x=0;x<X-1;x++){
   const i=x+X*(y+Y*z);
   let mask=0;
   for(let k=0;k<8;k++)if(field[i+offsets[k]]>iso)mask|=1<<k;
   if(!mask||mask===255)continue;
   const sums=[0,0,0];let n=0;
   for(let k=0;k<7;k++)for(let dim=0;dim<3;dim++){
    const bit=1<<dim;if(k&bit)continue;
    const j=i+offsets[k],u=field[j],w=field[j+stride[dim]];
    if((u>iso)===(w>iso))continue;
    sums[0]+=k&1;sums[1]+=(k>>1)&1;sums[2]+=(k>>2)&1;
    sums[dim]+=(iso-u)/(w-u);n++;
   }
   const base=idx[i]=vertices.length/3;
   vertices.push(a.x+h*(x+sums[0]/n),a.y+h*(y+sums[1]/n),a.z+h*(z+sums[2]/n));
   for(let k=0;k<3;k++){
    if((field[i]>iso)===(field[i+stride[k]]>iso))continue;
    const b=stride[(k+1)%3],c=stride[(k+2)%3],u=idx[i-b],w=idx[i-b-c],t=idx[i-c];
    if(mask&1)faces.push(base,u,w,base,w,t);else faces.push(base,t,w,base,w,u);
   }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  g.setIndex(faces);g.computeVertexNormals();hull.geometry.dispose();hull.geometry=g;
 }
 const standard=(c,em)=>new T.MeshStandardMaterial({color:c,metalness:.35,roughness:.28,emissive:em,emissiveIntensity:.36});
 const box=new T.BoxGeometry(1,1,1),bead=new T.SphereGeometry(.175,12,8),rimGeo=new T.TorusGeometry(.85,.032,6,36);
 const normal=standard(0x63f7d3,0x0a6a71),gold=standard(0xffa257,0xcf380f),dotMaterial=new T.MeshBasicMaterial({color:0xf1ffff});
 const colors=[0x8dfce2,0xffa164,0xf3faff].map(color=>new T.MeshBasicMaterial({color,transparent:true,opacity:.9,depthWrite:false}));
 const shells=Array.from({length:64},()=>{
  const o=new T.Group(),ring=new T.Mesh(rimGeo,colors[0]),dot=new T.Mesh(bead,dotMaterial);
  const panels=Array.from({length:3},(_,k)=>{
   const m=new T.Mesh(box,normal);m.scale.set(1.08,1.08,1.08);m.scale.setComponent(k,.095);
   o.add(m);return m;
  });
  const cube=new T.Mesh(box,normal);cube.scale.setScalar(.84);
  o.add(ring,dot,cube);cluster.add(o);return {o,ring,dot,panels,cube};
 });
 const brush=new T.Group();cluster.add(brush);
 const halo=new T.Mesh(new T.RingGeometry(.99,1.01,96),new T.MeshBasicMaterial({color:0xa7fff0,transparent:true,opacity:.95,depthTest:false,side:T.DoubleSide,depthWrite:false}));
 const shade=new T.Mesh(new T.CircleGeometry(1,64),new T.MeshBasicMaterial({color:0x95fcf5,transparent:true,opacity:.07,depthTest:false,depthWrite:false}));
 halo.renderOrder=9;brush.add(halo,shade);brush.visible=false;
 const target=vec(),axes=by('axes'),pointer=new T.Raycaster();
 let yaw=.46,pitch=.50,half=14,scale=1,touchable=[],display='swarm',last=null,width=1,height=1,needsDraw=true;
 function resize(){
  width=canvas.clientWidth||1;height=canvas.clientHeight||1;
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.setSize(width,height,false);
  cameraUpdate();
 }
 function cameraUpdate(){
  const r=half/scale,aspect=width/height;
  camera.left=-r*Math.max(1,aspect);camera.right=-camera.left;
  camera.top=r*Math.max(1,1/aspect);camera.bottom=-camera.top;
  if(display==='plate'&&width<520){
   const shift=camera.right*32/width;camera.left-=shift;camera.right-=shift;
  }
  camera.position.copy(target).addScaledVector(vec(Math.sin(yaw)*Math.cos(pitch),-Math.cos(yaw)*Math.cos(pitch),Math.sin(pitch)),1500);
  camera.lookAt(target);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  for(const {ring} of shells)ring.quaternion.copy(camera.quaternion);
  brush.quaternion.copy(camera.quaternion);
  axesPaint();needsDraw=true;
 }
 function axesPaint(){
  const c=axes.getContext('2d');c.clearRect(0,0,160,160);
  const q=camera.quaternion.clone().invert();
  ['X','Y','Z'].map((name,i)=>({name,color:['#ff8e84','#7fe8b8','#81bafa'][i],d:vec().setComponent(i,1).applyQuaternion(q)})).sort((a,b)=>a.d.z-b.d.z).forEach(({d,name,color})=>{
   c.strokeStyle=c.fillStyle=color;c.lineWidth=3;c.beginPath();c.moveTo(80,80);c.lineTo(80+d.x*46,80-d.y*46);c.stroke();
   c.font='bold 22px Segoe UI';c.textAlign='center';c.textBaseline='middle';c.fillText(name,80+d.x*63,80-d.y*63);
  });
 }
 function pose(kind){
  if(kind==='iso'){yaw=display==='swarm'?.43:.53;pitch=display==='swarm'?.50:.71}
  if(kind==='top'){yaw=0;pitch=Math.PI/2-.00001}
  if(kind==='side'){yaw=0;pitch=.00001}
  cameraUpdate();
 }
 function rotate(dx,dy){yaw-=dx*.009;pitch=Clay.clamp(pitch+dy*.008,-1.54,1.57078);cameraUpdate()}
 function zoom(factor){scale=Clay.clamp(scale*factor,.22,7);cameraUpdate()}
 function fit(data){
  scale=1;target.set(0,0,0);
  if(data.p){
   const bounds=new T.Box3().setFromPoints(data.p.map(v));bounds.getCenter(target);
   half=Math.max(6,Math.max(...data.p.map(q=>v(q).distanceTo(target)))*1.25+2);
  }else half=17.5;
  if(width<510)half*=1.06;
  cameraUpdate();
 }
 function setup(data){
  display=data.p?'swarm':'plate';cluster.visible=display==='swarm';board.visible=!cluster.visible;
  brush.visible=false;pose('iso');fit(data);
 }
 function render(data,o,r,frame=0){
  const swarm=!!data.p;
  if(!swarm){
   plate.render(data,{layer:o.layer,result:r,arrows:o.arrows});sky.position.z=-5;sky.scale.setScalar(1.25);
  }else{
   const f=r?.frames?.[frame]||ClaySwarm.inspect(data),P=f.p;
   touchable=P;const n=P.length,col=new Set(),warn=new Set(),pts=[],bad=[],tail=[],legs=[];
   const step=Math.max(1,Math.pow(2,Math.floor(Math.log2(half/10))));sky.scale.setScalar(step);
   sky.position.set(target.x-target.x%step,target.y-target.y%step,Math.min(-1,...P.map(q=>q[2]))-2.25);
   for(let i=0;i<n;i++)for(let j=0;j<i;j++){
    const d=Clay.distance(P[i],P[j]);if(d<2.5){warn.add(i);warn.add(j);bad.push(...P[i],...P[j])}
   }
   for(const [i,j] of f.links){col.add(i);col.add(j);if(o.link)pts.push(...P[i],...P[j])}
   for(let i=0;i<n;i++)if(!col.has(i))warn.add(i);
   if(r&&o.path)for(let k=1;k<=frame;k++)for(let i=0;i<n;i++)tail.push(...r.frames[k-1].p[i],...r.frames[k].p[i]);
   const cube=data.kind==='cube';
   shells.forEach(({o:node,ring,panels,cube:block,dot},i)=>{
    node.visible=i<n;if(!node.visible)return;
    node.position.fromArray(P[i]);node.scale.setScalar(Clay.clamp(half/13,.74,2.35));
    const alert=warn.has(i);
    for(const m of panels){m.visible=!cube;m.material=alert?gold:normal}
    block.visible=cube;block.material=alert?gold:normal;
    ring.material=colors[alert?1:0];ring.scale.setScalar(alert?1.18:1);
    legs.push(...P[i],P[i][0],P[i][1],sky.position.z);
   });
   links(pts);risk(bad);trails(tail);stems(legs);
   hull.visible=o.skin;
   if(o.skin&&P!==last){shape(P);last=P}
   if(!o.skin)last=null;
  }
  needsDraw=true;
 }
 function ray(x,y){
  const b=canvas.getBoundingClientRect();
  pointer.setFromCamera({x:2*(x-b.left)/b.width-1,y:1-2*(y-b.top)/b.height},camera);
  return pointer;
 }
 function project(q){
  const b=canvas.getBoundingClientRect(),p=v(q).project(camera);
  return {x:b.left+(1+p.x)*b.width/2,y:b.top+(1-p.y)*b.height/2};
 }
 function pick(data,o,x,y){
  const rc=ray(x,y);
  if(!data.p)return {p:plate.pick(rc,data,o),i:-1};
  let best=Infinity,i=-1;
  for(let k=0;k<touchable.length;k++){
   const pt=project(touchable[k]),d=Math.hypot(pt.x-x,pt.y-y);
   if(d<best&&d<Math.max(16,Math.min(width,height)*.048*scale)){i=k;best=d}
  }
  const anchor=i>=0&&o.tool!=='add'?v(touchable[i]):target.clone();
  const plane=new T.Plane().setFromNormalAndCoplanarPoint(camera.getWorldDirection(vec()),anchor);
  const hit=rc.ray.intersectPlane(plane,vec());
  return {p:i>=0&&o.tool!=='add'?anchor:hit,i,plane,hit};
 }
 function hover(data,o,p){
  if(!data.p)plate.hover(data,o,p);
  else{
   brush.visible=!!p;
   if(!p)for(const node of shells)node.ring.scale.setScalar(node.ring.material===colors[1]?1.18:1);
   if(p){
    brush.position.copy(p);brush.scale.setScalar(['erase','add'].includes(o.tool)?1:o.radius);
    for(let i=0;i<touchable.length;i++)shells[i].ring.scale.setScalar(1+.5*Clay.falloff(v(touchable[i]).distanceTo(p),o.radius));
   }
  }
  needsDraw=true;
 }
 let lastDraw=0;
 function tick(t){
  if(!document.hidden&&(needsDraw||(display==='plate'&&t-lastDraw>33))){
   if(display==='plate')plate.tick(t/1000);
   renderer.render(scene,camera);lastDraw=t;needsDraw=false;
  }
  requestAnimationFrame(tick);
 }
 new ResizeObserver(resize).observe(canvas);resize();requestAnimationFrame(tick);
 return {render,hover,pick,ray,project,setup,rotate,zoom,fit,pose,plate,unitsPerPixel:()=>camera.top*2/height};
}
