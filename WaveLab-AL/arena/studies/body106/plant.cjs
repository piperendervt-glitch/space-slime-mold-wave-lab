'use strict';
// LUNA 60 / 106. Independent six-DOF propagator; SI internally. Optical axis +X along incoming photons.
const B=require('../scales097/model.js'), old=require('../research098/rigid101/rigid.cjs');
const genes=require('../research098/genes100.json'),mem=require('./memory.cjs');
const {T,R,V}=old,mu=4.9028e12,moon=1737400;
const {abs,hypot,sin,cos,sqrt,PI,max,min,acos}=Math,D=PI/180;
const sig=5.670374419e-8,bg4=150**4;
const names=['rX','rY','rZ','vX','vY','vZ','qw','qx','qy','qz','wx','wy','wz','Ta','Tb','Tf','a','b','E1','E2','Tweb','Tballs','webJ','memoJ','absorbedJ','radiatedJ','inputJ','passedJ','reflectedJ'];
names.push('railYp','railYm','railZp','railZm');
const size=names.length;
function make(options={}){
 const p={L_mm:4,trim:true,offset:2000,laps:80,step:2,mode:'thermal',tilt:[0,0,0],spin:[0,0,0],arm_um:0,
  dv:1,at:40,model:'full',shade:1,webFactor:1,supportK:1,cover:42,loss:.02,heatGain:1,...options};
 const G=require('./geometry.cjs').make(p);
 if(!['ideal','full','noShade','noAbsorbers','noWebTorque'].includes(p.model)||!Number.isInteger(p.laps)||p.laps<1||p.laps>300||!(p.step>=.25&&p.step<=4)||
 ![...p.tilt,...p.spin,p.dv,p.at,p.offset,p.arm_um,p.webFactor,p.supportK].every(Number.isFinite)||
 !(p.webFactor>0&&p.webFactor<=4&&p.supportK>=0&&p.supportK<=100&&p.cover>=0&&p.cover<=55))throw Error('invalid trial');
 const gene={...genes,bias:p.bias??genes.bias,span:p.span??genes.span};
 const k=B.prepare({web:genes.web*p.webFactor,route:gene.bias,cover:p.cover,alpha:15*p.heatGain});
 const ctrl=mem.create({...p,genes:gene,referenceW:1361*B.area*gene.web/100});
 const rail=p.rail||0, tau=p.railTau??700;
 if(!(Math.abs(rail)<=.14&&tau>=15&&tau<=15000))throw RangeError('rail');
 const ideal=p.model==='ideal',hardware=!ideal&&p.model!=='noAbsorbers',shade=hardware&&p.model!=='noShade';
 const L=p.L_mm/1000,co=ideal?0:G.com_mm/1000;
 const r=G.r_mm/1000,d=G.d_mm/1000,w=G.postDiameter_mm*.001,shaft=G.shaftDiameter_mm*.001;
 const C=[k.C,k.C,ideal?B.Cbase:3,.8*G.net_g,2];
 const gWeb=p.supportK*PI*w*w/max(.001,abs(L)),gBall=2*p.supportK*PI*(shaft/2)**2/max(.001,d-r);
 const inertia=ideal?[old.I[1],old.I[1],old.I[1]]:G.inertia;
 return {p,G,ctrl,k,C,inertia,ideal,hardware,shade,L,co,r,d,w,shaft,gWeb,gBall,areaBall:PI*r*r,rail,tau,
  readJ:tau*.5*.12*(1-ctrl.split)*(1-k.p.efficiency*.01*(1-p.loss))*k.webP,
  mass:ideal?B.mass:G.mass,emW:2*B.area*k.p.web*.01*.65,emB:8*PI*r*r*.65,
  eta:k.p.efficiency*.01*(1-p.loss),power:k.power};
}
// For an unresolved mesh use area-averaged occultation. Overlapping black spheres receive
// the incident light on the union of their disks, with symmetric total pressure centre.
function radiation(s,m,l,bx,by,bz,q){
 const {p,G,k,L,co,d,r,w,shaft,areaBall,hardware,shade}=m;
 const cosine=abs(bx),tilt=sqrt(max(0,by*by+bz*bz)),P=l*k.power;
 const u=min(1,d*tilt/r),overlap=2*r*r*(acos(u)-u*sqrt(max(0,1-u*u)));
 const ab=hardware?2*areaBall-overlap:0;
 const as=hardware?shaft*max(0,2*(d*tilt-r)):0;
 const ap=hardware?4*(abs(L)*w*tilt+(.25*PI*w*w)*cosine):0;
 const support=(ab+as+ap)/B.area;
 const sa=sin(s[16]),ca=cos(s[16]),sb=sin(s[17]),cb=cos(s[17]);
 const da=sa*bx+ca*by,db=sb*bx-cb*by;
 // The central plates leave the central 12.8 mm square clear. Use a uniform
 // spill estimate when the projected central ballast extends outside this hole.
 const spill=shade?min(1,max(0,(r+d*tilt-.0064*cosine)/(2*r))):0;
 const plateScale=k.baseFoil/k.power*(1-spill*min(.5,(ab+as)/B.area));
 let aa=plateScale*abs(da),bb=plateScale*abs(db);
 const gross=k.p.web*.01*cosine;
 const after=L*bx>=0;
 // Cells and mesh sample separate areas in the ideal reference. Full variant:
 // the rear mesh receives the unblocked share behind the central optics.
 let clear=1;
 if(shade){
   const obsc=(L*bx<0&&abs(L)>d+r?0:(L*bx>d+r?ab:areaBall))/B.area;
   const plateScreen=after?aa+bb:0;
   const overlapRatio=p.uniform?1:1-G.frameArea_mm2/G.webArea_mm2;
   clear=max(0,1-overlapRatio*min(1,(obsc+plateScreen)/max(.06,cosine)));
   if(!after){aa*=1-overlapRatio*k.p.web*.01;bb*=1-overlapRatio*k.p.web*.01}
 }
 const web=P*gross*clear,pa=P*aa,pb=P*bb,balls=P*ab/B.area,struts=P*(ap+as)/B.area;
 const unused=P-balls-struts-web-pa-pb;
 if(unused< -1e-10)throw Error('incident power oversubscribed');
 const rA=2*k.r*pa*da/B.c,rB=2*k.r*pb*db/B.c;
 const aA=pa*(1-k.r)/B.c,aB=pb*(1-k.r)/B.c;
 const FxA=aA*bx+rA*sa,FxB=aB*bx+rB*sb;
 const Fp=(web+balls+struts)/B.c;
 q[0]=Fp*bx+FxA+FxB;
 q[1]=(Fp+aA+aB)*by+rA*ca-rB*cb;
 q[2]=(Fp+aA+aB)*bz;
 // CoM torque of central assembly plus optional residual subarray offsets.
 const yArm=p.arm_um*1e-6;
 const moment=((p.model==='noWebTorque'?0:web*L)+P*ap/B.area*L*.5)/B.c;
 q[3]=yArm*(aB-aA)*bz;
 q[4]=co*q[2]-moment*bz;
 q[5]=moment*by-co*q[1]+yArm*(FxA-FxB);
 if(m.rail&&!p.centerLock){
   // Pairwise changes in effective optical width. The absorbed fraction gained
   // by one strip is lost by its opposite. Position of absorption changes, not power.
   const Y=.0256*m.rail*Math.tanh((s[29]-s[30])/m.readJ);
   const Z=.0256*m.rail*Math.tanh((s[31]-s[32])/m.readJ);
   q[3]+=(Y*bz-Z*by)*web/B.c;q[4]+=Z*bx*web/B.c;q[5]-=Y*bx*web/B.c;
 }
 q[6]=web;q[7]=balls;q[8]=struts+(1-k.r)*(pa+pb);
 q[9]=k.r*(pa+pb);q[10]=max(0,unused);q[11]=clear;
}
function deriv(s,m,l,d){
 const {k,ctrl,C,ideal,mass,inertia:I}=m;
 const x=s[0],y=s[1],z=s[2],w=s[6],i=s[7],j=s[8],h=s[9],u=s[10],v=s[11],o=s[12];
 const f=2/(w*w+i*i+j*j+h*h);
 const a=1-f*(j*j+h*h),b=f*(i*j-w*h),c=f*(i*h+w*j);
 const e=f*(i*j+w*h),g=1-f*(i*i+h*h),p=f*(j*h-w*i);
 const t=f*(i*h-w*j),n=f*(j*h+w*i),r=1-f*(i*i+j*j);
 const q=m.flux;
 radiation(s,m,l,a,b,c,q);
 const rr=x*x+y*y+z*z,grav=mu/(rr*sqrt(rr));
 d[0]=s[3];d[1]=s[4];d[2]=s[5];
 d[3]=-grav*x+(a*q[0]+b*q[1]+c*q[2])/mass;
 d[4]=-grav*y+(e*q[0]+g*q[1]+p*q[2])/mass;
 d[5]=-grav*z+(t*q[0]+n*q[1]+r*q[2])/mass;
 d[6]=-.5*(i*u+j*v+h*o);d[7]=.5*(w*u+j*o-h*v);
 d[8]=.5*(w*v+h*u-i*o);d[9]=.5*(w*o+i*v-j*u);
 const rx=a*x+e*y+t*z,ry=b*x+g*y+n*z,rz=c*x+p*y+r*z,G=3*grav/rr;
 d[10]=(q[3]+(I[2]-I[1])*(G*ry*rz-v*o))/I[0];
 d[11]=(q[4]+(I[0]-I[2])*(G*rx*rz-o*u))/I[1];
 d[12]=(q[5]+(I[1]-I[0])*(G*rx*ry-u*v))/I[2];
 const A=s[13],B0=s[14],F=s[15],W=s[20],H=s[21];
 const incoming=q[6],memo=ctrl.split*incoming,heat=(incoming-memo)*m.eta,ha=heat*(ctrl.route*.01),hb=heat-ha;
 const af=k.contact*(A-F),bf=k.contact*(B0-F),ab=1e-5*(A-B0);
 const wf=ideal?0:m.gWeb*(W-F),hf=ideal?0:m.gBall*(H-F);
 const ra=sig*k.ea*(A**4-bg4),rb=sig*k.ea*(B0**4-bg4),rf=sig*.0009*(F**4-bg4);
 const rw=ideal?0:sig*m.emW*(W**4-bg4),rh=ideal?0:sig*m.emB*(H**4-bg4);
 const spare=incoming-memo-heat,write=m.rail?.12*spare:0;
 const other=spare-write;
 const hy=write?Math.tanh(b/.12):0,hz=write?Math.tanh(c/.12):0;
 d[29]=write*.25*(1+hy)-s[29]/m.tau;d[30]=write*.25*(1-hy)-s[30]/m.tau;
 d[31]=write*.25*(1+hz)-s[31]/m.tau;d[32]=write*.25*(1-hz)-s[32]/m.tau;
 d[13]=(ha-af-ab-ra)/C[0];d[14]=(hb-bf+ab-rb)/C[1];
 d[15]=(q[8]+af+bf+wf+hf-rf+(ideal?other:0))/C[2];
 d[16]=(B.target(k,A)-s[16])/k.p.lag;d[17]=(B.target(k,B0)-s[17])/k.p.lag;
 const rates=ctrl.rates(s[18],s[19],incoming);
 d[18]=rates[0];d[19]=rates[1];
 d[20]=ideal?0:(other-wf-rw)/C[3];d[21]=ideal?0:(q[7]-hf-rh)/C[4];
 d[22]=incoming;d[23]=memo;d[24]=incoming+q[7]+q[8];
 d[25]=ra+rb+rf+rw+rh+(s[18]+s[19])/ctrl.tau+(s[29]+s[30]+s[31]+s[32])/m.tau;
 d[26]=l*k.power;d[27]=q[10];d[28]=q[9];
}
function rk4(m){
 const [a,b,c,d,h,temp]=Array.from({length:6},()=>new Float64Array(size));
 function step(s,dt,l,out){
  deriv(s,m,l,a);
  for(let i=0;i<size;i++)h[i]=s[i]+dt*.5*a[i];
  deriv(h,m,l,b);
  for(let i=0;i<size;i++)h[i]=s[i]+dt*.5*b[i];
  deriv(h,m,l,c);
  for(let i=0;i<size;i++)h[i]=s[i]+dt*c[i];
  deriv(h,m,l,d);
  for(let i=0;i<size;i++)out[i]=s[i]+dt/6*(a[i]+2*b[i]+2*c[i]+d[i]);
  const inv=1/sqrt(out[6]**2+out[7]**2+out[8]**2+out[9]**2);
  for(let i=6;i<=9;i++)out[i]*=inv;
 }
 const lit=s=>+(s[0]<=0||s[1]*s[1]+s[2]*s[2]>=moon**2);
 return function advance(s,t,dt){
   const l=lit(s);
   step(s,dt,l,temp);
   if(lit(temp)===l){s.set(temp);return}
   let lo=0,hi=dt;
   for(let n=0;n<34;n++){
    const mid=.5*(lo+hi);step(s,mid,l,temp);
    if(lit(temp)===l)lo=mid;else hi=mid;
   }
   const time=(lo+hi)*.5;step(s,time,l,temp);
   m.ctrl.edge(t+time,1-l,temp[18],temp[19]);
   step(temp,dt-time,1-l,s);
 };
}
function initial(m){
 const s=new Float64Array(size),a=m.p.offset/R;
 s[0]=-R*cos(a);s[1]=-R*sin(a);s[3]=V*sin(a);s[4]=-V*cos(a);
 s.set(old.axisAngle(m.p.tilt),6);s.set(m.p.spin.map(x=>x*D),10);
 s[13]=s[14]=s[15]=s[20]=s[21]=190;
 m.flux=new Float64Array(12);
 return s;
}
function energy(s,m){
 return m.C[0]*(s[13]-190)+m.C[1]*(s[14]-190)+m.C[2]*(s[15]-190)+s[18]+s[19]+m.C[3]*(s[20]-190)+m.C[4]*(s[21]-190)+s[29]+s[30]+s[31]+s[32];
}
module.exports={make,T,R,V,genes,D,names,deriv,initial,energy,rk4,radiation,size};
