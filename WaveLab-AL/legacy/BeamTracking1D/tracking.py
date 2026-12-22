"""LUNA 60 | lateral response of a pre-optimized, passive diffractive body.

Run from the extracted kit. No network, training or GPU required.
The source moves the beam footprint laterally without tilting the wavefront.
Only x is free. This is a surrogate experiment, not free flight.
"""
import csv
from pathlib import Path
import numpy as np
from scipy.interpolate import CubicSpline
from scipy.integrate import solve_ivp
from restore import evaluate

ROOT = Path(__file__).resolve().parent
N, SEED, SEGMENTS = 1000, 602, 6
MASS_KG, POWER_W, RADIUS_MM = 0.010, 1.0, 2.0
ACC_SCALE = 1e-6 * POWER_W / MASS_KG  # (nN/W) to mm/s^2
T_LIST = (60, 300, 600, 900, 1200, 1500, 1800, 2700, 3600)


def get_force():
    data = np.loadtxt(ROOT/'restore.csv', delimiter=',', skiprows=1)
    phase = np.loadtxt(ROOT/'restore_phase_rad.csv', delimiter=',', skiprows=1)[:, 1:]
    x, fx, fz, _, flat = data.T
    # Reconstruct the force curve from the phase weights, then check its signs.
    rebuilt = np.array(evaluate(phase, x))
    np.testing.assert_allclose(rebuilt, [fx, fz], atol=1e-10, rtol=0)
    assert np.max(np.abs(flat)) < 1e-8 and np.max(np.abs(fx+fx[::-1])) < 1e-6
    # Re-evaluate the same trained plates to +/-30 mm, because some paths
    # leave the original +/-15 mm table. Do not extrapolate from saved forces.
    xx = np.linspace(-30., 30., 601)
    fx_full, _ = evaluate(phase, xx)
    np.testing.assert_allclose(fx_full[150:451],fx,atol=1e-10,rtol=0)
    force = CubicSpline(xx, fx_full, extrapolate=False)
    def crossing(t, state):
        return state[0]
    result = solve_ivp(lambda t, y: [y[1], ACC_SCALE * force(y[0])],
                       [0., 550.], [5., 0.], events=crossing, max_step=1.,
                       rtol=1e-10, atol=1e-11)
    t0 = result.t_events[0][0]
    assert abs(t0 - 473.7767) < .01
    print('Static offset 5 mm, first crossing [s]', round(t0, 5))
    print('On-axis Fz [nN/W] (excluded from 1D motion)', fz[len(fz)//2])
    print('Linearized undamped period [s]', 2*np.pi/np.sqrt(-ACC_SCALE*force(0.,1)))
    return force


def simulate(force, waypoints, segment_s, steps):
    """Velocity Verlet in lab coordinates. End-of-step sampling with no extrapolation."""
    dt = segment_s/steps
    x, v = np.zeros(N), np.zeros(N)
    a = ACC_SCALE*force(x)
    hits, flat_hits = np.zeros(N), np.zeros(N)
    outside = np.zeros(N,dtype=bool)
    sq, flat_sq, peak = 0., 0., 0.
    for left, right in zip(waypoints[:-1], waypoints[1:]):
        for k in range(1, steps+1):
            beam = left+(right-left)*(k/steps)
            x += dt*(v+0.5*dt*a)
            error = x-beam
            next_a = ACC_SCALE*force(error)
            if not np.isfinite(next_a).all():
                raise ValueError("Outside recalculated domain +/- 30 mm. No extrapolation.")
            outside |= np.abs(error)>15
            v += (dt/2)*(a+next_a)
            a = next_a
            hits += np.abs(error) <= RADIUS_MM
            flat_hits += np.abs(beam) <= RADIUS_MM  # flat reference at rest, zero lateral force
            sq += error @ error
            flat_sq += beam @ beam
            peak = max(peak, np.max(np.abs(error)))
    samples = steps*(len(waypoints)-1)
    pct, ref = 100*hits/samples, 100*flat_hits/samples
    return dict(segment_s=segment_s, duration_s=segment_s*(len(waypoints)-1),
                step_s=dt, passive_pct=pct.mean(), flat_pct=ref.mean(),
                paired_delta_pp=(pct-ref).mean(), paired_se_pp=(pct-ref).std(ddof=1)/np.sqrt(N),
                passive_rms_mm=np.sqrt(sq/(samples*N)), flat_rms_mm=np.sqrt(flat_sq/(samples*N)),
                peak_abs_error_mm=peak, paths_beyond_15mm=int(outside.sum()))


def main():
    f = get_force()
    rng = np.random.default_rng(SEED)
    path = np.vstack([np.zeros(N),rng.uniform(-3.,3.,(SEGMENTS,N))])
    rows = []
    for t in T_LIST:
        coarse = simulate(f,path,t,600)
        fine = simulate(f,path,t,1200)
        rows.extend([coarse,fine])
        print(t, 's/leg | passive %, flat %, RMS mm, peak mm',
              *(round(fine[k],5) for k in ('passive_pct','flat_pct','passive_rms_mm','peak_abs_error_mm')))
        for key in ('passive_pct','flat_pct'):
            assert abs(coarse[key]-fine[key]) < 0.05
    with (ROOT/'results.csv').open('w',encoding='utf-8',newline='') as out:
        log = csv.DictWriter(out, fieldnames=rows[0].keys())
        log.writeheader()
        log.writerows(rows)
    # Estimate incident solar power near 60 GHz. Uniform solar disc, both polarizations.
    solid_angle = np.pi*np.deg2rad(16/60)**2
    incident = 2*1.380649e-23*6800*(60e9/299792458.)**2 * solid_angle * .05**2 * 1e9
    print('Quiet Sun 60 GHz, 1 GHz bandwidth, estimated incident pW',incident*1e12)


if __name__ == '__main__':
    main()
