"""Audit the published SW22-28 replays and exercise independent model checks."""
from pathlib import Path
import csv, json, math, subprocess, sys
from build import ROOT

def rows(name):
    with (ROOT / name).open(encoding='utf8', newline='') as file:
        return list(csv.DictReader(file))

def main():
    stages = json.loads((ROOT / 'records.json').read_text(encoding='utf8'))['stages']
    assert [s['id'] for s in stages] == list(range(22, 29))
    by_id = {(r['stage'], r['key']): r for r in rows('summary.csv')}
    assert len(by_id) == len(rows('summary.csv')) == 49
    for stage in stages:
        for case in stage['cases']:
            found = by_id.pop(('SW'+str(stage['id']), case['key']))
            frames = case['frames']
            assert found['condition'] == case['label'] and int(found['pass_flag']) == case['passed']
            assert float(found['end_t_s']) == frames[-1]['t']
            assert float(found['end_value']) == frames[-1]['value']
            assert len(frames) > 1 and frames[0]['t'] == 0
            assert all(a['t'] < b['t'] for a,b in zip(frames,frames[1:])), case['key']
            count = len(frames[0]['p'])
            for frame in frames:
                assert math.isfinite(frame['value']) and len(frame['p']) == count > 0
                for v in frame['p']:
                    assert len(v) == 3 and all(map(math.isfinite,v))
                for i,j in frame.get('links',[]):
                    assert 0 <= i < count and 0 <= j < count and i != j
    assert not by_id
    rigid = {r['tag']:int(r['passes']) for r in rows('rigid-scores.csv')}
    assert [rigid[k] for k in ('v2','rotate','strip025','strip100')] == [32,0,32,7]
    trials = rows('evolve-trials.csv')
    assert all(0 <= float(r['output_momentum_ratio']) <= 1.000001 for r in trials)
    for env, scores in [('clean',[32,30,0,30]),('both',[9,11,26,28])]:
        for policy,score in zip(('assigned','base','evolved','local'),scores):
            samples = [r for r in trials if r['environment'] == env and r['policy'] == policy]
            assert len({r['seed'] for r in samples}) == 32
            assert sum(int(r['passed']) for r in samples) == score
    ref = rows('helios-refine.csv')
    assert len(ref) == 58 and all(int(r['same_grade']) for r in ref)
    stars = rows('stars-survival.csv')
    assert sum(int(r['trials']) for r in stars) == 360
    assert all(int(r['held_365d']) == (0 if r['mode']=='off' else 8) for r in stars)
    for name in ('rigid','evolve','helios','stars'):
        subprocess.run([sys.executable, '-c', 'import '+name+'; '+name+'.check()'],
                       check=True, cwd=ROOT)
    import evolve
    winner = json.loads((ROOT / 'evolve-winner.json').read_text(encoding='utf8'))
    assert winner['parent'] == evolve.heritage.digest(evolve.heritage.RELEASE/'v2.json')
    assert winner['validation'] == list(evolve.HELD)
    print('SW22-28 replay, archived parent, controls, and physics checks passed.')

if __name__ == '__main__':
    main()
