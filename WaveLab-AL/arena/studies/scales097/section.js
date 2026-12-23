// Cross section in the orbital plane. Incoming light is +X (down), +Y is right.
const SectionView = (() => {
  'use strict';
  function draw(cv,run,s,paths) {
    const c=cv.getContext('2d'), w=cv.clientWidth,h=cv.clientHeight, d=Math.min(window.devicePixelRatio||1,2.5);
    if(!w||!h)return;
    if(cv.width!==Math.round(w*d)||cv.height!==Math.round(h*d)){cv.width=Math.round(w*d);cv.height=Math.round(h*d)}
    c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);c.lineJoin='round';c.lineCap='round';
    const {p}=run, narrow=w<530, light=p.sun>0&&s.lit;
    const cx=w/2,cy=h*.52, top=narrow?80:89, bottom=h-70, R=Math.min(.142*w,(bottom-top)*.285);
    const yellow='#ffda87',cyan='#65ebd0',gray='#96b6c9';
    function line(x,y,X,Y,color,sz=1) {
      c.beginPath();c.moveTo(x,y);c.lineTo(X,Y);c.strokeStyle=color;c.lineWidth=sz;c.stroke();
    }
    function arrow(x,y,X,Y,color,sz=1.6) {
      line(x,y,X,Y,color,sz);
      const a=Math.atan2(Y-y,X-x);
      for(const i of [-1,1])line(X,Y,X-6*Math.cos(a+i*.52),Y-6*Math.sin(a+i*.52),color,sz);
    }
    function label(x,y,str,color,size=12,bold=false) {
      c.fillStyle=color;c.font=(bold?'600 ':'')+size+'px "Segoe UI", "Yu Gothic UI", sans-serif';
      c.textAlign='center';c.textBaseline='middle';c.fillText(str,x,y);
    }
    function dot(x,y,r,color) {c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill()}
    const glow=(x,y,R,col)=>{
      const a=c.createRadialGradient(x,y,0,x,y,R);
      a.addColorStop(0,col);a.addColorStop(1,'rgba(255,117,34,0)');
      c.fillStyle=a;c.fillRect(x-R,y-R,2*R,2*R);
    };
    const webY=cy+R*.84;
    if(p.web>0) {
      line(.09*w,webY,.91*w,webY,'#385971',6);
      line(.09*w,webY,.91*w,webY,'#c6e5fa',1);
      if(light&&paths)arrow(cx,top+17,cx,webY-9,yellow,2);
      dot(cx,webY,8,'#1f5368');dot(cx,webY,5,light?yellow:gray);
      if(light)glow(cx,webY,18,'#ffc15780');
      label(cx,webY+20,'集光部',gray,narrow?10:12);
    }
    label(cx,top,light?'太陽光  +X ↓':'入射光なし',light?yellow:gray,narrow?11:13,true);
    for(const side of [1,-1]){
      const a=side===1,A=a?s.a:s.b,x=cx-side*w*.253,heat=a?s.ha:s.hb,temp=a?s.ta:s.tb;
      const color=a?'#ffcb79':'#92cdff',cos=Math.cos(A),sin=Math.sin(A);
      const size=R*.91*Math.sqrt(p.cover/42);
      c.setLineDash([4,4]);line(x,cy-R*1.1,x,cy+R,gray+'69');c.setLineDash([]);
      if(p.web>0) {
        dot(x,webY,5,'#bcd4e5');
        line(x,webY,x,cy,'#25445b',7);
        line(x,webY,x,cy,gray,1.8);
        if(heat>0&&paths){
          const r=heat/Math.max(1e-12,s.ha+s.hb);
          arrow(cx-side*10,webY,x+side*6,webY,'#ffbc5e',.8+r*3);
          const u=(s.t/90)%1;
          dot((1-u)*cx+u*x,webY,1.9+r*2,'#fff8bc');
        }
      }
      if(size){
        if(light&&paths&&sin>1e-4){
          // Use the same representative point on the foil for incident and reflected rays.
          const hitX=x+side*size*.56*sin,hitY=cy-size*.56*cos;
          arrow(hitX,top,hitX,hitY-3,yellow);
          if(p.rho>0){
            const dx=-2*side*sin*cos,dy=1-2*sin*sin;
            const len=Math.min((w*.22)/Math.max(.01,Math.abs(dx)),(h*.257)/Math.max(.01,Math.abs(dy)));
            // Slight offset separates the incoming and returned lines at normal incidence.
            const x0=hitX-(sin>.997?5*side:0);
            arrow(x0,hitY,x0+dx*len,hitY+dy*len,cyan,2.1);
          }
        }
        const dx=side*sin*size,dy=-cos*size;
        line(x-dx,cy-dy,x+dx,cy+dy,'#03101e',10);
        line(x-dx,cy-dy,x+dx,cy+dy,color,6);
        line(x-dx,cy-dy,x+dx,cy+dy,'#fffef5',1.6);
        if(A>.03){
          c.beginPath();c.arc(x,cy,.38*R,-Math.PI/2,-Math.PI/2+side*A,!a);
          c.strokeStyle=color;c.lineWidth=1.5;c.stroke();
        }
        if(temp>210)glow(x,cy,R*.5,'rgba(255,102,20,'+Math.min(.8,(temp-210)/145)+')');
        dot(x,cy,8,'#081523');dot(x,cy,5,temp>215?'#ff8c38':gray);dot(x,cy,2.65,temp>215?'#fff2a0':'#d5deef');
      }
      label(x,bottom+7,(a?'A   ':'B   ')+(A/ScaleModel.rad).toFixed(1)+'°',color,narrow?15:19,true);
      label(x,bottom+28,Math.round(temp)+' K   ·   '+(heat*1000).toFixed(1)+' mW','#c9dfe9',narrow?11:13);
    }
    label(cx,h-16,'軌道面の断面模式図　 ·　 橙は加熱部、緑は反射光',gray,narrow?10:12);
  }
  return {draw};
})();
