// Orthographic 3-D projection of hinged plates, fibre grid and in-plane wiring.
// All dimensions in cell pitches. Canvas2D keeps this usable without a GPU or network.
const BodyView = (() => {
  'use strict';
  const tau=Math.PI*2, clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
  function create(canvas,changed) {
    const ctx=canvas.getContext('2d'), fingers=new Map();
    let tilt,spin,zoom,roll;
    function reset(){tilt=.77;spin=1.14;zoom=1;roll=1.015}
    reset();
    function magnify(f){zoom=clamp(zoom*f,.55,2.7);changed()}
    function gap(){const [a,b]=[...fingers.values()];return Math.hypot(b.x-a.x,b.y-a.y)}
    canvas.addEventListener('pointerdown',e=>{
      canvas.setPointerCapture(e.pointerId);fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      canvas.style.cursor='grabbing';
    });
    canvas.addEventListener('pointermove',e=>{
      if(!fingers.has(e.pointerId))return;
      const a=fingers.get(e.pointerId),g0=fingers.size===2?gap():0;
      fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
      if(g0>1){magnify(gap()/g0);return}
      spin+=(e.clientX-a.x)*.008; tilt+=(e.clientY-a.y)*.008;
      changed();
    });
    function release(e){fingers.delete(e.pointerId);canvas.style.cursor='grab'}
    ['pointerup','pointercancel','lostpointercapture'].forEach(n=>canvas.addEventListener(n,release));
    canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0013))},{passive:false});
    canvas.addEventListener('keydown',e=>{
      if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Home','+','-'].includes(e.key))return;
      e.preventDefault();
      if(e.key==='Home')reset();
      if(e.key==='ArrowLeft'||e.key==='ArrowRight')spin+=e.key==='ArrowLeft'?-.12:.12;
      if(e.key==='ArrowUp'||e.key==='ArrowDown')tilt+=e.key==='ArrowUp'?-.12:.12;
      if(e.key==='+'||e.key==='-')magnify(e.key==='+'?1.1:.9);
      changed();
    });
    function draw(run,s,paths) {
      const W=canvas.clientWidth,H=canvas.clientHeight;
      if(!W||!H)return;
      const dpr=Math.min(2.5,window.devicePixelRatio||1.2);
      if(canvas.width!==Math.round(W*dpr)||canvas.height!==Math.round(H*dpr)){
        canvas.width=Math.round(W*dpr);canvas.height=Math.round(H*dpr);
      }
      const C=ctx, cos=Math.cos,sin=Math.sin;
      C.setTransform(dpr,0,0,dpr,0,0);C.clearRect(0,0,W,H);
      const ox=W*.5,oy=H*.5+6;
      const S=Math.min((W-24)/10.6,(H-108)/7.96)*zoom;
      function proj(x,y,z) {
        const a=cos(spin)*y+sin(spin)*z,b=-sin(spin)*y+cos(spin)*z;
        const l=sin(tilt)*x+cos(tilt)*a;
        return [ox+(cos(roll)*l-sin(roll)*b)*S,oy+(sin(roll)*l+cos(roll)*b)*S,-cos(tilt)*x+sin(tilt)*a];
      }
      function path(arr,close=false){
        C.beginPath();arr.forEach(([x,y],i)=>i?C.lineTo(x,y):C.moveTo(x,y));if(close)C.closePath();
      }
      function stroke(arr,color,w=1){path(arr);C.strokeStyle=color;C.lineWidth=w;C.stroke()}
      function dot(p,r,color){C.beginPath();C.arc(p[0],p[1],r,0,tau);C.fillStyle=color;C.fill()}
      function grad(a,b,colors) {
        const g=C.createLinearGradient(a[0],a[1],b[0],b[1]);
        colors.forEach((c,i)=>g.addColorStop(i/(colors.length-1),c));return g;
      }
      function glow([x,y],R,rgb,opacity) {
        const g=C.createRadialGradient(x,y,0,x,y,R);
        g.addColorStop(0,'rgba('+rgb+','+opacity+')');g.addColorStop(1,'rgba('+rgb+',0)');
        C.fillStyle=g;C.fillRect(x-R,y-R,2*R,2*R);
      }
      const unit=clamp(S/44,.64,2), web=run.p.web>0, hot=!!(s.lit&&run.p.sun);
      C.lineJoin='round';C.lineCap='round';
      // Three families of line primitives are depth-sorted with the plates.
      const items=[];
      function item(p,fn){items.push([p[2],fn])}
      function wire(a,b,edge=false,power=0) {
        const p=proj(...a),q=proj(...b);
        item([0,0,(p[2]+q[2])*.5],()=>{
          const w=(edge?2.45:1.28)*unit;
          stroke([p,q],'#06131e',w+1.6);
          stroke([p,q],edge?'#597583':'#42647b',w);
          stroke([p,q],edge?'#ceedea':'#89b6c6',w*.35);
          if(hot&&power&&paths) {
            const f=(s.t/86+power)%1;
            stroke([p,q],'#64ffdc9c',.92*unit);
            dot([p[0]+(q[0]-p[0])*f,p[1]+(q[1]-p[1])*f],1.35*unit,'#cdfff4');
          }
        });
      }
      if(hot&&paths) {
        // Incoming parallel sunlight. Only the direction of the rays is physical.
        for(let j=-3;j<=3;j+=2) {
          const p=proj(0,-4,j),q=proj(-26,-4,j);
          const dir=[q[0]-p[0],q[1]-p[1]],l=Math.hypot(...dir);
          if(l<10)continue;
          const at=d=>[p[0]+dir[0]*d/l,p[1]+dir[1]*d/l];
          const o=at(W*.58);
          stroke([o,p],grad(o,p,['#ffcd7600','#ffda8b38','#fff1bd90']),.95);
          const d=(1-((s.t/95+(j+4)*.2)%1))*W*.27;
          stroke([at(d+S*.95),at(d)],grad(at(d+S*.95),at(d),['#ffe39f00','#fff9c4ed']),1.35);
          glow(p,14*unit,'255,191,91',.4);
        }
      }
      if(web)for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
        if(i<4)wire([0,i,j],[0,i+1,j],Math.abs(j)===4,(i+5)*.19+j*.07+.3);
        if(j<4)wire([0,i,j],[0,i,j+1],Math.abs(i)===4||i===0);
        const p=proj(0,i,j);
        item(p,()=>{
          const size=(Math.abs(i)===4||Math.abs(j)===4?2.55:1.6)*unit;
          dot(p,size+1,'#101f2d');dot(p,size,'#628398');dot([p[0]-.38,p[1]-.55],size*.52,hot?'#e3fcff':'#94bed3');
        });
      }
      const plateScale=Math.sqrt(run.p.cover/100*(1-run.p.web/100)/.42);
      for(let i=-4;i<4;i++) for(let j=-4;j<4;j++) {
        const y=i+.5,z=j+.5,side=i<0?1:-1,angle=side===1?s.a:s.b;
        const origin=proj(0,y,z),q=sin(angle),v=-side*cos(angle);
        const width=.552*plateScale,height=.788*plateScale;
        function plate(u,w){return proj(v*u*width,y+q*u*width,z+w*height)}
        const heat=clamp(((side===1?s.ta:s.tb)-195)/136,0,1);
        const warm=side===1;
        if (web) {
          const p=proj(0,y,j),b=proj(0,y,j+1);
          item(origin,()=>{
            stroke([p,b],'#284452',1.8*unit);stroke([p,b],warm?'#ddbe82':'#9addee',.73*unit);
          });
        }
        if(!plateScale)continue;
        item([0,0,origin[2]+.003],()=>{
          const points=[[-.5,-.39],[-.38,-.5],[.35,-.5],[.5,-.34],[.5,.32],[.33,.5],[-.35,.5],[-.5,.39]];
          const corners=points.map(([u,w])=>plate(u,w));
          const bright=warm?'#ffedbd':'#d7f6ff', dark=warm?'#80522c':'#244762';
          const gleam=sin(i*11+j*3.1+angle*6+spin*2)*.085;
          const fill=grad(plate(-.5,-.42+gleam),plate(.55,.49+gleam),
            warm?['#694822','#dea653','#fff1c2','#d4a65e','#946429','#ffd17f','#775537']
                :['#224261','#75aabe','#e0faff','#73aecf','#396084','#a3dbed','#375b7a']);
          path(corners,true);C.fillStyle=fill;C.fill();C.strokeStyle='#061222';C.lineWidth=2.3*unit;C.stroke();
          path(corners,true);C.strokeStyle=bright;C.lineWidth=.9*unit;C.stroke();
          const inset=points.map(([u,w])=>plate(.86*u,.89*w));
          path(inset,true);C.strokeStyle=dark+'a0';C.lineWidth=.78*unit;C.stroke();
          stroke([plate(-.42,-.27),plate(.42,-.27)],'#ffffff77',.65*unit);
          stroke([plate(-.4,.32),plate(.4,.32)],dark+'90',.63*unit);
          for(let k=-2;k<=2;k++)stroke([plate(k*.145,-.37),plate(k*.145,.37)],'#fff8ef39',.55*unit);
          if(!hot){path(corners,true);C.fillStyle='#0516387b';C.fill()}
          const a=plate(0,-.23),b=plate(0,.23);
          stroke([a,b],'#172632',3.6*unit);
          stroke([a,b],heat>.25?'#ff9c43':'#779eb0',1.95*unit);
          if (heat>.02) {
            glow(origin,unit*10,'255,95,20',heat*.68);
            stroke([a,b],'rgba(255,228,121,'+heat+')',1.12*unit);
          }
        });
      }
      items.sort((a,b)=>a[0]-b[0]);for(const [,paint] of items)paint();
      if(paths&&hot&&run.p.cover&&run.p.rho) {
        // Outgoing specular direction k - 2 (k dot n) n for two example plates.
        for(const side of [1,-1]){
          const a=side>0?s.a:s.b,mu=sin(a);
          if(mu<.05)continue;
          const y=side>0?-3.5:3.5,z=side>0?-1.5:1.5;
          const p=proj(0,y,z),q=proj(5*(1-2*mu*mu),y-10*mu*cos(a)*side,z);
          C.globalAlpha=clamp(mu*run.p.rho/48,0,1);
          stroke([p,q],grad(p,q,['#d9fffa','#a1ffe299','#aaffff00']),1.5*unit);
          glow(p,11*unit,'224,255,242',.8);C.globalAlpha=1;
        }
      }
      // Axis triad
      const base=[30,H-38];
      for(const [v,name,color] of [[[1,0,0],'X','#efb96d'],[[0,1,0],'Y','#64dbc9'],[[0,0,1],'Z','#91baff']]){
        const p=proj(...v),dx=(p[0]-ox)/S,dy=(p[1]-oy)/S;
        stroke([base,[base[0]+dx*21,base[1]+dy*21]],color,1.3);
        C.font='10px Arial';C.textAlign='center';C.fillStyle=color;C.fillText(name,base[0]+29*dx,base[1]+29*dy+3);
      }
    }
    return {draw,reset,magnify};
  }
  return {create};
})();
