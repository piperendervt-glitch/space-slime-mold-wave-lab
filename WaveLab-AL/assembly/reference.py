"""Independent randomized quasi-Monte Carlo ray checks for the SW29 solver."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import csv
import json
import subprocess
import numpy as np
from scipy.stats import qmc
from numba import njit

HERE = Path(__file__).resolve().parent
LIGHT, LENGTH, RHO, C = 1361., .05, .65, 299792458.
MAX_D = 18
REPS = 8
SHAPES = {
    'plate': [(2, 0.)],
    'edge2': [(0, -.5), (2, -.5)],
    'cross2': [(0, 0.), (2, 0.)],
    'corner3': [(0, -.5), (1, -.5), (2, -.5)],
    'cross3': [(0, 0.), (1, 0.), (2, 0.)],
    'cube': [(k, a) for k in range(3) for a in (-.5, .5)]
}
DIRS = [(1, 2, 3), (-1, -2, -3), (3, -1, 2), (1, 0, 0), (-1, -1, -1)]
CASES = [(shape, direction) for shape in SHAPES for direction in DIRS]


def assembly(shape):
    axes, offsets = map(np.array, zip(*SHAPES[shape]))
    # All panels have equal mass. The common origin is not necessarily the COM.
    center = (np.eye(3)[axes] * offsets[:, None]).mean(0)
    return axes, offsets, center


@njit(nogil=True)
def trace(points, direction, axes, offsets, center):
    """Uniform rays on the upstream cube faces. All lengths in unit sides.
    Columns 0:7 = intercepted power, impulse x/y/z, torque x/y/z.
    Columns 7:10 = absorption, exit, repeated-hit irradiance; 10:17 = budget residuals.
    """
    total = np.zeros(17)
    worst = np.zeros(7)
    x = np.zeros(3)
    d = np.zeros(3)
    moment = np.zeros(3)
    change = np.zeros(3)
    s = np.zeros(10)
    max_hits = 0
    for face in range(3):
        if direction[face] == 0.:
            continue
        # Rays in this stratum intercept equal projected areas, independent of shape.
        watts = LIGHT * LENGTH**2 * abs(direction[face]) / len(points)
        for j in range(len(points)):
            x[face] = -.5 if direction[face] > 0 else .5
            x[(face+1)%3] = points[j, face*2] - .5
            x[(face+2)%3] = points[j, face*2+1] - .5
            d[:] = direction
            for k in range(3):
                a, b = (k+1)%3, (k+2)%3
                moment[k] = (x[a]-center[a])*d[b] - (x[b]-center[b])*d[a]
            s[:] = 0.
            w = 1.
            hits = 0
            while True:
                best, plane = 1.e100, -1
                for m in range(len(axes)):
                    k = axes[m]
                    if d[k] == 0.:
                        continue
                    dist = (offsets[m] - x[k]) / d[k]
                    # A boundary panel at the launch point counts once.
                    if dist < 0. or (hits and dist <= 1.e-13) or dist >= best:
                        continue
                    a, b = (k+1)%3, (k+2)%3
                    if abs(x[a]+dist*d[a]) <= .5 and abs(x[b]+dist*d[b]) <= .5:
                        best, plane = dist, k
                if plane == -1:
                    break
                hits += 1
                if hits > 12:
                    raise RuntimeError('Unexpected trapped path')
                for k in range(3):
                    x[k] += best*d[k]
                    out = -d[k] if k == plane else d[k]
                    change[k] = w*(d[k]-RHO*out)
                    s[1+k] += change[k]
                    d[k] = out
                for k in range(3):
                    a, b = (k+1)%3, (k+2)%3
                    s[4+k] += (x[a]-center[a])*change[b] - (x[b]-center[b])*change[a]
                s[7] += w*(1.-RHO)
                if hits > 1:
                    s[9] += w
                w *= RHO
            if hits == 0:
                continue
            max_hits = max(max_hits, hits)
            s[0], s[8] = 1., w
            maxerr = abs(1.-w-s[7])
            worst[0] = max(worst[0], maxerr)
            for k in range(3):
                a, b = (k+1)%3, (k+2)%3
                exit_moment = (x[a]-center[a])*d[b] - (x[b]-center[b])*d[a]
                worst[1+k] = max(worst[1+k], abs(direction[k]-w*d[k]-s[1+k]))
                worst[4+k] = max(worst[4+k], abs(moment[k]-w*exit_moment-s[4+k]))
            for k in range(10):
                total[k] += watts*s[k]
    total[1:7] *= 1.e9/C
    total[4:7] *= LENGTH*1000.
    total[10:] = worst
    return total, max_hits


def sample(case, points):
    shape, raw = case
    d = np.asarray(raw, dtype=float)/np.linalg.norm(raw)
    axes, offsets, center = assembly(shape)
    runs = [trace(p, d, axes, offsets, center) for p in points]
    vals = np.array([s for s, _ in runs])
    mean = vals.mean(0)
    se = vals[:, :7].std(0, ddof=1)/np.sqrt(len(points))
    if shape in ('plate', 'cube'):
        power = LIGHT*LENGTH**2*sum(abs(d[a]) for a in set(axes))
        assert abs(mean[0]-power) < (.001 if shape == 'plate' else 1.e-8)
    if shape == 'plate':
        reflected = d * [1., 1., -1.]
        assert np.linalg.norm(mean[1:4] - power*1.e9/C*(d-RHO*reflected)) < .005
    assert abs(mean[0]-mean[7]-mean[8]) < 1.e-8
    assert np.max(vals[:, 10:]) < 1.e-12
    row = dict(shape=shape, dx=raw[0], dy=raw[1], dz=raw[2], repetitions=len(points),
               rays_per_face=len(points[0]),
               P_abs_W=mean[7], P_exit_W=mean[8], repeated_hits_W=mean[9],
               max_hits=max(h for _, h in runs),
               max_ray_power_residual=vals[:, 10].max(),
               max_ray_impulse_residual=vals[:, 11:14].max(),
               max_ray_moment_residual=vals[:, 14:].max())
    return row, mean[:7], se


def samples(log_n=MAX_D, reps=REPS):
    points = [qmc.Sobol(6, scramble=True, seed=29000+i).random_base2(log_n)
              for i in range(reps)]
    trace(points[0][:4], np.array([1., 0., 0.]), *assembly('plate'))
    with ThreadPoolExecutor(4) as pool:
        return list(pool.map(lambda case: sample(case, points), CASES))


def js_results():
    # The comparison data are imported only after independent sampling.
    code = """
