"""Numerical checks, matched ablations, and a direct AL32 search.
All run after selection. None of these trials are used as training feedback.
"""
import argparse,json,math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
from body import BASE, LOW, HIGH, T0, force, tables, DEG, MASS, I
from train import HERE,case_run,select,encode,env
import gravity


def audit(out):
    data=json.loads((out/'results.json').read_text(encoding='utf8'))
    tab=tables()
    chosen={r['id']:np.asarray(r['genes']) for r in data['stages']}
    models=[]
    with ThreadPoolExecutor(6) as pool:
        def finer(job):
            row,c=job
            s=row['id']
            trial=row['cases'][c]
            _,passed,m,_=case_run(s,chosen[s],tab,c,2)
            init=trial['metrics']
            return dict(stage=s,case=c,unit=row['unit'],base_pass=int(trial['passed']),
                        refined_pass=int(passed),peak_change=abs(m['peak']-init['peak']),
                        end_change=abs(m['end']-init['end']),rms_change=abs(m['rms']-init['rms']))
        refinements=list(pool.map(finer,[(r,c) for r in data['stages'] for c in range(4)]))
        (out/'refinement.csv').write_bytes(encode(refinements).encode())
        print('Refinement grade differences',sum(row['base_pass']!=row['refined_pass'] for row in refinements),flush=True)
        direct,before,after,tr=select(32,BASE.copy(),tab,pool)
        (out/'direct.csv').write_bytes(encode(tr).encode())
        variants=[]
        for s in (21,22,25,26):
            original=chosen[s]
            g=original.copy()
            g[4]=0.
            variants.extend([(s,'selected',original),(s,'no_memory',g)])
        g=chosen[18].copy()
        g[1]=.35
        variants.extend([(18,'selected',chosen[18]),(18,'restoring_pair',g)])
        for source in (26,29,31,32):
            variants.append((32,'AL'+str(source),chosen[source]))
        variants.append((32,'direct',direct))
        def compare(job):
            s,variant,g,c=job
            loss,passed,m,path=case_run(s,g,tab,c,1)
            return dict(stage=s,design=variant,case=c,passed=int(passed),loss=loss,unit=env(s).info(s)['unit'],
                        peak=m['peak'],end=m['end'],rms=m['rms'],late=m.get('late',m.get('last_quarter')),
                        end_Ft_nN=path[-1,11],peak_yaw_deg=max(abs(path[:,8])),
                        exits_at_s=m.get('first_exit_s',''),reentries=m.get('reentries',''))
        models=list(pool.map(compare,[(s,k,g,c) for s,k,g in variants for c in (2,3)]))
    (out/'controls.csv').write_bytes(encode(models).encode())
    print('AL32 direct training loss',before,after)
    for r in models[::2]:
        print(r['stage'],r['design'],'pass',r['passed'],'peak',r['peak'],'end',r['end'])


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=HERE)
    audit(parser.parse_args().out)
