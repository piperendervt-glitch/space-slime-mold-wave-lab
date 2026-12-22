"""AL1-3. External transport proxy. The body sees local incident power and wave direction only.
mm, g, s, nN. Momentum-balanced outgoing ports, no imposed drag."""
from design import *
from scipy.spatial.transform import Rotation
from scipy.integrate import solve_ivp
X,Y=np.meshgrid(np.linspace(-24,24,16),np.linspace(-24,24,16))
XY=np.stack([X.ravel(),Y.ravel()],1)
def ports(u,xy,gain,anis,eta=.56,frequency=60,pol=0):
 # Hypothesis: angle-selective diffraction and local opposing ramps; closed ports specular.
 v=(1-eta)*u[:2]-xy*np.array([gain,gain*anis])*(60/frequency)
 z2=1-(v*v).sum(1);open_=z2>0
 out=np.c_[v,np.sign(u[2])*np.sqrt(np.maximum(z2,0))]
 refl=u*[1,1,-1]
 A=.04;R0=.06+.03*np.sin(pol)**2
 T=(1-A-R0)*open_[:,None]
 mean=T*out+(1-A-T)*refl
 return K*(u-mean)
def loads(state,gain=.019,anis=1.55,arm=7.,com=0.,power=1.,az=0.,beam=(0,0),freq=60,pol=0.,shadow=False,reverse=False,detail=False):
 rot=Rotation.from_quat(state[6:10]).as_matrix()
 local=np.c_[XY[:,0]-com,XY[:,1],np.full(len(XY),arm)]
 r=state[:3]+local@rot.T
 u=np.array([np.sin(az),0,np.cos(az)*(-1 if reverse else 1)])
 incoming=rot.T@u
 # ellipse transverse to the lab wave, geometric spreading
 sx=10*np.hypot(1,r[:,2]/140);sy=.64*sx
 dx=(r[:,0]-beam[0])*u[2]-r[:,2]*u[0]
 W=power*abs(incoming[2])*3.2**2/(2*np.pi*sx*sy)*np.exp(-.5*((dx/sx)**2+((r[:,1]-beam[1])/sy)**2))
 if shadow:W[r[:,0]>0]=0
 W*=min(1,power/max(1e-30,W.sum()))
 dF=W[:,None]*ports(incoming,XY,gain,anis,frequency=freq,pol=pol)
 Fb=dF.sum(0); torque=np.cross(local,dF).sum(0)
 if detail:return rot@Fb,torque,W.sum(),(local.T@dF[:,2])/Fb[2] if abs(Fb[2])>1e-10 else np.zeros(3),dF
 return rot@Fb,torque
