"""Extend the AL27-29 finalist trials. No new design selection or force."""
import argparse
from concurrent.futures import ThreadPoolExecutor
import csv
import json
from pathlib import Path
import numpy as np
from body import tables
from gravity import YEAR, _trial, KEYS, SCALES

ROOT=Path(__file__).resolve().parent


def experiment(folder):
    folder.mkdir(exist_ok=True,parents=True)
    source=folder/'results.json'
    if not source.is_file():
        source=ROOT/'results.json'
    chosen={s['id']:s for s in json.loads(source.read_text(encoding='utf8'))['stages']}
    tab=tables()

    def extend(cfg):
        stage,case,period=cfg
        s=chosen[stage]
        g=np.asarray(s['genes'],float)
        unit,span,dt=('h',3600.,2.) if stage<=28 else ('yr',YEAR,60.)
        seconds=period*span
        stats,_=_trial(stage,g,tab,SCALES[case],seconds,round(seconds/dt),0)
        m=dict(zip(KEYS,stats))
        assert np.isfinite(stats).all()
        original=s['cases'][case]
        # Each horizon is rerun from exactly the same initial state.
        if period==1:
            for k in ('peak','rms','end'):
                assert np.isclose(m[k],original['metrics'][k],atol=1e-6,rtol=1e-8)
        exited=m['last_out_s']>=0
        return dict(stage=stage,case=case,condition=original['name'],duration=period,
                    unit=unit,step_s=int(dt),limit_m=s['limit'],passed=int(not exited),
                    first_exit_s=int(m['first_exit_s']) if exited else '',
                    end_inside=int(m['end']<=s['limit']),reentries=int(m['reentries']),
                    peak_m=m['peak'],end_m=m['end'],rms_m=m['rms'],
                    first_quarter_m=m['first_quarter'],last_quarter_m=m['last_quarter'],
                    final_e=m['final_e'] if stage==29 else '')

    configs=[(stage,case,period) for stage in (27,28,29) for case in (2,3)
             for period in ((1,2,5,10) if stage==29 else (1,2,3,4))]
    with ThreadPoolExecutor(max_workers=4) as pool:
        records=list(pool.map(extend,configs))
    with (folder/'longevity.csv').open('w',encoding='utf8',newline='') as f:
        writer=csv.DictWriter(f,fieldnames=list(records[0]),lineterminator='\n')
        writer.writeheader()
        writer.writerows(records)
    print('AL27–29:',len(records),'paired duration checks')


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=ROOT)
    experiment(parser.parse_args().out.resolve())
