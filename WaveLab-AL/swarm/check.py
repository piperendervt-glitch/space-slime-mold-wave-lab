"""Quick scientific and replay cross-checks. Run 'python verify.py --full --ui'
from the repository root for a second training, propagation and GUI verification.
"""
import csv
import json
from collections import Counter
from pathlib import Path
import links, experiments, motion, triple
from build import validate
ROOT=Path(__file__).resolve().parent

def read(name):
    with (ROOT/(name+'.csv')).open(encoding='utf-8-sig',newline='') as f:
        return list(csv.DictReader(f))

def check():
    links.check()
    experiments.check()
    motion.check()
    triple.check()
    data=json.loads((ROOT/'results.json').read_text(encoding='utf8'))
    validate(data)
    summary=read('summary')
    assert len(summary)==30
    for s in data['stages']:
        for c in s['cases']:
            r=summary.pop(0)
            assert r['stage']==f"SW{s['id']:02}" and r['mode']==c['mode']
            assert r['passed']==str(int(c['passed'])) and r['reason']==c['reason']
            assert float(r['end_value'])==c['frames'][-1]['value']
    assert len(read('budget'))==9 and all(float(r['hypothetical_DC_margin_W'])>=0
        and abs(float(r['residual_W']))<1.e-15 for r in read('budget'))
    assert len(read('dropouts'))==7530
    for mode,want in zip(links.MODES,(0,12,220)):
        selected=[r for r in read('dropouts') if r['mode']==mode and r['survivors']=='9']
        assert len(selected)==220 and len({r['failed_ids'] for r in selected})==220
        assert sum(int(r['all_connected']) for r in selected)==want
        assert next(r['connected'] for r in data['scale'] if r['mode']==mode and r['n']==12)==want
    # Verify that no stale cached messages qualify after the SW06 fault.
    for m in links.MODES:
        log=[r for r in read('sw06') if r['mode']==m]
        for r in log:
            if int(r['time_s'])>=3600 and int(r['fresh'])==9:
                assert int(r['oldest_report_age_s'])<=min(330,int(r['time_s'])-3600)
    for file,n in [('motion-trials',312),('motion-transfer',216),('motion-extended',156)]:
        rows=read(file)
        assert len(rows)==n and all(r['fine_pass']==r['passed'] for r in rows)
    assert len(read('motion-training'))==360
    for mode in links.MODES:
        held=[r for r in read('motion-trials') if r['stage']=='9' and r['mode']==mode]
        assert Counter(r['seed'] for r in held)==Counter({str(k):4 for k in motion.HOLDOUT})
    checks=read('triple-accuracy')
    assert len(checks)==9 and all(r['passed_refined']==r['passed_coarse'] for r in checks)
    assert len(read('triple-single'))==3
    for r in read('triple-stars'):
        assert max(abs(float(r[k])) for k in ('star_max_rel_dE','star_max_rel_dL'))<1e-10
    for c in data['stages'][-1]['cases']:
        records=[r for r in read('sw10') if r['mode']==c['mode']]
        assert len(records)==len(c['frames'])
        for r,f in zip(records,c['frames']):
            assert int(r['local_members'])==f['value'] and int(r['live'])==sum(f['alive'])
            assert int(r['time_s'])==f['t'] and int(r['links'])==len(f['links'])
    print('PASS SW01-10, matched losses, power and optics, thermal response, orbit, holdouts, replay')

if __name__=='__main__':check()
