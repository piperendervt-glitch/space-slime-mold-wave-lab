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
