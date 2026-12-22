"""Validate local standalone deliverables and verify an independent rebuild in a fresh directory."""
import sys,hashlib,subprocess as sp,shutil,tempfile,json,os,zipfile
from pathlib import Path
here=Path(__file__).resolve().parent
os.chdir(here)
dst=Path(sys.argv[1]) if len(sys.argv)>1 else here.parent/'delivery'
dst.mkdir(exist_ok=True)
n='LUNA60-WaveLab-AL.html';movie='LUNA60-AL-iPhone.mp4';report='LUNA60-AL-Report.md'
assert 'Verification completed' in Path('results/verification.txt').read_text()
assert 'PASS original Wave Design' in Path('results/regression.txt').read_text(encoding='utf8')
assert Path('results/ui.txt').read_text(encoding='utf8').count('PASS rotate')==2
assert len(list(Path('video').glob('E??.mp4')))==11
Path('stages').mkdir(exist_ok=True)
with open('results/media.txt','w') as out:
 for i,v in enumerate([Path(movie)]+sorted(Path('video').glob('E??.mp4'))):
  cmd=['ffprobe','-v','error','-show_entries','stream=codec_name,codec_tag_string,width,height,pix_fmt,profile,duration,nb_frames','-of','json',str(v)]
  data=json.loads(sp.check_output(cmd))['streams'][0]
  assert data['codec_name']=='h264' and data['pix_fmt']=='yuv420p' and data['width']==780 and data['height']==1688
  raw=v.read_bytes();assert 0<raw.index(b'moov')<raw.index(b'mdat')
  sp.run(['ffmpeg','-hide_banner','-loglevel','error','-xerror','-i',str(v),'-f','null','-'],check=True)
  print(v.name,data,hashlib.sha256(raw).hexdigest(),file=out)
  if i:
   url='../'+n+'#'+str(i)
   (Path('stages')/f'E{i:02d}.html').write_text(f'<!doctype html><html lang="ja"><meta charset="utf-8"><title>LUNA 60 / {i}</title><meta http-equiv="refresh" content="0; url={url}"><a href="{url}">実験を開く</a></html>',encoding='utf8')
def selected(p):
 if not p.is_file() or '__pycache__' in p.parts or p.suffix.lower() in {'.pyc','.log','.tmp'} or p.name==movie:return False
 if 'legacy' in p.parts and 'LunaSteer' in p.parts and p.name not in ['steer.py','restore.py']:return False
 if 'legacy' in p.parts and 'LunaCoupler' in p.parts and p.name not in ['test-rigid.cjs','rigid.js']:return False
 return p.parts[0] in ['results','legacy','em','video','stages','print'] or len(p.parts)==1 and p.suffix in {'.py','.js','.in','.css','.md','.html'}
files=[p for p in sorted(Path('.').rglob('*')) if selected(p)]
for v in [n,movie,report]:shutil.copyfile(v,dst/v)
out=dst/'LUNA60-AL-Kit.zip'
prefix=Path('LUNA60-AL')
hashes={p.as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in files}
with zipfile.ZipFile(out,'w',zipfile.ZIP_DEFLATED,compresslevel=6) as z:
 for p in files:z.write(p,prefix/p)
 z.writestr((prefix/'manifest.json').as_posix(),json.dumps(hashes,indent=2))
with tempfile.TemporaryDirectory() as td:
 with zipfile.ZipFile(out) as z:
  assert z.testzip() is None
  z.extractall(td)
 r=Path(td)/prefix
 for f,h in hashes.items():assert hashlib.sha256((r/f).read_bytes()).hexdigest()==h
 sp.run([sys.executable,'run.py'],cwd=r,check=True)
 assert (r/n).read_bytes()==Path(n).read_bytes()
 from qa import browser,sync_playwright
 with sync_playwright() as pw:
  b=browser(pw);pg=b.new_page(viewport=dict(width=390,height=844));pg.set_default_timeout(12000)
  for i in range(1,12):
   pg.goto((r/'stages'/f'E{i:02d}.html').as_uri())
   pg.wait_for_url('**/LUNA60-WaveLab-AL.html#'+str(i))
   pg.wait_for_function('window.lab && lab.status().m==='+str(i-1));assert pg.evaluate('lab.status().rows>0')
  b.close()
print('PASS extract, hashes, rerun, exact HTML and 11 entry points',len(files))
for p in dst.iterdir():print(p.name,p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest())
