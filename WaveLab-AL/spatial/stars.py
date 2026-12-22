"""SW27/28. Nested stellar orbits, eclipsed photon pressure and 3-D local formation.
Run from the spatial directory. Units inside kernels are SI except dimensionless
irradiance (one solar constant), directions and angles (radians).
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from math import cos,sin,sqrt,asin,acos,pi
import json,sys
import numpy as np
from numba import njit
from scipy.integrate import solve_ivp

HERE=Path(__file__).resolve().parent
SRC=HERE.parent/'formation'
sys.path.insert(0,str(SRC))
from solar import MU,AU,DAY,BASE,MASS,CONTACT,Gm,envelope
from basics import save,winners
from links import limits,MODES,AREA,SUN,C,pairs,graph,FRACTION

GAINS=winners(SRC)
DAMP=json.loads((HERE.parent/'volume/locked/split-01/v2.json').read_text(encoding='utf8'))['delta']['damping_z']
YEAR=365*DAY
STEP=300
SAFE=2.5
TOL=3.
POWER=.70
CARRIERS={'active':'60 GHz','passive':'受動光','off':'通信なし'}
KINDS={'S':'主星周回','P':'連星周回'}
LEVELS=('単独星対照','伴星重力','伴星光も追加','食も追加','三重星 ①','三重星 ②')
SEEDS=tuple(range(78000,78010))


def jacobi(radius,phase,tilt,mu):
    t=cos(phase)
    u=sin(phase)
    return (radius*np.array([t,u*cos(tilt),u*sin(tilt)]),
            sqrt(mu/radius)*np.array([-u,t*cos(tilt),t*sin(tilt)]))


def initial(kind,level):
    # S: 1 au from A. P: 1.1 au from the inner pair centre of mass.
    n=1 if level==0 else 2 if level<=3 else 3
    mu=MU*np.array([1.,.65,.45])[:n]
    if n==1 and kind=='P':mu[0]=MU*1.65
    lum=np.array([1.,.2,.04])[:n]
    if level==1:lum[1]=0.
    rad=695700000.*np.array([1.,.74,.5])[:n]
    x=np.zeros((n+1,3))
    v=np.zeros_like(x)
    if n>=2:
        r,phase=(8.,pi+.45) if kind=='S' else (.18,-.2)
        a,b=jacobi(AU*r,phase,.24,mu[:2].sum())
        x[1],v[1]=a,b
        x[:2]-=a*mu[1]/mu[:2].sum()
        v[:2]-=b*mu[1]/mu[:2].sum()
    grav=mu[0] if kind=='S' else mu[:2].sum()
    x[n],v[n]=jacobi(AU*(1. if kind=='S' else 1.1),0.,.2415,grav-AU**2*BASE/MASS)
    if kind=='S':
        x[n]+=x[0]
        v[n]+=v[0]
    if n==3:
        x[2],v[2]=jacobi(AU*(55. if kind=='S' else 10.),.8 if level==4 else 3.8,.79,mu.sum())
        x-=x[2].copy()*mu[2]/mu.sum()
        v-=v[2].copy()*mu[2]/mu.sum()
    return x,v,mu,lum,rad,level>=3


@njit(cache=True)
def obscure(a,b,d):
    """Fraction of luminous disk (angular radius a) covered by foreground disk b."""
    if d>=a+b:return 0.
    if d<=abs(a-b):return min(1.,b*b/(a*a))
    r=(d*d+a*a-b*b)/(2.*d)
    s=d-r
    area=a*a*acos(min(1.,max(-1.,r/a)))+b*b*acos(min(1.,max(-1.,s/b)))-d*sqrt(max(0.,a*a-r*r))
    return max(0.,min(1.,area/(pi*a*a)))


@njit(cache=True)
def field(x,mu,lum,rad,eclipse,env):
    # Last row is a neutral (uncontrolled) test particle. Stars ignore the swarm.
    n=len(mu)
    acc=np.zeros_like(x)
    rays=np.empty((n,3))
    dist=np.empty(n)
    env[:]=0.
    for i in range(1,n+1):
        for j in range(i):
            d2=0.
            for k in range(3):d2+=(x[i,k]-x[j,k])**2
            d=sqrt(d2)
            inv=1./(d*d2)
            for k in range(3):
                h=(x[i,k]-x[j,k])*inv
                acc[i,k]-=h*mu[j]
                if i<n:acc[j,k]+=h*mu[i]
                else:rays[j,k]=(x[i,k]-x[j,k])/d
            if i==n:
                dist[j]=d
                for k in range(3):
                    for l in range(3):
                        env[3*k+l]+=mu[j]*inv*(3.*rays[j,k]*rays[j,l]-(1. if k==l else 0.))
    for k in range(3):env[9+k]=rays[0,k]
    for j in range(n):
        occ=0.
        if eclipse:
            for i in range(n):
                if dist[i]>=dist[j]:continue
                dot=0.
                for k in range(3):dot+=rays[i,k]*rays[j,k]
                block=obscure(asin(rad[j]/dist[j]),asin(rad[i]/dist[i]),acos(min(1.,max(-1.,dot))))
                if block>0. and occ>0.:raise ValueError('Multiple occultations require disk union')
                occ+=block
        proj=0.
        for k in range(3):proj+=rays[j,k]*rays[0,k]
        flux=lum[j]*(AU/dist[j])**2*abs(proj)
        env[16]+=flux
        flux*=1.-occ
        env[15]+=flux
        env[17+j]=flux
        for k in range(3):env[12+k]+=flux*BASE/MASS*rays[j,k]
    for k in range(3):acc[n,k]+=env[12+k]
    return acc


@njit(cache=True,nogil=True)
def paths(x,v,mu,lum,rad,eclipse,h,span):
    nt=span//h
    x=x.copy()
    v=v.copy()
    xyz=np.empty((nt+1,len(x),3))
    vel=np.empty_like(xyz)
    env=np.empty((nt+1,20))
    tmp=np.zeros(20)
    cx=np.zeros_like(x)
    cv=np.zeros_like(v)
    for i in range(nt+1):
        xyz[i]=x
        vel[i]=v
        a=field(x,mu,lum,rad,eclipse,env[i])
        if i==nt:break
        b=field(x+h*.5*v,mu,lum,rad,eclipse,tmp)
        c=field(x+h*.5*v+h*h*.25*a,mu,lum,rad,eclipse,tmp)
        d=field(x+h*v+h*h*.5*b,mu,lum,rad,eclipse,tmp)
        # Keep the lost low bits when stepping positions at tens of au.
        for j in range(len(x)):
            for k in range(3):
                dx=h*v[j,k]+h*h*(a[j,k]+b[j,k]+c[j,k])/6.-cx[j,k]
                dv=h*(a[j,k]+2.*b[j,k]+2.*c[j,k]+d[j,k])/6.-cv[j,k]
                xnew=x[j,k]+dx
                vnew=v[j,k]+dv
                cx[j,k]=(xnew-x[j,k])-dx
                cv[j,k]=(vnew-v[j,k])-dv
                x[j,k]=xnew
                v[j,k]=vnew
    return xyz,vel,env


def audit(kind,level,h,xyz,vel,e):
    """Independent DOP853 reference containing stars only. No neutral particle."""
    mu=initial(kind,level)[2]
    n=len(mu)
    q=xyz[:,:n]
    v=vel[:,:n]
    m=mu/MU

    def derivative(t,s):
        x,w=s.reshape(2,n,3)
        d=x[:,None,:]-x[None,:,:]
        inv=(np.sum(d*d,2)+np.eye(n))**(-1.5)
        return np.array([w,-(d*(inv*mu)[:,:,None]).sum(1)]).ravel()

    end=h*(len(e)-1)
    ref=solve_ivp(derivative,(0.,end),np.array([q[0],v[0]]).ravel(),method='DOP853',
                  rtol=1.e-13,atol=1.e-8,max_step=DAY,t_eval=[end])
    assert ref.success
    err=np.max(np.linalg.norm(ref.y[:3*n,-1].reshape(n,3)-q[-1],axis=1))
    momentum=(v*m[None,:,None]).sum(1)
    angular=(np.cross(q,v)*m[None,:,None]).sum(1)
    energy=.5*(np.sum(v*v,2)*m).sum(1)
    for i in range(n):
        for j in range(i):
            energy-=m[i]*mu[j]/np.linalg.norm(q[:,i]-q[:,j],axis=1)
    def drift(a):
        return np.max(np.linalg.norm(a-a[0],axis=1))/max(1.,np.linalg.norm(a[0]))
    dp=drift(momentum)/max(1.,np.linalg.norm(v[0],axis=1)@m)
    dl=drift(angular)
    de=np.max(abs(energy-energy[0]))/max(1.,abs(energy[0]))
    assert max(dp,dl,de)<1.e-9 and err/AU<1.e-8,(dp,dl,de,err)
    center=q[:,0] if kind=='S' else np.sum(q[:,:2]*m[None,:2,None],axis=1)/m[:2].sum()
    radius=np.linalg.norm(xyz[:,-1]-center,axis=1)/AU
    loss=1.-e[:,15]/e[:,16]
    assert np.all(np.isfinite(xyz)) and np.all(e[:,15]>=0.)
    return dict(kind=kind,level=level,dt_s=h,stellar_E_rel=de,stellar_P_norm=dp,stellar_L_rel=dl,
                stellar_only_end_err_m=err,r_min_au=radius.min(),r_max_au=radius.max(),min_flux=e[:,15].min(),
                max_flux=e[:,15].max(),mean_A=e[:,17].mean(),mean_B=e[:,18].mean(),mean_C=e[:,19].mean(),
                eclipse_s=h*np.sum(loss[:-1]>1.e-8),peak_blocked=loss.max(),peak_t_s=h*np.argmax(loss))


def crew(seed):
    grid=np.array([[x,y,z] for x in (-4.5,4.5) for y in (-4.5,4.5) for z in (-4.5,4.5)])
    c,s=cos(.38),sin(.38)
    b,d=cos(.57),sin(.57)
    grid=grid@np.array([[1.,0.,0.],[0.,c,-s],[0.,s,c]])@np.array([[b,0.,d],[0.,1.,0.],[-d,0.,b]])
    rng=np.random.default_rng(seed)
    p=grid+rng.uniform(-.65,.65,grid.shape)
    kick=(.025,.045,.075,.125,.18,.25,.32,.45,.8,1.2)[seed-SEEDS[0]]
    v=rng.uniform(-kick,kick,grid.shape)*.001
    bias=rng.uniform(-.01,.01,8)
    return grid,p-p.mean(0),v-v.mean(0),bias,kick


@njit(cache=True,nogil=True)
def flight(env,grid,p,v,bias,h,reach,active,ks,kd,bounds,frames):
    # Non-rotating frame translated with the neutral reference. The scorer
    # recentres the slots on the centroid; the local controller never sees it.
    lo,hi,side=bounds
    step=np.zeros_like(p)
    degree=np.zeros(8,np.int64)
    request=np.zeros_like(p)
    acc=np.zeros_like(p)
    centre=np.zeros(3)
    drv=np.zeros_like(p)
    err=np.zeros(8)
    records=np.empty((len(frames),8,6))
    meta=np.empty((len(frames),3))
    write=0
    minimum=1.e100
    unsafe=contact=lost=disconnect=-1
    no_net=0
    peak=0.
    near=0
    for r in range(len(env)):
        t=r*h
        e=env[r]
        irradiance=e[15]
        link2=reach**2*(min(1.,irradiance) if active else irradiance)
        degree[:]=0
        request[:,:]=0.
        acc[:,:]=0.
        centre[:]=0.
        for i in range(8):
            for a in range(3):
                centre[a]+=p[i,a]/8.
                for b in range(3):
                    acc[i,a]+=e[3*a+b]*p[i,b]
        near=0
        # Union-find for the largest bidirectional communications component.
        group=np.arange(8)
        for i in range(8):
            err[i]=0.
            for a in range(3):err[i]+=(p[i,a]-centre[a]-grid[i,a])**2
            if err[i]<=TOL**2:near+=1
            for j in range(i):
                dd=0.
                for a in range(3):dd+=(p[j,a]-p[i,a])**2
                grav=Gm/max(dd,CONTACT**2)**1.5
                for a in range(3):
                    shift=grav*(p[j,a]-p[i,a])
                    acc[i,a]+=shift
                    acc[j,a]-=shift
                if reach==0. or dd>link2:continue
                degree[i]+=1
                degree[j]+=1
                if group[i]!=group[j]:
                    old=group[j]
                    for k in range(8):
                        if group[k]==old:group[k]=group[i]
                rate=0.
                for a in range(3):rate+=e[9+a]*(v[j,a]-v[i,a])
                for a in range(3):
                    dx=(p[j,a]-p[i,a])-(grid[j,a]-grid[i,a])
                    dv=v[j,a]-v[i,a]
                    u=ks*dx/10.+(kd*dv+DAMP*rate*e[9+a])/.0005
                    request[i,a]+=u
                    request[j,a]-=u
        peak=max(peak,sqrt(np.max(err)))
        if near<6 and lost<0:lost=t
        biggest=1
        for i in range(8):
            count=0
            for j in range(8):
                if group[i]==group[j]:count+=1
            biggest=max(biggest,count)
        if biggest<6:
            if disconnect<0:disconnect=t
            if r<len(env)-1:no_net+=h
        nx,ny,nz=e[9],e[10],e[11]
        length=sqrt(nx*nx+ny*ny)
        tx,ty=-ny/length,nx/length
        for i in range(8):
            factor=1./max(1,degree[i])
            ux=request[i,0]*factor
            uy=request[i,1]*factor
            uz=request[i,2]*factor
            # Optical axes: (t, n cross t, n), n follows the primary's rays.
            x=ux*tx+uy*ty
            y=-ux*nz*ty+uy*nz*tx+uz*length
            z=ux*nx+uy*ny+uz*nz
            scale=POWER*irradiance*side/max(1.,abs(x)+abs(y))
            normal=POWER*irradiance*min(hi,max(lo,z*min(hi,-lo)))
            drv[i,0]=normal*nx+scale*(x*tx-y*nz*ty)
            drv[i,1]=normal*ny+scale*(x*ty+y*nz*tx)
            drv[i,2]=normal*nz+scale*y*length
            for a in range(3):
                drv[i,a]+=bias[i]*e[12+a]
                acc[i,a]+=drv[i,a]
                step[i,a]=h*(v[i,a]+.5*h*acc[i,a])
        if write<len(frames) and r==frames[write]:
            for i in range(8):
                for a in range(3):
                    records[write,i,a]=p[i,a]
                    records[write,i,3+a]=1.e9*MASS*(drv[i,a]+e[12+a])
            meta[write,0]=near
            meta[write,1]=biggest
            meta[write,2]=sqrt(np.sort(err)[5])
            write+=1
        if r==len(env)-1:break
        for i in range(8):
            for j in range(i):
                rr=ss=rs=acc2=0.
                for a in range(3):
                    dx=p[j,a]-p[i,a]
                    ds=step[j,a]-step[i,a]
                    rr+=dx*dx
                    ss+=ds*ds
                    rs+=dx*ds
                    acc2+=(acc[j,a]-acc[i,a])**2
                alpha=max(0.,min(1.,-rs/max(ss,1.e-40)))
                # Conservative lower bound for a constant-acceleration arc.
                gap=sqrt(max(0.,rr+alpha*(2.*rs+alpha*ss)))-sqrt(acc2)*h*h/8.
                minimum=min(minimum,max(gap,0.))
                if gap<SAFE and unsafe<0:unsafe=t
                if gap<CONTACT and contact<0:contact=t
        for i in range(8):
            for a in range(3):
                p[i,a]+=step[i,a]
                v[i,a]+=h*acc[i,a]
    return (lost,unsafe,contact,disconnect,no_net,minimum,near,peak,sqrt(np.max(err))),records,meta


def trial(env,mode,seed,h,frames=None):
    grid,p,v,bias,kick=crew(seed)
    if frames is None:frames=np.zeros(0,dtype=np.int64)
    out,data,meta=flight(env,grid,p,v,bias,h,limits(mode),mode=='active',*GAINS[mode],envelope(),frames)
    lost,unsafe,contact,disconnect,no_net,gap,near,peak,error=out
    until=min([t for t in (lost,unsafe) if t>=0]+[(len(env)-1)*h])
    return dict(mode=mode,seed=seed,dv_box_mm_s=kick,passed=int(lost<0 and unsafe<0),life_s=until,
                first_short_s=lost,first_unsafe_start_s=unsafe,first_possible_contact_start_s=contact,
                first_net_short_s=disconnect,net_short_s=no_net,min_gap_lower_m=gap,end_near=near,
                peak_max_err_m=peak,end_max_err_m=error),data,meta


# Use the same passive scenario for the four nested P comparisons.
SHOW={
    ('S',0): [('active',78006)],
    ('S',3): [('active',78006),('off',78006)],
    ('P',0): [('passive',78006)],
    ('P',1): [('passive',78006)],
    ('P',2): [('passive',78006)],
    ('P',3): [('passive',78006)],
    ('S',4): [('active',78006),('passive',78009)],
    ('S',5): [('active',78009)],
    ('P',4): [('passive',78006),('active',78008)],
    ('P',5): [('off',78006),('active',78009)]
}


def replay(kind,level,mode,seed,xyz,e,diag):
    eclipse=1.-e[:,15]/e[:,16]
    peak=int(np.argmax(eclipse))
    ids=np.unique(np.r_[np.linspace(0,len(e)-1,81,dtype=np.int64),
                        np.arange(0,49,2),60,90,120,180,240,
                        np.clip(np.arange(peak-40,peak+41,10),0,len(e)-1)])
    row,data,meta=trial(e,mode,seed,STEP,ids)
    frames=[]
    for r,i in enumerate(ids):
        p=data[r,:,:3]
        centre=p.mean(0)
        net=graph(p,np.ones(8,bool),mode,e[i,15])
        assert np.isfinite(data[r]).all()
        label=f'圏内 {int(meta[r,0])}/8 · 最大接続 {int(meta[r,1])} · 日射 {e[i,15]:.3f} 倍'
        if eclipse[i]>1.e-8:label+=f' · 食 −{100*eclipse[i]:.2f}%'
        frames.append(dict(t=int(STEP*i),value=round(float(meta[r,2]),5),
                           p=np.round(p-centre,4).tolist(),links=pairs(net),
                           f=np.round(data[r,:,3:],4).tolist(),note=label,
                           stars=np.round(xyz[i,:-1]/AU,8).tolist(),
                           orb=np.round((xyz[i,-1]+centre)/AU,8).tolist()))
    reason='365 日間、隊形と安全間隔を維持'
    if not row['passed']:
        reason=f"{row['life_s']/3600:.2f} 時間で条件外。終了時は {row['end_near']} 機が圏内"
    s=f"{KINDS[kind]}の単独星対照" if level==0 else KINDS[kind]+'・'+LEVELS[level]
    return dict(key=f'stars-{kind}-{level}-{mode}-{seed}',label=s+'・'+CARRIERS[mode],
                description=f"9 m 立方体。初速乱れは各軸 ±{row['dv_box_mm_s']} mm/s 以内で生成後、平均を除去。主星への正対を仮定。光圧で相対位置を調整。",
                criterion='365 日間、重心基準の目標から 3 m 内に 6 機以上、かつ全ての機間が 2.5 m 以上。通信断は別集計。',
                threshold=TOL,passed=bool(row['passed']),reason=reason,
                coords='機体群の重心基準、非回転の慣性軸。全体図は恒星の共通重心基準。',
                stats={'初期条件':str(seed),'最小間隔の下限':f"{row['min_gap_lower_m']:.2f} m",
                       '6機未満の接続':f"{row['net_short_s']/3600:.1f} h",
                       '日射の最大減少':f"{100*diag['peak_blocked']:.2f}%",
                       '基準点の距離':f"{diag['r_min_au']:.4f}〜{diag['r_max_au']:.4f} au"},
                frames=frames)


def summary(tag,mode,sub):
    life=[r['life_s'] for r in sub]
    fails=[r['life_s'] for r in sub if not r['passed']]
    return dict(**tag,mode=mode,trials=len(sub),held_365d=sum(r['passed'] for r in sub),
                first_loss_s=min(fails) if fails else -1,last_loss_s=max(fails) if fails else -1,
                restricted_median_s=np.median(life),restricted_mean_s=np.mean(life),
                net_short_cases=sum(r['net_short_s']>0 for r in sub),
                unsafe=sum(r['first_unsafe_start_s']>=0 for r in sub),
                possible_contact=sum(r['first_possible_contact_start_s']>=0 for r in sub),
                recovered_at_end=sum(not r['passed'] and r['end_near']>=6 for r in sub))


def check():
    assert abs(obscure(.04,.02,0.)-.25)<1.e-12
    assert obscure(.02,.04,0.)==1. and obscure(.01,.01,.03)==0.
    assert abs(obscure(.01,.01,.01)-(2./3-sqrt(3.)/(2*pi)))<1.e-12
    # Sufficient outgoing momentum bound per incident watt including worst bias.
    a,b,c=envelope()
    k=MASS*C/(SUN*AREA)
    assert 1.-.99*BASE/MASS*k+POWER*sqrt(max(-a,b)**2+c*c)*k<1.-FRACTION
    assert DAMP==4. and GAINS['passive'][0]==12.
    x,v,e=paths(*initial('S',0),STEP,DAY)
    assert np.max(abs(np.linalg.norm(x[:,-1],axis=1)/AU-1.))<1.e-11
    assert np.max(abs(e[:,15]-1.))<1.e-10
    # No control in the dark, with or without communications.
    e[:,12:]=0.
    one=trial(e,'active',SEEDS[0],STEP)[0]
    two=trial(e,'off',SEEDS[0],STEP)[0]
    assert one['end_max_err_m']==two['end_max_err_m']
    return True


def run(out):
    out=Path(out)
    out.mkdir(parents=True,exist_ok=True)
    check()
    stages=[]
    rows=[]
    orbital=[]
    distribution=[]
    refined=[]
    for stage,levels in ((27,range(4)),(28,range(4,6))):
        cases=[]
        for kind in KINDS:
            for level in levels:
                tag=dict(stage=stage,kind=kind,level=level)
                xyz,vel,e=paths(*initial(kind,level),STEP,YEAR)
                diag=audit(kind,level,STEP,xyz,vel,e)
                if level>=3:assert diag['peak_blocked']>0.
                if stage==28:assert min(diag['mean_A'],diag['mean_B'],diag['mean_C'])>0.
                orbital.append(dict(stage=stage,**diag))
                jobs=[(mode,seed) for mode in MODES for seed in SEEDS]
                # Ordered map, seeded jobs and no shared state across trials.
                with ThreadPoolExecutor(5) as pool:
                    sub=list(pool.map(lambda job:trial(e,*job,STEP)[0],jobs))
                rows.extend(dict(**tag,**r) for r in sub)
                for mode in MODES:
                    distribution.append(summary(tag,mode,[r for r in sub if r['mode']==mode]))
                for mode,seed in SHOW.get((kind,level),()):
                    cases.append(replay(kind,level,mode,seed,xyz,e,diag))
                if level>=3:
                    # Refinement halves the controller update period too.
                    h=STEP//2
                    xx,vv,ee=paths(*initial(kind,level),h,YEAR)
                    d=audit(kind,level,h,xx,vv,ee)
                    orbital.append(dict(stage=stage,**d))
                    ref_end=np.linalg.norm(xyz[-1,-1]-xx[-1,-1])
                    samples=[r for r in sub if r['seed'] in (78006,78008,78009)]
                    with ThreadPoolExecutor(5) as pool:
                        fine=list(pool.map(lambda r:trial(ee,r['mode'],r['seed'],h)[0],samples))
                    for r,g in zip(samples,fine):
                        refined.append(dict(**tag,mode=r['mode'],seed=r['seed'],
                              nominal_s=STEP,fine_s=h,held=r['passed'],held_fine=g['passed'],
                              life_s=r['life_s'],life_fine_s=g['life_s'],net_short_s=r['net_short_s'],
                              net_short_fine_s=g['net_short_s'],end_near=r['end_near'],end_near_fine=g['end_near'],
                              max_err_end_m=r['end_max_err_m'],max_err_end_fine_m=g['end_max_err_m'],
                              ref_end_diff_m=ref_end,peak_block_diff=abs(d['peak_blocked']-diag['peak_blocked'])))
                    del xx,vv,ee
                del xyz,vel,e
        stages.append(dict(id=stage,name='連星の光と食' if stage==27 else '階層三重星での生存',
                           metric='小さい順で 6 番目の誤差',unit='m',cases=cases))
        # Keep SW27 independently recoverable before starting SW28.
        for name,values in (('trials',rows),('orbits',orbital),('survival',distribution),('steps',refined)):
            save(out,'stars-'+name+'.csv',values)
        print(f"SW{stage}: {len(cases)} replays, {sum(r['stage']==stage for r in rows)} trials",flush=True)
    return stages


if __name__=='__main__':
    run(HERE)
