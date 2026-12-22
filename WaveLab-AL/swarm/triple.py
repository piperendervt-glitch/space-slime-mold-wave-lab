"""SW10: transfer SW09 to a hierarchical triple, with a solar-pressure test swarm.
Reference trajectory in SI, member displacements integrated separately in metres.
The reference is a numerical device, not a signal available to the controller.
"""
from pathlib import Path
from functools import lru_cache
import csv
import json
import math
import numpy as np
from scipy.integrate import solve_ivp
from numba import njit
from links import C, SUN, AREA, FRACTION, MODES, ring, limits, graph, largest, pairs
from motion import optics, winners, N, MASS, CONTACT

HERE = Path(__file__).resolve().parent
AU, MU, DAY = 149597870700., 1.32712440041279419e20, 86400
M = np.array([1., .8, .55])
L = np.array([1., .40, .09])
DAYS, CONTROL, SAMPLE = 365, 120, 5
# phase of the 1 au insertion; standard deviation of independent velocity errors in m/s
STARTS = ((.4,3e-6),(2.2,.5e-6),(4.6,30e-6))
SCENES = ('nominal','quiet','scatter')
TRIAL_SEED = 61010


def initial(phase):
    """Circular osculating Jacobi elements, then shift to the stellar barycentre."""
    def orbit(radius,mass,angle):
        x = np.array([math.cos(angle),math.sin(angle)])
        return radius*AU*x, math.sqrt(MU*mass/(radius*AU))*np.array([-x[1],x[0]])
    b, vb = orbit(8.,M[0]+M[1],1.1)
    c, vc = orbit(55.,M.sum(),-1.9)
    off = M[1]/(M[0]+M[1])
    r = np.array([[0.,0.],b,c+b*off])
    v = np.array([[0.,0.],vb,vc+vb*off])
    r -= M@r/M.sum()
    v -= M@v/M.sum()
    x,u = orbit(1.,1.-optics()[0]/MASS*AU**2/MU,phase)
    return np.vstack([r,r[0]+x,v,v[0]+u]).ravel()


@lru_cache(maxsize=1)
def masks():
    """Force coefficients at neutral balance (q=0) and derivative in q."""
    optics()  # set up the shared optical table path
    from sunlab.optics import tables
    table = tables()[:,:,1,:2]
    record = json.loads((HERE.parent/'nursery'/'results.json').read_text(encoding='utf8'))
    g = next(s['genes'] for s in record['stages'] if s['id'] == 26)
    neutral = (.55+g[0])*(table[1]+table[2])*.5
    neutral += (.45-g[0])*(g[8]*table[5]+(1.-g[8])*table[6])
    slope = .55*(table[1]-table[2])*.5
    return np.concatenate([neutral,slope],axis=-1)


def optical(rays, luminosity=L):
    """rays[...,k,:] = position from kth star to body in metres; attitude faces A."""
    d2 = np.sum(rays*rays,axis=-1)
    directions = rays / np.sqrt(d2)[...,None]
    n = directions[...,0,:]
    t = np.stack([-n[...,1],n[...,0]],axis=-1)
    a = np.sum(directions*n[...,None,:],axis=-1)
    b = np.sum(directions*t[...,None,:],axis=-1)
    intercept = luminosity*(AU**2)*np.abs(a)/d2
    angle = np.arctan2(b,a)*(180/np.pi)+180
    i = np.clip(angle.astype(int),0,359)
    tab = masks()
    response = tab[i]+(tab[i+1]-tab[i])*(angle-i)[...,None]
    # Area reserved for the link also absorbs incident momentum. No exhaust bias.
    optical_load = (1.-FRACTION)*np.sum(intercept[...,None]*response,axis=-2)
    optical_load[...,:2] += FRACTION*np.sum(intercept[...,None]*np.stack([a,b],axis=-1),axis=-2)
    scale = SUN*AREA/(MASS*C)
    return (scale*(n*optical_load[...,0:1]+t*optical_load[...,1:2]),
            scale*(n*optical_load[...,2:3]+t*optical_load[...,3:4]),
            intercept.sum(axis=-1))


