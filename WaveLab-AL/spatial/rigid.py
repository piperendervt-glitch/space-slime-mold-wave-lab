"""SW22–23. Gravity-free rigid bodies under an external, uniform +Z beam.

Run python rigid.py. The frozen SW15/SW20 policies are read only.
"""
from pathlib import Path
import sys
from math import sqrt, sin, cos
import numpy as np
from numba import njit

HERE = Path(__file__).resolve().parent
for d in ('volume','formation','swarm'):
    sys.path.append(str(HERE.parent/d))
import shapes, avoid, heritage, intro, links
from solar import MASS, BASE, envelope
from links import C, AREA, SUN, limits
from basics import save

H = 3600
SIZE = sqrt(AREA)
I1, I3 = MASS*AREA/12, MASS*AREA/6
WATTS = SUN*AREA
P0 = WATTS/C
NEUTRAL = BASE/MASS
LO, HI, SIDE = map(float,envelope())
ABS, REFL = .20,.03
TRAN = 1. + REFL - BASE/P0
KIR = .8*5.670374419e-8*2.*AREA
CAP = 10.
T0 = (WATTS*ABS/KIR)**.25
AXIS = shapes.AXIS

@njit
def drift(R,L,h):
    """Exact torque-free step for a symmetric top. R maps body to world."""
    q = sqrt(L[0]**2+L[1]**2+L[2]**2)
    if q==0.:
        return
    spin=(L[0]*R[0,2]+L[1]*R[1,2]+L[2]*R[2,2])*(1./I3-1./I1)*h
    sa,ca=sin(spin),cos(spin)
    for j in range(3):
        x,y=R[j,0],R[j,1]
        R[j,0]=ca*x+sa*y
        R[j,1]=ca*y-sa*x
    x,y,z=L[0]/q,L[1]/q,L[2]/q
    sa,ca=sin(q*h/I1),cos(q*h/I1)
    for j in range(3):
        a,b,c=R[0,j],R[1,j],R[2,j]
        d=(1.-ca)*(x*a+y*b+z*c)
        R[0,j]=ca*a+sa*(y*c-z*b)+x*d
        R[1,j]=ca*b+sa*(z*a-x*c)+y*d
        R[2,j]=ca*c+sa*(x*b-y*a)+z*d


@njit
def light(R,u,illum,force):
    """Energy-weighted outgoing ray, specular beam, isotropic remainder."""
    mu=abs(R[2,2])
    x,y=-u[0]*MASS/P0,-u[1]*MASS/P0
    z=(TRAN-u[2]*MASS/P0)*(1. if R[2,2]>=0 else -1.)
    mag=sqrt(x*x+y*y+z*z)
    if mag+REFL+ABS+links.FRACTION>1.:
        raise ValueError('non-passive optical state')
    for a in range(3):
        k=1. if a==2 else 0.
        steered=x*R[a,0]+y*R[a,1]+z*R[a,2]
        transmitted=mu*steered+(1.-mu)*mag*k
        reflected=REFL*(k-2.*R[2,2]*R[a,2])
        force[a]=P0*illum*(k-transmitted-reflected)


@njit
def couple(R,F,d,L,h,torque):
    # Offset (d, 0.35 d, 0) in metres relative to the mass centre.
    x=d*(R[0,0]+.35*R[0,1])
    y=d*(R[1,0]+.35*R[1,1])
    z=d*(R[2,0]+.35*R[2,1])
    torque[0]=y*F[2]-z*F[1]
    torque[1]=z*F[0]-x*F[2]
    torque[2]=x*F[1]-y*F[0]
    for a in range(3):
        L[a]+=h*torque[a]


@njit
def heat(T,power,h):
    # Same flux used for both the calorimeter and the radiation ledger.
    mid=T+.5*h*(ABS*power-KIR*T**4)/CAP
    q=KIR*mid**4
    return T+h*(ABS*power-q)/CAP,q


@njit
def blocked(p,i,j):
    # Opaque communication-band plate, endpoints at its centre. Parallel planes.
    dz=p[j,2]-p[i,2]
    if dz==0.:
        return False
    for k in range(len(p)):
        if k==i or k==j:continue
        u=(p[k,2]-p[i,2])/dz
        if u<=0. or u>=1.:continue
        if (abs(p[i,0]+u*(p[j,0]-p[i,0])-p[k,0])<=SIZE*.5 and
            abs(p[i,1]+u*(p[j,1]-p[i,1])-p[k,1])<=SIZE*.5):
            return True
    return False


