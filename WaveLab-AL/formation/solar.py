"""SW16. Two-body gravity, neutral photon pressure and locally switched optical tiles.
Units are SI. Rotating axes track a nominal 1 au circular orbit. Only the grader
and the explicitly identified inertial phase benchmark use the target phase.
"""
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor
from math import sin, cos, sqrt, hypot, atan2, pi
import csv, sys
import numpy as np
from numba import njit
HERE=Path(__file__).resolve().parent
sys.path.insert(1,str(HERE.parent/'swarm'))
from links import MODES, limits, graph, pairs, largest, C, AREA, SUN, FRACTION
from motion import optics, MASS, CONTACT

AU, MU, DAY=149597870700.,1.32712440041279419e20,86400
YEAR=31557600
BASE, TRANSVERSE=optics()
N2=(MU-BASE/MASS*AU**2)/AU**3
N=sqrt(N2)
Gm=6.67430e-11*MASS
BOUND=100000.
DT=300

from functools import lru_cache
@lru_cache(None)
def envelope():
    # Same AL26 area allocation, with a new independent normal optical switch.
    from sunlab.optics import tables
    import json
    record=json.loads((HERE.parent/'nursery/results.json').read_text(encoding='utf8'))
    g=next(s['genes'] for s in record['stages'] if s['id']==26)
    k=tables()[:,180,1,0]
    swing=SUN*AREA/C*(1-FRACTION)*(.45-g[0])*(k[5]-k[6])
    return -swing*g[8]/MASS,swing*(1.-g[8])/MASS,TRANSVERSE/MASS

@njit(cache=True)
def kick(p,v,fr,ft,half):
    # Inverse square central field + centrifugal contribution, evaluated
    # without differencing accelerations at 1 au. fr and ft are increments at 1 au.
    for i in range(len(p)):
        x,y=p[i,0],p[i,1]
        r2=1.+(2.*x+(x*x+y*y)/AU)/AU
        rho=sqrt(r2)
        delta=(2.*x+(x*x+y*y)/AU)/AU
        factor=N2*delta*(r2+rho+1.)/(rho+1.)
        common=half/(r2*rho)
        v[i,0]+=common*((AU+x)*factor+fr[i]*(1.+x/AU)-ft[i]*y/AU)
        v[i,1]+=common*(y*factor+ft[i]*(1.+x/AU)+fr[i]*y/AU)
        for j in range(i):
            a,b=p[j,0]-x,p[j,1]-y
            dd=max(CONTACT**2,a*a+b*b)
            f=Gm*half/(dd*sqrt(dd))
            v[i,0]+=f*a
            v[i,1]+=f*b
            v[j,0]-=f*a
            v[j,1]-=f*b

@njit(cache=True)
def drift(p,v,h):
    # Exact free drift including Coriolis acceleration between the two kicks.
    co=cos(2*N*h)
    s=sin(2*N*h)
    a,b=s/(2*N),sin(N*h)**2/N
    for i in range(len(p)):
        u,w=v[i,0],v[i,1]
        p[i,0]+=a*u+b*w
        p[i,1]+=a*w-b*u
        v[i,0]=co*u+s*w
        v[i,1]=-s*u+co*w

