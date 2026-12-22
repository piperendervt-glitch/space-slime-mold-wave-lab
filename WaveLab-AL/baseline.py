import subprocess as sp,sys,shutil,tempfile
from pathlib import Path
with tempfile.TemporaryDirectory() as td,open('results/baseline.txt','w',encoding='utf8') as out:
 root=shutil.copytree('legacy',Path(td)/'legacy')
 def run(d,cmd):
  args=cmd.split() if isinstance(cmd,str) else cmd
  if args[0]=='python': args[0]=sys.executable
  p=sp.run(args,cwd=root/d,stdout=sp.PIPE,stderr=sp.STDOUT)
  print(d,args[-1][:27],p.returncode,flush=True)
  print(d,args[-1][:27],p.stdout.decode('utf8','replace'),file=out,flush=True)
  assert p.returncode==0
 for cmd in ['python build.py rebuilt.html','node physics.test.cjs','node mesh.test.cjs','node bench.cjs',['node','-e',"""const P=require('./physics.js'),s=new P({seed:1});for(let i=0;i<4096;i++)if((i%64)>=24&&(i%64)<40&&(i>>6)>=24&&(i>>6)<40)s.locks[i]=1; const a=s.mask.slice();s.step(24);let n=0;for(let i=0;i<a.length;i++)if(s.locks[i]&&a[i]===s.mask[i])n++;console.log('locked',n,'hit%',100*s.evaluate().score);if(n!==256)throw Error()"""]]:
  run('WaveLab',cmd)
 assert (root/'WaveLab/rebuilt.html').read_bytes()==(root/'WaveLab/LUNA60-WaveLab.html').read_bytes()
 run('.','node LUNA60-Solar-Orbit.js')
 run('LunaCoupler','node test-rigid.cjs')
 run('BeamTracking1D','python tracking.py')
 for script in ['steer','restore']:
  run('LunaSteer','python '+script+'.py')
 for name in ['ui','scenarios']:
  run('WaveLab','python test-'+name+'.py')
 print('All baseline checks passed',file=out)
