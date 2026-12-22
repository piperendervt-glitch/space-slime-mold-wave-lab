"""SW07–09. Free translation and ideal steering of illuminated diffraction tiles.
All controller inputs are local. Distances to the light peak enter scoring only.
"""
from functools import lru_cache
from pathlib import Path
from math import sqrt, exp
import sys, csv, json
import numpy as np
from numba import njit
from links import C, SUN, AREA, FRACTION, MODES, graph, ring, largest, limits, pairs

HERE = Path(__file__).resolve().parent
N, MASS = 12, .01
SEED_GENE = np.array([5.,1.5,.18,0.])
SEED = 60909
# One flat width in m, and conservative centre distance of two bounding spheres.
CONTACT = .05 * sqrt(2)
GAIN_NAMES = ['spring','damping','light_gain','heterogeneity']

@lru_cache(maxsize=1)
def optics():
    """One-sun force in N, normal and maximum transverse. Switched area convex hull."""
    if str(HERE.parent) not in sys.path:
        sys.path.append(str(HERE.parent))
    from sunlab.optics import tables
    record = json.loads((HERE.parent/'nursery'/'results.json').read_text(encoding='utf8'))
    g = next(s['genes'] for s in record['stages'] if s['id'] == 26)
    base = tables()[:,180,1,:]
    high, low = base[5,:2], base[6,:2]
    fixed = g[0]*(base[1,:2]+base[2,:2])/2
    normal, tangent = fixed + .55*base[1,:2]+(.45-g[0])*(g[8]*high+(1.-g[8])*low)
    F = SUN*AREA/C
    return float(F*((1.-FRACTION)*normal+FRACTION)), float(F*(1.-FRACTION)*tangent)

def winners(out=HERE):
    """Selected heterogeneous policy for each carrier. CSV includes replayable coefficients."""
    with (Path(out)/'motion-winners.csv').open(encoding='utf8',newline='') as f:
        return {row['mode']: [float(row[k]) for k in GAIN_NAMES] for row in csv.DictReader(f)}



def scenario(stage,seed):
    """AL26 optics on a YZ ring, illumination along +X, coordinates in metres."""
    rng = np.random.default_rng(seed)
    p = ring()[:,[2,0,1]].copy()
    v = np.zeros_like(p)
    blind = np.zeros(N,bool)
    fail = np.zeros(N,bool)
    if stage == 7:
        # A pair on nearly crossing tracks. Nominal ballistic miss ~0.2 m.
        i = (seed*5)%N
        j = (i+1)%N
        u = (p[j]-p[i])/10
        v += rng.uniform(-.00004,.00004,size=(N,1))*np.array([0.,1.,0.])
        peak = 0.
        width = 35.
        # Ensure no physical collision in the principal run; retain near miss.
        v[i] = .00045*u + .000009*np.array([0.,u[2],-u[1]])
        v[j] = -v[i]
    else:
        peak = 30. * (1. if seed%2==0 else -1.)
        width = 35.
        if stage == 8:
            blind[::3] = True
        else:
            peak *= rng.uniform(.85,1.35)
            width = rng.uniform(28.,42.)
            p[:,1:] += rng.uniform(-.45,.45,size=(N,2))
            v[:,1:] = rng.uniform(-.00009,.00009,size=(N,2))
            blind[rng.choice(N,size=4,replace=False)] = True
            fail[rng.choice(N,size=2,replace=False)] = True
    return p,v,blind,fail,peak,width

@njit(cache=True)
def light(stage,y,peak,width):
    return 1. if stage==7 else 1. + .015*exp(-((y-peak)/width)**2)


