"""Passive free-space two-mask solar D²NN, scalar spectral model, units µm.

No waveguide, input/output coupler or radiated probe. Lookup coefficients
multiply intercepted optical power / c in the instantaneous plate frame.
"""
from functools import lru_cache

import numpy as np

NAMES = ('flat', 'right', 'left', 'hot_right', 'hot_left', 'high', 'low')
N = 15  # odd so the two signs of every represented spatial frequency coexist
PITCH, GAP = .24, 2.4
ABS = .20
ANGLES = np.arange(-180., 181.)
BANDS = 96


def spectrum(count=BANDS):
    # Integrate a 5772 K blackbody over log wavelength. Unpolarized scalar:
    # the two incoherent polarizations have identical response in this model.
    edges = np.geomspace(.15, 25., count+1)
    w = np.sqrt(edges[:-1]*edges[1:])
    p = np.diff(edges)/(w**5*np.expm1(14387.77/(5772.*w)))
    return w, p/p.sum()


def channels(angles, count):
    """Fourier channels of a sampled phase cell, relative to incident carrier."""
    w, wt = spectrum(count)
    a = np.deg2rad(angles)[:, None, None]
    x, y = np.cos(a), np.sin(a)
    y = np.where(np.abs(y)<1.e-14, 0., y)
    tangent = y + w[None, :, None]*np.fft.fftfreq(N, PITCH)
    normal = np.sqrt(np.maximum(0., 1.-tangent**2))
    phases = np.exp(2j*np.pi*normal*GAP/w[None, :, None])*(normal > 0.)
    phase_rate = 2*np.pi*(.48+.012/w**2)/w
    return wt, x, y, tangent, normal, phases, phase_rate


def scatter(h, angles=ANGLES, count=BANDS, audit=False):
    """Energy and momentum per intercepted power for each incidence angle."""
    angles = np.atleast_1d(angles)
    wt, x, y, t, z, phase, k = channels(angles, count)
    mask = np.exp(1j*k[None, :, None]*np.asarray(h)[:, None, :])
    first, second = np.where(x<0, mask[1], mask[0]), np.where(x<0, mask[0], mask[1])
    # Both FFTs are unitary. Evanescent / unavailable bins are not counted
    # as traveling waves. See optics.md for the unresolved-scatter closure.
    u = np.fft.fft(first/np.sqrt(N), norm='ortho')
    v = np.fft.ifft(u*phase, norm='ortho')
    modes = np.fft.fft(v*second, norm='ortho')
    power = np.abs(modes)**2*(z>0)*(1-ABS)
    transmitted = np.sum(power, axis=2)
    unresolved = 1.-ABS-transmitted
    if unresolved.min() < -1.e-12:
        raise ArithmeticError('non-passive phase screen')
    pn = np.sign(x[:, :, 0])*np.sum(power*z, axis=2)
    pt = np.sum(power*t, axis=2)
    fn, ft = x[:, :, 0]-pn, y[:, :, 0]-pt
    coeff = np.column_stack([(fn*wt).sum(1), (ft*wt).sum(1), np.full(len(x), ABS)])
    if audit:
        return coeff, dict(f_normal=fn, f_tangent=ft, transmission=transmitted,
                           diffuse=unresolved, power=power, outgoing_n=pn, outgoing_t=pt)
    return coeff


