"""AL9–14 planar Sun + radiation, SI. No trajectory feedback in the optical law."""
import math
import numpy as np
from numba import njit
from optics import tables

AU, GM, C = 149597870700., 1.32712440041279419e20, 299792458.
D, YEAR = 86400., 365.25 * 86400.
WIDTH, MASS, FLUX = .05, .010, 1361.
I = MASS * WIDTH**2/12
POWER = WIDTH**2*FLUX
F0 = POWER/C
A0 = F0/MASS
DEG = math.pi/180.
ABS, EPS, SIGMA = .2, .8, 5.670374419e-8
T0 = (ABS*FLUX/(2*EPS*SIGMA))**.25
# Reference thermal mass 8 J/K. One constant heat capacity for the whole membrane.
CAP = 8.
LIMIT = 100_000.
DAYS = 730.5

# genotype: right/left share, thermochromic share (sign determines polarity),
# high-index share of rest, transition width K, differential placement, heat capacity J/K.
BASE = np.array([.22, .48, .5, .20, .28, CAP])
LOW = np.array([.06,-.60,.02,.05,.07,5.])
HIGH = np.array([.37,.60,.98,3.,.45,12.])

def laminate(stage, genes, optical=None):
    # Two equal lateral halves. Uniformly interleaved independent optical tiles.
    # The difference of their normal pressures supplies an in-plane moment.
    if stage == 9:
        out = np.zeros((361,3,3))
        out[180,:,0] = 2.  # normal-incidence specular mirror, attitude imposed
        return out
    if optical is None:
        optical = tables()
    w, thermal, high, width, placement, capacity = genes
    assert 0 <= w+abs(thermal) <= 1 and abs(placement)<=1 and width>0 and capacity>0
    _, right, left, hot, cold, hi, lo = optical
    rest = (1-w-abs(thermal))*(high*hi+(1-high)*lo)
    tab = rest + abs(thermal)*(hot if thermal>0 else cold) + w*(right+left)/2
    half_difference = w*placement*(right-left)/2
    # Lever arm in body tangent direction is +/- width/4.
    assert np.max(abs(tab[:,:,2]-ABS)) < 1.e-12
    tab[:,:,2] = -WIDTH/4 * half_difference[:,:,0]
    if stage==10:
        # Matched, frozen q=0. Same sizes and materials as the active split.
        tab[:,:,:] = tab[:,1:2,:].copy()
    assert abs(tab[180,1,1]) < 1.e-12 and abs(tab[180,1,2]) < 1.e-12
    return np.ascontiguousarray(tab)

@njit(cache=True,nogil=True)
def equilibrium(inv2, proj):
    return T0*math.sqrt(math.sqrt(inv2*proj))

@njit(cache=True,nogil=True)
def heat_step(temp, teq, dt, capacity):
    # dT/dt = 2 eps sigma A (Teq^4 - T^4)/C. Local exponential with
    # midpoint estimate of the conductance (exact for linearized ODE).
    b = -2*EPS*SIGMA*WIDTH**2*dt/capacity
    mid = temp + (temp-teq)*math.expm1(.5*b*(temp+teq)*(temp**2+teq**2))
    return temp + (temp-teq)*math.expm1(b*(mid+teq)*(mid**2+teq**2))

@njit(cache=True,nogil=True)
def response(tab, stage, yaw, temp, band):
    # Only Sun incidence, body temperature, immutable geometry. No orbit error,
    # velocity, clock, true anomaly, or target vector. Incidence = -yaw.
    if stage==9:
        return 2.,0.,0.
    u = min(360.,max(0.,180.-yaw/DEG))
    i = min(359,int(u))
    f = u-i
    q = 0. if stage==10 else math.tanh((temp-T0)/band)
    k = 0 if q<0 else 2
    z = abs(q)
    bn, bt, moment = 0.,0.,0.
    for j in range(3):
        v = ((1.-f)*((1.-z)*tab[i,1,j]+z*tab[i,k,j])+
             f*((1.-z)*tab[i+1,1,j]+z*tab[i+1,k,j]))
        if j==0:
            bn=v
        elif j==1:
            bt=v
        else:
            moment=v
    co, si = math.cos(yaw), math.sin(yaw)
    proj = abs(co)
    return proj*(co*bn-si*bt),proj*(si*bn+co*bt),proj*moment

@njit(cache=True,nogil=True)
def kick(rho, h, cr, ct, moment, ref, v0, interval):
    # Offset variables to avoid subtracting two heliocentric positions.
    # h = physical specific angular momentum/AU - circular speed.
    inv = 1./(1.+rho)
    dh = interval*A0*ct*inv
    half = h+.5*dh
    du = interval*inv**2*((half*(2*v0+half)-v0**2*rho)*inv/AU + A0*(cr-ref))
    dw = interval*F0*moment*inv**2/I
    return du, dh, dw

@njit(cache=True,nogil=True)
def drift_rate(x, h, v0):
    rho=x/AU
    return (h-v0*rho*(2.+rho))/(AU*(1.+rho)**2)