@njit(cache=True)
def dynamics(stage,mode,range2,p,v,blind,fail,peak,width,g,normal,side,dt,record,duration):
    """Simulate all bodies incl. coasting disabled craft. SI units, floating origin in X."""
    n = len(p)
    steps = duration//dt
    flux = np.empty(n)
    grad = np.empty(n)
    live = np.ones(n,np.bool_)
    accel = np.zeros((n,3))
    data = np.zeros((73 if record else 0,n,6))
    # Summary indices: min gap, max radius, final |axis error|, late worst,
    # final radius, final mean flux, max nearest, late RMS, contact count.
    gap, spread, late, worstnear, sumsq, nlate = 1e10,0.,0.,0.,0.,0
    alive = n
    close = np.zeros((n,n), np.bool_)
    ks,kd,kg,h = g
    for step in range(steps+1):
        t = step*dt
        # Faults leave a passive, symmetric uncommanded plate drifting through the field.
        if stage==9 and t==10800:
            for i in range(n):
                if fail[i]:
                    live[i] = False
                    alive-=1
        x = y = z = fl = 0.
        for i in range(n):
            yi = p[i,1]
            flux[i] = light(stage,yi,peak,width)
            # Two half-aperture centroids on the same body, 25 mm apart.
            grad[i] = (light(stage,yi+.0125,peak,width)-light(stage,yi-.0125,peak,width))/.0000075
            if blind[i] or not live[i]:
                grad[i] = 0.
            if live[i]:
                x+=p[i,0]
                y+=yi
                z+=p[i,2]
                fl+=flux[i]
        x/=alive
        y/=alive
        z/=alive
        fl/=alive
        axis = abs(y-peak)
        radius = 0.
        nearest = np.full(n,1.e10)
        thrust = np.zeros((n,2))
        signal = np.zeros(n)
        sensors = np.zeros(n)
        for i in range(n):
            if not live[i]:continue
            radius = max(radius,sqrt((p[i,0]-x)**2+(p[i,1]-y)**2+(p[i,2]-z)**2))
            signal[i] += grad[i]
            if not blind[i]:
                sensors[i] += 1.
            for j in range(i+1,n):
                if not live[j]:continue
                dx = p[j,0]-p[i,0]
                dy = p[j,1]-p[i,1]
                dz = p[j,2]-p[i,2]
                d2 = dx*dx+dy*dy+dz*dz
                d = max(1.e-12,sqrt(d2))
                nearest[i],nearest[j] = min(nearest[i],d),min(nearest[j],d)
                # Same mutual threshold as links.graph. 12-node reception cap
                # never binds even if all hit the .05 m distance clamp.
                reach2 = range2*(min(flux[i],flux[j]) if mode==1 else 1.)
                if mode==0 or d2>reach2:continue
                if not blind[j]:
                    signal[i] += grad[j]
                    sensors[i] += 1.
                if not blind[i]:
                    signal[j] += grad[i]
                    sensors[j] += 1.
                if d>=14.:continue
                dv = ((v[j,0]-v[i,0])*dx+(v[j,1]-v[i,1])*dy+(v[j,2]-v[i,2])*dz)/d
                for a,b in ((i,1.),(j,-1.)):
                    k = 1.+h if a%2==0 else 1.-h
                    s = b*(ks*k*(d-10.)/10.+kd*dv/.0005)/d
                    thrust[a,0]+=s*dy
                    thrust[a,1]+=s*dz
        for i in range(n):
            if live[i]:
                worstnear=max(worstnear,nearest[i])
            # A saturated photonic tile mixer. The controller has no axis/target coordinates.
            k = 1.+h if i%2==0 else 1.-h
            uy = thrust[i,0]+kg*k*signal[i]/max(1.,sensors[i])
            uz = thrust[i,1]
            denom = max(1.,abs(uy)+abs(uz))
            accel[i,0] = normal*(flux[i]-1.)/MASS
            accel[i,1] = side*flux[i]*uy/denom/MASS
            accel[i,2] = side*flux[i]*uz/denom/MASS
            if record and step%(steps//72)==0:
                frame = step//(steps//72)
                for k2 in range(3): data[frame,i,k2] = p[i,k2]
                data[frame,i,3] = flux[i]
                data[frame,i,4] = live[i]
                data[frame,i,5] = (abs(uy)+abs(uz))/denom
        spread=max(spread,radius)
        if t>=steps*dt-5400:
            late=max(late,axis)
            sumsq+=axis*axis
            nlate+=1
        if step==steps:break
        # Closest approach of each chord swept during this step, incl. inactive plates.
        for i in range(n):
            for j in range(i+1,n):
                vv=pv=pp=0.
                for k2 in range(3):
                    dr = p[j,k2]-p[i,k2]
                    dv = v[j,k2]-v[i,k2]+.5*dt*(accel[j,k2]-accel[i,k2])
                    vv+=dv*dv
                    pv+=dv*dr
                    pp+=dr*dr
                tmin = min(dt,max(0.,-pv/max(vv,1.e-35)))
                d = sqrt(max(0.,pp+tmin*(2.*pv+tmin*vv)))
                gap=min(gap,d)
                if d<CONTACT:
                    close[i,j]=True
        # Sample-and-hold command and optical force over this interval.
        for i in range(n):
            for k2 in range(3):
                p[i,k2]+=dt*(v[i,k2]+.5*dt*accel[i,k2])
                v[i,k2]+=dt*accel[i,k2]
    return np.array([gap,spread,axis,late,radius,fl,worstnear,sqrt(sumsq/nlate),float(close.sum())]),data


KEYS = 'gap_m max_radius_m end_axis_m late_axis_m end_radius_m end_flux worst_nearest_m late_rms_m contact_pairs'.split()
def simulate(stage,mode,seed,g,dt=30,record=False,duration=None):
    if dt not in (15,30,60):raise ValueError('dt must divide replay bins and fault times')
    if duration is None: duration=21600 if stage==7 else 43200
    if duration<=5400 or (record and duration%(dt*72)):raise ValueError('duration must cover grading and replay bins')
    m,frames=dynamics(stage,MODES.index(mode),limits(mode)**2,*scenario(stage,seed),
                      np.asarray(g,float),*optics(),dt,record,duration)
    return dict(zip(KEYS,map(float,m))),frames

def grade(stage,m):
    safe=m['gap_m']>=2.5 and m['max_radius_m']<=30
    return safe and (m['worst_nearest_m']<=14. if stage==7 else m['late_axis_m']<=12.)

def score(m):
    return m['late_rms_m']/12 + m['late_axis_m']/24 + .3*m['max_radius_m']/30 \
           + 3.*max(0.,(2.5-m['gap_m'])/2.5) + max(0.,m['max_radius_m']/30.-1.) \
           + (1. if not grade(9,m) else 0.) + 10.*m['contact_pairs']



TRAIN = tuple(range(101,107))
HOLDOUT = tuple(range(200,224))
POPULATION = 12
GENERATIONS = 5

def train(mode,mixed,trace):
    """Two design families. Same randomness and budget. Never call validation seeds."""
    rng=np.random.default_rng(SEED)
    lo=np.array([1.,.5,.06,.05 if mixed else 0.])
    hi=np.array([16.,4.,.42,.50 if mixed else 0.])
    population=lo+rng.random((POPULATION,4))*(hi-lo)
    population[0]=np.clip(SEED_GENE,lo,hi)
    for epoch in range(GENERATIONS):
        rows=[]
        for slot,g in enumerate(population):
            scores=[simulate(9,mode,s,g,60)[0] for s in TRAIN]
            loss=[score(m) for m in scores]
            rows.append(dict(mode=mode,family='mixed' if mixed else 'uniform',
                generation=epoch,index=slot,**dict(zip(GAIN_NAMES,g)),
                train_success=sum(grade(9,m) for m in scores),
                train_loss=.5*np.mean(loss)+.5*max(loss)))
        order=sorted(range(POPULATION),key=lambda i:rows[i]['train_loss'])
        elites=population[order[:4]]
        for idx,row in enumerate(rows):
            row['generation_best']=int(idx==order[0])
        trace.extend(rows)
        if epoch+1==GENERATIONS:
            return dict(rows[order[0]])
        population[:2]=elites[:2]
        for i in range(2,POPULATION):
            a,b=rng.integers(0,4,2)
            cross=np.where(rng.random(4)<.5,elites[a],elites[b])
            population[i]=np.clip(cross+rng.normal(size=4)*(.14/(1.+.4*epoch))*(hi-lo),lo,hi)

def save(out,name,rows):
    with (out/name).open("w",encoding="utf8",newline="") as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)