state0=np.r_[np.zeros(6),0.,0,0,1,np.zeros(3)]
def experiment2():
 rows=[]
 for angle in range(-90,91,2):
  for power,freq,pol in [(1,60,0),(.5,57,90),(1,64,45)]:
   f,M,P,_,_=loads(state0,az=np.radians(angle),power=power,freq=freq,pol=np.radians(pol),detail=True)
   if abs(angle)==90:assert P<1e-12
   rows.append(dict(angle_deg=angle,power_W=power,GHz=freq,pol_deg=pol,captured_W=P,Fx=f[0],Fy=f[1],Fz=f[2],Ty=M[1]))
 table('E2-angle',rows)
 rows=[]
 for axis in range(2):
  for mm in range(-14,15):
   s=state0.copy();s[axis]=mm
   f,M,P,_,_=loads(s,detail=True)
   assert (mm==0 and abs(f[axis])<1e-12) or f[axis]*mm<0
   rows.append(dict(axis='xy'[axis],mm=mm,intercept_W=P,Fx=f[0],Fy=f[1],Fz=f[2],Tx=M[0],Ty=M[1],Tz=M[2]))
 table('E2-xy',rows)
 rows=[]
 # same local body, independent sources add incoherently. Coherent phases tested by legacy steer.
 for t in np.arange(0,601,10):
  v=4*np.sin(2*np.pi*t/600)
  for name,sources in dict(fixed=[{}],spot=[dict(beam=(v,0))],source=[dict(az=-np.arctan2(v,75))],
   blink=[dict(power=float(t%120<60))],pair=[dict(power=.5,az=a) for a in (-.2,.2)],
   opposed=[dict(power=.5,reverse=r) for r in (False,True)],shadow=[dict(shadow=True)],
   reflected_path=[dict(power=.7),dict(power=.21,reverse=True,az=.24)]).items():
   ft=np.sum([np.r_[tuple(loads(state0,**kw))] for kw in sources],axis=0)
   rows.append(dict(mode=name,t_s=t,Fx=ft[0],Fy=ft[1],Fz=ft[2],Tx=ft[3],Ty=ft[4],Tz=ft[5]))
 table('AL1-source',rows)
 # two-axis independently integrated validation with direct quadrature table interpolation
 from scipy.interpolate import RegularGridInterpolator
 g=np.arange(-28.,28.1,2);vals=np.zeros((len(g),len(g),2))
 for i,x in enumerate(g):
  for j,y in enumerate(g):
   a=state0.copy();a[:2]=x,y;vals[i,j]=loads(a)[0][:2]
 interp=RegularGridInterpolator((g,g),vals)
 rng=np.random.default_rng(622);errors=[]
 for xy in rng.uniform(-15,15,(100,2)):
  a=state0.copy();a[:2]=xy;errors.append(np.linalg.norm(interp(xy)-loads(a)[0][:2]))
 print('Interpolation max nN',max(errors))
 metrics=[];plots={}
 for seed in [603,693]:
  B=np.random.default_rng(seed).uniform(-3,3,(7,128,2));B[0]=0
  np.save(R/f'E2-path-{seed}.npy',B)
  for sec in [120,600,1500,2400]:
   dt=sec/300;P=np.zeros((2,128,2));V=P.copy();A=P.copy()
   hit=np.zeros(P.shape[:2]);out=hit.copy();back=hit.copy();prev=np.ones_like(hit,bool);sq=hit.copy();record=[]
   for leg in range(6):
    for it in range(1,301):
     beam=B[leg]+it/300*(B[leg+1]-B[leg])
     P+=dt*(V+.5*dt*A);errs=P-beam;an=A.copy()
     an[1]=1e-4*interp(errs[1]);V+=.5*dt*(an+A);A=an
     dist=np.linalg.norm(errs,axis=2);valid=dist<=2;hit+=valid;out+=prev&~valid;back+=~prev&valid;prev=valid;sq+=dist**2
     if it%3==0:record.append([(leg*300+it)*dt,*P[1,0],*beam[0],*A[1,0]*1e4])
   if seed==693:plots[str(sec)]=record
   for i,body in enumerate(['transparent','opposed']):
    metrics.append(dict(seed=seed,split='train' if seed==603 else 'validation',body=body,sec=sec,duration=6*sec,mean_speed_mm_s=np.linalg.norm(np.diff(B,axis=0),axis=-1).mean()/sec,inside_pct=hit[i].mean()/18,rms_mm=np.sqrt(sq[i].mean()/1800),exits=out[i].mean(),reentries=back[i].mean()))
 table('E2-tracks',metrics);save('tracking',plots)
