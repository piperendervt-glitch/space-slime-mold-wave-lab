"""Paired SW16G/H/I fixed-gain tests. No training or selection."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from statistics import median
import argparse
import csv
import math
import sys

HERE = Path(__file__).resolve().parent
if not sys.path or sys.path[0] != str(HERE):
    sys.path.insert(0,str(HERE))
import basics
import solar

SEEDS = tuple(range(62000,62008))
PHASES = (150000.,-150000.)
INDICES = (6,7,8)
GAIN = 4.0


def jobs(policies):
    # Re-use each seed in all modes, both directions and all fault cases.
    return [('paired',i,m,GAIN,policies[m],dict(seed=seed,phase=phase,dv=0.))
            for i in INDICES for m in solar.MODES
            for seed in SEEDS for phase in PHASES]


def score(job):
    row,_,_=solar.evaluate(job)
    # A trajectory continued mathematically after a warning is not evidence
    # of post-impact performance. Preserve raw endpoints and mark eligibility.
    contact = int(row['contact_s']>=0)
    row.update(unsafe=int(row['min_gap_m']<2.5),contact=contact,
               operating=int(12-(row['fault']==2)),
               live_end_ok=int(not contact and row['live_end_m']<=solar.BOUND))
    return row


def check(rows=None):
    if rows is None:
        with (HERE/'robust.csv').open(encoding='utf8',newline='') as f:
            rows=list(csv.DictReader(f))
    keys={(solar.CODES[i],m,s,p) for i in INDICES for m in solar.MODES
          for s in SEEDS for p in PHASES}
    assert len(rows)==len(keys)==144
    for row in rows:
        key=(row['stage'],row['mode'],int(row['seed']),float(row['phase']))
        keys.remove(key)
        assert float(row['dv'])==0. and float(row['gain'])==GAIN
        assert int(row['total'])==solar.TWO and int(row['step'])==solar.DT
        assert int(row['fault'])==(0 if row['stage']=='SW16G' else 2)
        assert int(row['operating'])==(12 if row['stage']=='SW16G' else 11)
        gap=float(row['min_gap_m'])
        live=float(row['live_end_m'])
        orbit=int(row['orbit_ok'])
        group=int(row['group_ok'])
        contact=int(row['contact'])
        assert math.isfinite(live) and live>=0. and math.isfinite(gap)
        assert contact==(float(row['contact_s'])>=0)==(gap<solar.CONTACT)
        assert int(row['unsafe'])==(gap<2.5)
        assert int(row['live_end_ok'])==(not contact and live<=solar.BOUND)
        assert orbit==(not contact and float(row['late_m'])<=solar.BOUND)
        assert group==(gap>=2.5 and float(row['least_core_late'])>=6)
        assert int(row['joint_ok'])==int(orbit and group)
    assert not keys
    return True


def summary(rows):
    for i in INDICES:
        for m in solar.MODES:
            group=[r for r in rows if r['stage']==solar.CODES[i] and r['mode']==m]
            totals={k:sum(int(r[k]) for r in group) for k in
                    ('joint_ok','orbit_ok','group_ok','unsafe','contact','live_end_ok')}
            valid=[float(r['live_end_m'])/1000 for r in group if not int(r['contact'])]
            print(solar.CODES[i],m,totals,'valid live end km min/median/max',
                  (min(valid),median(valid),max(valid)) if valid else None,flush=True)


def run(out=HERE):
    """Write robust.csv to out. Use new selected gains there if already present."""
    out=Path(out)
    out.mkdir(parents=True,exist_ok=True)
    policies=basics.winners(out) if (out/'basics-winners.csv').is_file() else basics.winners()
    tasks=jobs(policies)
    solar.envelope()
    with ThreadPoolExecutor(max_workers=5) as pool:
        rows=list(pool.map(score,tasks))
    check(rows)
    basics.save(out,'robust.csv',rows)
    summary(rows)
    return rows


if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=HERE)
    run(parser.parse_args().out)
