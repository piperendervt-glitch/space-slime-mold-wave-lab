"""Immutable SW15 reference and two additive SW20 control experiments.

Training only writes to a new directory. Files in locked/ are inputs during replay.
"""
import argparse
import csv
import hashlib
import json
from pathlib import Path
from statistics import mean, median

HERE = Path(__file__).resolve().parent
BASE = HERE/'locked'/'base.json'
BASE_HASH = 'd259553405f7162c9664bf6bb5b3877123ec1cf0cc57645080f562c5bd9fc024'
RELEASE = BASE.parent/'split-01'
TRAIN = tuple(range(72200, 72208))
TEST = tuple(range(72500, 72532))
MODES = ('active', 'passive')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def checked(path, expected):
    if digest(path) != expected:
        raise ValueError(f'Frozen input changed: {path}')


def guard():
    checked(BASE, BASE_HASH)
    for name, expected in json.loads(BASE.read_text('utf8'))['sha256'].items():
        checked(HERE.parent/name, expected)


def read_rows(path):
    with path.open(encoding='utf8', newline='') as f:
        return list(csv.DictReader(f))


def write_node(path, node):
    with path.open('x', encoding='utf8', newline='\n') as f:
        json.dump(node, f, indent=2, sort_keys=True, allow_nan=False)
        f.write('\n')


def branch(folder, version):
    """Resolve a chain from the frozen root. V2 cannot overwrite V1's parameter."""
    if version not in (0, 1, 2):
        raise ValueError(version)
    values = [0., 0.]
    previous = BASE_HASH
    for i, key in enumerate(('pulse_gain', 'damping_z'), 1):
        if i > version:
            break
        path = folder/f'v{i}.json'
        node = json.loads(path.read_text('utf8'))
        if (node['parent_sha256'] != previous or node['task'] != 'SW20'
                or node['version'] != i or list(node['delta']) != [key]):
            raise ValueError(f'Broken parent or scope: {path}')
        values[i-1] = float(node['delta'][key])
        previous = digest(path)
    return tuple(values)


def simulate(extra, mode, seed, scenario, step):
    import shapes
    r = shapes.trial('twins', mode, seed, scenario, step, extra=extra)[0]
    if max(r['peak_xy_ratio'], r['peak_z_ratio']) > 1.000000000001:
        raise ValueError('Excess pressure')
    return r


def train(out):
    import shapes
    rows = []
    for generation, (name, choices) in enumerate((
            ('pulse_gain', [i/10 for i in range(16)]),
            ('damping_z', [i/2 for i in range(15)])), 1):
        parent = branch(out, generation-1)
        scores = []
        for gain in choices:
            g = list(parent)
            g[generation-1] = gain
            tests = [simulate(tuple(g), m, seed, 'weak', 30) for seed in TRAIN for m in MODES]
            err = [r['tail_rms_m'] for r in tests]
            passed = sum(r['passed'] for r in tests)
            loss = .5*mean(err)+.5*max(err)
            scores.append(dict(generation=generation, parameter=name, coefficient=gain,
                train_pass=passed, mean_m=mean(err), worst_m=max(err), loss=loss))
        winner = min(scores, key=lambda x: (-x['train_pass'], x['loss']))
        for r in scores:
            r['selected'] = int(r is winner)
        rows.extend(scores)
        write_node(out/f'v{generation}.json', dict(task='SW20', version=generation,
            parent_sha256=BASE_HASH if generation==1 else digest(out/'v1.json'),
            delta={name:winner['coefficient']}, train_seeds=TRAIN, criterion='passes, then .5*(mean+worst)'))
        print(winner, flush=True)
    shapes.save(out, 'search.csv', rows)


def retain(out):
    # The original task route uses the unmodified policy, including past failures.
    import shapes
    import basics
    prev = read_rows(HERE.parent/'formation'/'basics-trials.csv')
    results = []
    for row in prev:
        if row['policy'] != 'learned':
            continue
        mode = row['mode']
        actual = basics.trial(int(row['stage']), mode, int(row['seed']), shapes.POLICY[mode], 'learned')
        if {k:str(v) for k,v in actual.items()} != row:
            raise ValueError(f"Legacy mismatch: {row['stage']} {mode} {row['seed']}")
        results.append(actual)
    if len(results) != 120:
        raise ValueError('Incomplete regression set')
    shapes.save(out, 'retained.csv', results)


