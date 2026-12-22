"""Independent checks of gravity, eccentricity, sky geometry, and integration."""
import math
import numpy as np

from body import (AU, MU, T0, MASS, DEG, F0, ABS, BASE, tables, force)
from gravity import (OFFSET, G_LAB, YEAR, lab_gravity, kick3, load3, eccentricity,
                     run, info)


def kepler(t,mu,vr,vt,vz):
    """Elliptic Lagrange f,g solution from r=(AU,0,0), arbitrary v."""
    a=1/(2/AU-(vr*vr+vt*vt+vz*vz)/mu)
    n=math.sqrt(mu/a**3)
    c0=1-AU/a
    s0=AU*vr/math.sqrt(mu*a)
    d=n*t
    for _ in range(7):
        d-=(d-c0*np.sin(d)+s0*(1-np.cos(d))-n*t)/(1-c0*np.cos(d)+s0*np.sin(d))
    f=1-a/AU*(1-np.cos(d))
    g=t-(d-np.sin(d))/n
    return np.array([f*AU+g*vr,g*vt,g*vz]).T,math.hypot(s0,c0)


def test_actors(g,tab):
    # Balance the constant gravity benchmark under 1 solar flux, then perturb the flux.
    # The expected trajectory in uniform gravity is a constant acceleration parabola.
    g[8]=0.
    lo=force(g,tab,1.,0.,T0)[0]
    g[8]=1.
    hi=force(g,tab,1.,0.,T0)[0]
    g[8]=(G_LAB*MASS-lo)/(hi-lo)
    assert 0.<g[8]<1.
    for k in range(4):
        scale=(1.,-1.,2.,-2.)[k]
        _,ok,m,path=run(27,g,tab,k,1)
        expect=.5*G_LAB*.001*scale*path[:,0]**2
        assert ok and np.max(abs(path[:,1]-expect))<1e-12
        _,ok,m,path=run(28,g,tab,k,1)
        assert ok and scale*path[0,1]>0 and abs(path[0,1])<abs(path[-1,1])
    for stage in (27,28):
        assert np.max(abs(np.array(lab_gravity(stage,0.,0.))-[-G_LAB,0.]))<1e-19
    assert lab_gravity(28,-OFFSET,0.)==(0.,0.)
    assert lab_gravity(28,-2*OFFSET,0.)[0]>0.
    print('OK uniform gravity, central gravity and known nonzero displacement')


def test_kepler(g,tab):
    # Use a passive transparent plate with fixed absorbed fraction, nominal
    # incidence, and no torque. The effective central force has a known solution.
    flat=np.repeat(tab[:1],len(tab),axis=0)
    mu=MU-AU**2*F0*ABS/MASS
    v0=math.sqrt(mu/AU)
    for stage,vr,vz in [(29,0.,0.),(30,.030,0.),(31,0.,.015)]:
        vt=v0+.0007 if stage!=30 else math.sqrt(v0*v0-vr*vr)
        _,_,m,path=run(stage,g,flat,2,1)
        expected,expected_e=kepler(path[:,0],mu,vr,vt,vz)
        discrepancy=np.linalg.norm(expected-path[:,1:4],axis=1)
        print('AL%d analytical maximum Cartesian residual (m)'%stage,discrepancy.max())
        assert abs(m['initial_e']-expected_e)<1e-12
        # The 1-degree optical table linear interpolation changes the absorption
        # response slightly as the plate slews. Bound it separately from the
        # dynamics. Then use the tangent at zero for this small-angle test,
        # F_n=ABS, F_t=ABS*incidence, to remove the interpolation slope defect.
        assert discrepancy.max()<5.
        linear=flat.copy()
        linear[:,179:182,:,0]=ABS
        linear[:,179,:,1]=-DEG*ABS
        linear[:,181,:,1]= DEG*ABS
        _,_,_,tracked=run(stage,g,linear,2,1)
        assert np.max(abs(tracked[:,8]))<.001
        assert np.linalg.norm(expected-tracked[:,1:4],axis=1).max()<.01
        assert abs(m['final_e']-m['initial_e'])<1e-11
        if stage==31:
            assert m['peak_z_m']>70000.
            assert path[:,3].max()>70000. and path[:,3].min()<-70000.
    # Also check the driven cylindrical acceleration at a large off-plane point
    # against an inertial law before integrating.
    x,z,u,h,w=.02*AU,-.05*AU,50.,90.,.05
    ref=force(g,tab,1.,0.,T0)[0]
    vc=math.sqrt(MU/AU-ref*AU/MASS)
    fr,ft,fz,_,beam=load3(g,tab,x,z,0.,T0,1.,vc,h,u,w,False)
    radius=math.hypot(AU+x,z)
    assert abs(beam-(AU/radius)**2)<1e-14
    du,dh,dw=kick3(x,z,h,fr,ft,fz,vc,ref,1.)
    ref_u=(AU*(vc+h+.5*dh))**2/(AU+x)**3-MU*(AU+x)/radius**3+fr/MASS
    ref_w=-MU*z/radius**3+fz/MASS
    assert max(abs(du-ref_u),abs(dw-ref_w),abs(dh-(AU+x)/AU*ft/MASS))<1e-16
    r=np.array([AU+x,0.,z])
    v=np.array([u,(vc+h)*AU/(AU+x),w])
    expected=np.linalg.norm(np.cross(v,np.cross(r,v))/(vc*vc*AU)-r/radius)
    assert abs(eccentricity(x,z,u,h,w,vc)-expected)<1e-14
    drag=load3(g,tab,x,z,0.,T0,1.,vc,h,u,w,True)
    resistance=np.array(drag[:3])-[fr,ft,fz]
    assert abs(np.dot(r/radius,resistance))<1e-23 and np.dot(v,resistance)<0.
    print('OK cylindrical terms, 3D eccentricity and transverse optical drag')


def check():
    tab=tables()
    g=BASE.copy()
    g[2:5]=0.
    g[9]=0.
    test_actors(g,tab)
    test_kepler(g,tab)
    for stage in range(27,33):
        lo=run(stage,g,tab,2,1)
        hi=run(stage,g,tab,2,2)
        m,path=lo[2:]
        drift=abs(m['end']-hi[2]['end'])
        assert lo[1]==hi[1]
        assert np.isfinite(lo[0]) and lo[0]>=0
        assert np.isfinite(path).all() and path.shape==(241,14)
        assert abs(m['end']-path[-1,7])<1e-7
        assert len(info(stage)['cases'])==4
        assert np.max(abs(np.linalg.norm(path[:,1:4]-path[:,4:7],axis=1)-path[:,7]))<.01
        assert np.all(np.diff(path[:,0])>0)
        assert m['peak']+1e-6>=path[:,7].max()
        print('AL%d: end difference on halving step (m)'%stage,drift)
        assert drift<(.0001 if stage<=28 else 50.)
        if stage==30:
            assert not lo[1] and m['end']<1000. and m['last_quarter']>100000.
        if stage==32:
            assert m['duration_s']==10*YEAR and np.ptp(path[:,12])>.0008
    print('PASS AL27-32 known orbits, 3D geometry and refinement')


if __name__=='__main__':
    check()
