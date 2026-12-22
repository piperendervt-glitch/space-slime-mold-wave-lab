"""AL27–32. Prescribed external fields and free, optically driven yaw.
SI throughout. Dynamics knows position and velocity; the body receives only
irradiance, its horizontal incidence and its own thermal state.
"""
import math
import numpy as np
from numba import njit
from body import (MASS, I, DEG, DAY, AU, MU, C, ABS, F0, T0, equilibrium,
                  advance, force)

YEAR = 365.25*DAY
G_LAB = 4.e-7
OFFSET = 5.
SPHERE = .25
LIM = 1.e5
# vary the sign within each pair, the magnitude across train/test
SCALES = (1.,-1.,2.,-2.)
INITIAL = (
    ('一定重力と釣り合う','一様な重力は −X 向き。光は ＋X 向き。1 時間、同じ場所に留まれるか。','照度',.1,'%'),
    ('中心重力で静止','5 m 左の球体による引力と平行光。静止状態からのずれが広がるか。','初期位置 X',.5,' mm'),
    ('円軌道を保つ','1 au の円軌道。基準速度から少し速く、または遅く投入し、1 年追跡。','進行速度差',.35,' mm/s'),
    ('楕円から円へ','長半径 1 au の楕円で投入。2 年後までに離心率を下げ、基準円軌道に戻れるか。','初期動径速度',15.,' mm/s'),
    ('立体軌道を保つ','進行方向と軌道面外に速度差を与え、2 年間の 3 次元位置を追跡。回転は 1 軸。','面外速度',7.5,' mm/s'),
    ('変動する太陽光','日射変動と吸収分の光抵抗を追加。姿勢は 1 軸、軌道は 3 次元。10 年間を追跡。','面外速度',7.5,' mm/s')
)

def info(stage):
    name,desc,case,k,unit=INITIAL[stage-27]
    local=stage<=28
    cases=[]
    for sign in SCALES:
        label=f'{case} {k*sign:+g}{unit}'
        if stage>=31:
            label+=f'・進行 {sign*.35:+g} mm/s'
        cases.append(label)
    return dict(name=name,description=desc,cases=cases,
                criterion=('1 時間、原点から 10 mm 以内' if local else
                           '最後の 25% は 100 km 以内かつ終点の離心率が初期の半分以下' if stage==30 else
                           '全期間、基準点から 100 km 以内'),
                metric='目標点との距離',limit=.01 if local else LIM,unit='m',
                mode='local' if local else 'orbit')


@njit(cache=True)
def lab_gravity(stage,x,y):
    if stage==27:
        return -G_LAB,0.
    # Uniform solid sphere. The field at the target is exactly -G_LAB.
    dx=x+OFFSET
    inv=-G_LAB*OFFSET**2/max(SPHERE**2,dx*dx+y*y)**1.5
    return inv*dx,inv*y


@njit(cache=True)
def luminosity(stage,t):
    if stage!=32:
        return 1.
    return 1.+.0005*math.sin(2*math.pi*t/(11*YEAR))+.0001*math.sin(2*math.pi*t/(27*DAY))


@njit(cache=True)
def load3(g,tab,x,z,yaw,temp,sun,v0,h,u,w,drag):
    # Intercepted flux uses 3D projected area. Incoming photons have
    # unit direction (a,0,b) in cylindrical basis (horizontal, azimuth, z).
    inv=1./(1.+x/AU)
    q=z*inv/AU
    a=1./math.sqrt(1.+q*q)
    b=q*a
    beam=sun*(a*inv)**2
    irr=beam*a
    fr,ft,tau=force(g,tab,irr,yaw,temp)
    # Nonabsorbed photons retain their vertical direction cosine; the
    # in-plane part has length a. Isotropic thermal emission in body frame.
    p=ABS*F0*irr*abs(math.cos(yaw))
    fr*=a
    ft*=a
    fz=p*b
    if drag:
        # Absorption-only PR sensitivity, projected perpendicular to the ray.
        flat=p*(a*w-b*u)/C
        fr+=b*flat
        fz-=a*flat
        ft-=p*(v0+h)*inv/C
    return fr,ft,fz,a*tau,beam


