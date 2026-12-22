"""SW17–18. Fixed-attitude three-axis motion and moving spatial radio/optical relays."""
import csv
from pathlib import Path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
for sibling in ('swarm', 'formation'):
    sys.path.append(str(HERE.parent / sibling))
from solar import BASE, MASS, envelope
from links import SUN, AREA, C, graph, pairs, limits, TX, AVAILABLE

LOW, HIGH, SIDE = map(float, envelope())
NEUTRAL = np.array([0., 0., BASE/MASS])
H = 3600
TARGET = np.array([6.5, 3.5, 23.])
TOL = .05


def exposure(request):
    """Requested SI acceleration in the laboratory. Limit optically available area."""
    a = np.array(request, dtype=float)
    a[:2] /= max(1., np.abs(a[:2]).sum()/SIDE)
    a[2] = NEUTRAL[2] + np.clip(a[2]-NEUTRAL[2], LOW, HIGH)
    return a


def flight_plan(kind):
    """Open-loop exposures, independent of measurements during the trial."""
    goal = dict(lateral=[9, 9, 23], sunward=[0, 0, -1]).get(kind, TARGET)
    goal = np.array(goal, dtype=float)
    if kind == 'turn':
        # For equal intervals endpoint weights are (5, 3, 1) H²/2.
        a = NEUTRAL + np.array([SIDE, 0., LOW])
        b = NEUTRAL + np.array([0., SIDE, HIGH])
        commands = [a, b, 2*goal/H**2 - 5*a - 3*b]
    else:
        commands = [NEUTRAL if kind == 'fixed' else 2*goal/(3*H)**2]*3
    return goal, np.array([exposure(a) for a in commands])


