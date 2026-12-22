"""Recompute free-space formation training, then transfer it to a solar orbit."""
import argparse, json
from pathlib import Path
import numpy as np
from build import build, ROOT
import basics,solar,robust

def run(out):
    out.mkdir(exist_ok=True,parents=True)
    stages=basics.run(out)
    print('SW11-15 complete',flush=True)
    stages+=solar.run(out)
    robust.run(out)
    data=json.dumps(dict(stages=stages),ensure_ascii=False,allow_nan=False,separators=(',',':'),
                    default=lambda x:x.item() if isinstance(x,np.generic) else x.tolist())
    (out/'results.json').write_text(data+'\n',encoding='utf8',newline='\n')
    basics.save(out,'summary.csv',[dict(stage=s['code'],name=s['name'],mode=c['mode'],passed=int(c['passed']),
        orbit=int(c['orbitOK']) if 'orbitOK' in c else '',formation=int(c['groupOK']) if 'groupOK' in c else '',
        reason=c['reason'],endpoint=c['frames'][-1]['value'],unit=s['unit']) for s in stages for c in s['cases']])
    build(out)

if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--out',type=Path,default=ROOT)
    run(args.parse_args().out)