def select(out):
    training=[]
    mixed=[train(mode,True,training) for mode in MODES]
    homogeneous=[train(mode,False,training) for mode in MODES]
    save(out,'motion-winners.csv',mixed)
    save(out,'motion-training.csv',training)
    return winners(out),{row['mode']:[row[k] for k in GAIN_NAMES] for row in homogeneous}

def trial(stage,mode,g,seed,variant):
    m,_=simulate(stage,mode,seed,g,30)
    fine,_=simulate(stage,mode,seed,g,15)
    _,_,blind,fail,peak,width=scenario(stage,seed)
    return dict(stage=stage,mode=mode,variant=variant,seed=seed,
        peak_y_m=peak,width_m=width,blind_nodes=' '.join(map(str,np.flatnonzero(blind))),
        disabled_nodes=' '.join(map(str,np.flatnonzero(fail))),
        **dict(zip(GAIN_NAMES,g)),passed=int(grade(stage,m)),**m,
        fine_pass=int(grade(stage,fine)),fine_end_axis_m=fine['end_axis_m'],
        fine_gap_m=fine['gap_m'],fine_max_radius_m=fine['max_radius_m'],
        fine_late_axis_m=fine['late_axis_m'])

def audit(mixed,uniform,stages):
    trials=[]
    for stage in stages:
        for mode in MODES:
            if stage<9:
                for seed in range(4):
                    trials.append(trial(stage,mode,SEED_GENE,seed,'baseline'))
            else:
                # Matched ablation, and independent re-optimisation without heterogeneity.
                families={'baseline':SEED_GENE, 'mixed':mixed[mode],
                          'same_no_h':[*mixed[mode][:3],0.], 'uniform':uniform[mode]}
                for variant,g in families.items():
                    rows=[trial(9,mode,g,s,variant) for s in HOLDOUT]
                    trials.extend(rows)
    return trials



