"""Stage an independent copy, re-run the experiment suite, verify the archive."""
from pathlib import Path
import shutil,hashlib,zipfile,tempfile,subprocess as sp,os,sys
root=Path(__file__).resolve().parent
dst=Path(sys.argv[1]).resolve()
names=['LUNA60-Studio.html','LUNA60-Studio-iPhone.mp4','LUNA60-Studio-Report.md']
archive=dst/'LUNA60-Studio-Kit.zip'
assert dst!=root and not dst.is_relative_to(root)
assert all(not p.exists() for p in [archive]+[dst/name for name in names])
assert (root/'checks/studio-ui.txt').read_text(encoding='utf-8-sig').count('PASS studio')==3
assert (root/'checks/orbit-verify.txt').read_text(encoding='utf-8-sig').count('ORBIT PASS')==3
assert (root/'checks/ui-verify.txt').read_text(encoding='utf-8-sig').count('PASS')==2
assert 'PASS H264' in (root/'checks/movie-verify.txt').read_text(encoding='utf-8-sig')
data=(root/names[1]).read_bytes()
assert data.index(b'moov')<data.index(b'mdat')
def chosen(p):
 rel=p.relative_to(root)
 if not p.is_file() or '__pycache__' in rel.parts or any(t.startswith('.') for t in rel.parts):return False
 if len(rel.parts)==1:return p.name!='orbit_film.py' and p.suffix in {'.js','.html','.py','.css','.md','.in','.txt','.cjs'}
 return (rel.parts[0]=='assets' and p.suffix in {'.png','.jpg'}) or (rel.parts[0]=='em' and p.suffix in {'.py','.cu'}) or (rel.parts[0]=='checks' and p.suffix in {'.csv','.npz','.json','.txt'})
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory(prefix='luna60-check-') as work:
 stage=Path(work)/'WaveLab-Studio'
 for src in sorted(root.rglob('*')):
  if not chosen(src):continue
  new=stage/src.relative_to(root);new.parent.mkdir(exist_ok=True,parents=True);shutil.copyfile(src,new)
 log=[]
 def test(cmd):
  txt=sp.check_output(cmd,cwd=stage,env={**os.environ,'PYTHONUTF8':'1','PYTHONDONTWRITEBYTECODE':'1'},encoding='utf8')
  log.append(cmd[-1]+' '+txt.splitlines()[-1]);print(log[-1],flush=True)
 for js in ['physics-world-tests.cjs','studio-core-tests.cjs','studio-experiments.cjs','screen.cjs','mass.cjs','motion-core.test.cjs','motion-forecast.test.cjs','wave-flow-core.test.cjs']:
  test(['node',js])
 test(['node','motion-586.cjs','--check'])
 for k in ['studio-trials.json','studio-benchmark.csv','studio-trace.csv','studio-random.csv','studio-mass.csv']:
  assert digest(stage/'checks'/k)==digest(root/'checks'/k),k
  log.append('byte match '+k)
 test([sys.executable,'build.py'])
 assert digest(stage/names[0])==digest(root/names[0])
 log.append('rebuild matches '+digest(stage/names[0]))
 for qa in ['vectors_qa.py','motion_qa.py','wave_flow_qa.py']:
  test([sys.executable,qa])
 log.append('separate movie '+digest(root/names[1]))
 (stage/'checks/rebuild.txt').write_text('\n'.join(log)+'\n',encoding='utf-8')
 (stage/'SHA256SUMS.txt').write_text(''.join(digest(p)+'  '+p.relative_to(stage).as_posix()+'\n' for p in sorted(stage.rglob('*')) if p.is_file()),encoding='utf-8')
 dst.mkdir(parents=True,exist_ok=True)
 with zipfile.ZipFile(archive,'x',zipfile.ZIP_DEFLATED,compresslevel=7) as z:
  for p in sorted(stage.rglob('*')):
   if p.is_file():z.write(p,p.relative_to(stage.parent))
 with zipfile.ZipFile(archive) as z:
  assert z.testzip() is None
  for line in z.read('WaveLab-Studio/SHA256SUMS.txt').decode().splitlines():
   sha,key=line.split('  ',1)
   assert hashlib.sha256(z.read('WaveLab-Studio/'+key)).hexdigest()==sha
  print('PASS ZIP hashes, CRC and clean rebuild',len(z.namelist()),'files')
 for key in names:
  shutil.copyfile(root/key,dst/key)
  assert digest(dst/key)==digest(root/key)
 for p in dst.iterdir():print(p.name,p.stat().st_size,digest(p))
