"""External 60 GHz illumination. Reuse LunaCoupler's Yee update and staggered interpolation.
The current sheet is OUTSIDE both integration boxes. Compare against a separate vacuum run."""
import math,time,csv,json,sys
import numpy as np,torch,ctypes as C
from pathlib import Path
from solve import compile_kernels
R=Path(__file__).resolve().parents[1]/'results'
D=json.loads((R/'plates.json').read_text())
def solve(d=.4,padmm=5.6,cycles=56,courant=.56,names=('empty','flat','ramp','trained','mirror'),offset=(0.,0.),radial=False):
 start=time.time()
 m=lambda mm:round(mm/d)
 pad=m(padmm); nx=ny=2*(m(30.4)+pad)+1;nz=m(35.2)+2*pad+1
 zero=np.array([nx//2,ny//2,m(12)+pad]);nper=math.ceil(299.792458/60/(d*courant));s=299.792458/60/(d*nper);w=2*np.pi/nper
 bind,close=compile_kernels(dict(NX=nx,NY=ny,NZ=nz,IP=zero[2]-m(8),KP=1))
 gpu=lambda x: torch.as_tensor(x,dtype=torch.float32,device='cuda').contiguous()
 def absorb(N,offset):
  q=np.arange(N)+offset
  return gpu(np.exp(-40*s*np.maximum(0,1-np.minimum(q,N-1-q)/pad)**3/pad))
 ea,ha=[[absorb(N,o) for N in (nx,ny,nz)] for o in (0,.5)]
 x=(np.arange(nx)-nx//2)*d;y=x+.5*d;z=(np.arange(nz)-zero[2]+.5)*d
 src=gpu(np.exp(-.5*(((x[None,:]+offset[0])/10)**2+((y[:,None]+offset[1])/10)**2)))
 shape=(3,nz,ny,nx);e=torch.zeros(shape,device='cuda');h=torch.zeros_like(e)
 occ=torch.zeros_like(e,dtype=torch.uint8)
 frac=np.arange(5)*.25;er=1+1.9*frac;damp=.5*w*.011*2.9*frac/er
 aa=gpu((1-damp)/(1+damp));bb=gpu(s/er/(1+damp))
 A=C.c_float();cc=C.c_float();ss=C.c_float()
 mag=bind('magnet',[h,e,*ha],ny,nz,C.c_float(s));ele=bind('electric',[e,h,*ea,occ,aa,bb,src],ny,nz,A)
 faces=[];points=[];num=0
 for ib,bnd in enumerate([((-26.8,26.8),(-26.8,26.8),(-2,12)),((-28.4,28.4),(-28.4,28.4),(-4,14.4))]):
  for i in range(3):
   j,k=(i+1)%3,(i+2)%3
   v=lambda l:np.arange(m(bnd[l][0]),m(bnd[l][1])+1)
   b,c=np.meshgrid(v(j),v(k))
   weights=np.ones(b.shape)*d*d;weights[[0,-1]]*=.5;weights[:,[0,-1]]*=.5
   for side in (0,1):
    pos=np.zeros((b.size,3),int);pos[:,i]=m(bnd[i][side]);pos[:,j]=b.ravel();pos[:,k]=c.ravel()
    points.append(pos);faces.append((ib,i,side*2-1,slice(num,num+b.size),weights.ravel()))
    num+=b.size
 # central slice for playback
 xx,zz=np.meshgrid(np.arange(-m(28),m(28)+1,m(.4)),np.arange(-m(7.2),m(20)+1,m(.4)))
 points.append(np.c_[xx.ravel(),np.zeros(xx.size,int),zz.ravel()])
 xyz=np.concatenate(points);idx=(xyz+zero)@np.array([1,nx,nx*ny])
 q=torch.as_tensor(idx,device='cuda',dtype=torch.int32)
 sur=torch.zeros((2,2,6,len(idx)),device='cuda')
 sensors=[bind('surface',[e,h,q,a],(len(idx)+nx-1)//nx,1,C.c_int(len(idx)),cc,ss) for a in sur]
 def integrate(U,origin):
  f=np.zeros((2,3));tau=f.copy();power=np.zeros(2);pin=0
  for ib,i,sign,sl,W in faces:
   v=U[:,sl].T.astype(complex);E,H=v[:,:3],v[:,3:]
   p=.5*np.cross(E,H.conj()).real[:,i]@W
   power[ib]+=sign*p
   if i==2 and sign==-1 and ib==0:pin=p
   t=.5*(E*E[:,i,None].conj()+H*H[:,i,None].conj()).real
   t[:,i]-=.25*(abs(v)**2).sum(1)
   t*=sign*W[:,None]; f[ib]+=t.sum(0)
   tau[ib]+=np.cross(xyz[sl]*d-origin,t).sum(0)
  return f,tau,power,pin
 results=[]
 for name in names:
  t0=time.time()
  e.zero_();h.zero_();sur.zero_()
  mat=np.zeros(shape[1:],np.uint8)
  inside=np.abs(y)<25.6
  for layer,H in enumerate(D['profiles'].get(name,[])):
   height=np.zeros(nx);height[inside]=np.repeat(H,m(.8))
   if radial:
    X,Y=np.meshgrid(y,y)
    H2=np.repeat(H,m(.8))[np.clip(np.floor(np.maximum(abs(X),abs(Y))/d).astype(int),0,m(51.2)-1)]
    H2*=inside[None,:]&inside[:,None]
    mat|=((z[:,None,None]>=layer*D['gap'])&(z[:,None,None]<layer*D['gap']+H2[None,:,:])).astype('uint8')
    continue
   mat[:,inside,:]|=((z[:,None,None]>=layer*D['gap'])&(z[:,None,None]<(layer*D['gap']+height)[None,None,:])&(height[None,None,:]>0)).astype(np.uint8)
  # spacer rails at both y edges span the gap from the first surface
  if name in ('trained','mirror'):
   mat|=((z[:,None,None]>=0)&(z[:,None,None]<D['gap'])&((abs(y[:,None])>=24.8)&inside[:,None]&inside[None,:])).astype('uint8')
  origin=np.array([np.sum(y*mat.sum((0,1))),np.sum(y*mat.sum((0,2))),np.sum(z*mat.sum((1,2)))])/max(1,mat.sum())
  vox=torch.as_tensor(mat,device='cuda')
  for comp,(u,v) in enumerate([(0,1),(0,2),(1,2)]):
   two=vox+torch.roll(vox,1,u);occ[comp]=two+torch.roll(two,1,v)
  for it in range(nper*cycles):
   ph=w*(it+1);A.value=math.sin(.5*math.pi*min(1.,(it+1)/(nper*8)))**2*math.cos(ph)
   mag();ele()
   left=nper*cycles-it
   if left<=12*nper:
    cc.value=2*math.cos(ph)/(6*nper);ss.value=-2*math.sin(ph)/(6*nper)
    sensors[int(left<=6*nper)]()
  torch.cuda.synchronize()
  raw=sur.cpu().numpy();U=raw[:,0]+1j*raw[:,1];U[:,3:]*=np.exp(.5j*w)
  assert np.isfinite(U).all()
  f,tau,p,pin=integrate(U[1],origin);f0=integrate(U[0],origin)[0]
  if name=='empty':ref=pin;empty=f.copy()
  scale=1e9/299792458/ref
  assert ref>0 and np.max(abs(f*scale))<7
  # report raw integral, no subtraction
  row=dict(body=name,dx_mm=d,sponge_mm=padmm,cycles=cycles,steps_per_period=nper,CFL=s,cells=nx*ny*nz,
   mass_g_proxy=mat.sum()*d**3*.00124,comX=origin[0],comY=origin[1],comZ=origin[2],Fx=f[0,0]*scale,Fy=f[0,1]*scale,Fz=f[0,2]*scale,
   Tx=tau[0,0]*scale,Ty=tau[0,1]*scale,Tz=tau[0,2]*scale,abs_W=-p[0]/ref,box_W=abs(p[0]-p[1])/ref,
   box_nN=np.linalg.norm(f[1]-f[0])*scale,box_nNmm=np.linalg.norm(tau[1]-tau[0])*scale,
   window_nN=np.linalg.norm(f0[0]-f[0])*scale,seconds=time.time()-t0)
  print(name,d,padmm,nper,np.round(f[0]*scale,5),'abs',round(row['abs_W'],5),'box',round(row['box_nN'],5),'time',round(row['seconds'],2),flush=True)
  results.append(row)
  if not radial and d==.2 and padmm==5.6 and courant==.56:
   field=U[1,1,num:].reshape(xx.shape);np.savez_compressed(R/(('refined-' if D.get('refined') else '')+name+'-field.npz'),Ey=field,x=xx[0]*d,z=zz[:,0]*d)
 close()
 return results
if __name__=='__main__':
 with (R/'E1-Maxwell.csv').open('w',newline='') as out:
  for k,args in enumerate([(.4,),(.2,),(.4,8.,56,.56,('empty','trained')),(.4,5.6,56,.42,('empty','trained')),(.2,5.6,84,.56,('empty','trained'))]):
   rows=solve(*args)
   if k==0:writer=csv.DictWriter(out,fieldnames=rows[0]);writer.writeheader()
   writer.writerows(rows);out.flush()