@njit(cache=True)
def kick3(x,z,h,fr,ft,fz,v0,ref,half):
    # R=AU+x, specific axial angular momentum = AU*(v0+h).
    # Stable differences around a circular reference avoid subtracting AU.
    rho=x/AU
    inv=1./(1.+rho)
    q=z*inv/AU
    a=1./math.sqrt(1.+q*q)
    delta=(q*a)**2*(1.+a+a*a)/(1.+a)  # 1 - a^3
    dh=ft*half/(MASS*inv)
    mid=h+.5*dh
    acc=(mid*(2*v0+mid)-v0*v0*rho)*inv/AU
    acc+=MU/AU**2*delta
    du=half*((acc-ref/MASS)*inv**2+fr/MASS)
    dw=half*(fz/MASS-MU/AU**3*(inv*a)**3*z)
    return du,dh,dw


@njit(cache=True)
def eccentricity(x,z,u,h,w,v0):
    # Osculating eccentricity under the reference central force, including SRP.
    # First component e cos(nu) uses 1/R offsets; second uses radial velocity.
    r=AU+x
    d=math.hypot(r,z)
    ratio=z/r
    a=r/d
    cross=(r*w-z*u)/(AU*v0)
    y=h/v0
    eterm=(2*y+y*y+(1+y)**2*ratio**2+cross**2)*AU/d
    ecos=eterm-x/d-(z/d)**2/(1.+a)
    esin=(u*a+w*z/d)/v0*math.sqrt((1+y)**2*(1.+ratio*ratio)+cross**2)
    return math.hypot(ecos,esin)