def train(name):
    """Offline inverse design at normal incidence; return two material profiles."""
    from scipy.optimize import minimize
    weight, _, _, tang, normal, phase, k = channels(np.array([0.]), BANDS)
    # L-BFGS-B, exact adjoint of the two FFT masks. Loss is a power-weighted
    # quadratic angular cost. Unresolved scatter scores zero, not a reward.
    target = {'right': -.63, 'high': .88, 'low': .33}[name]
    directional = name == 'right'
    t = tang[0] if directional else np.abs(tang[0])
    reward = (1.-1.7*(t-target)**2)*(normal[0]>0)*weight[:, None]
    x = (np.arange(N)-N//2)*PITCH
    slope = x if directional else np.abs(x)
    initial = np.clip(.92+target*slope[None, :]*np.array([[.63],[.85]]), .08, 1.74)

    def objective(flat):
        h = flat.reshape(2, N)
        if not directional:
            h = .5*(h+h[:, ::-1])
        a, b = np.exp(1j*k[None, :, None]*h[:, None, :])
        incoming = a/np.sqrt(N)
        pre = np.fft.ifft(np.fft.fft(incoming)*phase[0])
        out = pre*b
        modes = np.fft.fft(out, norm='ortho')
        value = (np.abs(modes)**2*reward).sum()
        grad2 = np.fft.ifft(reward*modes, norm='ortho')
        grad1 = np.fft.ifft(np.fft.fft(grad2*b.conj())*phase[0].conj())
        gradient = -2*(k[None, :, None]*np.imag([incoming*grad1.conj(),out*grad2.conj()])).sum(1)
        if not directional:
            gradient = .5*(gradient+gradient[:, ::-1])
        return -value, -gradient.ravel()

    result = minimize(objective, initial.ravel(), jac=True, bounds=[(0,1.8)]*(2*N),
                      method='L-BFGS-B', options={'maxiter':120, 'ftol':1.e-12})
    h = result.x.reshape(2,N)
    if not directional:
        h = .5*(h+h[:, ::-1])
    return h.round(6)


def profiles():
    """Frozen train() outputs (µm) for deterministic replay without SciPy."""
    return {
        'right': np.array([
            [1.51603, 1.413974, 1.352127, 1.347092, 1.352158, 1.266475, 1.160566, 1.030628,
             0.913748, 0.764123, 0.663924, 0.545813, 0.377299, 0.213769, 0.021281],
            [1.8, 1.588789, 1.409661, 1.268508, 1.103647, 0.908284, 0.812533, 0.725502,
             0.668577, 0.57632, 0.44224, 0.35223, 0.214551, 0.125817, 0.0],
        ]),
        'high': np.array([
            [1.8, 1.8, 1.53457, 1.26585, 0.969844, 0.644909, 0.295111, 0.0,
             0.295111, 0.644909, 0.969844, 1.26585, 1.53457, 1.8, 1.8],
            [0.984265, 1.228968, 1.340113, 1.427454, 1.45346, 1.452568, 1.462051, 1.470542,
             1.462051, 1.452568, 1.45346, 1.427454, 1.340113, 1.228968, 0.984265],
        ]),
        'low': np.array([
            [1.656715, 1.497705, 1.315277, 1.128422, 0.94801, 0.784688, 0.660954, 0.610635,
             0.660954, 0.784688, 0.94801, 1.128422, 1.315277, 1.497705, 1.656715],
            [1.305583, 1.303056, 1.292028, 1.248288, 1.172168, 1.074301, 0.944514, 0.890045,
             0.944514, 1.074301, 1.172168, 1.248288, 1.292028, 1.303056, 1.305583],
        ]),
    }


def make_tables(count=BANDS):
    """Return [tile, incidence in deg + 180, cold/neutral/hot, normal/tangent/absorption]."""
    h = profiles()
    flat = np.column_stack([np.cos(np.deg2rad(ANGLES)),np.sin(np.deg2rad(ANGLES)),
                            np.ones(len(ANGLES))])*ABS
    flat[np.abs(flat)<1.e-14] = 0.
    right = scatter(h['right'], count=count)
    left = right[::-1]*[1,-1,1]
    neutral = (right+left)*.5
    def symmetric(name):
        data = scatter(h[name], count=count)
        return (data+data[::-1]*[1,-1,1])*.5
    def stable(tile):
        return np.repeat(tile[:,None,:],3,axis=1)
    switch = np.stack([left, neutral, right],axis=1)
    return np.ascontiguousarray([stable(flat),stable(right),stable(left),switch,switch[:,::-1],
                                 stable(symmetric('high')),stable(symmetric('low'))])


@lru_cache(maxsize=1)
def tables():
    result = make_tables()
    result.flags.writeable = False
    return result


if __name__ == '__main__':
    for name, item in zip(NAMES,tables()):
        print(name, item[180].round(5).tolist())
    for name, profile in profiles().items():
        print(name,profile.tolist())
