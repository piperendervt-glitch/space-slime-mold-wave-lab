"""Independent two-body check for SW16 using elliptic Kepler f and g.

The Sun-facing neutral load scales as 1/r^2 and can be absorbed into mu.
No thrust, mutual gravitation, or other perturbations are included here.
Input and output are Cartesian offsets in a *rotating* radial/along basis
about the moving point at one au, including rotating coordinate velocities.
The propagation itself takes place in an inertial frame at 62 decimal digits.
"""
from decimal import Decimal, localcontext
from functools import lru_cache
from pathlib import Path
import math
import sys
import numpy as np

AU = 149597870700.
MU = 1.32712440041279419e20
TAU = Decimal("6.2831853071795864769252867665590057683943387987502116419498891846156328125724")


@lru_cache(maxsize=1)
def effective_mu():
    path = str(Path(__file__).resolve().parent.parent/'swarm')
    if path not in sys.path:
        sys.path.insert(0, path)
    from motion import optics
    return MU-optics()[0]*AU**2/.01


def _sincos(angle):
    """Decimal sin and cos with argument reduction for many revolutions."""
    z = angle.remainder_near(TAU)
    w = -z*z
    sn = a = z
    cs = b = Decimal(1)
    for k in range(2, 200, 2):
        a *= w/(k*(k+1))
        b *= w/((k-1)*k)
        if sn+a == sn and cs+b == cs:
            return sn, cs
        sn += a
        cs += b
    raise ArithmeticError("sine/cosine series did not converge")


def kepler(t, x, y, u, v):
    """One test body. Seconds, metres and metres per second. Near-circular inputs."""
    with localcontext() as ctx:
        ctx.prec = 62
        dt, x, y, u, v = (Decimal.from_float(float(z)) for z in (t, x, y, u, v))
        radius = Decimal.from_float(AU)
        mu = Decimal.from_float(effective_mu())
        omega = (mu/radius**3).sqrt()

        # Inertial position and velocity at t=0, axes aligned at injection.
        X, Y = radius+x, y
        U, V = u-omega*Y, v+omega*X
        r0 = (X**2+Y**2).sqrt()
        ia = 2/r0-(U**2+V**2)/mu
        if ia <= 0:
            raise ValueError("elliptic initial state required")
        a = 1/ia
        n = (mu/a**3).sqrt()
        ecos0 = 1-r0/a
        esin0 = (X*U+Y*V)/(mu*a).sqrt()

        # Use an eccentric-anomaly increment. No singular argument of periapsis
        # or initial true anomaly is needed for the exact circular solution.
        mean = n*dt
        E = mean
        for _ in range(24):
            sn, cs = _sincos(E)
            residual = E-mean-ecos0*sn+esin0*(1-cs)
            shift = residual/(1-ecos0*cs+esin0*sn)
            if abs(shift) < Decimal("1e-52"):
                break
            E -= shift
        else:
            raise ArithmeticError("elliptic Kepler equation did not converge")

        f = 1-a/r0*(1-cs)
        g = dt-(E-sn)/n
        rx, ry = f*X+g*U, f*Y+g*V
        r = (rx**2+ry**2).sqrt()
        fd = -(mu*a).sqrt()*sn/(r0*r)
        gd = 1-a/r*(1-cs)
        vx, vy = fd*X+gd*U, fd*Y+gd*V
        st, ct = _sincos(omega*dt)
        R, T = ct*rx+st*ry, ct*ry-st*rx
        return np.array([R-radius, T, ct*vx+st*vy+omega*T,
                         ct*vy-st*vx-omega*R], dtype=float)


def check():
    """Circular phase, time reversal, and independent small-error Hill limit."""
    phase = 150000./AU
    offset = np.array([-2*AU*math.sin(phase/2)**2, AU*math.sin(phase), 0., 0.])
    n = math.sqrt(effective_mu()/AU**3)
    for years in (1, 2, 10):
        t = years*365.25*86400.
        assert np.linalg.norm(kepler(t,0,0,0,0)) < 1.e-30
        assert np.max(abs(kepler(t,*offset)-offset)) < 1.e-9
        for dv in (.0007,-.0007):
            r = kepler(t,0,0,0,dv)
            err = kepler(-t,*r)-[0,0,0,dv]
            assert np.linalg.norm(err[:2]) < 1.e-7
            assert np.linalg.norm(err[2:]) < 1.e-14
        h = 1.e-8
        derivative = (kepler(t,0,0,0,h)-kepler(t,0,0,0,-h))/(2*h)
        expected = [2*(1-math.cos(n*t))/n,(4*math.sin(n*t)-3*n*t)/n,
                    2*math.sin(n*t),4*math.cos(n*t)-3]
        assert np.allclose(derivative,expected,rtol=1.e-11,atol=1.e-8)
    return True


if __name__ == "__main__":
    check()
    for days in (365.25,730.5,3652.5):
        for v in (.0007,-.0007):
            state = kepler(days*86400.,0,0,0,v)
            print(days,v,state,"distance (m)",np.linalg.norm(state[:2]))
