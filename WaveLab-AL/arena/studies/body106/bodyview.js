// Phase 106, local body coordinates in mm. Orthographic cutaway for design review.
// Axes: sunlight travels along +X, scales turn on Z hinges. Fine wires are enlarged.
const Body106=(()=>{
  'use strict';
  const {PI,sin,cos,hypot,max,min,abs,round}=Math;
  const clamp=(x,l,h)=>min(h,max(l,x));
  const mix=(a,b,f)=>a.map((v,i)=>v+(b[i]-v)*f);
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]];
  const hex=[[-.50,-.39],[-.38,-.50],[.37,-.50],[.50,-.37],[.50,.38],[.39,.50],[-.38,.50],[-.50,.37]];
  function create(canvas,changed=()=>{}){
    const c=canvas.getContext('2d'),touch=new Map();
    let az,el,zoom;
    function reset(){az=1.09;el=.335;zoom=1}
    function magnify(k){zoom=clamp(zoom*k,.48,3.8);changed()}
    reset();
    canvas.style.touchAction='none';canvas.style.cursor='grab';
    if(canvas.tabIndex<0)canvas.tabIndex=0;
    const gap=()=>{const [p,q]=touch.values();return hypot(p[0]-q[0],p[1]-q[1])};
    canvas.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);touch.set(e.pointerId,[e.clientX,e.clientY]);
      canvas.style.cursor='grabbing';
    });
    canvas.addEventListener('pointermove',e=>{
      if(!touch.has(e.pointerId))return;
      const before=touch.size===2?gap():0,[x,y]=touch.get(e.pointerId);
      touch.set(e.pointerId,[e.clientX,e.clientY]);
      if(before>1){magnify(gap()/before);return}
      az+=(e.clientX-x)*.009;el+=(e.clientY-y)*.009;
      changed();
    });
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(ev,e=>{
      touch.delete(e.pointerId);if(!touch.size)canvas.style.cursor='grab';
    });
    canvas.addEventListener('wheel',e=>{e.preventDefault();magnify(Math.exp(-e.deltaY*.0012))},{passive:false});
    canvas.addEventListener('keydown',e=>{
      const map={ArrowLeft:()=>az-=.12,ArrowRight:()=>az+=.12,ArrowUp:()=>el-=.12,ArrowDown:()=>el+=.12,
        Home:reset,'+':()=>magnify(1.12),'-':()=>magnify(1/1.12)};
      if(!Object.hasOwn(map,e.key))return;
      e.preventDefault();map[e.key]();if(e.key!=='+'&&e.key!=='-')changed();
    });
    function draw(geometry,s,options={}){
      const W=canvas.clientWidth,H=canvas.clientHeight;
      if(W<10||H<10)return;
      const dpr=min(2.5,max(1.25,window.devicePixelRatio||1)),w=round(W*dpr),h=round(H*dpr);
      if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
      c.setTransform(w/W,0,0,h/H,0,0);c.clearRect(0,0,W,H);
      c.lineJoin='round';c.lineCap='round';
      const lit=!!s.lit,labels=!!options.labels,explode=!!options.explode,rays=lit&&!!options.rays;
      const d=geometry.d_mm,rad=geometry.r_mm,L=geometry.L_mm;
      const direction=L<0?-1:1;
      const arm=explode?d+12:d,net=explode?direction*max(abs(L)+24,arm+18):L;
      const u=sin(az),v=cos(az),p=sin(el),q=cos(el);
      const raw=(x,y,z)=>[u*x+v*y,(-v*x+u*y)*p-q*z,(-v*x+u*y)*q+p*z];
      const R=25.6,bb=[];
      for(const [a,b] of corners)for(const x of [0,net])bb.push(raw(x,a*R,b*R));
      for(const x of [-arm,arm]){
        const o=raw(x,0,0);for(const [a,b] of corners)bb.push([o[0]+rad*a,o[1]+rad*b]);
      }
      const minX=min(...bb.map(a=>a[0])),maxX=max(...bb.map(a=>a[0]));
      const minY=min(...bb.map(a=>a[1])),maxY=max(...bb.map(a=>a[1]));
      const S=zoom*min((W-(labels?min(174,W*.33):38))/(maxX-minX+3),(H-min(88,H*.22))/(maxY-minY+3),
        min(W/(explode?86:62),H/71));
      const ox=(W-S*(minX+maxX))*.5,oy=(H-S*(minY+maxY))*.5;
      function P(x,y,z){const a=raw(x,y,z);return [ox+S*a[0],oy+S*a[1],a[2]]}
      const unit=clamp(S/6.5,.62,2.5),scene=[];
      const add=(depth,fn)=>scene.push({depth,fn});
      function path(points,closed=false){
        c.beginPath();c.moveTo(points[0][0],points[0][1]);
        for(let i=1;i<points.length;i++)c.lineTo(points[i][0],points[i][1]);
        if(closed)c.closePath();
      }
      function stroke(a,b,color,width=1){path([a,b]);c.strokeStyle=color;c.lineWidth=width;c.stroke()}
      function fill(points,color,rim,width=1){
        path(points,true);c.fillStyle=color;c.fill();
        if(rim){c.strokeStyle=rim;c.lineWidth=width;c.stroke()}
      }
      function disc(a,r,color){c.beginPath();c.arc(a[0],a[1],r,0,2*PI);c.fillStyle=color;c.fill()}
      function gradient(a,b,colors){
        const g=c.createLinearGradient(a[0],a[1],b[0],b[1]);
        colors.forEach((col,i)=>g.addColorStop(i/(colors.length-1),col));return g;
      }
      function light(a,r,color,k=1){
        const g=c.createRadialGradient(a[0],a[1],0,a[0],a[1],r);
        g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
        c.globalAlpha=k;disc(a,r,g);c.globalAlpha=1;
      }
      // Multi-stroke tubes are split in depth to preserve occlusion against the central sail.
      function tube(a,b,width,gold=false){
        const dx=b[0]-a[0],dy=b[1]-a[1],k=width*.5/(hypot(dx,dy)||1);
        const l=[a[0]-dy*k,a[1]+dx*k],r=[a[0]+dy*k,a[1]-dx*k];
        const bands=gold?['#5b391b','#d5923b','#fff5c9','#ac681f','#604529']:['#17374c','#5d879e','#f3feff','#9bd6e7','#3d586d','#19364d'];
        stroke(a,b,'#021321da',width+1.3*unit);stroke(a,b,gradient(l,r,bands),width);
      }
      function rod(a,b,width,gold=false){
        const parts=max(1,Math.ceil(abs(a[2]-b[2])/4));
        for(let j=0;j<parts;j++){
          const x=mix(a,b,j/parts),y=mix(a,b,(j+1)/parts);
          add((x[2]+y[2])/2,()=>tube(x,y,width,gold));
        }
      }
      function joint(A,gold=false,k=1){
        add(A[2]+.04,()=>{
          const r=unit*2.8*k;disc(A,r+.7,'#0c2332');
          disc(A,r,gradient([A[0],A[1]-r],[A[0],A[1]+r],gold?['#fff5d4','#cd8738','#4c391f']:['#fbffff','#83bdd0','#294858']));
          disc(A,r*.39,'#2c3c4a');
        });
      }
      function sphere(x){
        const a=P(x,0,0),r=rad*S;
        add(a[2]+rad*.75,()=>{
          const [cx,cy]=a;
          c.save();
          const g=c.createRadialGradient(cx-r*.4,cy-r*.52,.005*r,cx,cy,r);
          ['#fffcf6','#becfda','#eef9ff','#849caf','#30485d','#102236','#3f5365','#102032','#b1cfda'].forEach((col,i)=>g.addColorStop(i/8,col));
          disc(a,r+1,'#041424');disc(a,r,g);c.clip();
          c.beginPath();c.moveTo(cx-r,cy-r*.10);c.quadraticCurveTo(cx+r*.42,cy+r*.37,cx+r,cy-r*.33);
          c.lineTo(cx+r,cy+r);c.lineTo(cx-r,cy+r);c.closePath();
          c.fillStyle=gradient([0,cy-r*.1],[0,cy+r],['#091724','#263844','#97adbb','#637783','#13253a']);c.fill();
          const axial=-v*q,perp=hypot(u,v*p);
          if(perp>.004){
            const ex=u/perp,ey=-v*p/perp;
            const edge=(t,j)=>{
              const n=Math.sqrt(max(0,1-j*j-t*t)),xx=perp*t-axial*n;
              return [cx+r*(xx*ex-j*ey),cy+r*(xx*ey+j*ex)];
            };
            for(const g of [-.24,.24]){
              const pts=[];
              for(let j=-.96;j<=.96;j+=.032){
                const n=Math.sqrt(max(0,1-j*j-g*g));if(n*perp+g*axial>0)pts.push(edge(g,j));
              }
              if(pts.length>1){path(pts);c.strokeStyle='#263544';c.lineWidth=1.4*unit;c.stroke();
                c.strokeStyle='#ddedff';c.lineWidth=.55*unit;c.stroke()}
            }
          }
          light([cx-.4*r,cy-.52*r],.44*r,'#ffffffcb');disc([cx-r*.46,cy-r*.53],r*.053,'#fff');
          c.restore();c.beginPath();c.arc(cx,cy,r,0,2*PI);c.strokeStyle='#d9f9ffac';c.lineWidth=1.12*unit;c.stroke();
        });
      }
      function ray(a,b,reflected=false){
        const g=reflected?['#6ffff0d0','#6cffe456','#53ffeb00']:['#ffe89300','#ffd88975','#fff5bcdd'];
        stroke(a,b,gradient(a,b,g),max(.9,1.2*unit));
        const dx=b[0]-a[0],dy=b[1]-a[1],n=hypot(dx,dy);
        if(n>25){
          const f=5.7*unit/n,i=mix(a,b,reflected ? .38 : .72),j=[i[0]-dx*f,i[1]-dy*f];
          fill([i,[j[0]+dy*f*.43,j[1]-dx*f*.43],[j[0]-dy*f*.43,j[1]+dx*f*.43]],g[reflected?0:2]);
        }
      }
      // A and B are interleaved. The four central cells are reserved for the shaft.
      for(let i=0;i<8;i++)for(let j=0;j<8;j++){
        if((i===3||i===4)&&(j===3||j===4))continue;
        const y=(i-3.5)*6.4,z=(j-3.5)*6.4,A=(i+j)%2===0,sign=A?1:-1;
        const theta=A?s.a:s.b,heat=clamp(((A?s.ta:s.tb)-195)/100,0,1);
        const a=sin(theta),b=-sign*cos(theta),center=P(0,y,z);
        const point=(du,dv)=>P(b*du*3.58,y+a*du*3.58,z+dv*5.10);
        if(rays&&i===1&&[1,4,6].includes(j)){
          const start=P(-54,y,z),out=P(23*(1-2*a*a),y-46*sign*a*cos(theta),z);
          ray(start,center);if(a>.06)ray(center,out,true);
        }
        add(center[2],()=>{
          const f=sin(.46*i+1.15*j+az*2+theta)*.12;
          const g=gradient(point(-.5,-.36+f),point(.45,.36+f),A?
            ['#543316','#d7963a','#fffcc5','#e59839','#8b4c13','#f4ba61','#fff4c7','#77532c']:
            ['#143758','#60b3de','#e2ffff','#7ab9d6','#285273','#73bfdb','#e0fdff','#375578']);
          const plate=hex.map(([i,j])=>point(i,j));
          fill(plate,g,'#07131d',2.2*unit);
          c.strokeStyle=A?'#ffe0a0':'#c7edff';c.lineWidth=.84*unit;c.stroke();
          path(hex.map(([i,j])=>point(i*.83,j*.89)),true);c.strokeStyle=A?'#5936168f':'#133245b5';c.lineWidth=.8*unit;c.stroke();
          for(const n of [-.31,-.17,.17,.31])stroke(point(n,-.39),point(n,.39),'#fffcdf58',.57*unit);
          const m=point(0,-.32),l=point(0,.32);
          stroke(m,l,'#0a2133',3*unit);stroke(m,l,gradient(m,l,['#a4a797',heat>.21?'#ffa13c':'#effdff','#6c6f72']),1.57*unit);
          stroke(point(0,-.49),P(0,y,z-3.2),'#a0c3cd',1.3*unit);
          stroke(point(0,.49),P(0,y,z+3.2),'#a0c3cd',1.3*unit);
          if(heat>.15)light(center,12*unit,'#ff812ba5',heat*.86);
        });
      }
      for(let i=-4;i<=4;i++)for(let j=-4;j<=4;j++){
        if(i===0&&j===0)continue;
        const y=6.4*i,z=6.4*j,a=P(0,y,z);
        if(i<4&&(j||i!==-1))rod(a,P(0,y+6.4,z),unit*(abs(j)===4?2.95:1.17));
        if(j<4&&(i||j!==-1))rod(a,P(0,y,z+6.4),unit*(abs(i)===4?2.95:1.17));
        joint(a,false,(abs(i)===4||abs(j)===4) ? .84 : .46);
        const anchor=P(net,y,z);
        for(const [stepY,stepZ] of [[1,0],[0,1]]){
          if(i+stepY>4||j+stepZ>4)continue;
          if((i+stepY===0&&j+stepZ===0))continue;
          const target=P(net,y+6.4*stepY,z+6.4*stepZ);
          add((target[2]+anchor[2])/2,()=>{
            stroke(anchor,target,'#ffb55743',1.78*unit);
            stroke(anchor,target,(i*stepZ+j*stepY)%2?'#efbc71bb':'#ffdd94c8',max(.73,.89*unit));
            disc(anchor,1.15*unit,'#ffe6a1');
          });
        }
      }
      // Reflective glass-fibre edges and the tiny central hub.
      for(const [i,j] of corners){
        const A=P(0,R*i,R*j),B=P(net,R*i,R*j);
        if(abs(net)>.001)rod(A,B,2.88*unit);
        rod(B,P(net,-R*j,R*i),1.8*unit,true);
        joint(A,false,1.35);joint(B,true,1.03);
        rod(P(0,6.4*i,6.4*j),P(0,0,0),2.43*unit);
      }
      rod(P(-arm,0,0),P(arm,0,0),5.3*unit);
      for(const n of [1,-1]){
        rod(P(n*(arm-rad-.75),0,0),P(n*(arm-rad-1.93),0,0),7*unit,true);
        sphere(n*arm);
      }
      joint(P(0,0,0),true,2.18);
      scene.sort((a,b)=>a.depth-b.depth);
      for(const o of scene)o.fn();
      if(!lit){c.fillStyle='#03112867';c.fillRect(0,0,W,H)}
      if(labels&&zoom<1.5){
        const size=clamp(round(W*.022),11,14),margin=clamp(W*.04,10,26);
        c.font='600 '+size+'px "Segoe UI","Yu Gothic UI",Meiryo,sans-serif';c.textBaseline='middle';
        function label(side,anchor,text,y,col){
          const wid=c.measureText(text).width,tx=side<0?margin:W-margin;
          const txEnd=tx-side*(wid+7),ty=clamp(y,48,H-49);
          const elbow=txEnd-side*min(18,W*.027);
          if(anchor[0]<0||anchor[0]>W||anchor[1]<0||anchor[1]>H)return;
          path([[txEnd,ty],[elbow,ty],anchor]);c.strokeStyle='#050f1fd0';c.lineWidth=2.4;c.stroke();
          c.strokeStyle=col;c.lineWidth=.95;c.stroke();
          disc(anchor,3.2,'#0a1b26');disc(anchor,2.1,col);
          c.textAlign=side<0?'left':'right';c.lineWidth=3;c.strokeStyle='#051122';c.strokeText(text,tx,ty);
          c.fillStyle=col;c.fillText(text,tx,ty);
        }
        const right=u*direction>=0?1:-1;
        const target=(x,top,ext)=>corners.map(([a,b])=>P(x,a*ext,b*ext))
          .sort((a,b)=>.85*top*(a[1]-b[1])+right*(x?1:-1)*(b[0]-a[0]))[0];
        const plate=target(0,1,R-3.2),web=target(net,1,R),pillar=target(net*.5,-1,R);
        label(-right,plate,'反射鱗',H*.22,'#b3e5ff');
        label(-right,P(-direction*arm,0,0),'質量球',H*.73,'#daeaf5');
        label(right,web,'受光網',H*.24,'#ffda90');
        if(abs(net)>.02)label(right,pillar,'支柱',H*.73,'#a8e0e5');
      }
    }
    return {draw,reset,magnify};
  }
  return {create};
})();
