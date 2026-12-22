"""Generate the spatial free-space experiments in order. No fitting on holdouts."""
from pathlib import Path
import argparse,json
import numpy as np
from scipy.spatial import ConvexHull
from build import ROOT,build
import heritage
import intro,shapes,avoid

def run(out,only_data=False):
    out.mkdir(exist_ok=True,parents=True)
    heritage.audit()
    stages=intro.run(out)
    stages+=shapes.run(out)
    heritage.checked(out/'shapes.csv', heritage.LEGACY_HASH)
    heritage.add_replays(stages[-1])
    stages.append(avoid.run(out))
    # A tilted plane can have a large Z span. Use the enclosed volume as
    # an independent measure of departure from coplanarity.
    depth=[]
    for c in stages[2]['cases']:
        for f in c['frames']:
            p=np.asarray(f['p'],float)
            centered=p-p.mean(0)
            s=np.linalg.svd(centered,compute_uv=False)
            hull=ConvexHull(p).volume if s[-1]>1.e-8 else 0.
            depth.append(dict(key=c['key'],time_s=f['t'],z_span_m=round(float(np.ptp(p[:,2])),6),
                             smallest_principal_rms_m=round(float(s[-1]/np.sqrt(len(p))),6),
                             hull_volume_m3=round(float(hull),6)))
    shapes.save(out,'depth.csv',depth)
    data=json.dumps(dict(stages=stages),ensure_ascii=False,allow_nan=False,separators=(',',':'),
                    default=lambda x:x.item() if isinstance(x,np.generic) else x.tolist())
    (out/'results.json').write_text(data+'\n',encoding='utf8',newline='\n')
    shapes.save(out,'summary.csv',[dict(stage=s['code'],name=s['name'],key=c['key'],label=c['label'],
        count=len(c['frames'][0]['p']),passed=int(c['passed']),reason=c['reason'],metric=s['metric'],
        endpoint=c['frames'][-1]['value'],unit=s['unit']) for s in stages for c in s['cases']])
    for s in stages:print(s['code'],s['name'],len(s['cases']),'replays')
    if not only_data:build(out)
    return stages

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=ROOT)
    parser.add_argument('--only-data',action='store_true')
    args=parser.parse_args()
    run(args.out,args.only_data)
