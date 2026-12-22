"""AL1-3 E1. Offline learning in a truncated power-mode basis. SI except geometry in mm."""
import numpy as np, json,csv
from scipy.optimize import minimize
from pathlib import Path
R=Path('results')
L=299.792458/60; K=1e9/299792458; n=np.sqrt(2.90)
def table(name,rows):
 with (R/(name+'.csv')).open('w',encoding='utf8',newline='') as f:
  w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
def save(name,obj):
 (R/(name+'.json')).write_text(json.dumps(obj,allow_nan=False,ensure_ascii=False),encoding='utf8')
def mode(H,gap=4.8,lam=L,nt=n,angle=0,pol=0):
 # Supercell, orthogonal Fourier ports. Closed orders go to a symmetric residual channel.
 h=np.asarray(H); count=h.shape[-1]
 u=np.sin(np.radians(angle))+lam*np.fft.fftfreq(count,.8)
 z=np.sqrt(np.maximum(0,1-u*u))
 transfer=(z>0)*np.exp(2j*np.pi*z*gap/lam)
 y=np.ones(count)/np.sqrt(count)
 for i,a in enumerate(h):
  if i:y=np.fft.ifft(s*transfer,norm='ortho')
  y=y*np.exp((2j*np.pi*(nt-1)-np.pi*nt*.011)*a/lam)
  s=np.fft.fft(y,norm='ortho')
 p=abs(s)**2*(z>0)
 return np.array([np.sin(np.radians(angle))-u@p,0,np.cos(np.radians(angle))-z@p])*K,1-p.sum()
def fit():
 rng=np.random.default_rng(603)
 rows=[];best=None
 for N in (8,10,12,16):
  for gap in (4.8,6.4):
   # maximize +x, small penalties for axial recoil and unallocated power
   def score(x):
    f,d=mode(x.reshape(2,N),gap)
    return -f[0]+.16*f[2]+.6*d
   x=np.tile(np.linspace(4,.8,N),2)+rng.normal(0,.12,2*N)
   o=minimize(score,x,method='L-BFGS-B',bounds=[(.8,4)]*(2*N),options=dict(maxiter=110,ftol=1e-10))
   h=o.x.reshape(2,N)
   for key,mat in [('continuous',h),('quantized',.4*np.round(h/.4)),('binary',np.where(h>2.4,4.,.8))]:
    f,d=mode(mat,gap)
    rows.append(dict(N=N,gap_mm=gap,type=key,Fx_nN=f[0],Fz_nN=f[2],residual=d,loss=score(mat),nit=o.nit,success=o.success))
    if key=='quantized' and (best is None or score(mat)<best[0]):best=(score(mat),mat,gap)
 table('E1-fit',rows)
 _,h,gap=best
 tile=lambda x:np.take(x,np.arange(64)%len(x[0]),axis=1)
 bodies={'flat':[[.8]*64],'ramp':tile([np.linspace(4,.8,9).round(2)]).tolist(),'trained':tile(h).tolist()}
 bodies['mirror']=[v[::-1] for v in bodies['trained']]
 save('plates',dict(seed=603,period=len(h[0]),pitch=.8,gap=gap,profiles=bodies))
 rows=[]
 for key,b in bodies.items():
  a=np.array(b); f,d=mode(a,gap)
  for i,tgt in enumerate([[2,0,0],[0,2,0],[-2,0,0],[0,-2,0],[0,0,-2],[1,1,.5]]):
   angle=np.arctan2(tgt[1],tgt[0]);v=np.array([np.cos(angle)*f[0],np.sin(angle)*f[0],f[2]])
   # In-plane layout rotated for target. Tilt = 0.
   want=np.array(tgt);unit=want/np.linalg.norm(want);proj=v@unit
   rows.append(dict(body=key,target_nN=str(tgt),Fx=v[0],Fy=v[1],Fz=v[2],along_nN=proj,unwanted_nN=np.linalg.norm(v-proj*unit),
    error_deg=np.degrees(np.arccos(np.clip(proj/np.linalg.norm(v),-1,1))),residual_nN=np.linalg.norm(v-want),
    passive_min_residual_nN=max(0,np.linalg.norm(want-[0,0,K])-K),unresolved_fraction=d,
    mass_g_assuming_1p24=a.mean(1).sum()*51.2**2*.00124,accel_um_s2_at_10g=np.linalg.norm(v)*.1))
  print(key,f,d)
 table('E1-target',rows)
if __name__=='__main__':fit()
