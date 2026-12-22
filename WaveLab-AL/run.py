"""Rebuild from archived inputs, or recompute, with each failure propagated to the caller."""
from pathlib import Path
import os,sys,subprocess,platform,json
from importlib.metadata import version
os.chdir(Path(__file__).resolve().parent)
os.environ.update(OPENBLAS_NUM_THREADS='1',PYTHONUTF8='1')
def job(name,log):
 print(name,flush=True)
 with open('results/'+log+'.txt','w',encoding='utf8') as out:
  p=subprocess.run([sys.executable,'-u',name+'.py'],stdout=out,stderr=subprocess.STDOUT)
 if p.returncode:raise RuntimeError('See results/'+log+'.txt')
def run():
 if '--env' in sys.argv:
  print(platform.platform(),sys.version)
  for lib in ['numpy','scipy','torch','numba','playwright']:print(lib,version(lib))
  for args in [['node','-v'],['ffmpeg','-version'],['nvidia-smi','--query-gpu=name,driver_version,memory.total','--format=csv']]:
   print(subprocess.check_output(args).decode('utf8','replace').splitlines()[:2])
  return
 if '--full' in sys.argv:
  for name,log in [('baseline','baseline'),('design','design'),('em/external','gpu'),('em/refine','refine'),('motion','motion'),('em/cross','cross'),('thermal','thermal'),('solar','solar'),('life','life'),('coupled','coupled'),('manufacture','print')]:
   job(name,log)
 elif '--cpu' in sys.argv:
  for name in ['baseline','motion','thermal','solar','life','coupled','manufacture']:job(name,name)
 for name in ['verify','build']:subprocess.run([sys.executable,name+'.py'],check=True)
 if '--ui' in sys.argv:job('qa','ui');job('regression','regression')
 if '--film' in sys.argv:job('film','film')
if __name__=='__main__':run()
