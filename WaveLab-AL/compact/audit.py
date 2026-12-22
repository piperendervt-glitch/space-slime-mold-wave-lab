"""Independent continuous-time audit of compact SW33 memory trials.

The reference evolves the rows of the rotation matrix and body angular
velocity. No production force, rotation or propagation routine is used by
the reference. Original fixed-step runs enter only in compare().
"""
import argparse
import csv
import hashlib
import json
import math
from pathlib import Path
import numpy as np
from numba import njit
from scipy.integrate import solve_ivp
from scipy.spatial.transform import Rotation

ROOT = Path(__file__).resolve().parent
SIDE, MP, C = .025, .0025, 299792458.
T, KICK = 21600., 7200.


def initial(seed, band):
    rng = np.random.default_rng(seed)
    theta = math.radians(rng.uniform(135., 178.) if band == 'flip' else rng.uniform(4., 20.))
    spin = rng.uniform(-90., 90., 3)
    if band == 'roll':
        spin[2] = rng.uniform(2000., 4000.)
    psi = rng.uniform(0., 2*math.pi)
    R = Rotation.from_rotvec([theta*math.cos(psi), theta*math.sin(psi), 0.]).as_matrix()
    offset = rng.uniform(-1., 1., 3) * (20e-6 if band == 'bias' else 2e-6)
    flux = 1361. * rng.uniform(.85, 1.15)
    kick = rng.uniform(-160., 160., 3)*1e-6
    y = np.zeros(21)
    y[:9] = R.ravel()
    y[9:12] = R.T @ (spin*1e-6)
    y[12:14] = [R[2, 1], -R[2, 0]]
    return y, offset, flux, kick


@njit
def derivative(t, y, cube, offset, flux, bank, M, J):
    # Each row of R gives a fixed lab axis in body coordinates. Rdot=R [omega]x.
    v = np.zeros(21)
    wx, wy, wz = y[9:12]
    for i in range(0, 9, 3):
        a, b, c = y[i:i+3]
        v[i], v[i+1], v[i+2] = b*wz-c*wy, c*wx-a*wz, a*wy-b*wx
    k = y[6:9]
    k = k / math.sqrt(k[0]**2 + k[1]**2 + k[2]**2)
    area = np.abs(k)
    if not cube:
        # For centrally crossed panels, each non-dominant orientation
        # contributes half its projection. The dominant one fills the rest.
        i = np.argmax(area)
        d, a, b = area[i], area[(i+1) % 3], area[(i+2) % 3]
        area *= .5
        area[i] = d - .5*(a+b) + .5*a*b/d
    power = area * (SIDE*SIDE*flux)
    total = power.sum()
    x, z = k[1], -k[0]
    v[12], v[13] = (x-y[12])/120., (z-y[13])/120.
    # Equal power budgets for two control axes. Split each budget into
    # two counter-rotating couples; each couple has zero net force.
    px, py = 0., 0.
    for j in range(3):
        w, u, d = bank[(2*j+int(k[j]<0)) if cube else j]
        a = w*x + u*(x-y[12]) + d*z
        b = w*z + u*(z-y[13]) - d*x
        for axis in range(2):
            phase = 1.55 * math.tanh((a if axis == 0 else b)/1.55)
            plus = .025*power[j]*(1.+math.sin(phase))
            minus = .05*power[j]-plus
            if axis == 0:
                px += minus-plus
            else:
                py += minus-plus
    assert abs(px)+abs(py) <= .1*total + 1e-14
    fx, fy, fz = k*(total/C)
    ex, ey, ez = offset
    tx = px*SIDE/(2*C) + ez*fy - ey*fz
    ty = py*SIDE/(2*C) + ex*fz - ez*fx
    tz = ey*fx - ex*fy
    # Equal principal moments. The Euler gyroscopic term vanishes.
    v[9], v[10], v[11] = tx/J, ty/J, tz/J
    v[14], v[15], v[16] = y[15], total/(M*C), total
    v[17] = y[15]*total/C + wx*tx + wy*ty + wz*tz
    for i in range(3):
        v[18+i] = y[3*i]*tx + y[3*i+1]*ty + y[3*i+2]*tz
    return v