def ode(_,state):
    z = state.reshape(8,2)
    delta = z[:4,None,:]-z[None,:3,:]
    r2 = (delta*delta).sum(axis=-1)
    np.fill_diagonal(r2,np.inf)
    acc = (-MU*M[None,:]/r2**1.5)[...,None]*delta
    acc = acc.sum(axis=1)
    acc[3] += optical(delta[3])[0]
    return np.vstack((z[4:],acc)).ravel()


def invariants(sample):
    """Mechanical invariants of the three stars only, per solar mass."""
    r,v = sample[:,:3],sample[:,4:7]
    e = np.sum(M*np.sum(v*v,axis=2),axis=1)/2
    for i,j in ((0,1),(0,2),(1,2)):
        e -= MU*M[i]*M[j]/np.linalg.norm(r[:,i]-r[:,j],axis=1)
    lin = (v*M[None,:,None]).sum(axis=1)
    ang = (M*(r[...,0]*v[...,1]-r[...,1]*v[...,0])).sum(axis=1)
    inner = np.linalg.norm(r[:,0]-r[:,1],axis=1)/AU
    outer = np.linalg.norm(r[:,2]-(M[0]*r[:,0]+M[1]*r[:,1])/(M[0]+M[1]),axis=1)/AU
    return dict(star_max_rel_dE=float(np.max(abs(e/e[0]-1))),
                star_max_rel_dL=float(np.max(abs(ang/ang[0]-1))),
                star_momentum_error_m_s=float(np.max(abs(lin-lin[0]))),
                inner_min_au=float(inner.min()),inner_max_au=float(inner.max()),
                outer_min_au=float(outer.min()),outer_max_au=float(outer.max()))


def coefficients(rays, mass=M, luminosity=L):
    """Tidal tensor and 1st-order SRP derivatives, in a translating inertial frame."""
    d2 = (rays*rays).sum(axis=-1)
    outer = rays[...,None]*rays[...,None,:]
    dgrav = np.sum((MU*mass/d2**1.5)[...,None,None]*(3*outer/d2[...,None,None]-np.eye(2)),axis=1)
    _,slope,flux = optical(rays,luminosity)
    dslope = np.zeros_like(dgrav)
    dflux = np.zeros_like(slope)
    for k in (0,1):
        h = np.eye(2)[k]*1000.
        a,b,f = optical(rays+h,luminosity)
        x,y,g = optical(rays-h,luminosity)
        dgrav[:,:,k] += (a-x)/2000.
        dslope[:,:,k] = (b-y)/2000.
        dflux[:,k] = (f-g)/2000.
    return np.column_stack((dgrav.reshape(-1,4),slope,dslope.reshape(-1,4),flux,dflux,
                            np.sqrt(d2[:,0]),rays[:,0]/np.sqrt(d2[:,0,None])))


