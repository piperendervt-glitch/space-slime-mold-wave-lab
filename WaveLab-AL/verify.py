"""Verify saved results, independently check conservation, export comparison table. No GPU needed."""
from design import *
from zipfile import ZipFile
import struct,hashlib,tempfile,subprocess as sp,sys,shutil
def read(k):
 with (R/(k+'.csv')).open(encoding='utf8') as f:
  return list(csv.DictReader(f))
def num(d,*cols):return np.array([float(d[x]) for x in cols])
def selects(k,**q):
 return [d for d in read(k) if all(d[a]==str(b) for a,b in q.items())]
def fmt(k,v):print(k,'%.8g'%v)
def main():
 assert 'All baseline checks passed' in (R/'baseline.txt').read_text(encoding='utf8')
 assert (R/'provenance.txt').read_text().count('archive_match=True')==27
 print('Baseline OK')
 v=read('E1-validation')
 fine=[d for d in v if float(d['dx_mm'])<.15]
 assert len(fine)==4
 def force(a):return num(a,'Fx','Fy','Fz')
 a={d['body']:d for d in fine}
 assert abs(force(a['empty'])).max()<1e-4 and abs(force(a['flat'])[0])<1e-4
 assert force(a['trained'])[0]>force(a['ramp'])[0]>0
 assert abs(force(v[1])[0]+force(v[2])[0])<.001
 assert abs(float(v[1]['Ty'])+float(v[2]['Ty']))<.01
 assert abs(float(v[1]['Fx'])-float(a['trained']['Fx']))<.02
 print('E1 empty, flat, signed mirror, step and candidate checks OK')
 rows=[]
 for d in [*fine,*v[1:3],*read('E1-Maxwell')[8:9]]:
  if d['body']=='empty':continue
  f=force(d);t=num(d,'Tx','Ty','Tz')
  assert f[2]>=0 and np.linalg.norm(f)<=2*K and 0<=float(d['abs_W'])<=1
  mass=float(d['mass_g_proxy'])
  for tgt in ([1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[1,1,.5],[0,0,-1],[5,0,0]):
   phi=np.arctan2(tgt[1],tgt[0])
   c,s=np.cos(phi),np.sin(phi)
   rot=np.array([[c,-s,0],[s,c,0],[0,0,1]])
   F=rot@f;u=tgt/np.linalg.norm(tgt);tau=rot@t
   rows.append(dict(body=d['body'],dx=d['dx_mm'],source_cycles=d['cycles'],target=str(tgt),rotation_deg=np.degrees(phi),Fx=F[0],Fy=F[1],Fz=F[2],Tx=tau[0],Ty=tau[1],Tz=tau[2],along_nN_W=u@F,off_nN_W=np.linalg.norm(F-u*(u@F)),angle_deg=np.degrees(np.arccos(np.clip(u@F/np.linalg.norm(F),-1,1))),residual_nN=np.linalg.norm(tgt-F),plane_bound_nN=max(0,np.linalg.norm(np.array(tgt)-[0,0,K])-K),abs_W=d['abs_W'],mass_g=mass,along_um_s2=u@F/mass))
 table('E1-final-targets',rows)
 cross=read('E2-Maxwell')
 assert len(cross)==12 and sum(float(row['dot_nNmm'])<0 for row in cross)==10
 assert abs(float(cross[7]['Fx']))<.001
 for row in read('E2-angle'):
  if abs(float(row['angle_deg']))==90:assert float(row['captured_W'])<1e-10
  ray=np.array([np.sin(np.radians(float(row['angle_deg']))),0,np.cos(np.radians(float(row['angle_deg'])))])
  assert ray@force(row)>=-1e-9
 print('E2 all nonzero sector displacements point inward. No negative incident-axis force in angle scans.')
 q=np.loadtxt(R/'E3-flight.csv',delimiter=',',skiprows=1)
 assert abs(np.linalg.norm(q[:,7:11],axis=1)-1).max()<1e-8
 print('E3 unit quaternion OK. Local restoration does not imply convergence.')
 for k in ['fixed','instant','memory']:
  a=np.loadtxt(R/('E4-'+k+'.csv'),delimiter=',',skiprows=1)
  assert np.max(abs(a[:,5:10].sum(1)-1))<1e-12
  assert np.max(abs(np.diff(a[:,2])*12-a[:-1,-2]))<1e-9
  assert np.max(abs(np.diff(a[:,13])-a[:-1,14]+a[:-1,15]+a[:-1,16]))<1e-9
 print('E4 partition, charge and thermal differences OK')
 orb=read('E5-summary')
 assert len(orb)==50
 for name in ['off','pro','retro']:
  rows=selects('E5-summary',mode=name,years=1)
  assert abs(float(rows[0]['a_change_km'])-float(rows[1]['a_change_km']))<.1
 assert abs(float(selects('E5-summary',mode='off',years=1000)[0]['a_change_km']))<.1
 assert (selects('E5-summary',mode='retro',years=1000)[0]['limit_0p18AU']=='True')
 print('E5 year 1, year 1000 and cutoff OK')
 for row in read('E6-ledger'):
  assert abs(float(row['balance_W']))<1e-10
  if row['mode']=='mirror':assert float(row['converted_J'])==0
 residual=[]
 for row in read('E6-coupled'):
  inc,out,rad,C,T=num(row,'incident_J','escape_J','radiation_J','charge_J','min_K')
  assert float(row['balance_J_step'])<1e-10
  if row['life_s']=='31557600.0' and row['body']=='history' and row['spin']=='1' and row['dt']=='15':
   a=np.loadtxt(R/'E6-coupled-history.csv',delimiter=',',skiprows=1)
   E=inc-out-rad-float(row['work_J'])-(C-60)-12*(a[-1,5]-294)
   assert abs(E)<.01
   residual.append(E)
 assert residual;fmt('E6 annual budget closure (J)',residual[0])
 for d in read('AL8'):
  assert abs(float(d['internal_nN']))<1e-10 and float(d['absorbed_W'])<=float(d['intercept_W'])+.0001
  if d['mode']!='independent':assert float(d['intercept_W'])<1.00001
 print('AL8 illumination and internal-force closure OK')
 files=list(Path('print').glob('*.stl'));assert len(files)==8
 for stl in files:
  buf=stl.read_bytes()
  assert len(buf)==84+50*struct.unpack_from('<I',buf,80)[0]
  with ZipFile(stl.with_suffix('.3mf')) as z:assert z.testzip() is None
 print('8 STL and 8 3MF files OK')
 # Isolated synthetic metrology test. Do not add fabricated measurements to the results.
 with tempfile.TemporaryDirectory() as tmp:
  t=Path(tmp);(t/'results').mkdir()
  for k in ['manufacture.py','design.py','results/acoustic.csv']:shutil.copyfile(k,t/k)
  pred=read('acoustic')
  (t/'synthetic.csv').write_text('part,phase_deg,theta_deg,amplitude_V\n'+''.join('{},{},{},{}\n'.format(a['part'],a['phase_deg'],a['theta_deg'],2*float(a['amp'])) for a in pred))
  sp.run([sys.executable,'manufacture.py','synthetic.csv'],cwd=t,check=True)
  assert np.max(abs(np.loadtxt(t/'results/acoustic-comparison.csv',skiprows=1,delimiter=',',usecols=6)))<1e-10
 print('Acoustic CSV synthetic round trip OK')
 print('Verification completed')
if __name__=='__main__':main()