def head_on():
    """An exact collision course for the same pair. Do not propagate past contact."""
    rows=[]
    for mode in MODES:
        for dt in (30,15):
            p,v,b,f,peak,width=scenario(7,0)
            u=(p[1]-p[0])/10.
            v[0]=.00045*u
            v[1]=-v[0]
            if mode=='off':
                # Uniform X pressure, zero transverse command. Both points close
                # at exactly .9 mm/s until the bounding spheres touch.
                contact_time=(10.-CONTACT)/.0009
                gap=CONTACT
            else:
                a,_=dynamics(7,MODES.index(mode),limits(mode)**2,p,v,b,f,peak,width,
                             SEED_GENE,*optics(),dt,False,21600)
                gap=float(a[0])
                assert gap>CONTACT
                contact_time=''
            rows.append(dict(mode=mode,step_s=dt,initial_closing_mm_s=.9,
                             first_sphere_contact_s=contact_time,
                             min_spacing_before_stop_m=gap,safe=int(gap>=2.5)))
    return rows

def comparisons(out,policies):
    transfer=[]
    for source,g in policies.items():
        for mode in MODES:
            for seed in HOLDOUT:
                r=trial(9,mode,g,seed,'mixed')
                transfer.append(dict(source=source,**r))
    save(out,"motion-transfer.csv",transfer)
    extended=[]
    for stage in (8,9):
        for mode in MODES:
            g = SEED_GENE if stage==8 else policies[mode]
            for seed in (range(2) if stage==8 else HOLDOUT):
                for duration in (43200,86400):
                    m,_=simulate(stage,mode,seed,g,duration=duration)
                    fine,_=simulate(stage,mode,seed,g,15,duration=duration)
                    extended.append(dict(stage=stage,mode=mode,seed=seed,hours=duration//3600,
                        passed=int(grade(stage,m)),**m,fine_pass=int(grade(stage,fine)),
                        fine_late_axis_m=fine['late_axis_m'],fine_gap_m=fine['gap_m']))
    save(out,'motion-extended.csv',extended)


