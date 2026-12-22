"""SW30–34. SI. Beam along inertial +Z. Scalar inertia is exact at zero offset."""
from math import sqrt, sin, cos, atan2, tanh, exp, pi
import numpy as np
from numba import njit

C, SUN = 299792458., 1361.
SIDE = .025
MASS = .0025
ARM_SHARE = .10
MOVE_SHARE = .12
RAD = pi/180.
SHAPES = ('cross3','cube')


@njit(cache=True)
def direct(kind,x,y,z):
    """First hits in units of side^2, x,y,z absolute direction cosines.
    For x=0, before reaching it a ray can hit y or z at depth t.
    Their mutually exclusive nearest intersections remove stripes of
    width y dt and z dt, lengths (1-2zt) and (1-2yt) respectively.
    """
    if kind==1:
        return x,y,z
    h=.5/max(x,y,z)
    return (x*(1.-(y+z)*h+2.*y*z*h*h),
            y*(1.-(x+z)*h+2.*x*z*h*h),
            z*(1.-(x+y)*h+2.*x*y*h*h))


@njit(cache=True)
def rot(q,x,y,z,sign=1.):
    i,j,k,w=q
    w*=sign
    a,b,c=2*(j*z-k*y),2*(k*x-i*z),2*(i*y-j*x)
    return x+w*a+j*c-k*b,y+w*b+k*a-i*c,z+w*c+i*b-j*a


@njit(cache=True)
def step_attitude(s,ux,uy,uz,h,inertia):
    # Exact exponential at the midpoint spin under the start-of-step torque.
    # Refresh optical/thermal input once each step. First-order coupled scheme.
    ax,ay,az=rot(s[:4],ux/inertia,uy/inertia,uz/inertia)
    x,y,z,w=s[:4]
    a,b,c=s[4]+.5*h*ax,s[5]+.5*h*ay,s[6]+.5*h*az
    rate=sqrt(a*a+b*b+c*c)
    d=cos(.5*h*rate)
    m=sin(.5*h*rate)/rate if rate else .5*h
    i,j,k,r=(d*x+m*(a*w+b*z-c*y),d*y+m*(b*w+c*x-a*z),
             d*z+m*(c*w+a*y-b*x),d*w-m*(a*x+b*y+c*z))
    n=sqrt(i*i+j*j+k*k+r*r)
    s[0],s[1],s[2],s[3]=i/n,j/n,k/n,r/n
    s[4]+=h*ax
    s[5]+=h*ay
    s[6]+=h*az


@njit(cache=True)
def exposure(kind,q,side,flux):
    a,b,c=rot(q,0.,0.,1.,-1.)
    x,y,z=direct(kind,abs(a),abs(b),abs(c))
    return a,b,c,x,y,z,(x+y+z)*side**2*flux


@njit(cache=True)
def inertia(kind,side,mp):
    return (3 if kind==0 else 6)*mp*side**2*(1/9 if kind==0 else 5/18)


@njit(cache=True)
def contact_load(kind,s,side,offset,flux,weights,h,command=(0.,0.,0.)):
    # 3 or 6 physical banks, each with two balanced interferometer readouts.
    # Inputs are body-frame direction cosines and differences from a thermal
    # memory. Ideal transducers, routing and broadband response are assumed.
    kx,ky,kz,a,b,c,p=exposure(kind,s[:4],side,flux)
    x,y=ky,-kx
    dx,dy=x-s[7],y-s[8]
    alpha=1.-exp(-h/120.)
    s[7]+=alpha*dx
    s[8]+=alpha*dy
    tx=ty=0.
    for j in range(3):
        idx=j if kind==0 else 2*j+int((kx,ky,kz)[j]<0.)
        r=weights[idx]
        if r[0]==0. and r[1]==0. and r[2]==0.:continue
        # Unit-energy 50:50 branches. After phase and quadrature readout,
        # (I+ - I-)/(I+ + I-) = sin(phi). Unused paired beams cancel.
        phi_x=1.55*tanh((r[0]*x+r[1]*dx+r[2]*y)/1.55)
        phi_y=1.55*tanh((r[0]*y+r[1]*dy-r[2]*x)/1.55)
        part=(a,b,c)[j]*side**2*flux
        tx-=part*sin(phi_x)
        ty-=part*sin(phi_y)
    # 5% of P per axis in equal opposite exit pairs with lever side/2.
    # Incoming centroid on COM line at zero offset by central symmetry.
    # Translation ports pass through the geometrical centre.
    ax,ay,az=rot(s[:4],command[0],command[1],command[2],-1.)
    fx,fy,fz=(kx+ax)*p/C,(ky+ay)*p/C,(kz+az)*p/C
    rx,ry,rz=offset
    gain=.25*ARM_SHARE*side/C
    return (tx*gain+rz*fy-ry*fz,ty*gain+rx*fz-rz*fx,ry*fx-rx*fy,p,kz)


@njit(cache=True)
def attitude(kind,side,mp,initial,offset,flux,weights,time,h,every,kick=(0.,0.,0.)):
    it=round(time/h)
    out=np.zeros((it//every+1,19))
    s=initial.copy()
    J=inertia(kind,side,mp)
    peak=tail=tail_rate=hi=0.
    settle=0.
    pos=vel=0.
    for i in range(it+1):
        if i*h==7200.:
            for axis in range(3):s[axis+4]+=kick[axis]*1.e-6
        x,y,z,p,kz=contact_load(kind,s,side,offset,flux,weights,h)
        angle=atan2(sqrt(max(0.,1.-kz*kz)),kz)/RAD
        # Body +Z tilt rate uses body transverse spin, independent of roll.
        a,b,_=rot(s[:4],s[4],s[5],s[6],-1.)
        speed=sqrt(a*a+b*b)*1e6
        peak=max(peak,angle)
        if i*h>=time*.8:
            tail=max(tail,angle)
            tail_rate=max(tail_rate,speed)
        if angle>1. or speed>5.:settle=(i+1)*h
        hi=max(hi,sqrt(x*x+y*y+z*z)*1.e12)
        if i%every==0:
            row=out[i//every]
            row[0]=i*h
            row[1:5]=s[:4]
            row[5:8]=s[4:7]
            row[8:11]=rot(s[:4],x*1.e12,y*1.e12,z*1.e12)
            row[11:16]=p,angle,speed,pos,vel
            row[16:19]=rot(s[:4],0.,0.,1.)
        if i==it:break
        A=p/(C*mp*(3 if kind==0 else 6))
        pos+=h*(vel+.5*h*A)
        vel+=h*A
        step_attitude(s,x,y,z,h,J)
    return out,peak,tail,tail_rate,settle,hi


def setup(angle=0.,az=0.,spin=(0.,0.,0.)):
    half=angle*RAD*.5
    q=np.array([cos(az)*sin(half),sin(az)*sin(half),0.,cos(half)])
    x,y,_=rot(q,0.,0.,1.,-1.)
    return np.array([*q,*(np.array(spin)*1e-6),y,-x])


def blank():
    return np.zeros((6,3))
