"""Numerical invariants, conservation bounds, events and replay/result parity."""
from pathlib import Path
import json,csv,math
import numpy as np
import basics,solar,reference,robust
ROOT=Path(__file__).resolve().parent

def rows(name):
    with (ROOT/(name+'.csv')).open(encoding='utf8',newline='') as f:
        return list(csv.DictReader(f))

def check():
    basics.check()
    reference.check()
    solar.check()
    robust.check()
    for table,n in [('basics-trials',240),('basics-stress',96)]:
        cases=rows(table)
        assert len(cases)==n and all(r['passed']==r['fine_passed'] for r in cases)
    assert len(rows('basics-training'))==135
    assert len(rows('solar-training'))==38
    primary={(r['stage'],r['mode']):r for r in rows('solar-primary')}
    assert len(primary)==30
    for r in list(primary.values())+rows('solar-extended')+rows('solar-challenges'):
        assert 0<=float(r['max_side_fraction'])<=1 and 0<=float(r['inside_fraction'])<=1
        assert math.isclose(math.hypot(float(r['x_end_m']),float(r['y_end_m'])),
                            float(r['end_m']),abs_tol=1.e-10)
        if float(r['contact_s'])>=0:assert r['orbit_ok']==r['joint_ok']=='0'
        if r['single']=='True':continue
        assert (r['joint_ok']=='1')==(r['orbit_ok']==r['group_ok']=='1')
        assert (r['group_ok']=='1')==(float(r['least_core_late'])>=6 and float(r['min_gap_m'])>=2.5)
    fine=rows('solar-convergence')
    assert len(fine)==60 and all(r['grades_match']=='1' for r in fine)
    for r in fine:
        limit=.5 if r['test']=='half_drift' else 500.
        assert abs(float(r['difference_end_m']))<limit
        assert abs(float(r['difference_min_gap_m']))<.002
    data=json.loads((ROOT/'results.json').read_text(encoding='utf8'))
    summary=rows('summary')
    assert len(summary)==45 and len(data['stages'])==15
    for i,s in enumerate(data['stages']):
        assert s['id']==11+i
        for k,c in enumerate(s['cases']):
            frames=c['frames']
            u=summary[3*i+k]
            assert u['stage']==s['code'] and u['mode']==c['mode']==solar.MODES[k]
            assert int(u['passed'])==int(c['passed']) and u['reason']==c['reason']
            assert float(u['endpoint'])==frames[-1]['value']
            assert frames[0]['t']==0 and all(a['t']<b['t'] for a,b in zip(frames,frames[1:]))
            for f in frames:
                assert len(f['alive'])==len(f['signals'])==len(f['p'])==12
                assert all(0<=x<=1 for x in f['signals'])
                assert all(0<=a<b<12 and f['alive'][a] and f['alive'][b] for a,b in f['links'])
                if k==0:assert not f['links']
                if i<5:continue
                assert abs(math.hypot(f['radial'],f['along'])-f['value'])<2e-9
                p=np.array(f['p'])
                assert np.max(abs(p.mean(0)))<.00001
                assert abs(np.linalg.norm(p,axis=1).max()-f['spread'])<.00002
            if i<5:continue
            r=primary[s['code'],c['mode']]
            assert int(r['total'])==frames[-1]['t']
            assert abs(float(r['end_m'])/1000.-frames[-1]['value'])<1.e-9
            assert c['orbitOK']==bool(int(r['orbit_ok'])) and c['groupOK']==bool(int(r['group_ok']))
            assert int(c['passed'])==int(r['joint_ok'])
            if s['id'] in (23,24):
                at=90*solar.DAY
                bytime={f['t']:f for f in frames}
                assert bytime[at-300]['guide']==5 and bytime[at]['guide']==-1
                assert not bytime[at]['alive'][5] and sum(bytime[at]['alive'])==11
                assert bytime[at+300]['guide']==(6 if k and s['id']==24 else -1)
    for k in ('passive','active'):
        def grade(x):return primary['SW16'+x,k]['joint_ok']
        assert [grade(x) for x in 'ABCDEFGHJ']==list('101101100')
        assert float(primary['SW16J',k]['first_exit_s'])>solar.TWO
    print('PASS SW11-16: handover timing, force bounds, propagation, 45 replays and stress cases.')

if __name__=='__main__':check()
