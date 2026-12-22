"""Identify the closest member pair during transfer using all 300 s records."""
from itertools import combinations
import numpy as np
import basics,solar

def closest(i,mode,phase,seed):
    # Restrict the diagnostic buffer to 160 days; compare with the certified
    # full 730.5-day minimum (including within-step checks) in the main CSV.
    t=160*solar.DAY
    job=('encounter',i,mode,4.,basics.winners()[mode],
         dict(phase=float(phase),seed=int(seed),total=t,records=t//solar.DT))
    r,p,b=solar.evaluate(job)
    def pair(a,c):
        d=np.linalg.norm(p[:,a,:2]-p[:,c,:2],axis=1)
        j=d.argmin()
        return float(d[j]),float(b[j,0]/solar.DAY),a+1,c+1
    nearest=min(pair(a,c) for a,c in combinations(range(12),2))
    assert abs(nearest[0]-r['min_gap_m'])<.001
    return nearest

if __name__=='__main__':
    import csv
    def rows(file):
        with (solar.HERE/file).open(encoding='utf8') as f:
            return list(csv.DictReader(f))
    for r in rows('solar-primary.csv')+rows('solar-challenges.csv'):
        if r['stage'] not in ('SW16H','SW16I') or r['mode']=='off':continue
        i=solar.CODES.index(r['stage'])
        # Reverse cases have their own initial dispersion seed.
        d,t,a,c=closest(i,r['mode'],r['phase'],r['seed'])
        assert abs(d-float(r['min_gap_m']))<.001
        print(r['stage'],r['mode'],r['phase'],a,c,round(t,5),'d',round(d,6),'m')
