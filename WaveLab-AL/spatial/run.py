"""Recalculate in sequence. Use isolated processes for legacy numerical modules."""
from pathlib import Path
import sys, os, json, argparse, subprocess, tempfile
from build import ROOT,collect

TASKS=('rigid','evolve','helios','stars')

def one(name,directory,path):
    import importlib
    import numpy as np
    assert name in TASKS
    mod=importlib.import_module(name)
    if name=='helios':mod.check()
    stages=mod.run(directory)
    def encode(x):
        if isinstance(x,np.ndarray):return x.tolist()
        if isinstance(x,np.generic):return x.item()
        raise TypeError(type(x))
    path.write_text(json.dumps(stages,ensure_ascii=False,allow_nan=False,default=encode,
                     separators=(',',':')),encoding='utf8',newline='\n')

def run(out):
    out=out.resolve()
    out.mkdir(parents=True,exist_ok=False)
    stages=[]
    with tempfile.TemporaryDirectory() as tmp:
        for name in TASKS:
            path=Path(tmp)/(name+'.json')
            print('Computing',name,flush=True)
            subprocess.run([sys.executable,'-u','run.py','--out',str(out),'--part',name,
                            '--temp',str(path)],cwd=ROOT,check=True,env=dict(os.environ,PYTHONUTF8='1'))
            stages+=json.loads(path.read_text('utf8'))
    assert [s['id'] for s in stages]==list(range(22,29))
    collect(out,stages)

if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--out',type=Path,required=True)
    p.add_argument('--part',choices=TASKS)
    p.add_argument('--temp',type=Path)
    a=p.parse_args()
    if a.part:one(a.part,a.out,a.temp)
    else:run(a.out)
