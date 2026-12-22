"""Reproduce SW01..10, including the controller search, in order."""
from pathlib import Path
import argparse
import json
import numpy as np
from links import MODES, limits, check
import experiments
import scale
import budget
from build import validate

ROOT=Path(__file__).resolve().parent

def native(x):
    if isinstance(x,np.generic):return x.item()
    if isinstance(x,np.ndarray):return x.tolist()
    raise TypeError(type(x))

def run(out):
    out.mkdir(exist_ok=True,parents=True)
    check()
    budget.run(out)
    stages=experiments.run(out)
    experiments.check()
    stats=scale.run(out)
    import motion
    stages.extend(motion.run(out))
    import triple
    print('SW10 三重星系',flush=True)
    stages.extend(triple.run(out))
    data=dict(stages=stages,**stats,ranges=[limits(m) for m in MODES])
    serialized=json.dumps(data,default=native,separators=(',',':'),allow_nan=False,ensure_ascii=False)
    validate(json.loads(serialized))
    (out/'results.json').write_text(serialized+'\n',encoding='utf8',newline='\n')
    results=[]
    for s in stages:
        for c in s['cases']:
            f=c['frames']
            results.append(dict(stage=f"SW{s['id']:02}",title=s['name'],mode=c['mode'],passed=int(c['passed']),
                                reason=c['reason'],metric=s['metric'],unit=s['unit'],end_s=f[-1]['t'],
                                end_value=f[-1]['value'],stats=json.dumps(c['stats'],ensure_ascii=False)))
    experiments.save(out/'summary.csv',results)
    print('Stored',len(results),'comparisons in',out,flush=True)

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=ROOT)
    run(parser.parse_args().out.resolve())
