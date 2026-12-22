/* Descendants of the open, double-sided #097 pyramid. Same membrane area,
   areal density and optics as EvoFaces. No support or hinge mass.
   fold 0..80 deg, aspect .25..4, twist -90..90 deg, cut .10.. .85.
   Before the Y twist, every mesh tiles one footprint without overlapping
   XY interiors. Mirroring Y preserves height and coating, so in-plane
   illumination leaves only Fx, Fz and pitch torque about the mass centre.
   Multiple reflections, especially in the twin and saddle, are neglected. */
const SunShapes=(()=>{
 'use strict';
 const F=typeof EvoFaces==='undefined'?require('./evoFaces.js'):EvoFaces;
 const names=Object.freeze({pyramid:'四角錐',oblique:'偏心四角錐',ridge097:'切妻型',frustum:'四角錐台',
  twin:'双峰型',saddle:'鞍型',diamond:'六角錐',wing097:'翼付き四角錐'});
 const kinds=Object.freeze(Object.keys(names));
 function build(genome={}){
  const g={...F.defaults,kind:'pyramid',cut:.45,...genome};
  if(!kinds.includes(g.kind)||!Number.isFinite(g.cut)||g.cut<.1||g.cut>.85||
     !Number.isFinite(g.fold)||g.fold<0||g.fold>80||
     !Number.isFinite(g.aspect)||g.aspect<.25||g.aspect>4)throw Error('太陽周回の形状条件を確認してください');
  if(g.kind==='pyramid')return F.build(g);
  const q=g.cut,X=Math.sqrt(g.aspect)/2,Y=.25/X,Z=Math.min(X,Y)*Math.tan(g.fold*Math.PI/180);
  const A=[-X,-Y,0],B=[X,-Y,0],C=[X,Y,0],D=[-X,Y,0],top=[0,0,Z];
  const faces=[];
  function tri(a,b,c,side){faces.push({a,b,c,side})}
  function quad(a,b,c,d,s){tri(a,b,c,s);tri(a,c,d,s)}
  function peak(ring,tip,signs=[0,1,0,-1]){
   ring.forEach((p,i)=>tri(p,ring[(i+1)%ring.length],tip,signs[i]));
  }
  switch(g.kind){
   case 'oblique': // apex offset as a fraction of half-width
    peak([A,B,C,D],[X*q,0,Z]);
    break;
   case 'ridge097':{ // ridge length as a fraction of the Y span
    const p=[0,-Y*q,Z],r=[0,Y*q,Z];
    tri(A,B,p,0);quad(B,C,r,p,1);tri(C,D,r,0);quad(D,A,p,r,-1);
    break;
   }
   case 'frustum':{ // top / base linear dimension, original side slopes
    const [a,b,c,d]=[A,B,C,D].map(([x,y])=>[q*x,q*y,(1-q)*Z]);
    quad(A,B,b,a,0);quad(B,C,c,b,1);quad(C,D,d,c,0);quad(D,A,a,d,-1);quad(a,b,c,d,0);
    break;
   }
   case 'twin':{ // both peaks share a full seam, right height = q times Z
    const a=[0,-Y,0],b=[0,Y,0];
    peak([A,a,b,D],[-X/2,0,Z/2]);peak([a,B,C,b],[X/2,0,Z*q]);
    break;
   }
   case 'saddle': // centre height between lateral valleys and end peaks
    peak([A,[0,-Y,Z],B,C,[0,Y,Z],D],[0,0,Z*q],[-1,1,1,1,-1,-1]);
    break;
   case 'diamond': // width at the Y ends relative to width at the waist
    peak([[-q*X,-Y,0],[q*X,-Y,0],[X,0,0],[q*X,Y,0],[-q*X,Y,0],[-X,0,0]],top,[0,1,1,0,-1,-1]);
    break;
   case 'wing097':{ // lateral flaps extend q times the half-width
    const x=X*(1+q);
    peak([A,B,C,D],top);
    quad(B,[x,-Y,0],[x,Y,0],C,1);quad(D,[-x,Y,0],[-x,-Y,0],A,-1);
    break;
   }
  }
  let area=0;
  for(const {a,b,c} of faces){
   const [x,y,z]=b.map((v,i)=>v-a[i]),[u,v,w]=c.map((s,i)=>s-a[i]);
   area+=.5*Math.hypot(y*w-z*v,z*u-x*w,x*v-y*u);
  }
  // EvoFaces keeps arbitrary mesh dimensions in metres. Scale once here,
  // before it evaluates centre of mass, inertia, optical normals and twist.
  const k=.0512/Math.sqrt(area),point=p=>p.map(x=>k*x);
  const body=F.build({...g,kind:'mesh',faces:faces.map(({a,b,c,side})=>({a:point(a),b:point(b),c:point(c),side}))});
  body.kind=g.kind;
  return body;
 }
 return {names,kinds,build};
})();
if(typeof module!=='undefined')module.exports=SunShapes;