def evaluate(out):
    import shapes
    rows, totals = [], []
    versions = {f'v{i}':branch(out,i) for i in range(3)}
    versions['damping_only'] = (0., versions['v2'][1])
    for scenario in ('weak','normal'):
        for mode in MODES:
            for version, gains in versions.items():
                group = []
                for seed in TEST:
                    r = simulate(gains, mode, seed, scenario, 30)
                    fine = simulate(gains, mode, seed, scenario, 15)
                    rows.append(dict(version=version, pulse=gains[0], damping=gains[1],
                        fine_pass=fine['passed'], fine_tail_rms_m=fine['tail_rms_m'], **r))
                    group.append(r)
                totals.append(dict(scenario=scenario, mode=mode, version=version,
                    passes=sum(r['passed'] for r in group), count=len(group),
                    median_tail_m=median(r['tail_rms_m'] for r in group),
                    worst_tail_m=max(r['tail_rms_m'] for r in group),
                    min_gap_bound_m=min(r['gap_bound_m'] for r in group)))
                print(totals[-1],flush=True)
    shapes.save(out, 'validation.csv', rows)
    shapes.save(out, 'scores.csv', totals)


def generate(out):
    guard()
    out.mkdir(parents=True, exist_ok=False)
    train(out)
    retain(out)
    evaluate(out)
    guard()
    write_node(out/'manifest.json', {f.name:digest(f) for f in out.iterdir() if f.is_file()})


RELEASE_HASH = 'c5b8d26fd9edd17a50d41f35c37250ba370f50675e9ac59881ca955782907916'
LEGACY_HASH = 'ba138400689cb80e2649f33fe5608b4f8b76fb9efe20a5debe10af2206f2be72'


def audit(folder=RELEASE):
    guard()
    checked(folder/'manifest.json', RELEASE_HASH)
    for name, expected in json.loads((folder/'manifest.json').read_text('utf8')).items():
        checked(folder/name, expected)
    if set(TRAIN) & set(TEST):
        raise ValueError('Leaked scenario')
    for i in (1,2):
        branch(folder,i)
    rows = read_rows(folder/'validation.csv')
    index = {(r['variant'],r['mode'],int(r['seed']),r['version']):r for r in rows}
    if len(rows)!=len(index) or len(rows)!=512:
        raise ValueError('Incomplete validation')
    for scenario in ('normal','weak'):
        for mode in MODES:
            for seed in TEST:
                group = [index[scenario,mode,seed,v] for v in ('v0','v1','v2','damping_only')]
                if any(r['passed']!=r['fine_pass'] for r in group):
                    raise ValueError('Step-sensitive outcome')
                if not group[0]['passed']<=group[1]['passed']<=group[2]['passed']:
                    raise ValueError('A previously passed case failed')
    return read_rows(folder/'scores.csv')


def add_replays(stage):
    import shapes
    scores = audit()
    sample = {(r['mode'], r['version']):float(r['tail_rms_m'])
              for r in read_rows(RELEASE/'validation.csv')
              if r['variant']=='weak' and int(r['seed'])==TEST[0]}
    versions = {f'v{i}':branch(RELEASE,i) for i in range(3)}
    versions['damping_only'] = (0.,versions['v2'][1])
    tags = ('V0 固定版','V1 効率補正','V2 効率補正＋Z制動','対照 Z制動のみ')
    notes = ('SW15 の係数をそのまま使用。','各機が事前に測った効率に合わせ、分離と帰還の指令を補正。',
             'V1 を固定したまま、通信相手との上下の速度差を抑える係数を追加。','V2 から V1 の効率補正を外した比較用の試験。')
    for mode in MODES:
        for (version,gains),tag,note in zip(versions.items(),tags,notes):
            score = next(r for r in scores if r['scenario']=='weak' and r['mode']==mode and r['version']==version)
            c = shapes.replay('twins',mode,'weak',tag+' / '+shapes.CARRIERS[mode],gains,TEST[0])
            c['key'] = f'learning-{mode}-{version}'
            c['description'] = note+' 8 体の効率は 72〜100% の範囲。全版で同じ初期値を使用し、32 条件の先頭を再生。指令は各機の光圧上限で制限。'
            c['stats'] = {'未学習条件の合格':score['passes']+' / '+score['count'],
                          '終盤最大誤差の中央値':f"{float(score['median_tail_m'])*1000:.3f} mm",
                          '効率補正の係数':str(gains[0]),'Z 制動の追加係数':str(gains[1]), **c['stats']}
            c['stats']['終盤最大誤差'] = f"{sample[mode, version]*1000:.3f} mm"
            stage['cases'].append(c)


if __name__=='__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,required=True,help='New directory, never an existing run')
    generate(parser.parse_args().out)