def reference(cube, seed, band, bank, fine=False, scene=None):
    y0, offset, flux, kick = initial(seed, band) if scene is None else scene
    M = (6 if cube else 3)*MP
    # Sum each panel about one coordinate axis including the parallel-axis terms.
    J = MP*SIDE**2 * ((2/6 + 4*(1/12 + .5**2)) if cube else (1/6 + 2/12))
    args = cube, offset, flux, bank, M, J
    atol = np.array([1e-13]*9+[1e-16]*3+[1e-13]*2+[1e-11, 1e-15, 1e-8, 1e-17]+[1e-21]*3)
    kw = dict(args=args, method='DOP853', rtol=2e-10, atol=atol, max_step=120.)
    if fine:
        kw.update(rtol=2e-12, atol=atol*.01, max_step=60.)
    pre = solve_ivp(derivative, (0., KICK), y0, **kw)
    assert pre.success
    y = pre.y[:, -1].copy()
    before = y[9:12].copy()
    y[9:12] += y[:9].reshape(3, 3).T @ kick
    kick_work = .5*J*(y[9:12]@y[9:12] - before@before)
    grid = np.linspace(.8*T, T, 17281 if fine else 8641)
    post = solve_ivp(derivative, (KICK, T), y, t_eval=grid, **kw)
    assert post.success
    x = post.y
    angles = np.degrees(np.arctan2(np.hypot(x[6], x[7]), x[8]))
    rates = np.hypot(x[9], x[10])*1e6
    end = x[:, -1]
    R, R0 = end[:9].reshape(3, 3), y0[:9].reshape(3, 3)
    orth = np.linalg.norm(R.T @ R - np.eye(3))
    dp = abs(M*end[15] - end[16]/C)
    dL = np.linalg.norm(J*(R @ end[9:12]-R0 @ y0[9:12]-kick) - end[18:21])
    dK = .5*M*end[15]**2 + .5*J*(end[9:12]@end[9:12]-y0[9:12]@y0[9:12])
    energy = abs(dK-kick_work-end[17])
    assert orth < 2e-7 and dp < 1e-15 and dL < 1e-15 and energy < 1e-15
    return dict(end_deg=angles[-1], tail_deg=angles.max(), tail_urad_s=rates.max(),
                passed=int(angles.max()<=1. and rates.max()<=5.),
                z_m=end[14], vz_m_s=end[15], incident_J=end[16], mechanical_J=end[17],
                kick_J=kick_work, linear_residual_Ns=dp, angular_residual_Nms=dL,
                work_residual_J=energy, orthogonality=orth)


def preliminaries(folder, phase, memory):
    def read(name):
        with (folder/name).open(encoding='utf8', newline='') as f:
            return list(csv.DictReader(f))

    sizes = read('size.csv')
    assert len(sizes) == 32
    for r in sizes:
        side = float(r['side_mm'])/1000
        M = float(r['g'])/1000
        J = M*side**2*(5/18 if r['shape']=='cube' else 1/9)
        P = side**2*1361.
        assert math.isclose(float(r['input_W']), P)
        assert math.isclose(float(r['initial_accel_um_s2']), P/C/M*1e6)
        assert math.isclose(float(r['initial_alpha_urad_s2']), float(r['dx_um'])*P/C/J)
    # The SW31 and SW32 demonstrations share one initial state. Rebuild it
    # directly in matrix form, then test the four optical response variants.
    R = Rotation.from_rotvec(np.radians(12.)*np.array([np.cos(.62), np.sin(.62), 0.])).as_matrix()
    y = np.zeros(21)
    y[:9] = R.ravel()
    y[12:14] = [R[2, 1], -R[2, 0]]
    scene = y, np.array([2e-6, .7e-6, 0.]), 1361., np.zeros(3)
    training = read('learning.csv')
    examples = {(r['shape'], r['test']):r for r in read('banks.csv')}
    for shape in ('cross3', 'cube'):
        n = 6 if shape=='cube' else 3
        w = np.array(phase[shape])
        hist = [r for r in training if r['shape']==shape]
        assert len(hist)==16 and np.all(np.diff([float(r['loss']) for r in hist])<=0)
        assert np.array_equal(np.array(json.loads(hist[7]['weights'])), w[:n])
        for step in hist[8:]:
            coeff = np.array(json.loads(step['weights']))
            assert np.array_equal(coeff[:, [0,2]], w[:n, [0,2]])
        augmented = w.copy()
        augmented[:, 1] = memory['memory'][shape]
        assert np.array_equal(coeff, augmented[:n])
        initial_bank = np.array([[1+.12*j, 0., .06*(j%3-1)] for j in range(n)])
        if n==6:
            assert np.array_equal(augmented[-1], initial_bank[-1])
        for tag, bank in [('off', np.zeros_like(w)), ('static', initial_bank), ('phase',w), ('memory',augmented)]:
            ref = reference(shape=='cube', None, None, bank, scene=scene)
            if (shape,tag) in examples:
                assert ref['passed'] == int(examples[shape,tag]['passed'])
            print('SW31/32', shape, tag, 'tail', ref['tail_deg'], ref['tail_urad_s'], ref['passed'], flush=True)


