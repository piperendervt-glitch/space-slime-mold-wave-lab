"""Export raster-aligned parts. Validate oriented two-manifoldness and signed volume. No slicer profiles."""
from design import *
from zipfile import ZipFile,ZIP_DEFLATED
from collections import Counter
import struct,sys,xml.etree.ElementTree as ET
def export(name,H,scale=(.8,.8,.4)):
 V=[];F=[];indices={}
 def idx(p):
  key=tuple(p)
  if key not in indices:indices[key]=len(V);V.append(key)
  return indices[key]
 # Emit only external voxel faces. Shared vertices even at thickness steps.
 solid=np.arange(H.max())[None,None,:]<H[:,:,None]
 for i in range(3):
  j,k=(i+1)%3,(i+2)%3
  for sg in (-1,1):
   mask=np.roll(solid,-sg,axis=i);sl=[slice(None)]*3;sl[i]=0 if sg<0 else -1;mask[tuple(sl)]=False
   for a in np.argwhere(solid&~mask):
    a[i]+=sg>0;b=a.copy();b[j]+=1;c=b.copy();c[k]+=1;d=a.copy();d[k]+=1
    A,B,C,D=map(idx,[a,b,c,d] if sg>0 else [a,d,c,b]);F.extend([(A,B,C),(A,C,D)])
 edges=Counter((p,q) for f in F for p,q in zip(f,f[1:]+f[:1]))
 assert all(v==1 and edges[q,p]==1 for (p,q),v in edges.items())
 v=np.asarray(V)*scale;tris=v[F];norm=np.cross(tris[:,1]-tris[:,0],tris[:,2]-tris[:,0])
 volume=(norm*tris[:,0]).sum()/6;assert abs(volume-H.sum()*np.prod(scale))<1e-5
 with open('print/'+name+'.stl','wb') as file:
  file.write(struct.pack('<80sI',b'LUNA60 mm',len(F)))
  for u,t in zip(norm,tris):file.write(struct.pack('<12fH',*(u/np.linalg.norm(u)),*t.ravel(),0))
 model='<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources><object id="1" type="model"><mesh><vertices>'
 model+=''.join('<vertex x="%.4f" y="%.4f" z="%.4f"/>'%tuple(x) for x in v)
 model+='</vertices><triangles>'+''.join('<triangle v1="%d" v2="%d" v3="%d"/>'%f for f in F)+'</triangles></mesh></object></resources><build><item objectid="1"/></build></model>'
 with ZipFile('print/'+name+'.3mf','w',ZIP_DEFLATED) as z:
  z.writestr('[Content_Types].xml','<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
  z.writestr('_rels/.rels','<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
  z.writestr('3D/3dmodel.model',model)
 with ZipFile('print/'+name+'.3mf') as z:
  assert z.testzip() is None
  for file in z.namelist():ET.fromstring(z.read(file))
 print(name,len(F),'faces',round(volume,3),'mm3',round(volume*.00124,5),'g')
 return volume
def parts():
 d=json.loads((R/'finalist.json').read_text());total=0
 for key in ['flat','ramp','trained']:
  for i,h in enumerate(d['profiles'][key]):
   H=np.tile(np.rint(np.array(h)/.4).astype(int)[:,None],(1,64))
   if key=='trained' and i==0:H[:,[0,-1]]=round(d['gap']/.4)
   v=export('60GHz-'+key+str(i+1),H)
   if key=='trained':total+=v
 assert abs(total*.00124-9.52066048)<1e-5
 # Four opposing sectors tested independently in em/cross.py
 ix=np.floor(np.abs(np.arange(64)-31.5)).astype(int)
 for i,h in enumerate(d['profiles']['trained']):
  H=np.rint(np.array(h)[np.maximum(ix[:,None],ix[None,:])]/.4).astype(int)
  if i==0:H[:,[0,-1]]=round(d['gap']/.4)
  export('60GHz-sectors'+str(i+1),H)
 # 40 kHz open aperture, 16 mm period, 8 mm slots, 4 mm frame
 screen=np.ones((90,70),int)*4
 for i in range(4):screen[10+20*i:20+20*i,5:65]=0
 export('40kHz-slots',screen);export('40kHz-plate',np.ones_like(screen)*4)
def acoustics():
 x=(np.arange(90)-44.5)*.8;lam=343000/40000;k=2*np.pi/lam
 slit=np.zeros(90)
 for i in range(4):slit[10+20*i:20+20*i]=1
 rows=[]
 for phase in [0,180]:
  d=np.hypot(x[:,None]-[-10,10],90.)
  U=np.sum(np.exp(1j*(k*d+np.radians([0,phase])))/d,axis=1)
  for part,mask in [('none',1.),('plate',0.),('slots',slit)]:
   for theta in range(-70,71,2):
    a=np.radians(theta);r=np.hypot(500*np.sin(a)-x,500*np.cos(a))
    val=abs(np.sum(mask*U*np.exp(1j*k*r)/r))
    rows.append(dict(part=part,phase_deg=phase,theta_deg=theta,amp=val))
 peak=max(r['amp'] for r in rows)
 for r in rows:r['amp']/=peak
 table('acoustic',rows)
 (R/'measure-template.csv').write_text('part,phase_deg,theta_deg,amplitude_V\n')
def compare(file):
 reads=list(csv.DictReader(open(file,encoding='utf-8-sig')))
 pred={(r['part'],int(r['phase_deg']),int(r['theta_deg'])):float(r['amp']) for r in csv.DictReader(open(R/'acoustic.csv'))}
 ref=max(float(r['amplitude_V']) for r in reads if r['part']=='none')
 if not np.isfinite(ref) or ref<=0:raise ValueError('include a positive reference scan')
 out=[]
 for r in reads:
  score=pred[r['part'],int(r['phase_deg']),int(r['theta_deg'])];y=float(r['amplitude_V'])/ref
  if not np.isfinite(y) or y<0:raise ValueError('Invalid amplitude')
  out.append(dict(**r,predicted=score,normalized=y,residual=y-score))
 table('acoustic-comparison',out)
 print('N / normalized RMS',len(out),np.sqrt(np.mean([r['residual']**2 for r in out])))
if __name__=='__main__':
 if len(sys.argv)>1:compare(sys.argv[1])
 else:parts();acoustics()
