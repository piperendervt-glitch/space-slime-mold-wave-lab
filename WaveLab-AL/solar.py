"""AL7/E5. 2-D heliocentric propagator. SI. Optical grating design independent from 60 GHz.
No actuator mass model. All sun-facing attitudes imposed. Fixed local tangent uses a specified north,
not knowledge of orbit direction. Mechanical work deducted from escaping optical energy to first order."""
from design import *
from numba import njit
from math import sqrt,sin,cos,tanh,hypot
AU=149597870700.;GM=1.32712440041279419e20;c=299792458.;yr=365.25*86400
labels=['off','mirror','pro','retro','fixed','optical','thermal','ideal_hot','history','blind']
def optics():
 # Wavelength in microns, 5772 K blackbody quadrature. Incoherent between bands and polarizations.
 lam=np.geomspace(.2,10,80);w=np.gradient(lam)/(lam**5*np.expm1(14387.77/(5772*lam)));w/=sum(w)
 l=np.repeat(lam,2)[:,None];p=np.tile([-.012,.012],len(lam))[:,None];weight=np.repeat(w/2,2)
 n=1.48+.012/l**2+p; order=l*np.fft.fftfreq(8,.25);z=np.sqrt(np.maximum(0,1-order**2))
 phase=np.exp(2j*np.pi*z*3.5/l)*(z>0)
 def model(x):
  u=np.ones((len(l),8),complex)/np.sqrt(8)
  for j,h in enumerate(x.reshape(-1,8)):
   if j:u=np.fft.ifft(spec*phase,norm='ortho')
   spec=np.fft.fft(u*np.exp(2j*np.pi*(n-1)*h/l),norm='ortho')
  ports=abs(spec)**2*(z>0);a=.22+.05*np.exp(-((l[:,0]-.5)/.3)**2)
  r=.07+.01*(l[:,0]<.4);T=1-a-r
  tr=T*ports.sum(1);sc=T-tr
  # assign unresolved fraction to zero-mean symmetric scattering.
  return np.array([1+r-T*(ports*z).sum(1),-T*(ports*order).sum(1),a,r,tr,sc]).T
 h=np.linspace(1.2,0,8);x=np.r_[.6*h,.6*h]
 def loss(x):
  m=weight@model(x);return -m[1]+.075*m[0]
 res=minimize(loss,x,bounds=[(0,1.8)]*16,method='L-BFGS-B',options={'maxiter':80})
 steady=weight@model(h);optimized=weight@model(res.x)
 assert abs(optimized[2:].sum()-1)<1e-12 and optimized[1]>0
 table('E5-spectrum',[dict(um=l[i,0],pol=i%2,weight=weight[i],Cr=y[0],Ct=y[1],A=y[2],R=y[3],T=y[4],S=y[5]) for i,y in enumerate(model(res.x))])
 save('optical',dict(simple_um=h.tolist(),trained_um=res.x.tolist(),fixed=steady.tolist(),trained=optimized.tolist(),converged=bool(res.success)))
 return np.array([steady,optimized])
@njit
def force(x,y,u,v,mode,sgn,params,orient):
 r=hypot(x,y);ex=x/r;ey=y/r;flux=1361*(AU/r)**2
 A=0.;Cr=0.;Ct=0.;T=3.
 if mode==1:Cr=2.
 elif mode==2 or mode==3:
  Cr=2*(2/3)**1.5;Ct=sgn*4/(3*sqrt(3))*(1 if mode==2 else -1)
 elif mode>3:
  row=0 if mode==4 else 1
  Cr=params[row,0];Ct=params[row,1];A=params[row,2]
  T=(3**4+flux*A/(.8*5.670374419e-8))**.25
  if mode>=6:
   # two mirror-related orders switched by differential optical phase. Ideal/orientation-aware comparators separate.
   Ct*=sin(1.45*tanh((T-287)/6))
   if mode==7:Ct*=sgn
   if mode==8:Ct*=orient
   if mode==9:Ct=0.
 scale=flux*.0025/(c*.01)
 fx=scale*(ex*Cr-ey*Ct);fy=scale*(ey*Cr+ex*Ct)
 return -GM*ex/r**2+fx,-GM*ey/r**2+fy,T,(fx*u+fy*v)*.01,Ct,flux*A*.0025