@njit
def shade(p,t,screen,vis):
    """External opaque blade sweeping in +Y; thickness parameter is its width."""
    n=len(p)
    center=-10.+.0004*t
    eclipsed=0
    for i in range(n):
        y=p[i,1]
        cutlo=max(y-SIZE/2.,center-screen/2.)
        cuthi=min(y+SIZE/2.,center+screen/2.)
        vis[i]=max(0.,1.-max(0.,cuthi-cutlo)/SIZE)
        # Remove the area covered by any nearer plate, excluding the blade.
        # This fast exact rectangle calculation assumes no triple overlap.
        for j in range(n):
            if p[j,2]>=p[i,2]:continue
            dx=SIZE-abs(p[j,0]-p[i,0])
            if dx<=0.:continue
            yl=max(y,p[j,1])-SIZE/2.
            yh=min(y,p[j,1])+SIZE/2.
            if yh<=yl:continue
            for k in range(j):
                if p[k,2]>=p[i,2]:continue
                if (abs(p[k,0]-p[i,0])<SIZE and abs(p[k,0]-p[j,0])<SIZE
                    and min(yh,p[k,1]+SIZE/2.)>max(yl,p[k,1]-SIZE/2.)):
                    raise ValueError('triple eclipse')
            height=yh-yl-max(0.,min(yh,cuthi)-max(yl,cutlo))
            vis[i]=max(0.,vis[i]-dx*height/AREA)
            eclipsed+=1
    return eclipsed


@njit
def solve(task,grid,p,v,cal,report,ks,kd,reach,step,total,gain,damp,free,arm,screen,plan):
    # Position and velocity are relative to neutral pressure except in SW17.
    N=len(p)
    steps=total//step
    data=np.empty((steps+1,N,24))
    net=np.zeros((steps+1,N,N),np.bool_)
    R=np.zeros((N,3,3))
    for i in range(N):
        R[i,0,0]=R[i,1,1]=R[i,2,2]=1.
    L=np.zeros((N,3))
    temp=np.full(N,T0)
    command=np.zeros_like(grid)
    force=np.zeros_like(grid)
    torque=np.zeros_like(grid)
    score=np.zeros_like(grid)
    target=grid.copy()
    vr=np.zeros_like(grid)
    sign=np.zeros(N)
    if task==20:
        for i in range(N):
            sign[i]=1. if i>=N//2 else -1.
    vis=np.ones(N)
    degree=np.zeros(N,np.int64)
    occl=cover=0
    for k in range(steps+1):
        t=k*step
        offset,rate,drive=shapes.schedule(t) if task==20 else (0.,0.,0.)
        if screen>0.:
            cover+=shade(p,t,screen,vis)
        else:
            for i in range(N):vis[i]=abs(R[i,2,2])
        score[:,:]=0.
        degree[:]=0
        for i in range(N):
            for a in range(3):
                target[i,a]=grid[i,a]+sign[i]*AXIS[a]*offset
                vr[i,a]=sign[i]*AXIS[a]*rate
        for i in range(N):
            for j in range(i):
                if task==21 and (i==8 or j==8) and t>=3600:continue
                d2=0.
                for a in range(3):
                    d2+=(p[j,a]-p[i,a])**2
                if d2>reach**2*min(vis[i],vis[j]):continue
                if screen>0. and blocked(p,i,j):
                    occl+=1
                    continue
                net[k,i,j]=net[k,j,i]=True
                degree[i]+=1
                degree[j]+=1
                if task==19 or task==20:
                    for a in range(3):
                        e=p[j,a]-p[i,a]-(target[j,a]-target[i,a])
                        de=v[j,a]-v[i,a]-(vr[j,a]-vr[i,a])
                        ctrl=ks*e/10.+kd*de/.0005
                        if a==2:ctrl+=damp*de/.0005
                        score[i,a]+=ctrl
                        score[j,a]-=ctrl
        for i in range(N):
            if task==19 or task==20:
                norm=max(1,degree[i])
                pulse=sign[i]*drive*(1.+gain*(1.-report[i]))
                x=SIDE*score[i,0]/norm+pulse*AXIS[0]
                y=SIDE*score[i,1]/norm+pulse*AXIS[1]
                z=min(-LO,HI)*score[i,2]/norm+pulse*AXIS[2]
                xy=max(1.,(abs(x)+abs(y))/SIDE)
                command[i,0]=cal[i]*x/xy
                command[i,1]=cal[i]*y/xy
                command[i,2]=cal[i]*min(HI,max(LO,z))
            elif task==17 or (task==21 and i==9):
                for a in range(3):command[i,a]=plan[k,a]
            # Commands are held in the body axes. Local sensors and clocks are ideal.
            for a in range(3):
                data[k,i,a]=p[i,a]
                data[k,i,a+3]=v[i,a]
                data[k,i,a+6]=R[i,a,2]
                data[k,i,a+15]=L[i,a]
                data[k,i,a+18]=target[i,a]
            data[k,i,12]=temp[i]
            data[k,i,13]=vis[i]
        h=step if k<steps else 0.
        # Drift/kick/drift. The force and torque attached to a frame are the
        # effective interval averages evaluated at the pre-kick midpoint.
        if screen>0. and h>0.:
            cover+=shade(p+.5*h*v,t+.5*h,screen,vis)
        for i in range(N):
            if free:
                drift(R[i],L[i],.5*h)
                vis[i]=abs(R[i,2,2])
            light(R[i],command[i],vis[i],force[i])
            couple(R[i],force[i],arm,L[i],h if free else 0.,torque[i])
            if free:drift(R[i],L[i],.5*h)
            temp[i],watts=heat(temp[i],vis[i]*WATTS,h)
            data[k,i,14]=watts
            for a in range(3):
                data[k,i,a+9]=force[i,a]*1.e9
                data[k,i,a+21]=torque[i,a]
                acc=force[i,a]/MASS
                if task!=17 and a==2:acc-=NEUTRAL
                p[i,a]+=h*(v[i,a]+.5*h*acc)
                v[i,a]+=h*acc
    return data,net,occl,cover