@njit(cache=True,nogil=True)
def solve(p,v,slots,total,step,sub,mode,reach,ks,kd,nav,g,impulse,fault,noise,records,bounds):
    count=len(p)
    steps=total//step
    lower,upper,side=bounds
    fr=np.zeros(count)
    ft=np.zeros(count)
    bright=np.zeros(count)
    prev=np.zeros((count,2))
    alive=np.ones(count,np.bool_)
    near=np.zeros(count,np.int64)
    degree=np.zeros(count,np.int64)
    cmd=np.zeros((count,2))
    trace=np.empty((records+1 if records else 0,count,6))
    snaps=np.empty((records+1 if records else 0,11))
    sample=np.zeros(records+1,np.int64)
    if records:
        for j in range(records+1):sample[j]=(j*steps+records//2)//records
        if fault==2:
            # Record the fault and the local timeout exactly.
            start=90*DAY//step
            idx=np.searchsorted(sample,start)
            for j in range(-1,3):sample[idx+j]=start+j
    last_signal=-1
    handover=-1
    first=back=last_bad=first_split=-1.
    nback=0
    contact_time=-1.
    maximum=late=spread=largest_spread=peak_live=0.
    maxratio=0.
    mindist=1.e12
    init=0.
    tail_count=count
    outside=False
    at=0
    total_ok=group_time=0
    saturation=0
    for tick in range(steps+1):
        t=tick*step
        if fault and t==90*DAY:
            if fault==2:alive[5]=False
            else:alive[1]=alive[6]=alive[9]=False
        if impulse!=0 and t==120*DAY:
            for i in range(count):v[i,1]+=impulse
        cx=cy=lx=ly=0.
        nr=0
        for i in range(count):
            x,y=p[i,0],p[i,1]
            cx+=x
            cy+=y
            if alive[i]:
                lx+=x
                ly+=y
                nr+=1
            bright[i]=1./(1.+(2.*x+(x*x+y*y)/AU)/AU)
            near[i]=1 if alive[i] else 0
            degree[i]=0
            cmd[i,0]=cmd[i,1]=0.
        cx/=count
        cy/=count
        err=hypot(cx,cy)
        peak_live=max(peak_live,hypot(lx/nr,ly/nr))
        if not tick:init=err
        maximum=max(maximum,err)
        if err>BOUND:
            if first<0:first=t
            outside=True
            last_bad=t
        else:
            if tick<steps:total_ok+=1
            if outside:
                nback+=1
                back=t
                outside=False
        spread=0.
        for i in range(count):
            spread=max(spread,hypot(p[i,0]-cx,p[i,1]-cy))
            for j in range(i):
                a,b=p[j,0]-p[i,0],p[j,1]-p[i,1]
                d2=a*a+b*b
                mindist=min(mindist,d2)
                if not (alive[i] and alive[j]):continue
                if d2<=2500.:
                    near[i]+=1
                    near[j]+=1
                flux=min(bright[i],bright[j])
                if mode==2:flux=min(flux,1.)
                if not mode or d2>reach**2*flux:continue
                if nav==5 and i==6 and j==5:last_signal=t
                degree[i]+=1
                degree[j]+=1
                # Local displacement and closing velocity relative to fixed IDs.
                for k in (0,1):
                    u=ks*((p[j,k]-p[i,k])-(slots[j,k]-slots[i,k]))/10.+kd*(v[j,k]-v[i,k])/.0005
                    cmd[i,k]+=u
                    cmd[j,k]-=u
        if nav==5 and handover<0 and last_signal>=0 and t-last_signal>300:handover=t
        guide=5 if nav>=4 and count>5 and alive[5] else (6 if handover>=0 else -1)
        if mindist<CONTACT**2 and contact_time<0:contact_time=t
        core=near.max()
        largest_spread=max(largest_spread,spread)
        if core<6 and first_split<0:first_split=t
        if core>=6 and tick<steps:group_time+=1
        if 4*tick>=3*steps:
            late=max(late,err)
            tail_count=min(tail_count,core)
        for i in range(count):
            # Optical-range and apparent solar angular-rate proxies. No world
            # velocity or absolute angle input for the phase-blind controller.
            x,y=p[i,0],p[i,1]
            delta=(2.*x+(x*x+y*y)/AU)/AU
            signal=-delta/(1.+delta)
            if noise:signal+=1.e-6
            rho=sqrt(1.+signal)
            r=-AU*signal/(rho*(1.+rho))
            along=AU*atan2(y,AU+x)
            if noise:along=round(along/(AU*1.e-9))*(AU*1.e-9)
            u=(r-prev[i,0])/step if tick else 0.
            w=(along-prev[i,1])/step if tick else 0.
            prev[i,0]=r
            prev[i,1]=along
            # Each craft has a different nominal slot. Precision aids must
            # not try to drive multiple bodies to the same point.
            r-=slots[i,0]
            along-=slots[i,1]
            ar=atp=0.
            if nav==1:
                # Purely radial brightness error deflects outgoing light.
                atp=-g*N2*r
            elif nav>=2:
                # Relative angular-rate and range damping. Phase is unobservable
                # in nav 2. Only nav 3 uses an inertial bearing and an epoch.
                ar=-(3.+g*g)*N2*r-2*N*w-2*g*N*u
                atp=2*N*u-2*g*N*w
                if nav==3 or i==guide:atp-=g*g*N2*along
            a=cmd[i,0]/max(1,degree[i])
            b=cmd[i,1]/max(1,degree[i])
            den=max(1.,abs(a)+abs(b))
            # Apply the same normalized formation policy to the available
            # symmetric radial range, not a fictitious sunward thruster.
            ar=ar/bright[i]+a/den*min(-lower,upper)
            atp=atp/bright[i]+b/den*side
            if not alive[i]:ar=atp=0.
            if tick<steps and (not lower<=ar<=upper or abs(atp)>side):saturation+=1
            fr[i]=max(lower,min(upper,ar))
            ft[i]=max(-side,min(side,atp))
            maxratio=max(maxratio,abs(ft[i])/side)
        if records and at<=records and tick==sample[at]:
            snaps[at,:]=np.array([float(t),cx,cy,err,spread,float(core),lx/nr,ly/nr,float(nr),float(nback),float(guide)])
            for i in range(count):
                trace[at,i,0]=p[i,0]-cx
                trace[at,i,1]=p[i,1]-cy
                trace[at,i,2]=1. if alive[i] else 0.
                trace[at,i,3]=bright[i]
                trace[at,i,4]=fr[i]
                trace[at,i,5]=ft[i]
            at+=1
        if tick==steps:break
        h=step/sub
        for _ in range(sub):
            kick(p,v,fr,ft,.5*h)
            # Closest approach on each swept chord. Small departure from the
            # chord during the Coriolis drift is checked by halving h.
            for i in range(count):
                for j in range(i):
                    dx,dy=p[j,0]-p[i,0],p[j,1]-p[i,1]
                    if dx*dx+dy*dy>9. and dx*dx+dy*dy>mindist*1.05:continue
                    vx,vy=v[j,0]-v[i,0],v[j,1]-v[i,1]
                    tmin=min(h,max(0.,-(dx*vx+dy*vy)/max(1.e-35,vx*vx+vy*vy)))
                    mindist=min(mindist,(dx+tmin*vx)**2+(dy+tmin*vy)**2)
            drift(p,v,h)
            kick(p,v,fr,ft,.5*h)
    m=np.array([init,maximum,late,err,first,back,last_bad,float(nback),total_ok/steps,
        largest_spread,spread,float(tail_count),first_split,group_time/steps,sqrt(mindist),
        peak_live,hypot(lx/nr,ly/nr),maxratio,saturation/(count*steps),cx,cy,contact_time,float(handover)])
    return m,trace,snaps

KEYS=('start_m peak_m late_m end_m first_exit_s last_return_s last_outside_s returns '
      'inside_fraction max_spread_m end_spread_m least_core_late first_split_s core_fraction '
      'min_gap_m live_peak_m live_end_m max_side_fraction clipped_fraction x_end_m y_end_m contact_s handover_s').split()
MODENAME=('neutral','brightness','rate','phase','guide','backup')
TWO=2*YEAR

def start(dv=.0007,phase=0.,seed=61601,single=False):
    import basics
    slots=basics.slots() if not single else np.zeros((1,2))
    p=slots.copy()
    rng=np.random.default_rng(seed)
    p+=rng.uniform(-.20,.20,p.shape)
    v=rng.normal(0.,3.e-6,p.shape)
    p-=p.mean(axis=0)
    v-=v.mean(axis=0)
    p[:,0]-=2*AU*sin(.5*phase/AU)**2
    p[:,1]+=AU*sin(phase/AU)
    v[:,1]+=dv
    return p,v,slots

def trial(mode,genes,nav,gain,dv=.0007,phase=0.,seed=61601,single=False,total=TWO,
          fault=0,impulse=0.,noise=False,sub=1,records=0,step=DT):
    assert total%step==0
    m,trace,snaps=solve(*start(dv,phase,seed,single),total,step,sub,MODES.index(mode),
                        limits(mode),*genes,nav,gain,impulse,fault,noise,records,envelope())
    a=dict(zip(KEYS,map(float,m)))
    a['orbit_ok']=int(a['late_m']<=BOUND if a['start_m']>BOUND else a['peak_m']<=BOUND)
    if a['contact_s']>=0:a['orbit_ok']=0  # no physically valid continuation
    a['group_ok']=int(a['least_core_late']>=6 and a['min_gap_m']>=2.5) if not single else -1
    if single:a['min_gap_m']=-1.
    a['joint_ok']=int(bool(a['orbit_ok']) and a['group_ok']==1) if not single else -1
    return a,trace,snaps


# label, description, inputs, injection
SCENARIOS=[
 ('基準の公転','速度差なしで投入。近所の相対情報だけで隊形を維持できるか。',0,0.,0.),
 ('隊形だけで飛ぶ','全機に進行方向 ＋0.7 mm/s。隊形を直せば、群れの軌道も直るか。',0,.0007,0.),
 ('日射の強さ','同じ初速差。明るさから距離を推定し、光を横に偏向する。太陽の明るさは一定。',1,.0007,0.),
 ('角速度を測る','同じ初速差。照度と太陽の見かけの角速度を理想測定し、速度のずれを抑える。',2,.0007,0.),
 ('位置だけずらす','同じ公転速度で目標の150 km先から開始。距離と角速度だけで遅れを作れるか。',2,0.,150000.),
 ('全機が測位','150 km先から全機が理想時計と方位基準を使い、目標との角度差を測る。',3,0.,150000.),
 ('1体だけが測位','150 km先から6号だけが目標との角度差を測る。ほかの11体は近隣との間隔と日射・角速度で応答。',4,0.,150000.),
 ('測位機が停止','90日目に6号が故障し、通信と光圧の切替が止まる。停止機を含む12体で採点。',4,0.,150000.),
 ('測位を引き継ぐ','同じ故障。6号を受信していた7号は信号が300秒を超えて途絶えると測位を開始。',5,0.,150000.),
 ('日射だけで10年','SW16Cを同じ設定で10年に延長。2年を過ぎても目標の近くにいられるか。',1,.0007,0.)]
CODES=['SW16'+x for x in 'ABCDEFGHIJ']

def evaluate(job):
    label,i,mode,g,genes,options=job
    _,_,nav,dv,phase=SCENARIOS[i]
    kw=dict(dv=dv,phase=phase,seed=61601,total=TWO,step=DT,sub=1,impulse=0.,
            fault=0,noise=False,single=False)
    if i in (7,8):kw['fault']=2
    if i==9:kw['total']=10*YEAR
    kw.update(options)
    m,p,s=trial(mode,genes,nav,g,**kw)
    row=dict(test=label,stage=CODES[i],mode=mode,nav=MODENAME[nav],gain=g,
             ks=genes[0],kd=genes[1],**{k:v for k,v in kw.items() if k!='records'},**m)
    return row,p,s

def selection(pool,policies,out):
    import basics
    search={2:(0.,.03,.06,.09,.12,.15,.18,.21,.24),3:(.5,1.,2.,3.,4.),5:(.5,1.,2.,3.,4.)}
    jobs=[('selection',i,'active',g,policies['active'],
           dict(seed=61000+sign,dv=sign*.00035 if i!=5 else 0.,
                phase=sign*120000. if i==5 else 0.))
          for i,values in search.items() for g in values for sign in (-1,1)]
    rows=[]
    for r,_,_ in pool.map(evaluate,jobs):
        # Kilometres for maintenance; days until sustained return for recovery.
        score=r['peak_m']/1000. if r['stage']!='SW16F' else (r['last_outside_s']+DT)/DAY
        r['loss']=score+1000*(not r['group_ok'])
        rows.append(r)
    gains=[0.]*len(SCENARIOS)
    for i,candidates in search.items():
        gains[i]=min(candidates,key=lambda g:max(r['loss'] for r in rows
                    if r['gain']==g and r['stage']==CODES[i]))
    gains[4]=gains[3]
    gains[6:9]=[gains[5]]*3
    gains[9]=gains[2]
    for r in rows:r['chosen']=int(r['gain']==gains[CODES.index(r['stage'])])
    basics.save(out,'solar-training.csv',rows)
    return gains

def playback(i,rows):
    name,desc,_,_,phase=SCENARIOS[i]
    rule='最後の半年を連続で100 km以内' if phase else '2年間ずっと100 km以内'
    late='終盤の半年'
    if i==9:rule,late='10年間ずっと100 km以内','終盤の2.5年'
    stage=dict(id=16+i,code=CODES[i],name=name,description=desc,metric='目標との距離',unit='km',
               criterion='重心は'+rule+'。'+late+'は半径50 m内に稼働6体以上、全期間で間隔2.5 m以上。',cases=[])
    lo,hi,side=envelope()
    for r,p,s in rows:
        reason=[]
        if r['contact_s']>=0:reason.append('接触後は参考値')
        elif phase:
            if r['orbit_ok']:reason.append(f"{r['last_return_s']/DAY:.1f}日で圏内へ")
            elif r['last_return_s']<0:reason.append('一度も圏内に入れず')
            else:reason.append('終盤に圏外')
        elif r['orbit_ok']:reason.append('全期間で圏内')
        else:reason.append(f"{r['first_exit_s']/DAY:.1f}日で離脱")
        if r['min_gap_m']<2.5:reason.append('安全間隔を割る')
        elif not r['group_ok']:reason.append('群れが分散')
        else:reason.append('群れを維持')
        frames=[]
        for a,b in zip(p,s):
            t,x,y,error,spread,core,_,_,_,_,guide=b
            alive=a[:,2]>0
            links=pairs(graph(a[:,:2],alive,r['mode'],a[:,3]))
            signal=np.maximum(np.where(a[:,4]<0,a[:,4]/lo,a[:,4]/hi),np.abs(a[:,5])/side)
            note=('圏内' if error<=BOUND else '圏外')+f' ・ 50 m内 {int(core)}体'
            if r['contact_s']>=0 and t>=r['contact_s']:note='接触以後は参考値'
            frames.append(dict(t=int(t),p=np.column_stack([a[:,:2],np.zeros(12)]).round(5).tolist(),
                alive=alive.tolist(),signals=signal.round(6).tolist(),links=links,value=round(float(error/1000.),9),
                radial=round(float(x/1000.),9),along=round(float(y/1000.),9),phase=float(t*N),
                spread=round(float(spread),5),coherent=bool(core>=6),note=note))
            if 6<=i<=8:frames[-1]['guide']=int(guide)
        stats={'最大偏差':f"{r['peak_m']/1000.:.3f} km",'終点':f"{r['end_m']/1000.:.3f} km",
               '最短間隔':f"{r['min_gap_m']:.3f} m",'圏内時間':f"{r['inside_fraction']:.2%}"}
        if i in (7,8):stats['稼働群の終点']=f"{r['live_end_m']/1000.:.3f} km"
        stage['cases'].append(dict(mode=r['mode'],passed=bool(r['joint_ok']),reason='、'.join(reason),
                orbitOK=bool(r['orbit_ok']),groupOK=bool(r['group_ok']),stats=stats,frames=frames))
    return stage


def run(out):
    import basics
    policies=basics.winners(out)
    def task(test,i,mode,**kw):
        return test,i,mode,gains[i],policies[mode],kw
    trial('active',policies['active'],0,0.,total=600)
    with ThreadPoolExecutor(6) as pool:
        gains=selection(pool,policies,out)
        print('SW16A-J gains',gains,flush=True)
        tests=[task('primary',i,m,records=180 if i!=9 else 480) for i in range(10) for m in MODES]
        primary=list(pool.map(evaluate,tests))
        stages=[playback(i,primary[3*i:3*i+3]) for i in range(10)]
        basics.save(out,'solar-primary.csv',[r for r,p,s in primary])
        print('SW16A-J primary complete',flush=True)
        # Repeat without the other 11 bodies, and invert the disturbance with
        # a different distribution of initial positions and velocities.
        extra=[task('single',i,'off',single=True) for i in range(6)]
        for i in range(1,9):
            for mode in MODES:
                extra.append(task('reverse',i,mode,dv=-SCENARIOS[i][3],phase=-SCENARIOS[i][4],seed=61602))
                if i in (2,3,5,6):
                    extra.append(task('sensor',i,mode,noise=True))
                    extra.append(task('three_off',i,mode,fault=1))
                    extra.append(task('midflight',i,mode,impulse=-.0007))

        extras=[r for r,_,_ in pool.map(evaluate,extra)]
        basics.save(out,'solar-challenges.csv',extras)
        print('SW16 challenges complete',flush=True)
        long=[task('ten_years',i,mode,total=10*YEAR) for i in (2,3,4,5,6) for mode in ('passive','active')]
        long+=[task('ten_years_single',i,'off',single=True,total=10*YEAR) for i in (1,2,3,4,5)]
        basics.save(out,'solar-extended.csv',[r for r,_,_ in pool.map(evaluate,long)])
        # Separate propagation error from changes to the control interval.
        delta=[]
        for sub,step in [(2,300),(1,150)]:
            jobs=[task('half_drift' if sub==2 else 'half_period',i,m,step=step,sub=sub)
                  for i in range(10) for m in MODES]
            for (r,_,_),(a,_,_) in zip(pool.map(evaluate,jobs),primary):
                for k in ('peak_m','end_m','min_gap_m','last_return_s'):
                    r['difference_'+k]=r[k]-a[k]
                r['grades_match']=int(all(r[k]==a[k] for k in ['orbit_ok','group_ok','joint_ok']))
                delta.append(r)
        basics.save(out,'solar-convergence.csv',delta)
    return stages

def check():
    import reference
    f=SUN*AREA/C
    lo,hi,side=envelope()
    assert 0<BASE+MASS*lo<BASE<BASE+MASS*hi
    for dr in (lo,hi):
        assert hypot(f-BASE-MASS*dr,MASS*side)<(1.-FRACTION)*.8*f
    for dv in (0.,.0007,-.0007):
        a=trial('off',(0.,0.),0,0.,single=True,dv=dv)[0]
        target=reference.kepler(TWO,0.,0.,0.,dv)
        error=hypot(a['x_end_m']-target[0],a['y_end_m']-target[1])
        print('2 y Kepler difference (m)',dv,error)
        assert error<.01
    for dist in (-150000.,150000.):
        a=trial('off',(0.,0.),2,4.,single=True,dv=0.,phase=dist)[0]
        assert abs(a['end_m']-abs(dist))<.001 and not a['orbit_ok']
    # Mutual gravity must not accelerate the barycentre.
    p=np.array([[2.,5.],[8.,1.],[.01,.02]])
    z=np.zeros(3)
    v=p*0.
    kick(p,v,z,z,1.)
    for i in range(3):
        kick(p[i:i+1],v[i:i+1],z,z,-1.)
    assert np.linalg.norm(v.sum(0))<1.e-26
    return True
