"""Fast artifact and physical-invariant checks. For a clean retrain use run.py --check."""
import csv, json, hashlib, math
from pathlib import Path

ROOT=Path(__file__).resolve().parent
def rows(name):
    with (ROOT/(name+'.csv')).open(encoding='utf8',newline='') as f:
        return list(csv.DictReader(f))
def load(name):
    return json.loads((ROOT/(name+'.json')).read_bytes())
def digest(name):
    return hashlib.sha256((ROOT/(name+'.json')).read_bytes()).hexdigest()

def check():
    stages=load('records')['stages']
    assert [s['id'] for s in stages]==list(range(30,37))
    assert [len(s['cases']) for s in stages]==[10,4,6,12,9,7,14]
    for stage in stages:
        assert len(set(c['key'] for c in stage['cases']))==len(stage['cases'])
        for case in stage['cases']:
            t=-1
            for f in case['frames']:
                assert f['t']>t and math.isfinite(f['value'])
                t=f['t']
                for q in f.get('q',[]):assert abs(math.hypot(*q)-1)<1e-6
                if stage['id']==36:
                    assert len(f['links'])==len(f['levels'])
                    for (i,j),db in zip(f['links'],f['levels']):
                        r=math.dist(f['p'][i],f['p'][j])
                        p=f['tx_mW'][i]*(299792458./60e9/(4*math.pi*r))**2
                        assert db>=-96 and abs(db-10*math.log10(p))<.0006
    assert len(rows('size'))==32
    assert max(float(r['max_error']) for r in rows('projection'))<1e-12
    assert load('memory')['source_sha256']==digest('phase')
    assert load('school')['memory_sha256']==digest('memory')
    for p,a,b in [('memory','training','test'),('school','train','held')]:
        w=load(p)
        assert not set(w[a])&set(w[b])
    audit=rows('audit')
    confirmed={(r['shape'],r['band'],r['seed']):r['verified_pass'] for r in rows('recovery') if r['model']=='memory'}
    assert len(confirmed)==len(audit)==256
    assert all(confirmed[r['shape'],r['band'],r['seed']]==r['passed']==r['pass_025s'] for r in audit)
    assert [int(r['passed']) for r in rows('recovery-counts') if r['band']=='normal' and r['model']=='memory']==[28,19]
    assert len(rows('formation'))==576
    assert all(float(r['peak_energy_share'])<=.23 for r in rows('formation'))
    assert all(r['changed']=='0' for r in rows('formation-counts'))
    steps=rows('orbit-steps')
    assert len(steps)==16 and all(r['passed']==r['fine_passed'] for r in steps)
    assert all((r['passed']=='1')==(r['policy'] in ('local','trim','calibrated','injection')) for r in steps)
    raw=rows('school-trials')
    assert len(raw)==640 and all(0<=float(r['rx_J'])<=float(r['tx_J']) and float(r['peak_budget'])<=.23 for r in raw)
    for score in rows('school-counts'):
        trials=[r for r in raw if (r['shape'],r['mode'])==(score['shape'],score['mode'])]
        assert len(trials)==32 and sum(int(r['passed']) for r in trials)==int(score['passed'])
        if score['mode']=='2':
            assert int(score['passed'])==24 and min(float(r['projected_m']) for r in trials)>.025*math.sqrt(3)
    print('SW30–36 OK: 62 replays, optical bounds, held-out groups, orbit, receiving power and lineage')

if __name__=='__main__': check()