@njit
def orbit(mode,years,hours,sgn,params):
 N=int(round(years*yr/(hours*3600)));dt=years*yr/N
 x=AU;y=0.;u=0.;v=sgn*sqrt(GM/AU)
 step=max(1,N//1000);rows=np.zeros((N//step+3,14));n=0;work=0.;orient=0.;xp=x;yp=y
 for i in range(N+1):
  r=hypot(x,y)
  if i>0 and mode==8:
   # Sign from history of Sun direction against inertial stars. Absent a reference we abstain.
   orient=np.sign(xp*y-yp*x)
  xp=x;yp=y
  ax,ay,T,W,Ct,absorb=force(x,y,u,v,mode,sgn,params,orient)
  E=.5*(u*u+v*v)-GM/r;h=x*v-y*u;a=-GM/(2*E)
  if i%step==0 or i==N or r<.18*AU:
   e=hypot(v*h/GM-x/r,-u*h/GM-y/r)
   rows[n]=np.array([i*dt/yr,x/AU,y/AU,r/AU,(a-AU)/1000,e,0. if h>0 else 180.,h,E,T,W,work,Ct,absorb])
   n+=1
  if i==N or r<.18*AU:break
  dt2=dt*.5
  u2=u+dt2*ax;v2=v+dt2*ay
  bx,by,_,W2,_,_=force(x+dt2*u,y+dt2*v,u2,v2,mode,sgn,params,orient)
  u3=u+dt2*bx;v3=v+dt2*by
  cx,cy,_,W3,_,_=force(x+dt2*u2,y+dt2*v2,u3,v3,mode,sgn,params,orient)
  u4=u+dt*cx;v4=v+dt*cy
  dx,dy,_,W4,_,_=force(x+dt*u3,y+dt*v3,u4,v4,mode,sgn,params,orient)
  x+=dt/6*(u+2*u2+2*u3+u4);y+=dt/6*(v+2*v2+2*v3+v4)
  u+=dt/6*(ax+2*bx+2*cx+dx);v+=dt/6*(ay+2*by+2*cy+dy)
  work+=dt/6*(W+2*W2+2*W3+W4)
 return rows[:n]
if __name__=='__main__':
 params=optics();print(params)
 rows=[];replays={}
 for years in [1,30,100,1000]:
  for mode,name in enumerate(labels):
   for direction in ([1,-1] if years==1 else [1]):
    step=3 if years==1 else 12
    a=orbit(mode,years,step,direction,params);b=orbit(mode,years,step/2,direction,params)
    v=b[-1]
    delta=abs(v[4]-a[-1,4]);err=(v[8]-b[0,8])*.01-v[11]
    if years==1 and mode in (2,3):assert abs(v[4]-(276777 if mode==2 else -277034))<1
    if mode==0: assert abs(v[4])<30
    rows.append(dict(mode=name,years=years,sense=direction,last_yr=v[0],limit_0p18AU=v[0]<years-1e-7,step_h=step/2,
     a_change_km=v[4],radius_AU=v[3],e=v[5],inc_deg=v[6],h_m2_s=v[7],specific_E_Jkg=v[8],T_K=v[9],work_J=v[11],
     mech_err_J=err,step_delta_km=delta))
    if direction==1:
     replays[name+str(years)]=b[::4].tolist()+[v.tolist()]
     if years==1:np.savetxt(R/('orbit-'+name+'.csv'),b,delimiter=',',header='yr,xAU,yAU,rAU,da_km,e,i_deg,h,Ekg,K,W,J,Ct,abs_W',comments='')
    print(name,direction,years,'reached',round(v[0],3),'da_km',round(v[4],4),'Δ',round(delta,5))
  table('E5-summary',rows);save('orbit',replays)