def fly(kind, dt=100):
    """Constant force updates with a separate closed-form reference at every sample."""
    goal, plan = flight_plan(kind)
    frames, p, v = [], np.zeros(3), np.zeros(3)
    peak_error = 0.
    assert H % dt == 0
    for t in range(0, 3*H+1, dt):
        j = min(2, t//H)
        a = plan[j]
        # Duhamel integral of the piecewise-constant forcing.
        age = np.maximum(0., t - H*np.arange(4))
        ref = .5*(age[:-1]**2 - age[1:]**2) @ plan
        momentum = MASS*(age[:-1]-age[1:]) @ plan
        peak_error = max(peak_error, float(np.linalg.norm(p-ref)))
        assert np.linalg.norm(MASS*v-momentum) < 1.e-16
        d = float(np.linalg.norm(p-goal))
        note = dict(fixed='中立の光圧のみ', lateral='横力の上限で加速',
                    sunward='最小でも力は＋Z向き', turn=('＋Xへ加速', '＋Yへ加速', '横速度を抑える')[j])[kind]
        frames.append(dict(t=t, p=[p.tolist()], v=[(v*1e3).tolist()], force=[(a*MASS*1e9).tolist()],
                           alive=[True], links=[], slots=[goal.tolist()], value=d, note=note))
        if t < 3*H:
            p += v*dt + .5*a*dt**2
            v += a*dt
    return frames, peak_error


def stage17():
    cases, rows = [], []
    for key, label, reason in [
        ('turn', '3軸を切替', '横力を切り替え、3時間後に目標を通過。停止はしない。'),
        ('fixed', '無制御', '中立状態では＋Zへ直進し、横の目標に届かない。'),
        ('lateral', '横力の上限', 'XとYで偏向面積を分け合うため、両軸同時に9 mは届かない。'),
        ('sunward', '光源へ逆行', '光圧を弱めても＋Zへの力が残り、静止から光源へは進めない。')
    ]:
        frames, err = fly(key)
        end = frames[-1]
        passed = end['value'] <= TOL
        result = dict(key=key, label=label, passed=passed, reason=reason, frames=frames,
                      stats={'終点誤差':f"{end['value']:.3f} m", '終速度':f"{np.linalg.norm(end['v']):.3f} mm/s",
                             '目標 XYZ':', '.join(f'{x:g}' for x in end['slots'][0])+' m',
                             '最小 Z 力':f"{min(f['force'][0][2] for f in frames):.3f} nN"})
        cases.append(result)
        for f in frames:
            rows.append([key, int(passed), f['t'], *f['p'][0], *f['v'][0], *f['force'][0], *f['slots'][0],
                         f['value'], err])
    stage = dict(id=17, code='SW17', name='単体の3軸運動',
                 description='静止から＋Zの光を受け、1時間ごとに偏向面を切り替える場合と固定時を比較。実験室から見た運動。',
                 criterion='3時間後に目標点から5 cm以内。停止は条件に含めない。',
                 metric='目標までの距離', unit='m', cases=cases)
    return stage, rows


# End nodes are always 18 m apart. Relays pass 3 m either side of their midpoint.
# The common velocity makes all nodes move even in the neutral reference frame.
DURATION = 6*H
RELAY_CASES = [
    ('cross', '受動光・通過', 'passive', [(-16, 16)]),
    ('leave', '受動光・離脱', 'passive', [(0, 16)]),
    ('handoff', '受動光・交代', 'passive', [(0, 16), (-16, 0)]),
    ('radio', '60 GHz・通過', 'active', [(-16, 16)]),
    ('off', '通信なし', 'off', [(-16, 16)])
]


def paths(relays):
    start = np.array([[-9., 0., 0.], [9., 0., 0.]] +
                     [[0., (-1)**i*3., a] for i,(a,b) in enumerate(relays)])
    v = np.tile(np.array([.00008, -.00005, .00010]), (len(start), 1))
    v[2:, 2] += [(b-a)/DURATION for a,b in relays]
    return start, v


def required(p):
    """Minimize the longest hop between 01 and 02 over all possible paths."""
    d = np.linalg.norm(p[:, None, :] - p[None, :, :], axis=2)
    for i in range(len(p)):
        d = np.minimum(d, np.maximum(d[:,i,None], d[None,i,:]))
    return float(d[0,1])


def route(p, mode):
    """Shortest-hop path using only bidirectional, power-qualified links."""
    n = len(p)
    edges = pairs(graph(p, np.ones(n, bool), mode))
    adj = [[] for _ in range(n)]
    for i,j in edges:
        adj[i].append(j)
        adj[j].append(i)
    queue, seen = [[0]], {0}
    for path in queue:
        if path[-1] == 1:
            return edges, path
        for j in adj[path[-1]]:
            if j not in seen:
                queue.append(path + [j])
                seen.add(j)
    return edges, []


def events(p, v, r):
    """All true and projected threshold crossings, including grazing roots."""
    times = {0., float(DURATION)}
    for dim in (2,3):
        for i in range(len(p)):
            for j in range(i):
                dx = p[i,:dim] - p[j,:dim]
                dv = v[i,:dim] - v[j,:dim]
                a, b, c = dv@dv, dx@dv, dx@dx-r*r
                disc = b*b-a*c
                if a <= 0 or disc < 0:
                    continue
                for t in ((-b-np.sqrt(disc))/a, (-b+np.sqrt(disc))/a):
                    if 0. < t < DURATION:
                        times.add(float(t))
    return sorted(times)


def intervals(p, v, mode):
    times = events(p, v, limits(mode))
    for a,b in zip(times, times[1:]):
        x = p + v*((a+b)/2)
        _, path = route(x, mode)
        _, plane = route(x[:,:2], mode)
        assert bool(path) == (required(x) <= limits(mode))
        assert not path or plane
        yield a,b,path,plane


def relay_sim(key, label, mode, relays):
    start, v = paths(relays)
    n = len(start)
    frames, records = [], []
    available = false = 0.
    for a,b,path,plane in intervals(start, v, mode):
        if path:
            available += b-a
        elif plane:
            false += b-a
        records.append([key, mode, limits(mode), a, b, '-'.join(str(i+1) for i in path),
                        '-'.join(str(i+1) for i in plane), int(bool(plane and not path))])
    for t in range(0, DURATION+1, 200):
        x = start + v*t
        edges, path = route(x, mode)
        if path:
            note = '通信 ' + '↔'.join(f'{i+1:02}' for i in path)
        else:
            note = '01と02は不通' if mode == 'off' else '不通・平面では接続と誤判定'
        frames.append(dict(t=t, p=x.tolist(), v=(v*1.e3).tolist(), force=[(NEUTRAL*MASS*1.e9).tolist()]*n,
                           alive=[True]*n, links=edges, value=required(x), note=note))
    reason = dict(cross='高さが揃う間だけ03を介して接続。平面判定は断線を見逃す。',
                  leave='03が上昇し、途中で中継できなくなる。',
                  handoff='03の離脱前に04が通信圏に入り、通信経路が残る。',
                  radio='01と02が18 m先まで直接通信できる。',
                  off='送信を止めると、近くを通過しても受信できない。')[key]
    passed = abs(available-DURATION) < 1.e-8
    case = dict(key=key, label=label, passed=passed, reason=reason, frames=frames,
                stats={'通信半径':f'{limits(mode):.3f} m', '接続率':f'{available/DURATION*100:.1f} %',
                       '平面の誤判定':f'{false/60:.1f} 分', '中継機':f'{n-2} 体'})
    return case, records


def stage18():
    cases, rows = [], []
    for params in RELAY_CASES:
        case, records = relay_sim(*params)
        cases.append(case)
        rows.extend(records)
    stage = dict(id=18, code='SW18', name='空間での相互通信',
                 description='18 m離れた01と02の間を中継機が通る。グラフは通信に必要な最小の到達距離。',
                 criterion='高さも含め、6時間通して01と02の間に双方向の経路がある。中継可。',
                 metric='必要な通信距離', unit='m', cases=cases)
    return stage, rows


def check():
    """Analytic displacement, impulse, optical envelope and link interval tests."""
    assert 0 < NEUTRAL[2] + LOW < NEUTRAL[2] < NEUTRAL[2] + HIGH
    incoming = np.array([0., 0., SUN*AREA/C])
    for key in ('turn', 'fixed', 'lateral', 'sunward'):
        goal, plan = flight_plan(key)
        assert np.all(np.abs(plan[:,:2]).sum(1) <= SIDE*(1.+1.e-12))
        assert np.all((plan[:,2] >= NEUTRAL[2]+LOW) & (plan[:,2] <= NEUTRAL[2]+HIGH))
        assert np.all(np.linalg.norm(incoming - MASS*plan, axis=1) <= incoming[2])
        frames, err = fly(key)
        half, err_half = fly(key, 50)
        assert max(err, err_half) < 1.e-11
        assert np.allclose([f['p'] for f in frames], [f['p'] for f in half[::2]], rtol=0, atol=1.e-11)
        assert (frames[-1]['value'] <= TOL) == (key=='turn')
        if key == 'turn':
            assert np.linalg.matrix_rank([f['p'][0] for f in frames]) == 3
    r = limits('passive')
    height = np.sqrt(r*r-90.)
    assert 8 < height < 16
    for key, label, mode, relays in RELAY_CASES:
        p, v = paths(relays)
        assert TX[mode] <= AVAILABLE
        # The geometric radio footprint cannot change under a uniform translation.
        for t in (0., DURATION/2, DURATION):
            x = p+v*t
            assert route(x, mode) == route(x + .5*NEUTRAL*t**2, mode)
        lengths = [(b-a,bool(path),bool(plane)) for a,b,path,plane in intervals(p, v, mode)]
        ratio = sum(dt for dt,yes,_ in lengths if yes)/DURATION
        expected = dict(cross=height/16, leave=height/16, handoff=1., radio=1., off=0.)[key]
        assert abs(ratio-expected) < 1.e-12
        assert all(plane == (mode!='off') for _,_,plane in lengths)
        for t in (0., DURATION/2, DURATION):
            x = p+v*t
            _, path = route(x, mode)
            assert bool(path) == (required(x) <= limits(mode))
            if key == 'handoff':
                assert path[1] == (3 if t==DURATION else 2)
    return True


def run(out: Path):
    check()
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    a, shots = stage17()
    b, hops = stage18()
    tracks = []
    for c in b['cases']:
        for f in c['frames']:
            for i, pos in enumerate(f['p']):
                neighbors = [q+1 for pair in f['links'] if i in pair for q in pair if q != i]
                tracks.append([c['key'], int(c['passed']), f['t'], i+1, *pos, *f['v'][i], *f['force'][i],
                               ' '.join(map(str,neighbors)), f['value']])
    for name, columns, rows in [
        ('intro-motion', 'case pass t_s x_m y_m z_m vx_mm_s vy_mm_s vz_mm_s fx_nN fy_nN fz_nN target_x_m target_y_m target_z_m distance_m max_solution_error_m', shots),
        ('intro-nodes', 'case pass t_s id x_m y_m z_m vx_mm_s vy_mm_s vz_mm_s fx_nN fy_nN fz_nN neighbors min_range_m', tracks),
        ('intro-links', 'case mode range_m start_s end_s path_3d path_xy false_positive', hops)
    ]:
        with (out/f'{name}.csv').open('w', encoding='utf8', newline='') as f:
            writer = csv.writer(f, lineterminator='\n')
            writer.writerow(columns.split())
            writer.writerows(rows)
    return [a,b]


if __name__ == '__main__':
    for stage in run(HERE):
        for case in stage['cases']:
            print(stage['code'], case['key'], case['passed'], case['stats'])