@njit(cache=True,nogil=True)
def integrate(stage, tab, genes, initial, seconds, n, records, drag=False):
    # initial: tangential delta v [mm/s], radial delta v [mm/s],
    # radial and orbital phase offset [km], yaw [deg], angular rate [deg/h], dT [K].
    vt, vr, dx, along, tilt, spin, bias = initial
    ref = tab[180,1,0]
    v0 = math.sqrt(GM/AU-ref*A0*AU)
    mean = v0/AU
    dt = seconds/n
    free = stage>=13
    x = dx*1000.
    phi = along*1000./AU
    h = vt*.001 + (v0+vt*.001)*x/AU
    u = vr*.001
    yaw = tilt*DEG if free else 0.
    omega = spin*DEG/3600 if free else 0.
    teq = equilibrium(1./(1.+x/AU)**2, abs(math.cos(yaw)))
    temp = teq+(bias if stage>=12 else 0.)
    band, capacity = genes[3],genes[5]
    # Initial radiation parameters independent of starting velocity.
    cr,ct,arm = response(tab,stage,yaw,temp,band)
    # Sensitivity only: tangential Poynting-Robertson term of absorbed fraction.
    if drag and stage!=9:
        ct -= ABS*abs(math.cos(yaw))*(v0+h)/(C*(1.+x/AU))
    peak, last_out, age, e2, a2, max_yaw = 0.,-1.,seconds,0.,0.,0.
    energy, heat, mechanical, thermal_out, crossings = 0.,0.,0.,0.,0
    old_out = False
    rows = np.empty((records+1 if records else 0,10))
    at = 0
    for k in range(n+1):
        t = k*dt
        inv = 1./(1.+x/AU)
        err2 = x*x+4*AU*(AU+x)*math.sin(phi/2)**2
        peak = max(peak,err2)
        max_yaw = max(max_yaw,abs(yaw))
        outside = err2>LIMIT**2
        if outside:
            last_out = t
            age = min(age,t)
        if old_out and not outside:
            crossings += 1
        old_out = outside
        if records and at<=records and k==(at*n+records//2)//records:
            angle = mean*t
            rows[at,0] = t/D
            rows[at,1] = (1+x/AU)*math.cos(angle+phi)
            rows[at,2] = (1+x/AU)*math.sin(angle+phi)
            rows[at,3] = angle
            rows[at,4] = (x-2*(AU+x)*math.sin(phi/2)**2)/1000
            rows[at,5] = (AU+x)*math.sin(phi)/1000
            rows[at,6] = yaw/DEG
            rows[at,7] = F0*inv**2*cr*1e9
            rows[at,8] = F0*inv**2*ct*1e9
            rows[at,9] = temp
            at += 1
        if k==n:
            break
        if abs(x)>AU*.25 or not math.isfinite(err2+yaw+temp):
            raise ValueError("Outside local model")
        e2 += err2
        a2 += yaw**2
        du,dh,dw = kick(x/AU,h,cr,ct,arm,ref,v0,.5*dt)
        u += du
        h += dh
        if free:
            omega += dw
        midx = x + .5*dt*u
        phase_step = dt*drift_rate(midx,h,v0)
        phi += phase_step
        x += dt*u
        dyaw = (dt*omega-phase_step) if free else 0.
        midproj = abs(math.cos(yaw+.5*dyaw))
        midinv = 1./(1.+midx/AU)
        yaw += dyaw
        if abs(yaw)>math.pi:
            yaw = (yaw+math.pi)%(2*math.pi)-math.pi
        pin = POWER*midinv**2*midproj
        energy += pin*dt
        if stage>=12:
            midpoint = equilibrium(midinv**2,midproj)
            prev = temp
            temp = heat_step(temp,midpoint,dt,capacity)
            heat += ABS*pin*dt
            thermal_out += 2*EPS*SIGMA*WIDTH**2*(.5*(temp+prev))**4*dt
        else:
            temp = equilibrium(1./(1.+x/AU)**2,abs(math.cos(yaw)))
        prev_cr, prev_ct, prev_arm = cr,ct,arm
        cr,ct,arm = response(tab,stage,yaw,temp,band)
        if drag and stage!=9:
            ct -= ABS*abs(math.cos(yaw))*(v0+h)/(C*(1.+x/AU))
        mechanical += F0*.5*midinv**2*dt*((cr+prev_cr)*u+
                       (ct+prev_ct)*(h+v0)*midinv+(arm+prev_arm)*(omega+mean))
        du,dh,dw = kick(x/AU,h,cr,ct,arm,ref,v0,.5*dt)
        u += du
        h += dh
        if free:
            omega += dw
    storage = capacity*(temp-teq-bias) if stage>=12 else 0.
    return np.array([math.sqrt(peak),math.sqrt(err2),math.sqrt(e2/n),age/D,
                     last_out/D,math.sqrt(a2/n)/DEG,max_yaw/DEG,energy,
                     mechanical,heat,thermal_out,storage,crossings,v0,x,phi,omega,temp]),rows