def compare(folder, records, out):
    # Evaluate extra production step sizes only after computing the reference.
    import bench
    memory = json.loads((folder/'memory.json').read_bytes())
    phase = (folder/'phase.json').read_bytes()
    assert hashlib.sha256(phase).hexdigest() == memory['source_sha256']
    assert memory['seconds'] == 120 and not set(memory['test']).intersection(memory['training'])
    preliminaries(folder, json.loads(phase), memory)
    rows = []
    for shape in ['cube', 'cross3']:
        cube = shape == 'cube'
        bank = np.array(json.loads(phase)[shape])
        bank[:, 1] = memory['memory'][shape]
        for band in ['flip', 'normal', 'bias', 'roll']:
            group = []
            for seed in memory['test']:
                ref = reference(cube, seed, band, bank)
                key = shape, band, seed
                original = records[key]
                row = dict(shape=shape, band=band, seed=seed, **ref)
                for h, prefix, flag in [(10, 'tail_', 'pass_flag'), (5, 'fine_', 'fine_pass')]:
                    row[f'deg_{h}s'] = float(original[prefix+'tilt_deg'])
                    row[f'rate_{h}s'] = float(original[prefix+'rate_urad_s'])
                    row[f'pass_{h}s'] = int(original[flag])
                case = bench.draw(seed, band)
                for h, suffix in [(1., '1s'), (.25, '025s')]:
                    data, _, angle, speed, _, _ = bench.run_one(int(cube), bank, case, h)
                    row['deg_'+suffix] = angle
                    row['rate_'+suffix] = speed
                    row['pass_'+suffix] = int(angle<=1 and speed<=5)
                    row['end_deg_'+suffix] = data[-1, 12]
                assert row['pass_1s'] == row['pass_025s'] == ref['passed'], key
                if 'verified_pass' in original:
                    assert float(original['verified_step_s']) == .25
                    assert int(original['verified_pass']) == ref['passed'], key
                    assert math.isclose(float(original['verified_deg']), row['deg_025s'])
                    assert math.isclose(float(original['verified_rate_urad_s']), row['rate_025s'])
                # Check representative and borderline classifications with
                # 100x tighter ODE tolerances and twice the observation density.
                extra = seed == 33000 or abs(max(ref['tail_deg'], ref['tail_urad_s']/5)-1) < .15
                if extra:
                    tight = reference(cube, seed, band, bank, fine=True)
                    assert tight['passed'] == ref['passed']
                    row['refine_deg'] = abs(tight['tail_deg']-ref['tail_deg'])
                    row['refine_urad_s'] = abs(tight['tail_urad_s']-ref['tail_urad_s'])
                else:
                    row['refine_deg'] = row['refine_urad_s'] = ''
                group.append(row)
            print(shape, band, [sum(r[k] for r in group) for k in (
                'pass_10s', 'pass_5s', 'pass_1s', 'pass_025s', 'passed')],
                'changed', [r['seed'] for r in group if r['passed'] != r['pass_10s']], flush=True)
            rows.extend(group)
    assert len(rows) == len(records) == 256
    for k in ('refine_deg','refine_urad_s','angular_residual_Nms','linear_residual_Ns','work_residual_J','orthogonality'):
        print(k,max(r[k] for r in rows if r[k]!=''))
    with (out/'audit.csv').open('w',encoding='utf8',newline='') as f:
        writer = csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def run(folder=ROOT, out=ROOT):
    folder, out = Path(folder), Path(out)
    out.mkdir(parents=True, exist_ok=True)
    with (folder/'recovery.csv').open(encoding='utf8',newline='') as f:
        records = {(r['shape'],r['band'],int(r['seed'])):r for r in csv.DictReader(f) if r['model']=='memory'}
    compare(folder, records, out)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('out',nargs='?',type=Path,default=ROOT)
    args = parser.parse_args()
    run(out=args.out)