def make_trial(task,seed,step,version,bias):
    plan=np.zeros((1,3))
    mode='active'
    gain=damp=0.
    if task==17:
        total=3*H
        goal,pulses=intro.flight_plan('turn')
        plan=pulses[np.minimum(2,np.arange(0,total+1,step)//H)]-[0,0,NEUTRAL]
        grid=goal[None,:]
        p=np.zeros_like(grid)
        v=p.copy()
    elif task==18:
        total=6*H
        mode='passive'
        p,v=intro.paths([(0,16),(-16,0)])
        grid=p.copy()
    elif task==21:
        total=avoid.DURATION
        drift0=avoid.velocity(.23,.22)
        p=avoid.SLOTS.copy()
        p[8]-=avoid.FAIL*drift0
        v=np.zeros_like(p)
        v[8]=drift0
        grid=avoid.SLOTS.copy()
        grid[9]=avoid.GOAL
        # Replay SW21's command chosen from the nominal pre-failure packets.
        begin,bow,_=avoid.decide(mode,drift0,True)
        plan=avoid.path(np.arange(0,total+1,step),begin,bow)[2]
    elif task==19:
        total=30*H
        grid,p,v,cal=shapes.initial('cube',shapes.SEEDS[0],.06)
        p[:,2]=v[:,2]=0.
    elif task==20:
        total=60*H
        grid,p,v,cal=shapes.initial('twins',seed,.28)
        gain,damp=heritage.branch(heritage.RELEASE,version)
    else:raise ValueError(task)
    if task not in (19,20):cal=np.ones(len(p))
    report=np.clip(cal+bias*np.random.default_rng(seed+1301).uniform(-1.,1.,len(p)),0.,1.)
    assert total%step==0
    return (grid,p,v,cal,report,*shapes.POLICY[mode],limits(mode),step,total,gain,damp),plan


def gaps(p,step):
    d=np.full(len(p),1.e9)
    cross=np.full(len(p),1.e9)
    for i in range(p.shape[1]):
        for j in range(i):
            x=p[:,i]-p[:,j]
            dx=np.diff(x,axis=0)
            a=np.sum(dx*x[:-1],1)
            frac=np.clip(-a/np.maximum(1.e-30,np.sum(dx*dx,1)),0.,1.)
            r=np.linalg.norm(x,axis=1)
            if i>=p.shape[1]//2>j:cross=np.minimum(cross,r)
            # Relative acceleration <= 4P/(mc) even for full retroreflection.
            r[:-1]=np.linalg.norm(x[:-1]+dx*frac[:,None],axis=1)-.5*P0/MASS*step**2
            d=np.minimum(d,r)
    return d,cross


def execute(task,free=False,arm=2.,bias=0.,screen=0.,seed=72500,step=30,version=2):
    assert not(screen and free)
    args,plan=make_trial(task,seed,step,version,bias)
    a,net,occl,cover=solve(task,*args,free,arm*1e-6,screen,plan)
    n=a.shape[1]
    p=a[:,:,:3]
    t=np.arange(len(p))*step
    gap,cross=gaps(p,step)
    angle=np.degrees(np.arccos(np.clip(a[:,:,8],-1.,1.)))
    peak=float(angle.max())
    impulse=a[:-1,:,9:12].sum(0)*step*1.e-9
    if task!=17:impulse[:,2]-=BASE*t[-1]
    assert np.allclose(impulse,MASS*(a[-1,:,3:6]-a[0,:,3:6]),atol=2.e-15,rtol=1.e-10)
    assert a[:,:,11].min()>=-1.e-14
    if free:
        assert np.allclose(np.sum(a[:-1,:,21:24],axis=0)*step,a[-1,:,15:18],atol=1.e-20,rtol=1.e-10)
    tail=speed=depth=off=0.
    if task==17:
        val=np.linalg.norm(p[:,0]-args[0][0],axis=1)
        ok=val[-1]<=.05
        reason='目標点を通過' if ok else '目標を外れる'
    elif task==18:
        val=np.array([intro.required(x) for x in p])
        connect=net.copy()
        for j in range(n):
            connect|=connect[:,:,j,None]&connect[:,None,j,:]
        off=float((~connect[:-1,0,1]).sum()*step)
        ok=not off
        reason='中継経路を維持' if ok else '中継経路を失う'
    elif task==21:
        # The pre-failure relative motion and packets must be identical to the
        # nominal SW21 trajectory for the precomputed detour to be applicable.
        packets=np.arange(0,avoid.FAIL,avoid.PERIOD)//step
        assert net[packets,8,9].all()
        expected=avoid.GOAL-avoid.PARK+np.outer(t[packets]-avoid.FAIL,avoid.velocity(.23,.22))
        assert np.allclose(p[packets,8]-p[packets,9],expected,atol=1.e-10,rtol=0.)
        val=np.linalg.norm(p[:,9]-avoid.GOAL,axis=1)
        tail=float(val[-1-2*H//step:].max())
        alive=np.ones(n,bool)
        alive[8]=False
        off=float(sum(300 for g in net[-1-2*H//step::300//step] if links.largest(g,alive)<9))
        ok=tail<=.1 and gap.min()>=2.5 and not off
        reason=('迂回して交代' if ok else '安全間隔を割る' if gap.min()<2.5 else
                '交代位置を外れる' if tail>.1 else '終盤に通信断')
    else:
        err=p-a[:,:,18:21]
        err-=err.mean(1,keepdims=True)
        val=np.sqrt(np.sum(err*err,axis=2).mean(1))
        late=slice(-1-H//step,None)
        finalv=a[late,:,3:6]
        tail=float(val[late].max())
        speed=float(np.sqrt(np.sum((finalv-finalv.mean(1,keepdims=True))**2,axis=2).mean(1)).max()*1000)
        depth=float(p[late,:,2].std(1).min()/args[0][:,2].std())
        off=float((~net[:-1,:n//2,n//2:].any(axis=(1,2))).sum()*step)
        issues=[]
        if gap.min()<2.5:issues.append('安全間隔不足')
        if task==20 and cross.max()<26.:issues.append('分離不足')
        if tail>1:issues.append('位置ずれ')
        if speed>.05:issues.append('速度差')
        if depth<.8:issues.append('厚み不足')
        ok=not issues
        reason='・'.join(issues) if issues else ('立方体へ移行' if task==19 else '分離後に復帰')
    if gap.min()<.05*sqrt(2):
        ok=False
        reason='接触の疑い・以後は参考値'
    assert np.isfinite(a).all()
    row=dict(task=task,seed=seed,version=version if task==20 else 0,free=int(free),cp_x_um=arm,
             calibration_bound=bias,screen_m=screen,dt_s=step,passed=int(ok),reason=reason,
             end_m=float(val[-1]),tail_rms_m=tail,tail_mm_s=speed,min_depth_ratio=depth,
             min_gap_bound_m=float(gap.min()) if n>1 else '',max_cross_m=float(cross.max()) if task==20 else '',
             max_tilt_deg=peak,min_light=float(a[:,:,13].min()),peak_torque_Nm=float(np.linalg.norm(a[:,:,21:24],axis=2).max()),
             cold_K=float(a[:,:,12].min()),hot_K=float(a[:,:,12].max()),blackout_samples_s=off,
             blocked_edges=occl,overlap_checks=cover)
    return row,a,net,val



def stack_power(x,refl):
    """Area-integrated, bidirectional transport of one collimated ray bundle.

    x is the fraction of a 50 mm square covered by the other plate. The link
    and diffuse power leave isotropically, without further interception.
    """
    trans=1.-BASE/P0+refl
    q=x*WATTS
    forward=q*trans/(1.-refl**2)
    backward=forward*refl
    return forward,backward,q,trans


def stack(offset=0.,relay=False,refl=REFL,step=1.):
    """Three travelling plates at normal incidence. The middle one crosses twice."""
    T=np.full(3,T0)
    p=np.array([[-.30,0.,-4.],[-.70,offset,0.],[.30,0.,4.]])
    v=np.zeros_like(p)
    v[1,0]=1.4/H
    alive=[True,relay,True]
    steps=int(H/step)
    assert steps*step==H
    frames=[]
    ledger=[]
    total=np.zeros(7)
    off=blocked_time=peak_overlap=max_back=0.
    coldest=T0
    direct_frac=1.
    for k in range(steps+1):
        t=k*step
        plus=np.full(3,WATTS)
        minus=np.zeros(3)
        overlap=0.
        # Compute flux at t. Thermal and translational updates use the same flux.
        for i,j in ((0,1),(1,2)):
            dx,dy=np.abs(p[j,:2]-p[i,:2])
            x=max(0.,1.-dx/SIZE)*max(0.,1.-dy/SIZE)
            if x<=0:continue
            assert not overlap and p[j,2]>p[i,2]
            overlap=x
            ahead,back,q,trans=stack_power(x,refl)
            plus[j]+=ahead-q
            minus[i]+=back
        ahead,back,q,trans=stack_power(overlap,refl)
        peak_overlap=max(peak_overlap,overlap)
        max_back=max(max_back,back)
        incoming=3*WATTS-q
        direct_frac=min(direct_frac,1.-overlap)
        # Escaping rays from unobstructed portions and the two-plate stack.
        forward=(3*WATTS-2*q)*trans+ahead*trans
        reverse=(3*WATTS-2*q)*refl+q*refl+back*trans
        energy=plus+minus
        heat_in=ABS*energy.sum()
        diffuse=(1.-refl-trans-ABS)*energy.sum()
        F=BASE*(plus-minus)/WATTS
        assert abs(incoming-forward-reverse-heat_in-diffuse)<1.e-12
        assert abs((incoming-forward+reverse)/C-F.sum())<1.e-21
        assert p[1,2]-p[0,2]>2.5 and p[2,2]-p[1,2]>2.5
        power=links.graph(p,alive,'active',energy/WATTS)
        lost=blocked(p,0,2)
        if lost:power[0,2]=power[2,0]=0.
        connected=(power[0,2]>0 or power[0,1]>0 and power[1,2]>0)
        h=step if k<steps else 0.
        if not connected:off+=h
        if lost:blocked_time+=h
        value=100*float(energy.min())/WATTS
        if k%(steps//120)==0:
            note='02で中継' if lost and connected else '直通が遮られる' if lost else '01と03が直通'
            frames.append(dict(t=t,value=round(value,5),p=p.round(6).tolist(),links=links.pairs(power),
                               alive=alive,n=[[0,0,1]]*3,f=[[0.,0.,round(float(u)*1e9,6)] for u in F],
                               note=note+f' ・ 最低 {T.min():.1f} K'))
        out=0.
        coldest=min(coldest,float(T.min()))
        stored=CAP*(T.sum()-3*T0)
        if k%(steps//360)==0:
            ledger.append(dict(time_s=t,overlap_fraction=overlap,back_W=back,unique_in_W=incoming,
                               fwd_out_W=forward,back_out_W=reverse,diffuse_W=diffuse,absorb_W=heat_in,
                               IR_W=KIR*np.sum(T**4),internal_change_J=stored,
                               T1_K=T[0],T2_K=T[1],T3_K=T[2],link_blocked=int(lost),connected=int(connected)))
        for i in range(3):
            T[i],qir=heat(T[i],energy[i],h)
            out+=qir
        total+=h*np.array([incoming,forward,reverse,diffuse,heat_in,out,back])
        acc=F/MASS-NEUTRAL
        p+=h*v
        p[:,2]+=.5*h*h*acc
        v[:,2]+=h*acc
    energy_error=total[0]-sum(total[1:4])-total[5]-stored
    assert abs(energy_error)<1.e-6
    row=dict(offset_m=offset,relay=int(relay),reflection=refl,step_s=step,passed=int(not off),
             min_direct=direct_frac,max_overlap=peak_overlap,largest_return_W=max_back,
             lost_s=off,obstruction_s=blocked_time,coldest_K=coldest,incident_J=total[0],
             forward_J=total[1],reverse_J=total[2],diffuse_J=total[3],absorbed_J=total[4],
             IR_J=total[5],returned_J=total[6],storage_change_J=stored,energy_error_J=energy_error)
    return row,frames,ledger


def invariants():
    # Non-principal spin. Check laboratory angular momentum and kinetic energy
    # independently by reconstructing omega from orientation and inverse inertia.
    R=np.eye(3)
    L=I1*np.array([.001,-.0013,.0021])
    v=np.array([-.0012,.0016,.0004])
    p=np.array([.12,.4,-.8])
    x0=p.copy()
    E0=.5*MASS*(v@v)+.5*(L[0]**2+L[1]**2)/I1+.5*L[2]**2/I3
    J0=L+np.cross(p,MASS*v)
    err=np.zeros(5)
    for k in range(3601):
        if k:
            p+=v*30.
            drift(R,L,30.)
        if k%15:continue
        body=R.T@L
        w=R@(body/np.array([I1,I1,I3]))
        inferred=I1*w+(I3-I1)*(R[:,2]@w)*R[:,2]
        E=.5*MASS*(v@v)+.5*w@inferred
        err=np.maximum(err,[
            np.linalg.norm(p-x0-v*(30*k)),np.linalg.norm(inferred-L)/np.linalg.norm(L),
            abs(E-E0)/E0,np.linalg.norm(R.T@R-np.eye(3)),np.linalg.norm(inferred+np.cross(p,MASS*v)-J0)])
    assert np.max(err)<1.e-9
    assert abs(np.linalg.det(R)-1.)<1.e-10
    drift(R,L,-3600*30.)
    assert np.linalg.norm(R-np.eye(3))<1.e-9
    # Test hemisphere signs and the passive photon momentum sphere.
    for phi in np.linspace(-np.pi,np.pi,121):
        mat=np.array([[cos(phi),0.,sin(phi)],[0.,1.,0.],[-sin(phi),0.,cos(phi)]])
        mu=abs(mat[2,2])
        for x in (-SIDE,0.,SIDE):
            for z in (LO,HI):
                F=np.zeros(3)
                light(mat,np.array([x,0.,z]),mu,F)
                assert F[2]>=-1.e-22
                assert np.linalg.norm([0.,0.,mu*P0]-F)<=mu*P0*(1.-ABS)+1.e-22
    return dict(zip(('position_abs_m','spin_rel','kinetic_rel','orthogonality','angular_abs_SI'),map(float,err)))


def check():
    invariants()
    for stage in range(17,22):
        fixed=execute(stage)[0]
        centered=execute(stage,free=True,arm=0.)[0]
        assert fixed['passed'] and fixed['end_m']==centered['end_m']
    assert np.isclose(execute(19)[0]['end_m'],
                      shapes.trial('cube','active',variant='flat')[0]['end_m'],atol=1.e-10,rtol=0.)
    assert np.isclose(execute(21)[0]['end_m'],
                      avoid.simulate('active',True,.23,.22,dt=30)['end_error_m'],atol=1.e-10,rtol=0.)
    dark=stack()[0]
    assert dark['lost_s']>0 and dark['returned_J']>0 and stack(relay=True)[0]['passed']
    return True



VARIANTS={
    'v0':dict(version=0), 'v2':dict(),
    'cal10':dict(bias=.10),'cal25':dict(bias=.25),
    'rotate':dict(free=True),'strip025':dict(screen=.25),
    'strip100':dict(screen=1.),'strip025-v0':dict(screen=.25,version=0),
    'strip100-v0':dict(screen=1.,version=0)
}


def paired(task,**kw):
    coarse=execute(task,**kw,step=30)[0]
    fine=execute(task,**kw,step=15)[0]
    for key in ('passed','end_m','tail_rms_m','min_gap_bound_m','max_tilt_deg','cold_K'):
        coarse['fine_'+key]=fine[key]
    return coarse


def trials(out):
    rows=[]
    for task in range(17,22):
        for free,arm in ((False,2.),(True,0.),(True,.02),(True,.2),(True,2.)):
            rows.append(paired(task,free=free,arm=arm))
    save(out,'rigid-motion.csv',rows)
    compare=[]
    for tag,kw in VARIANTS.items():
        group=[]
        for seed in heritage.TEST:
            group.append(dict(tag=tag,**paired(20,seed=seed,**kw)))
        compare.extend(group)
        print(tag,sum(r['passed'] for r in group),sum(r['fine_passed'] for r in group),
              'changed',sum(r['passed']!=r['fine_passed'] for r in group),flush=True)
    # The previous active V0/V2 weak-efficiency controls must remain unchanged.
    reference={(r['version'],int(r['seed'])):r
               for r in heritage.read_rows(heritage.RELEASE/'validation.csv')
               if r['mode']=='active' and r['variant']=='weak'}
    for r in compare:
        if r['tag'] not in ('v0','v2'):continue
        old=reference[r['tag'],r['seed']]
        assert r['passed']==int(old['passed'])
        assert abs(r['tail_rms_m']-float(old['tail_rms_m']))<1.e-8
    save(out,'rigid-compare.csv',compare)
    counts=[]
    for tag in VARIANTS:
        g=[r for r in compare if r['tag']==tag]
        counts.append(dict(tag=tag,n=len(g),passes=sum(r['passed'] for r in g),
             fine_passes=sum(r['fine_passed'] for r in g),
             sensitive=sum(r['passed']!=r['fine_passed'] for r in g),
             median_tail_m=float(np.median([r['tail_rms_m'] for r in g])),
             median_fine_m=float(np.median([r['fine_tail_rms_m'] for r in g])),
             min_clearance_m=min(r['min_gap_bound_m'] for r in g),
             min_temp_K=min(r['cold_K'] for r in g)))
    save(out,'rigid-scores.csv',counts)
    return compare




def craft_case(key,label,task,extra,compare,tag=''):
    row,data,net,value=execute(task,**extra)
    free=bool(row['free'])
    arm=row['cp_x_um']
    screen=row['screen_m']
    desc=('姿勢自由' if free else '姿勢を固定')+f'。光圧中心を機体の X に {arm:g} µm、Y に {arm*.35:g} µm ずらす。'
    poses='各時刻の群の重心を原点とする。光は ＋Z。'
    stats={'最大傾斜':f"{row['max_tilt_deg']:.2f}°",
           '最大トルク':f"{row['peak_torque_Nm']*1.e15:.2f} fN·m",
           '最少受光率':f"{row['min_light']*100:.2f} %",
           '最低温度':f"{row['cold_K']:.1f} K"}
    if task==17:
        desc+='静止から光の曲げ方を1時間ごとに変える。'
        metric='目標までの距離'
        criterion='3時間後に目標から5 cm以内。通過でも合格。'
        threshold=.05
        poses='実験室の原点からの位置。光は ＋Z。'
        stats['終点のずれ']=f"{row['end_m']:.4f} m"
    else:
        threshold=1.
        metric='隊形の誤差'
        criterion='最短間隔2.5 m以上。終盤1時間の位置誤差1 m、速度差0.05 mm/s以下。厚みは目標の80%以上。'
        stats['最短間隔の下限']=f"{row['min_gap_bound_m']:.3f} m"
        stats['終盤の最大誤差']=f"{row['tail_rms_m']:.6g} m"
        if task==19:
            desc+='平面の8体を立方体にする。'
        else:
            criterion+='両群が一度26 m以上離れる。'
            if screen:
                desc=f"V{row['version']}・姿勢固定。幅{int(screen*100)} cmの遮光帯が毎秒0.4 mmで横切る。光を遮られる間は通信も弱まる。"
            else:
                desc+=('V2。応答効率の校正値に最大±25ポイントの誤差。'
                       if row['calibration_bound'] else 'V2。各機の応答効率は既知。')
            desc+=f"60 GHz、種 {row['seed']}。"
            group=[r for r in compare if r['tag']==tag]
            assert len(group)==32
            stats['32条件の合格']=f"{sum(r['passed'] for r in group)} / {len(group)}"
    frames=[]
    # Preserve shadow extrema as well as true endpoints.
    times=set(np.rint(np.linspace(0,len(data)-1,91)).astype(int).tolist())
    if screen:
        for j in range(data.shape[1]):
            times.add(int(np.argmin(data[:,j,13])))
    for k in sorted(times):
        state=data[k]
        x=state[:,:3].copy()
        if task!=17:x-=x.mean(0)
        angle=np.degrees(np.arccos(np.clip(state[:,8].min(),-1.,1.)))
        note=f'傾斜 {angle:.1f}° ・ 最低 {state[:,12].min():.1f} K'
        if screen:note=f'最少受光 {state[:,13].min():.0%} ・ 最低 {state[:,12].min():.1f} K'
        frame=dict(t=int(k*row['dt_s']),value=round(float(value[k]),9),p=x.round(6).tolist(),
                   n=state[:,6:9].round(6).tolist(),f=state[:,9:12].round(6).tolist(),
                   links=links.pairs(net[k]),alive=[True]*len(x),note=note)
        if task==17:frame['ref']=intro.TARGET.tolist()
        frames.append(frame)
    return dict(key=key,label=label,description=desc,criterion=criterion,passed=bool(row['passed']),
                metric=metric,unit='m',threshold=threshold,coords=poses,stats=stats,
                reason=row['reason'],frames=frames)


def layered_cases(out):
    cases=[]
    totals=[]
    records=[]
    for key,name,offset,relay,refl in [
        ('clear','通過位置をずらす',.08,False,REFL),
        ('through','直通が遮られる',0.,False,REFL),
        ('relay','中継を追加',0.,True,REFL),
        ('no-bounce','反射なしの対照',0.,False,0.)
    ]:
        row,frames,ledger=stack(offset,relay,refl,1.)
        fine=stack(offset,relay,refl,.5)[0]
        assert row['passed']==fine['passed']
        totals.extend([dict(key=key,**r) for r in (row,fine)])
        records.extend(dict(key=key,**r) for r in ledger)
        desc='平行な板3枚を＋Zから見た重なりで露光を計算。光は＋Zへ進む。'
        desc+=('02は横切りながら中継。' if relay else '02は横切るが通信しない。')
        desc+=f'反射率{refl:.0%}。'
        if offset:desc+='通過位置を8 cmずらす。'
        reason=('02を介して経路を維持' if relay else
                '01と03の直通を維持' if row['passed'] else '中間の板が通信を遮る')
        stats={'直通の遮蔽':f"{row['obstruction_s']:.0f} 秒",
               '経路なし':f"{row['lost_s']:.0f} 秒",
               '反射で戻った光':f"{row['returned_J']:.2f} J",
               '熱放射':f"{row['IR_J']:.2f} J",
               '最低温度':f"{row['coldest_K']:.2f} K"}
        cases.append(dict(key='stack-'+key,label=name,description=desc,passed=bool(row['passed']),
                    metric='最少受光率',unit='%',criterion='1時間を通して01と03の通信経路がある。中継可。受光率は透過・反射を含む。',
                    coords='中立光圧で加速する基準機からの位置。',reason=reason,stats=stats,frames=frames))
    save(out,'rigid-stack.csv',totals)
    save(out,'rigid-energy.csv',records)
    return cases


def packages(out,compare):
    c22=[]
    choices=[
        ('turn-held','単体・固定',17,{},''),
        ('turn-free','単体・自由',17,dict(free=True),''),
        ('cube-held','平面から立方体・固定',19,{},''),
        ('cube-free','平面から立方体・自由',19,dict(free=True),''),
        ('split-held','V2・正確な校正',20,dict(seed=72505),'v2'),
        ('split-bias','V2・校正誤差',20,dict(seed=72505,bias=.25),'cal25'),
        ('split-free','V2・姿勢自由',20,dict(seed=72505,free=True),'rotate')
    ]
    for key,label,task,kw,tag in choices:
        c22.append(craft_case(key,label,task,kw,compare,tag))
    c23=layered_cases(out)
    for label,tag in [('25 cmの影・V0','strip025-v0'),('25 cmの影・V2','strip025'),('1 mの影・V2','strip100')]:
        c23.append(craft_case('eclipse-'+tag,label,20,VARIANTS[tag],compare,tag))
    return [dict(id=22,name='姿勢の解放',metric='隊形の誤差',unit='m',cases=c22),
            dict(id=23,name='遮光と反射',metric='最少受光率',unit='%',cases=c23)]


def run(out):
    out=Path(out)
    out.mkdir(parents=True,exist_ok=True)
    heritage.audit()
    check()
    save(out,'rigid-conservation.csv',[invariants()])
    comparison=trials(out)
    return packages(out,comparison)


if __name__=='__main__':
    for s in run(HERE):
        print(s['id'],[(c['label'],c['passed']) for c in s['cases']])