def integrate(angles=(4,-5,6),offset=(2,-1),omega=(0,0,0),mass=10,ratio=1,step=4,duration=3000,kick=True,**kw):
 I=np.array([220.,220.*ratio,428.])*mass
 state=state0.copy();state[:2]=offset;state[6:10]=Rotation.from_euler('xyz',angles,degrees=True).as_quat();state[10:]=omega
 def rhs(t,s):
  f,T=loads(s,**kw)
  x,y,z,r=s[6:10];u,v,w=s[10:]
  return np.r_[s[3:6],f*.001/mass,.5*np.array([r*u+y*w-z*v,r*v+z*u-x*w,r*w+x*v-y*u,-x*u-y*v-z*w]),(T*.001-np.cross(s[10:],I*s[10:]))/I]
 times=np.arange(0,duration+step/2,step)
 data=[];summary=[]
 for t in times:
  if kick and t==600:state[10:]+=np.array([.00018,-.00012,.00015])
  f,T,P,cp,_=loads(state,detail=True,**kw)
  ang=Rotation.from_quat(state[6:10]).as_euler('xyz',degrees=True)
  data.append([t,*state,*ang,*f,*T,P,*cp])
  a=rhs(t,state);b=rhs(t+step/2,state+step*a/2);c=rhs(t+step/2,state+step*b/2);d=rhs(t+step,state+step*c)
  state+=step*(a+2*b+2*c+d)/6
  state[6:10]/=np.linalg.norm(state[6:10])
 return np.array(data)
def attitude():
 rows=[]
 # Search optical arm and spatial anisotropy via local torque slopes, no velocity feedback.
 for arm in [-7,0,4,7,10]:
  for anis in [.7,1,1.55,1.8]:
   slopes=[]
   for axis in np.eye(3):
    s=state0.copy();s[6:10]=Rotation.from_rotvec(axis*.001).as_quat()
    slopes.append(loads(s,arm=arm,anis=anis)[1]@axis/.001)
   rows.append(dict(arm=arm,anis=anis,Tx_per_rad=slopes[0],Ty_per_rad=slopes[1],Tz_per_rad=slopes[2],worst=max(slopes)))
 table('E3-search',rows);best=min(rows,key=lambda x:x['worst']);print('torque search',best)
 models=[{},dict(arm=best['arm'],anis=best['anis']),dict(arm=-7.),dict(com=2.,ratio=1.3),dict(power=.5,beam=(2,-3)),dict(offset=(0,0),omega=(.0002,0,0)),dict(kick=False,duration=12000)]
 rows=[];replays={}
 for i,params in enumerate(models):
  a=integrate(**params)
  b=integrate(**params,step=2)
  err=np.linalg.norm(a[:,1:4]-b[::2,1:4],axis=1).max()
  if i in (0,1,2,3):replays[str(i)]=b[::2].tolist()
  for j,name in enumerate('xyz'):
   theta=b[:,14+j];idx=np.flatnonzero(np.diff(np.signbit(theta)))+1
   within=(abs(theta)<1)&(b[:,0]>600)
   rows.append(dict(test=i,params=str(params),axis=name,crossings=len(idx),first_zero_s=b[idx[0],0] if len(idx) else '',period_s=b[idx[2],0]-b[idx[0],0] if len(idx)>2 else '',
    max_abs_deg=max(abs(theta)),opposite_peak_deg=max(0,max(-theta*np.sign(theta[0]))),return_after_kick_s=b[within,0][0]-600 if np.any(within) else '',
    within_1deg_after600_pct=100*within.sum()/(b[:,0]>600).sum(),last_deg=theta[-1],max_rate_rad_s=max(abs(b[:,11+j])),
    end_z_mm=b[-1,3],max_step_delta_mm=err,tail_peak_deg=max(abs(theta[-len(theta)//5:]))))
  print('6DOF',i,'max Δ mm',err,'final degrees',a[-1,14:17])
  if i==0:
   np.savetxt(R/'E3-flight.csv',b,delimiter=',',header='s,x,y,z,vx,vy,vz,qx,qy,qz,qw,wx,wy,wz,roll,pitch,yaw,Fx,Fy,Fz,Tx,Ty,Tz,intercept_W,cpx,cpy,cpz',comments='')
 unforced=integrate(power=0,kick=False,omega=(.001,-.002,.001),duration=400)
 H=Rotation.from_quat(unforced[:,7:11]).apply(unforced[:,11:14]*[2200,2200,4280])
 assert abs(H-H[0]).max()<1e-7
 table('E3-metrics',rows);save('attitude',replays)
if __name__=='__main__':experiment2();attitude()
