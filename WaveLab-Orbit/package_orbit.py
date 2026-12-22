"""Assemble the two research stages and verify them away from the working tree."""
from pathlib import Path
import shutil,hashlib,zipfile,tempfile,subprocess as sp,os,sys
root=Path(__file__).resolve().parent
dst=Path(sys.argv[1]).resolve()
dst.mkdir(parents=True,exist_ok=True)
names=['LUNA60-Orbit.html','LUNA60-Orbit-iPhone.mp4','LUNA60-Orbit-Report.md']
archive=dst/'LUNA60-Orbit-Kit.zip'
al=root.parent/'WaveLab-AL'
assert root.name=='WaveLab-Orbit' and (root/'base.html').read_bytes()==(al/'LUNA60-WaveLab-AL.html').read_bytes()
assert all(not p.exists() for p in [archive]+[dst/name for name in names])
assert 'PASS' in (root/'checks/orbit-ledger.txt').read_text(encoding='utf-8-sig')
assert (root/'checks/orbit-verify.txt').read_text(encoding='utf-8-sig').count('ORBIT PASS')==3
assert (root/'checks/ui-verify.txt').read_text(encoding='utf-8-sig').count('PASS')==2
assert (root/names[1]).read_bytes().index(b'moov')<(root/names[1]).read_bytes().index(b'mdat')
def chosen(p,folder):
 rel=p.relative_to(folder)
 if not p.is_file() or '__pycache__' in rel.parts or any(t.startswith('.') for t in rel.parts):return False
 if p.suffix.lower() in {'.log','.pyc','.tmp','.exe','.dll'}:return False
 if folder==root:
  if len(rel.parts)==1:return p.name not in ['look.py','angle.py'] and p.suffix in {'.js','.html','.py','.css','.md','.in','.txt','.cjs'}
  return rel.parts[0] in ['assets','em'] or (rel.parts[0]=='checks' and p.suffix in {'.csv','.npz','.json','.txt'})
 if 'legacy' in rel.parts and 'LunaSteer' in rel.parts and p.name not in ['steer.py','restore.py']:return False
 if 'legacy' in rel.parts and 'LunaCoupler' in rel.parts and p.name not in ['test-rigid.cjs','rigid.js']:return False
 return rel.parts[0] in ['results','legacy','em','video','stages','print'] or len(rel.parts)==1 and p.suffix in {'.py','.js','.in','.css','.md','.html'}
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
with tempfile.TemporaryDirectory(prefix='luna60-check-') as work:
 stage=Path(work)
 for folder in (root,al):
  for src in sorted(folder.rglob('*')):
   if not chosen(src,folder):continue
   new=stage/folder.name/src.relative_to(folder);new.parent.mkdir(exist_ok=True,parents=True);shutil.copyfile(src,new)
 orb=stage/root.name
 assert len(list((stage/al.name/'video').glob('E*.mp4')))==11
 def test(folder,cmd):
  txt=sp.check_output(cmd,cwd=folder,env={**os.environ,'PYTHONUTF8':'1'},encoding='utf8')
  print(cmd[-1],txt.splitlines()[-1],flush=True);return txt
 test(orb,[sys.executable,'build.py'])
 assert digest(orb/names[0])==digest(root/names[0])
 test(orb,['node','physics-world-tests.cjs'])
 test(orb,['node','orbits.cjs'])
 for k in ['orbit-5700.csv','solar-compare.csv']:assert digest(orb/'checks'/k)==digest(root/'checks'/k)
 test(stage/al.name,[sys.executable,'verify.py'])
 print('fresh stand-alone build and CSV byte match. AL verified.',flush=True)
 (stage/'README.md').write_text('# LUNA 60 3D\n\nWaveLab-Orbit/LUNA60-Orbit.html を開いてください。操作方法・数値検証は同じフォルダーの LUNA60-Orbit-Report.md にあります。WaveLab-AL フォルダーに各段階の試験・動画・造形候補を収録。最新版の通し動画 LUNA60-Orbit-iPhone.mp4 は別添です。\n',encoding='utf8')
 (stage/'SHA256.txt').write_text(''.join(digest(k)+'  '+k.relative_to(stage).as_posix()+'\n' for k in sorted(stage.rglob('*')) if k.is_file() and '__pycache__' not in k.parts and k.name!='SHA256.txt'),encoding='utf8')
 with zipfile.ZipFile(stage/'archive.zip','x',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
  for src in sorted(stage.rglob('*')):
   if src.is_file() and src.name!='archive.zip' and '__pycache__' not in src.parts:z.write(src,src.relative_to(stage).as_posix())
 with zipfile.ZipFile(stage/'archive.zip') as z:
  assert z.testzip() is None
  for line in z.read('SHA256.txt').decode('utf8').splitlines():
   sig,path=line.split('  ',1);assert sig==hashlib.sha256(z.read(path)).hexdigest()
  print('archive verified',len(z.namelist()))
 for name in names:shutil.copyfile(root/name,dst/name)
 shutil.copyfile(stage/'archive.zip',archive)
 for k in [archive]+[dst/n for n in names]:print(k.name,k.stat().st_size,digest(k))