TITLES = [
    ('接近回避','12 体のうち 2 体が互いに接近。近くの仲間との距離と接近速度で光圧を調整する。',
     '6 時間、全組の間隔 2.5 m 以上、各個体に 14 m 以内の隣があり、群半径 30 m 以下。','最短間隔'),
    ('群れの走光性','4 体は光の左右差を読めない。感知できる仲間と情報を共有し、明るい帯に近づく。',
     '12 時間、最短間隔 2.5 m 以上、群半径 30 m 以下。最後の 90 分は重心と帯中心の差 12 m 以内。','帯中心との偏差'),
    ('異なる応答の共存','2 種の応答を 5 世代探索。3 時間後に 2 体が停止する未学習 24 条件のうち、最初の 1 件を表示。',
     '停止機を含む最短間隔 2.5 m 以上、稼働群半径 30 m 以下。最後の 90 分は稼働群の重心と帯中心の差 12 m 以内。','帯中心との偏差')
]

def playback(stage,mode,g,trials,logs):
    seed = 0 if stage!=9 else HOLDOUT[0]
    row = next(a for a in trials if a['stage']==stage and a['mode']==mode and a['seed']==seed
               and (stage!=9 or a['variant']=='mixed'))
    m,data=simulate(stage,mode,seed,g,30,True)
    assert all(m[k]==row[k] for k in KEYS)
    passed=grade(stage,m)
    frames=[]
    for step,d in enumerate(data):
        t=step*(300 if stage==7 else 600)
        p,flux,alive,u=d[:,:3],d[:,3],d[:,4].astype(bool),d[:,5]
        net=graph(p,alive,mode,flux)
        edges=pairs(net)
        neighbours = np.linalg.norm(p[:,None]-p[None,:],axis=2)
        dmin = float(neighbours[np.triu_indices(N,1)].min())
        allowed=np.ones_like(flux) if mode!='passive' else flux
        match=(neighbours**2<=limits(mode)**2*np.minimum.outer(allowed,allowed))
        match &= alive[:,None] & alive[None,:]
        np.fill_diagonal(match,False)
        assert np.array_equal(match,(net>0)&(net.T>0))
        y = float(np.mean(p[alive,1]))
        diff = abs(y-row['peak_y_m'])
        if stage==7:
            note='接近する 2 体' if t<3600 else '近隣との間隔を追跡'
        elif stage==9 and t==10800:
            note='2 体が停止し、慣性で流れる'
        elif t>=37800:
            note='最後の 90 分を判定'
        elif stage==9 and t>10800:
            note='停止機との接近も判定'
        else:
            note='明るい帯へ向かう'
        f=dict(t=t,p=p.round(4).tolist(),alive=alive.tolist(),links=edges,
            value=round(dmin if stage==7 else diff,5),signals=u.round(4).tolist(),note=note)
        if stage!=7:
            f['lightPeak']=round(row['peak_y_m'],5)
        logs.append(dict(mode=mode,seed=seed,time_s=t,live=int(alive.sum()),links=len(edges),
            largest_component=largest(net,alive),min_spacing_m=dmin,centroid_y_m=y,
            peak_y_m=row['peak_y_m'] if stage!=7 else '',axis_error_m=diff if stage!=7 else '',
            radius_m=float(np.linalg.norm(p[alive]-p[alive].mean(0),axis=1).max()),
            mean_flux=float(flux[alive].mean()),max_lateral_demand=float(u.max())))
        frames.append(f)
    if m['gap_m']<CONTACT:reason='外接球が接触'
    elif m['gap_m']<2.5:reason='安全間隔を下回った'
    elif m['max_radius_m']>30.:reason='群れが広がりすぎた'
    elif stage==7:reason='接近を回避し間隔維持' if passed else '近くの仲間が離れた'
    elif stage==9:reason='表示例は復帰' if passed else '表示例は終盤に帯から離脱'
    else:reason='判定中は明るい帯の近く' if passed else '終盤の偏差が基準超過'
    stats={'最短間隔':f"{m['gap_m']:.2f} m",'最大群半径':f"{m['max_radius_m']:.2f} m"}
    if stage==7:
        stats['最大隣接距離']=f"{m['worst_nearest_m']:.2f} m"
        stats['接触した組']=str(int(m['contact_pairs']))
    else:
        stats['終盤最大偏差']=f"{m['late_axis_m']:.2f} m"
        if stage==8:stats['終点の偏差']=f"{m['end_axis_m']:.2f} m"
        else:
            for variant,label in (('mixed','混合で合格'),('uniform','均一で合格')):
                count=sum(r['passed'] for r in trials if r['stage']==9 and
                          r['mode']==mode and r['variant']==variant)
                stats[label]=f"{count} / {len(HOLDOUT)}"
    return dict(mode=mode,passed=passed,reason=reason,stats=stats,frames=frames)