const solver = require('./optical.js');
const fs = require('node:fs');
const jobs = JSON.parse(fs.readFileSync(0, 'utf8'));
const results = jobs.map(([shape, v]) => {
    const d = v.map(x => x / Math.hypot(...v));
    const a = solver.solve(shape,d,0.65,1361);
    return [a.power,...a.force,...a.torque,a.heat,a.escaped,a.intercept-a.power,a.maxHits];
});
process.stdout.write(JSON.stringify(results));
"""
    out = subprocess.run(['node', '-e', code], cwd=HERE, input=json.dumps(CASES),
                         text=True, capture_output=True, check=True)
    values = np.array(json.loads(out.stdout), dtype=float)
    assert values.shape == (len(CASES), 11) and np.isfinite(values).all()
    return values


def run(out=HERE):
    coarse = samples(log_n=14)
    estimates = samples()
    exact = js_results()
    rows = []
    names = ('P_W', 'Fx_nN', 'Fy_nN', 'Fz_nN', 'Tx_nNmm', 'Ty_nNmm', 'Tz_nNmm')
    for (row, est, se), (_, low, _), js in zip(estimates, coarse, exact):
        for k, name in enumerate(names):
            row['sample_'+name] = est[k]
            row['se_'+name] = se[k]
            row['solver_'+name] = js[k]
        row.update(solver_abs_W=js[7], solver_exit_W=js[8], solver_repeated_hits_W=js[9],
                   err_abs_W=abs(row['P_abs_W']-js[7]), err_exit_W=abs(row['P_exit_W']-js[8]),
                   err_repeated_hits_W=abs(row['repeated_hits_W']-js[9]),
                   coarse_err_P_W=abs(low[0]-js[0]),
                   coarse_err_F_nN=np.linalg.norm(low[1:4]-js[1:4]),
                   coarse_err_T_nNmm=np.linalg.norm(low[4:7]-js[4:7]))
        assert row['max_hits'] == js[10]
        row.update(err_P_W=abs(est[0]-js[0]),
                   err_F_nN=np.linalg.norm(est[1:4]-js[1:4]),
                   err_T_nNmm=np.linalg.norm(est[4:7]-js[4:7]))
        rows.append(row)
    out = Path(out)
    out.mkdir(parents=True, exist_ok=True)
    with (out/'reference.csv').open('w', encoding='utf8', newline='') as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator='\n')
        w.writeheader()
        w.writerows(rows)
    for k, lim in [('err_P_W', .001), ('err_F_nN', .005), ('err_T_nNmm', .10),
                   ('err_abs_W', .001), ('err_exit_W', .001), ('err_repeated_hits_W', .001)]:
        worst = max(rows, key=lambda a: a[k])
        print(k, worst[k], worst['shape'], worst['dx'], worst['dy'], worst['dz'])
        assert worst[k] < lim, worst
    return rows


if __name__ == '__main__':
    run()