def scene(case,refined):
    step = 1800 if refined else 3600
    t = np.arange(0,DAYS*DAY+1,step)
    sol = solve_ivp(ode,(0,DAYS*DAY),initial(STARTS[case][0]),method='DOP853',t_eval=t,
                    max_step=DAY/(1+refined),rtol=2e-13,atol=1e-13)
    assert sol.success
    z = sol.y.T.reshape(-1,8,2)
    audit = invariants(z)
    rays = z[:,3,None,:]-z[:,:3,:]
    co = coefficients(rays)
    return np.ascontiguousarray(co),np.ascontiguousarray(z[::SAMPLE*DAY//step,:4,:]),audit


def single_scene():
    """Nominal incoming star A only. Exact neutral circular reference.
    Same heliocentric inertial initial velocities, orientation and random seed.
    """
    t = np.arange(0,DAYS*DAY+1,1800)
    omega = math.sqrt(MU/AU**3-optics()[0]/(AU*MASS))
    phase = STARTS[0][0]+omega*t
    ray = AU*np.stack([np.cos(phase),np.sin(phase)],axis=1)
    co = coefficients(ray[:,None,:],M[:1],L[:1])
    origin = np.zeros((DAYS//SAMPLE+1,4,2))
    origin[:,3,:] = ray[::SAMPLE*DAY//1800]
    return np.ascontiguousarray(co),origin,{}


@njit(cache=True)
def _interpolate(co, t, spacing, v):
    i = min(t//spacing,len(co)-2)
    f = (t-i*spacing)/spacing
    for k in range(len(v)):
        v[k] = co[i,k]+f*(co[i+1,k]-co[i,k])


@njit(cache=True)
def _advance(p,u,q,v,step):
    # Pairwise forces continue on disabled craft. Inside a warning radius
    # regularize gravity, flag the encounter, and don't count it as a pass.
    for i in range(N):
        x,y = p[i]
        ax = v[0]*x+v[1]*y+q[i]*(v[4]+v[6]*x+v[7]*y)
        ay = v[2]*x+v[3]*y+q[i]*(v[5]+v[8]*x+v[9]*y)
        u[i,0] += step*ax
        u[i,1] += step*ay
        for j in range(i):
            dx,dy = p[j,0]-x,p[j,1]-y
            d2 = max(dx*dx+dy*dy,CONTACT**2)
            s = step*6.67430e-11*MASS/(d2*math.sqrt(d2))
            u[i,0] += s*dx
            u[j,0] -= s*dx
            u[i,1] += s*dy
            u[j,1] -= s*dy


@njit(cache=True)
def _closest(p,u,dt):
    best = 1e30
    for i in range(N):
        for j in range(i):
            dx,dy = p[j,0]-p[i,0],p[j,1]-p[i,1]
            vx,vy = u[j,0]-u[i,0],u[j,1]-u[i,1]
            tau = min(dt,max(0.,-(dx*vx+dy*vy)/max(1e-35,vx*vx+vy*vy)))
            best = min(best,(dx+tau*vx)**2+(dy+tau*vy)**2)
    return best


@njit(cache=True)
def _trial(co,p,u,k,mode,reach,refined):
    # q selects the relative area of two mirrored diffractive masks.
    dt = CONTROL//(1+refined)
    base = 3600//(1+refined)
    steps = DAYS*DAY//CONTROL
    alive = np.ones(N,np.bool_)
    hardware = np.ones(N,np.bool_)
    q = np.zeros(N)
    v = np.empty(co.shape[1])
    signal = np.empty(N)
    connected = np.empty(N,np.int64)
    near = np.empty(N,np.int64)
    neighbors = np.empty(N,np.int64)
    command = np.empty((N,2))
    _interpolate(co,0,base,v)
    short, far, extreme = 1e30, 0., 0.
    min_au,max_au = 1e30,0.
    min_light,max_light = 1e30,0.
    contact = 0
    minutes_ok = nav_ok = 0
    first_core_loss = first_net_loss = -1
    core_returns = net_returns = 0
    last_core_return = last_net_return = -1
    previous_core = previous_net = 0
    last_core = last_net = N
    cumulative_q = 0.
    frames = np.zeros((DAYS//SAMPLE+1,N,6))
    summary = np.zeros((DAYS//SAMPLE+1,3))
    for tick in range(steps+1):
        t = tick*CONTROL
        if t==90*DAY:
            hardware[1] = False
        if t==180*DAY:
            hardware[5] = hardware[9] = False
        for i in range(N):
            x,y = p[i]
            radius = (v[13]+x*v[14]+y*v[15])/AU
            flux = v[10]+v[11]*x+v[12]*y
            if not .8<=radius<=1.2:
                hardware[i] = False
            if not .5<=flux<=1.5:
                hardware[i] = False
            min_au = min(min_au,radius)
            max_au = max(max_au,radius)
            min_light = min(min_light,flux)
            max_light = max(max_light,flux)
            signal[i] = min(1.,flux) if mode==2 else flux
            far = max(far,math.hypot(x,y))
            near[i] = 1
            neighbors[i] = 0
            connected[i] = i
            command[i,0] = command[i,1] = 0.
            alive[i] = hardware[i]
        for i in range(N):
            for j in range(i):
                dx = p[j,0]-p[i,0]
                dy = p[j,1]-p[i,1]
                d2 = dx*dx+dy*dy
                short = min(short,d2)
                if d2<CONTACT**2:

                    # Flag crossing of the exclusion radius. No post-impact physics.
                    contact = 1
                if not (alive[i] and alive[j]):
                    continue
                if d2<=50.**2:
                    near[i] += 1
                    near[j] += 1
                if mode==0 or d2>reach**2*min(signal[i],signal[j]):
                    continue
                a,b = connected[i],connected[j]
                if a!=b:
                    for idx in range(N):
                        if connected[idx]==b:
                            connected[idx]=a
                if d2>=196. or d2<1.e-12:
                    continue
                d = math.sqrt(d2)
                rate = ((u[j,0]-u[i,0])*dx+(u[j,1]-u[i,1])*dy)/d
                for a,sign in ((i,1.),(j,-1.)):
                    ks = k[0]*(1.+k[3] if a%2==0 else 1.-k[3])
                    w = sign*(ks*(d-10.)*.1 + k[1]*rate/.0005)/d
                    command[a,0] += w*dx
                    command[a,1] += w*dy
                    neighbors[a] += 1
        core = net = 0
        for i in range(N):
            if alive[i]:
                core = max(core,near[i])
                cnt=0
                for j in range(N):
                    cnt += int(connected[i]==connected[j])
                net=max(net,cnt)
            # The neutral force is radial for star A. Only the in-plane
            # perpendicular projection of the local neighbour request is used.
            q[i] = min(1.,max(-1.,-v[15]*command[i,0]+v[14]*command[i,1]))
            if tick<steps:
                cumulative_q += abs(q[i])
            extreme = max(extreme,abs(q[i]))
        if core<6 and first_core_loss<0:
            first_core_loss=t
        if net<6 and first_net_loss<0:
            first_net_loss=t
        if tick and core>=6>previous_core:
            core_returns+=1
            last_core_return=t
        if tick and net>=6>previous_net:
            net_returns+=1
            last_net_return=t
        previous_core,previous_net=core,net
        if t >= (DAYS-30)*DAY:
            last_core = min(last_core,core)
            last_net = min(last_net,net)
        if tick<steps:
            minutes_ok += int(core>=6)
            nav_ok += int(net>=6)
        if t%(DAY*SAMPLE)==0:
            j = t//(DAY*SAMPLE)
            summary[j,0] = core
            summary[j,1] = net
            summary[j,2] = v[10]
            for i in range(N):
                frames[j,i,0] = p[i,0]
                frames[j,i,1] = p[i,1]
                frames[j,i,2] = int(alive[i])
                frames[j,i,3] = signal[i]
                frames[j,i,4] = q[i]
                frames[j,i,5] = v[10]+v[11]*p[i,0]+v[12]*p[i,1]
        if tick==steps:
            break
        for sub in range(1+refined):
            _advance(p,u,q,v,.5*dt)
            short = min(short,_closest(p,u,dt))
            if short<CONTACT**2:
                contact = 1
            for i in range(N):
                p[i,0] += dt*u[i,0]
                p[i,1] += dt*u[i,1]
            _interpolate(co,t+(sub+1)*dt,base,v)
            _advance(p,u,q,v,.5*dt)
    return frames,summary,(math.sqrt(short),far,min_au,max_au,min_light,max_light,
                           last_core,last_net,minutes_ok/steps,nav_ok/steps,extreme,
                           cumulative_q/(steps*N),contact,first_core_loss,first_net_loss,
                           core_returns,net_returns,last_core_return,last_net_return)



KEYS = ("min_sep_m","max_from_reference_m","min_radius_au","max_radius_au",
        "min_receive_suns","max_receive_suns","min_core_last30d","min_net_last30d",
        "time_core_ge6","time_net_ge6","max_abs_q","mean_abs_q","proximity_warning",
        "first_core_below6_s","first_net_below6_s","core_returns","net_returns",
        "last_core_return_s","last_net_return_s")


def simulate(case, scene_data, genes, carrier, refined=False):
    co,z,_ = scene_data
    p = ring()[:,:2].copy()
    random = np.random.default_rng(TRIAL_SEED+case)
    u = random.normal(0.,STARTS[case][1],p.shape)
    u -= u.mean(axis=0)
    path,by_time,numbers = _trial(co,p,u,np.array(genes,dtype=float),MODES.index(carrier),
                                  limits(carrier),int(refined))
    measures = dict(zip(KEYS,numbers))
    assert np.all(np.isfinite(path)) and np.all(np.isfinite(numbers))
    assert measures['max_from_reference_m']<1.e-5*AU # small displacement domain
    assert measures['max_abs_q']<=1. and .90<measures['min_receive_suns']<=measures['max_receive_suns']<1.1
    assert measures['min_radius_au']>.90 and measures['max_radius_au']<1.1
    passed = measures['min_core_last30d']>=6 and not measures['proximity_warning']
    row = dict(case=SCENES[case],mode=carrier,phase_rad=STARTS[case][0],sigma_m_s=STARTS[case][1],
               seed=TRIAL_SEED+case,days=DAYS,dt_s=CONTROL//(1+int(refined)),control_s=CONTROL,
               spring=genes[0],damping=genes[1],heterogeneity=genes[3],passed=int(passed),
               final_operating=int(path[-1,:,2].sum()),**measures)
    return row,path,by_time,z


def display(sim):
    row,path,by_time,z = sim
    mode = row["mode"]
    result = []
    for i,(b,snap) in enumerate(zip(path,by_time)):
        d = i*SAMPLE
        alive = b[:,2].astype(bool)
        p = np.column_stack([b[:,:2],np.zeros(N)])
        net = graph(p,alive,mode,b[:,5])
        edges = pairs(net)
        assert largest(net,alive)==int(snap[1])
        near = np.linalg.norm(p[:,None]-p[None,:],axis=2)<=50.
        assert (near[alive][:,alive]).sum(axis=1).max()==int(snap[0])
        # A-centric globe with separate local positions relative to the
        # operational centroid. Neither reference enters the feedback law.
        centroid = p[alive].mean(axis=0)
        stars = np.column_stack([z[i,:3]-z[i,0],np.zeros(3)])/AU
        center = (np.r_[z[i,3]-z[i,0],0.]+centroid)/AU
        signals = np.minimum(1.,((net>0)&(net.T>0)).sum(axis=1)/4)
        event = {0:"恒星Aの周りに12体を投入",90:"1体の制御・通信を停止",180:"さらに2体を停止"}.get(d)
        frame = dict(t=int(d*DAY),p=(p-centroid).round(4).tolist(),alive=alive.tolist(),
                     links=edges,value=int(snap[0]),signals=signals.round(3).tolist(),
                     note=event or f"稼働 {int(alive.sum())}体　最大接続 {int(snap[1])}体",
                     stars=stars.round(7).tolist(),center=center.round(8).tolist())
        result.append(frame)
    ok = bool(row["passed"])
    text = "終盤30日間、近傍に6体以上" if ok else "終盤30日間の集団維持に失敗"
    if row["proximity_warning"]:
        text = "機体の接近警告あり"
    stats = {"終盤の最小群":f"{row['min_core_last30d']} 体",
             "終点の稼働":f"{row['final_operating']} / {N} 体",
             "6体集合時間率":f"{100*row['time_core_ge6']:.1f} %",
             "6体接続時間率":f"{100*row['time_net_ge6']:.1f} %",
             "恒星Aの距離":f"{row['min_radius_au']:.3f}–{row['max_radius_au']:.3f} au"}
    return dict(mode=mode,passed=ok,reason=text,stats=stats,frames=result)


def table(out,name,rows):
    with (out/name).open('w',encoding='utf8',newline='') as f:
        csvfile=csv.DictWriter(f,fieldnames=list(rows[0]))
        csvfile.writeheader()
        csvfile.writerows(rows)


def run(out):
    out=Path(out)
    policy=winners(out if (out/'motion-winners.csv').is_file() else HERE)
    records,checks,stars,cases = [],[],[],[]
    for case,name in enumerate(SCENES):
        low = scene(case,False)
        high = scene(case,True)
        delta = np.linalg.norm(low[1][:,3]-high[1][:,3],axis=1).max()
        for refined,series in enumerate((low,high)):
            assert series[2]['star_max_rel_dE']<1.e-10 and series[2]['star_max_rel_dL']<1.e-10
            assert series[2]['star_momentum_error_m_s']<1.e-7
            stars.append(dict(case=name,max_step_s=DAY//(1+refined),**series[2]))
        for mode in MODES:
            run1=simulate(case,low,policy[mode],mode)
            run2=simulate(case,high,policy[mode],mode,True)
            a,b=run1[0],run2[0]
            records.append(dict(controller='SW09',**b))
            if case==0:
                cases.append(display(run2))
            change=np.linalg.norm(run1[1][:,:,:2]-run2[1][:,:,:2],axis=2)
            checks.append(dict(case=name,mode=mode,step_s=a['dt_s'],half_step_s=b['dt_s'],
                               passed_coarse=a['passed'],passed_refined=b['passed'],
                               min_core_coarse=a['min_core_last30d'],min_core_refined=b['min_core_last30d'],
                               first_core_delta_s=abs(a['first_core_below6_s']-b['first_core_below6_s']),
                               first_net_delta_s=abs(a['first_net_below6_s']-b['first_net_below6_s']),
                               ref_max_delta_m=float(delta),sample_member_max_delta_m=float(change.max()),
                               contact_min_delta_m=abs(a["min_sep_m"]-b["min_sep_m"]),
                               time_core_delta=abs(a['time_core_ge6']-b['time_core_ge6']),
                               time_net_delta=abs(a['time_net_ge6']-b['time_net_ge6'])))
            # Control with the same hardware response for every communication mode.
            control=run2 if mode=='active' else simulate(case,high,policy['active'],mode,True)
            records.append(dict(controller='same_active_gains',**control[0]))
    trend = []
    for c in cases:
        for f in c['frames']:
            p=np.asarray(f['p'])
            alive=np.asarray(f['alive'])
            adj=np.zeros((N,N))
            for i,j in f['links']:
                adj[i,j]=adj[j,i]=1.
            trend.append(dict(mode=c['mode'],time_s=f['t'],live=int(alive.sum()),
                              local_members=f['value'],links=len(f['links']),
                              largest_component=largest(adj,alive),
                              group_radius_m=round(float(np.linalg.norm(p[alive],axis=1).max()),4),
                              orbit_x_au=f['center'][0],orbit_y_au=f['center'][1]))
    single = single_scene()
    control = [simulate(0,single,policy[mode],mode,True)[0] for mode in MODES]
    table(out,'triple-single.csv',control)
    table(out,'sw10.csv',trend)
    table(out,'triple.csv',records)
    table(out,'triple-accuracy.csv',checks)
    table(out,'triple-stars.csv',stars)
    return [dict(id=10,name='三重星系',metric='50 m 内の最大集団',unit='体',
                 description='主星から1 auに投入し、365日間、三つの星の重力と光圧を計算。SW09の近接応答を使い、90日目に1体、180日目に2体を停止します。主星に正対する平面モデルです。',
                 criterion='各稼働機から半径50 mにいる稼働数（自身を含む）の最大値が、最後の30日間ずっと6体以上で、接近警告がないこと。通信のつながりは別に集計します。',
                 cases=cases)]


def check():
    # Radiation pressure of the reserved area and the neutral lateral channels.
    a,b,f = optical(np.array([[AU,0.],[0.,2*AU],[0.,3*AU]]))
    assert f==1. and np.allclose([a[0]*MASS,b[1]*MASS],optics(),rtol=1e-12,atol=1.e-20)
    assert abs(a[1])+abs(b[0])<1e-18
    # Any linear mixture of the two extreme optical states remains passive.
    beta=np.arange(-180.,181.)*np.pi/180
    incident=np.stack([np.cos(beta),np.sin(beta)],axis=1)
    for q in (-1.,1.):
        outgoing=incident-masks()[:,:2]-q*masks()[:,2:]
        assert np.max(np.linalg.norm(outgoing,axis=1))<=.8+1e-12
    rays=np.array([[[AU,0.],[-7.*AU,2*AU],[-50.*AU,-3.*AU]]])
    # Compare local optical and gravity gradients against independent direct loads.
    deriv = coefficients(rays)[0]
    dr=np.array([43e3,-78e3])
    def load(d):
        r = rays[0]+d
        gravity=(-MU*M/(r*r).sum(axis=1)**1.5) @ r
        base,delta,_ = optical(r)
        return gravity+base,delta
    base0,b0 = load(np.zeros(2))
    base1,b1 = load(dr)
    assert np.linalg.norm(base1-base0-deriv[:4].reshape(2,2)@dr)<1.e-14
    assert np.linalg.norm(b1-b0-deriv[6:10].reshape(2,2)@dr)<1.e-17
    p=ring()[:,:2].copy()
    u=np.zeros_like(p)
    _advance(p,u,np.zeros(N),np.zeros(16),60.)
    assert np.linalg.norm(u.sum(axis=0))<1.e-24 and np.dot(u[0],p[0])<0
    assert _closest(p,-p,2.)<1.e-15
    return True


if __name__=='__main__':
    check()
    stages=run(HERE)
    for c in stages[0]["cases"]:
        print(c["mode"],c["passed"],c["stats"])
