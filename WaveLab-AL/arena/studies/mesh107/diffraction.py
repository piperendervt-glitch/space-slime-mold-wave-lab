"""Phase 107. Independent scalar 1D slit check. Run locally with Python + NumPy + SciPy."""
import csv
from pathlib import Path
import numpy as np
from scipy.special import fresnel
from scipy.integrate import simpson

HERE = Path(__file__).resolve().parent
WIDTH, DIST, HALF = 0.300, 1.250, 0.300  # mm, detector covers [-HALF, HALF]
ALPHA = np.deg2rad(0.266)  # assumed angular radius of a uniform solar disc
WAVELENGTHS = (450, 550, 650, 850, 1100)  # nm
ILLUSTRATIVE = np.full(len(WAVELENGTHS), 1 / len(WAVELENGTHS))
ANGLES = np.array([-5., -3., -1., -.1, 0., .1, 1., 3., 5.])
MODES = ['geom_point', 'geom_disc', 'fresnel_550_point',
         *[f'fresnel_{nm}_disc' for nm in WAVELENGTHS], 'fresnel_equal_disc']


def rays(theta_deg, nodes):
    """Quadrature for the projected angular density 2 sqrt(1-u^2) / pi."""
    if nodes:
        phi = np.pi * np.arange(1, nodes + 1) / (nodes + 1)
        w = (2 / (nodes + 1)) * np.sin(phi)**2
        alpha = ALPHA * np.cos(phi)
    else:
        w, alpha = np.ones(1), np.zeros(1)
    assert abs(w.sum() - 1.) < 2e-14
    theta = np.deg2rad(theta_deg) + alpha
    # Paraxial Fresnel profile translated by geometric chief ray.
    return DIST * np.tan(theta), DIST / np.cos(theta)**2, w


def intensity(y, nm):
    """Irradiance relative to the incident plane wave, omitting global phase."""
    k = np.sqrt(2 / (nm * 1e-6 * DIST))
    s1, c1 = fresnel(k * (WIDTH/2 - y))
    s0, c0 = fresnel(k * (-WIDTH/2 - y))
    return .5 * ((s1 - s0)**2 + (c1 - c0)**2)


def integrate(theta_deg, nm, intervals, nodes):
    """Return [P+, P-, dP+/dtheta, dP-/dtheta] per unit power at the opening."""
    shift, jac, w = rays(theta_deg, nodes)
    if nm == 0:
        def overlap(lo, hi):
            return np.maximum(0., np.minimum(hi, shift+WIDTH/2) - np.maximum(lo, shift-WIDTH/2))
        a, b = overlap(0., HALF), overlap(-HALF, 0.)
        edge = (np.abs(np.array([[-HALF], [0.], [HALF]]) - shift) < WIDTH/2).astype(float)
    else:
        y = np.linspace(-HALF, HALF, 2*intervals+1)
        f = intensity(y[None, :] - shift[:, None], nm)
        a = simpson(f[:, intervals:], dx=HALF/intervals, axis=1)
        b = simpson(f[:, :intervals+1], dx=HALF/intervals, axis=1)
        edge = f[:, [0, intervals, 2*intervals]].T
    # Integral derivative with moving profile equals I(left) - I(right).
    ap = (edge[1] - edge[2]) * jac
    bp = (edge[0] - edge[1]) * jac
    return np.array([w @ x for x in (a, b, ap, bp)]) / WIDTH


def observables(v):
    a, b, ap, bp = v
    eta, raw = a+b, a-b
    assert min(a, b) >= 0 and 0 < eta <= 1 + 1e-12
    return np.array([a, b, eta, raw, raw/eta, ap-bp,
                     ((ap-bp)*eta - raw*(ap+bp)) / eta**2])


def compute(intervals, nodes):
    rows = []
    for theta in ANGLES:
        def point(nm):
            return integrate(theta, nm, intervals, 0)
        def disc(nm):
            return integrate(theta, nm, intervals, nodes)
        spectral = np.array([disc(nm) for nm in WAVELENGTHS])
        series = [point(0), disc(0), point(550), *spectral, ILLUSTRATIVE @ spectral]
        rows.append([observables(v) for v in series])
    a = np.array(rows)
    # Power before normalization is positive, the split response is odd.
    assert np.max(np.abs(a[:, :, 0] - a[::-1, :, 1])) < 5e-13
    assert np.max(np.abs(a[:, :, 2] - a[::-1, :, 2])) < 5e-13
    assert np.max(np.abs(a[:, :, 4] + a[::-1, :, 4])) < 5e-13
    assert np.all(a[ANGLES > 0, :, 3] > 0)
    assert np.max(np.abs(a[:, 0, 4] - 2*DIST*np.tan(np.deg2rad(ANGLES))/WIDTH)) < 1e-12
    return a


def report(table):
    mid = table[4]
    one = table[6]
    print('source, center D/rad, center raw/rad, 1deg D, eta, D gain, raw gain')
    for i, mode in enumerate(MODES):
        print(mode, *[f'{x:.9f}' for x in (
            mid[i, 6], mid[i, 5], one[i, 4], one[i, 2],
            one[i, 4]/one[0, 4], one[i, 3]/one[0, 3])], flush=True)


def main():
    levels = [(256,16), (512,32), (1024,64), (2048,128)]
    if any(n % 2 for n, _ in levels):
        raise ValueError('Use even Simpson interval counts')
    results = [compute(n,k) for n,k in levels]
    ref = results[-1]
    report(ref)
    # Refinement tests both spatial sampling and angular averaging.
    with (HERE/'diffraction_checks.csv').open('w', encoding='utf-8', newline='') as f:
        wr = csv.writer(f, lineterminator='\n')
        wr.writerow(['intervals_per_half','disc_nodes','max_abs_collection_error',
                     'max_abs_split_error','max_abs_slope_error_per_rad'])
        for (n,k), data in zip(levels[:-1], results[:-1]):
            errors = np.abs(data-ref).max(axis=(0,1))
            wr.writerow([n,k,*errors[[2,4,6]]])
            print('refinement', n, k, 'vs', *levels[-1], *errors[[2,4,6]])
        assert max(errors[2],errors[4]) < 2e-7 and errors[6] < 1e-5
    with (HERE/'diffraction.csv').open('w', encoding='utf-8', newline='') as f:
        wr = csv.writer(f, lineterminator='\n')
        wr.writerow(['source','theta_deg','Pplus','Pminus','collection','difference',
                     'normalized_split','d_difference_per_rad','d_split_per_rad',
                     'difference_gain_vs_geom_point','split_gain_vs_geom_point'])
        for j,name in enumerate(MODES):
            for i,theta in enumerate(ANGLES):
                it = ref[i,j]
                # At zero incidence the gain is defined by the slope ratio.
                pos = 3 if theta else 5
                ratio = it[pos:pos+2] / ref[i,0,pos:pos+2]
                wr.writerow([name, theta, *[f'{x:.12f}' for x in (*it,*ratio)]])


if __name__ == '__main__':
    main()
