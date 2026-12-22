"""Common body, no simulator clock/position/velocity/target on the optical side."""
from pathlib import Path
import sys, math
import numpy as np
from numba import njit
sys.path.insert(1,str(Path(__file__).resolve().parents[1]))
from sunlab.optics import tables

DAY,AU,MU = 86400.,149597870700.,1.32712440041279419e20
MASS, W, C = .01,.05,299792458.
I = MASS*W**2/12
DEG = math.pi/180.
FLUX,EPS,ABS,SIGMA=1361.,.8,.2,5.670374419e-8
P0 = FLUX*W**2
F0 = P0/C
T0 = (ABS*FLUX/(2*EPS*SIGMA))**.25
# The two opposed learned masks on each half are split according to the
# thermochromic material. The static strips produce the restoring moment.
GENES = 'pair placement bias thermal contrast band_K lag_band_K capacity_J_K high imbalance'.split()
LOW = np.array([.06,0.,-.22,-1.,-1.,.05,.01,5.,.16,-.12])
HIGH = np.array([.20,.40,.22,1.,1.,5.,4.,12.,.84,.12])
BASE = np.array([.16,.15,.18,0.,0.,1.,1.,8.,.5,.045])
SWITCH = .55

@njit(cache=True)
def equilibrium(flux,yaw):
    return T0*math.sqrt(math.sqrt(flux*abs(math.cos(yaw))))

@njit(cache=True)
def advance(g,temp,teq,dt):
    b=-2*EPS*SIGMA*W*W*dt/g[7]
    mid=temp+(temp-teq)*math.expm1(.5*b*(temp+teq)*(temp**2+teq**2))
    return temp+(temp-teq)*math.expm1(b*(mid+teq)*(mid**2+teq**2))

@njit(cache=True)
def split(g,teq,temp):
    # Equilibrium temperature is the zero-heat-capacity limit of a thin film.
    # A second region retains heat. No external power drives the optical state.
    return math.tanh(g[2] + g[3]*math.tanh((teq-T0)/g[5])+
                     g[4]*math.tanh((teq-temp)/g[6]))

@njit(cache=True)
def force(g,tab,flux,yaw,temp):
    if flux<=0.:
        return 0.,0.,0.
    yaw=(yaw+math.pi)%(2*math.pi)-math.pi if abs(yaw)>math.pi else yaw
    u=min(360.,max(0.,180.-yaw/DEG))
    k=min(359,int(u))
    f=u-k
    q=split(g,equilibrium(flux,yaw),temp)
    rest=1-g[0]-SWITCH
    # Normal/tangential momentum coefficients of four static basis profiles.
    n,t,arm=0.,0.,0.
    for axis in range(2):
        r=tab[1,k,1,axis]*(1.-f)+tab[1,k+1,1,axis]*f
        l=tab[2,k,1,axis]*(1.-f)+tab[2,k+1,1,axis]*f
        hi=tab[5,k,1,axis]*(1.-f)+tab[5,k+1,1,axis]*f
        lo=tab[6,k,1,axis]*(1.-f)+tab[6,k+1,1,axis]*f
        v=.5*((g[0]+SWITCH)*(r+l)+SWITCH*q*(r-l))+rest*(lo+g[8]*(hi-lo))
        if axis==0:
            n=v
            arm=-W/4*(.5*g[0]*g[1]*(r-l)+rest*g[9]*(hi-lo))
        else:
            t=v
    co,si=math.cos(yaw),math.sin(yaw)
    scale=F0*flux*abs(co)
    return scale*(co*n-si*t),scale*(si*n+co*t),scale*arm