@njit(cache=True,nogil=True)
def _trial(stage,g,tab,scale,seconds,n,records):
    local=stage<=28
    limit=.01 if local else LIM
    dt=seconds/n
    ref=force(g,tab,1.,0.,T0)[0]
    v0=math.sqrt(MU/AU-ref*AU/MASS)
    mean=v0/AU
    yaw=omega=x=y=z=u=h=w=phi=0.
    beam=1.
    if stage==27:
        beam+=.001*scale
    if stage==28:
        x=.0005*scale
    if stage>=29:
        h=.00035*scale
    if stage==30:
        u=.015*scale
        e=u/v0
        h=-v0*e*e/(1.+math.sqrt(1.-e*e))
    if stage>=31:
        w=.0075*scale
    e0=0. if local else eccentricity(x,z,u,h,w,v0)
    temp=equilibrium(beam,yaw)
    fz=0.
    if local:
        fr,ft,tau=force(g,tab,beam,yaw,temp)
    else:
        fr,ft,fz,tau,beam=load3(g,tab,x,z,yaw,temp,1.,v0,h,u,w,stage==32)
    peak=tail=square=first=last=absolute_yaw=highest_z=0.
    exit_t=seconds
    last_out=-1.
    inside=0
    old_out=False
    reentry=0
    rows=np.empty((records+1 if records else 0,14))
    at=0
    sun=1.
    for i in range(n+1):
        t=i*dt
        if local:
            e2=x*x+y*y
        else:
            e2=x*x+z*z+4*AU*(AU+x)*math.sin(.5*phi)**2
        peak=max(e2,peak)
        if i<n:
            square+=e2
        if i<=n//4:
            first=max(first,e2)
        if 4*i>=3*n:
            tail=max(tail,e2)
        if i>=n//2:
            last=max(last,e2)
        absolute_yaw=max(absolute_yaw,abs(yaw))
        highest_z=max(highest_z,abs(z))
        out=e2>limit*limit
        if out:
            exit_t=min(exit_t,t)
            last_out=t
        else:
            if old_out:
                reentry+=1
            if i<n:
                inside+=1
        old_out=out
        if records and at<=records and i==(n*at+records//2)//records:
            rows[at,0]=t
            if local:
                rows[at,1]=x
                rows[at,2]=y
                rows[at,4]=rows[at,5]=0.
            else:
                rows[at,1]=(AU+x)*math.cos(mean*t+phi)
                rows[at,2]=(AU+x)*math.sin(mean*t+phi)
                rows[at,4]=AU*math.cos(mean*t)
                rows[at,5]=AU*math.sin(mean*t)
            rows[at,3]=z
            rows[at,6]=0.
            rows[at,7]=math.sqrt(e2)
            rows[at,8]=yaw/DEG
            rows[at,9]=temp
            rows[at,10]=fr*1e9
            rows[at,11]=ft*1e9
            rows[at,12]=beam
            rows[at,13]=tau*1e12
            at+=1
        if i==n:
            break
        if not math.isfinite(e2+temp+yaw) or (not local and abs(x)>AU*.5):
            raise ArithmeticError('Outside the solar study domain')
        omega+=.5*dt*tau/I
        if local:
            ax,ay=lab_gravity(stage,x,y)
            u+=.5*dt*(ax+fr/MASS)
            h+=.5*dt*(ay+ft/MASS)
            x+=dt*u
            y+=dt*h
            temp=advance(g,temp,equilibrium(beam,yaw+.5*dt*omega),dt)
            yaw+=dt*omega
        else:
            du,dh,dw=kick3(x,z,h,fr,ft,fz,v0,ref,dt*.5)
            u+=du
            h+=dh
            w+=dw
            rho=(x+.5*u*dt)/AU
            inv=1./(1.+rho)
            q=(z+.5*w*dt)/AU*inv
            delta=dt*(h-v0*rho*(2.+rho))/AU*inv*inv
            phi+=delta
            inc=dt*omega-delta
            newsun=luminosity(stage,(i+1)*dt)
            irr=.5*(sun+newsun)*inv*inv/(1.+q*q)**1.5
            temp=advance(g,temp,equilibrium(irr,yaw+.5*inc),dt)
            sun=newsun
            yaw+=inc
            x+=dt*u
            z+=dt*w
        if abs(yaw)>math.pi:
            yaw=(yaw+math.pi)%(2*math.pi)-math.pi
        if local:
            fr,ft,tau=force(g,tab,beam,yaw,temp)
            ax,ay=lab_gravity(stage,x,y)
            u+=.5*dt*(ax+fr/MASS)
            h+=.5*dt*(ay+ft/MASS)
        else:
            fr,ft,fz,tau,beam=load3(g,tab,x,z,yaw,temp,sun,v0,h,u,w,stage==32)
            du,dh,dw=kick3(x,z,h,fr,ft,fz,v0,ref,dt*.5)
            u+=du
            h+=dh
            w+=dw
        omega+=.5*dt*tau/I
    ef=0. if local else eccentricity(x,z,u,h,w,v0)
    stats=(math.sqrt(peak),math.sqrt(e2),math.sqrt(square/n),
           math.sqrt(first),math.sqrt(tail),absolute_yaw/DEG,highest_z,
           exit_t,last_out,inside/n,float(reentry),e0,ef,
           v0 if not local else 0.,math.sqrt(last))
    return stats,rows


KEYS=('peak','end','rms','first_quarter','last_quarter','peak_yaw_deg','peak_z_m',
      'first_exit_s','last_out_s','stay','reentries','initial_e','final_e','vref_m_s','last_half')


def run(stage,g,tab,case,quality=0):
    if stage not in range(27,33) or case not in range(4) or quality not in (0,1,2):
        raise ValueError('Invalid gravity test')
    local=stage<=28
    seconds=3600. if local else (1.,2.,2.,10.)[stage-29]*YEAR
    dt=(8.,2.,1.)[quality] if local else (180.,60.,30.)[quality]
    limit=.01 if local else LIM
    stats,path=_trial(stage,g,tab,SCALES[case],seconds,round(seconds/dt),240 if quality else 0)
    m=dict(zip(KEYS,stats))
    m['step_s']=dt
    m['duration_s']=seconds
    m['growth']=(m['last_quarter']-m['first_quarter'])/limit
    cost=.35*m['rms']+.25*m['peak']+.20*m['end']+.20*m['last_quarter']
    cost=math.log1p(cost/limit)+.20*math.log1p(max(m['growth'],0.))+.40*(1.-m['stay'])
    ok=m['peak']<=limit
    if stage==30:
        ratio=m['final_e']/m['initial_e']
        cost+=.75*math.log1p(ratio)
        ok=m['last_quarter']<=limit and ratio<=.5
    return cost, bool(ok), m, path
