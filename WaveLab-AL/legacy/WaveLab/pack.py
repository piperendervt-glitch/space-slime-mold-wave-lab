from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import subprocess, sys, shutil,tempfile, hashlib
h=Path(__file__).resolve().parent
dest=h.parent.parent/'outputs'
dest.mkdir(exist_ok=True)
files=['README.md','LUNA60-External.html','LUNA60-WaveLab.html','build.py','index.in','ui.css','three.min.js','LICENSE-Three.txt','scene.js','recoil.css','recoil.js','recoil-ui.js','sketch.js','external.js','beam-view.js','external-ui.js','external.css','bench-motion.js','bench-motion.test.cjs','bench-motion-bench.cjs','bench-motion-results.csv','bench-presets.js','bench-presets.test.cjs','design-search.cjs','design-search-results.csv','preset-motion.cjs','preset-motion.csv','bench-ui.js','bench.css','illumination.test.cjs','sketch.test.cjs','external.test.cjs','external-bench.cjs','external-results.csv','recoil.test.cjs','patterns.test.cjs','direction.test.cjs','recoil-bench.cjs','recoil-results.csv','mesh.js','physics.js','app.js','mesh.test.cjs','physics.test.cjs','test-ui.py','test-scenarios.py','bench.cjs','preview.py']+[str(v.relative_to(h)) for v in sorted((h/'examples').iterdir()) if v.suffix in ['.json','.csv']]
out=dest/'LUNA60-WaveLab-Kit.zip'
with ZipFile(out,'w',ZIP_DEFLATED,compresslevel=8) as z:
 for f in files:z.write(h/f,Path('LUNA60-WaveLab')/f)
with tempfile.TemporaryDirectory() as d:
 with ZipFile(out) as z:
  assert z.testzip() is None
  z.extractall(d)
 tmp=Path(d)/'LUNA60-WaveLab'
 subprocess.run([sys.executable,'build.py','rebuilt.html'],cwd=tmp,check=True)
 assert (tmp/'rebuilt.html').read_bytes()==(h/'LUNA60-WaveLab.html').read_bytes()
 for t in ['physics.test.cjs','mesh.test.cjs','patterns.test.cjs','direction.test.cjs','recoil.test.cjs','external.test.cjs','sketch.test.cjs','illumination.test.cjs','bench-motion.test.cjs','bench-presets.test.cjs']:
  subprocess.run(['node',t],cwd=tmp,check=True)
for f in ['LUNA60-WaveLab.html','LUNA60-WaveLab-iPhone.mp4']:
 if (h/f).exists():shutil.copyfile(h/f,dest/f)
for p in dest.glob('LUNA60-WaveLab*'):
 print(p.name,p.stat().st_size,hashlib.sha256(p.read_bytes()).hexdigest())