def run(out):
    out=Path(out)
    out.mkdir(parents=True,exist_ok=True)
    stages=[]
    trials=[]
    mixed=uniform={mode:SEED_GENE for mode in MODES}
    for stage in (7,8,9):
        print('SW%02d'%stage,TITLES[stage-7][0],flush=True)
        if stage==9:
            mixed,uniform=select(out)
        trials.extend(audit(mixed,uniform,[stage]))
        logs=[]
        cases=[playback(stage,mode,mixed[mode],trials,logs) for mode in MODES]
        save(out,'sw%02d.csv'%stage,logs)
        name,description,criterion,metric=TITLES[stage-7]
        stages.append(dict(id=stage,name=name,description=description,criterion=criterion,
                           unit='m',metric=metric,cases=cases))
    save(out,'motion-trials.csv',trials)
    comparisons(out,mixed)
    save(out,'motion-contact.csv',head_on())
    return stages

def check():
    assert not set(TRAIN).intersection(HOLDOUT)
    assert [r['safe'] for r in head_on()]==[0,0,1,1,1,1]
    normal,side=optics()
    # Unresolved scattering is isotropic. The non-absorbed power on the optical
    # area bounds the net momentum of the departing light in any direction.
    p0=SUN*AREA/C
    assert 0<normal<2*p0 and side>0
    assert np.hypot(p0-normal,side) <= (1.-FRACTION)*.8*p0
    m,d=simulate(7,'off',0,SEED_GENE,30,True)
    r,v,*_=scenario(7,0)
    assert np.max(np.abs(d[-1,:,:3]-r-21600*v))<1.e-9
    assert abs(m['gap_m']-10*.02/sqrt(1.+.02**2))<1.e-9
    assert not grade(7,m) and m['gap_m']>CONTACT
    for stage in (7,8):
        for mode in MODES:
            m,d=simulate(stage,mode,0,SEED_GENE,30,True)
            f,_=simulate(stage,mode,0,SEED_GENE,15)
            assert grade(stage,m)==grade(stage,f)==(mode!='off')
            assert np.all((d[:,:,5]>=0)&(d[:,:,5]<=1))
            if stage==7:
                assert np.max(abs(d[:,:,0]))<1.e-10
            else:
                assert d[-1,:,0].min()>0
    for mode in MODES:
        m,d=simulate(9,mode,HOLDOUT[0],SEED_GENE,30,True)
        assert d[17,:,4].sum()==12 and d[18,:,4].sum()==10
        assert np.all(d[18:,d[18,:,4]==0,5]==0.)
    return True

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=HERE)
    for stage in run(parser.parse_args().out):
        for c in stage['cases']:print(stage['id'],c['mode'],c['passed'],c['stats'])
    check()
