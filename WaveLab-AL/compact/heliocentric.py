"""SW35: five 25 mm compound craft, solar gravity and photon momentum.

The reference is the circular solution with the *nominal*, velocity-independent
neutral pressure of this design. The formation law uses only direct links.
No reference position or reference velocity error enters the controller.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from math import cos, sin, sqrt, expm1, log1p
import csv
import sys
import numpy as np
from numba import njit

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
sys.path.insert(1, str(HERE.parent/'swarm'))
from body import SIDE, MASS, MOVE_SHARE as ALLOC, ARM_SHARE
from links import C, SUN, limits, TX

AU, MU, G = 149597870700., 1.32712440041279419e20, 6.67430e-11
DAY, YEAR, DT = 86400, 31557600, 300
WATTS = SUN*SIDE**2
CAP = limits('active')
CONTACT = SIDE*sqrt(3.)
SAFE = 2.5
BOUND = 100000.
RMS_LIMIT = 1.
POLICIES = {
    'coast': '局所制御なし',
    'local': '局所制御のみ',
    'drag': '速度依存あり',
    'trim': '抵抗を事前補償',
    'loss': '1 機の受光面積 −1%',
    'calibrated': '面積差も校正',
    'offset': '共通初速 +0.7 mm/s',
    'injection': 'SW34 と同じ初期誤差',
}
SHAPES = {'cross3': ('三軸交差', 3*MASS), 'cube': ('立方体', 6*MASS)}


def slots():
    a = 9./sqrt(3.)
    base = np.array([[0., a, 0.], [-4.5, -.5*a, 0.], [4.5, -.5*a, 0.],
                     [0., 0., sqrt(54.)], [0., 0., -sqrt(54.)]])
    b, d = np.radians([22., 25.])
    ry = np.array([[cos(b), 0., sin(b)], [0., 1., 0.], [-sin(b), 0., cos(b)]])
    rz = np.array([[cos(d), -sin(d), 0.], [sin(d), cos(d), 0.], [0., 0., 1.]])
    return base @ (rz @ ry).T


def initial(policy):
    # Shared, mildly perturbed initial state. Do not inject any net velocity
    # except in the labelled common-error case.
    seed, dp, dv = (34000, .6, 6.e-5) if policy=='injection' else (35001, .08, 3.e-6)
    rng = np.random.default_rng(seed)
    goal = slots()
    p = goal + rng.uniform(-dp, dp, goal.shape)
    v = rng.uniform(-dv, dv, goal.shape)
    state = np.column_stack((p-p.mean(0), v-v.mean(0)))
    if policy == 'offset':
        state[:, 4] += .0007
    ratio = np.ones(len(goal))
    if policy in ('loss', 'calibrated'):
        ratio[0] = .99
    return goal, state, ratio


def target(mass):
    a0 = WATTS/(mass*C)
    n = sqrt((MU-a0*AU**2)/AU**3)
    return a0, n


@njit
def controls(s, goal, ratio, a0, n, local, pr, trim, calibrated, cmd, count):
    """SW34 law plus explicitly enabled feedforward, as fractions of P/c.
    No signal enters from outside the formation; common terms are presets.
    """
    cmd[:] = 0.
    count[:] = 0
    if local:
        for i in range(len(s)):
            for j in range(i):
                sep2 = 0.
                for k in range(3):
                    sep2 += (s[i,k]-s[j,k])**2
                if sep2 > CAP**2:
                    continue
                count[i] += 1
                count[j] += 1
                for k in range(3):
                    err = (s[j,k]-s[i,k]) - (goal[j,k]-goal[i,k])
                    rate = s[j,3+k]-s[i,3+k]
                    u = 4.e-8*err + 3.6e-4*rate
                    cmd[i,k] += u
                    cmd[j,k] -= u
    peak = 0.
    for i in range(len(s)):
        # SW34 conversion from SI to the available directional power. This
        # reads own incident power, not position or a common orbital error.
        x,y,z,u,v,w = s[i]
        rho2 = 1.+(2*x+(x*x+y*y+z*z)/AU)/AU
        vr = ((1.+x/AU)*u+(y*v+z*w)/AU)/sqrt(rho2)
        eta = ratio[i]
        light = eta*(1.-2.*vr/C if pr else 1.)/rho2
        for k in range(3):
            cmd[i,k] /= a0*light*max(1, count[i])
        if trim:
            cmd[i,1] += n*AU/C
        if calibrated:
            cmd[i,0] += (1.-eta)/eta
        duty = (abs(cmd[i,0])+abs(cmd[i,1])+abs(cmd[i,2]))/ALLOC
        peak = max(peak,duty)
        for k in range(3):
            cmd[i,k] /= max(1., duty)
    return peak


@njit
def derivatives(s, ratio, a0, n, gm, pr, cmd, ds, optical):
    """Rotating coordinate dynamics. Avoid subtracting almost-equal solar
    accelerations at 1 au. The term n²*(1-rho^-3) is evaluated via rho²-1.
    """
    for i in range(len(s)):
        x,y,z,u,v,w = s[i]
        ds[i,0],ds[i,1],ds[i,2] = u,v,w
        eps = (2*x+(x*x+y*y+z*z)/AU)/AU
        rho2 = 1.+eps
        rho = sqrt(rho2)
        inv3 = 1./(rho*rho2)
        f = n*n*eps*(rho2+rho+1.)/(rho+1.)*inv3
        ds[i,3] = f*(AU+x) + 2.*n*v
        ds[i,4] = f*y - 2.*n*u
        ds[i,5] = -n*n*inv3*z
        # Sun radial, projected azimuth and the third orthogonal axis.
        rx,ry,rz = (1.+x/AU)/rho, y/(AU*rho), z/(AU*rho)
        q = sqrt(rx*rx+ry*ry)
        tx,ty = -ry/q, rx/q
        vx,vy,vz = u-n*y, v+n*(AU+x), w
        neutral = a0/rho2
        amp = neutral*ratio[i]
        # A fully absorbing neutral target with balanced, prompt re-emission.
        # O(v/c) Poynting-Robertson sensitivity; the position-only baseline
        # is selected by setting pr=False.
        velc = 1./C if pr else 0.
        rdot = (vx*rx+vy*ry+vz*rz)*velc
        gain = amp*(1.-2.*rdot)
        radial = neutral*(ratio[i]-1.) - amp*rdot + gain*cmd[i,0]
        tang,normal = gain*cmd[i,1], gain*cmd[i,2]
        dx = radial*rx + tang*tx - normal*rz*ty - amp*velc*vx
        dy = radial*ry + tang*ty + normal*rz*tx - amp*velc*vy
        dz = radial*rz + normal*q - amp*velc*vz
        ds[i,3] += dx
        ds[i,4] += dy
        ds[i,5] += dz
        optical[i,0],optical[i,1],optical[i,2] = neutral*rx+dx, neutral*ry+dy, neutral*rz+dz
    for i in range(len(s)):
        for j in range(i):
            dist2 = 0.
            for k in range(3):
                dist2 += (s[i,k]-s[j,k])**2
            rr = max(CONTACT*CONTACT,dist2)
            coeff = gm/(rr*sqrt(rr))
            for k in range(3):
                a = coeff*(s[j,k]-s[i,k])
                ds[i,3+k] += a
                ds[j,3+k] -= a


@njit
def advance(s, ratio, a0, n, gm, pr, cmd, h, k1, k2, k3, k4, buf, optical):
    # Hold the fractional optical commands over one control cycle. Position,
    # velocity, irradiance and gravity are updated at all four RK4 stages.
    buf[:] = s + h*.5*k1
    derivatives(buf, ratio, a0, n, gm, pr, cmd, k2, optical)
    buf[:] = s + h*.5*k2
    derivatives(buf, ratio, a0, n, gm, pr, cmd, k3, optical)
    buf[:] = s + h*k3
    derivatives(buf, ratio, a0, n, gm, pr, cmd, k4, optical)
    buf[:] = s + (h/6.)*(k1+2.*k2+2.*k3+k4)



@njit(nogil=True)
def simulate(s, goal, ratio, a0, n, gm, local, pr, trim, calibrated, h, stop, samples):
    cmd = np.zeros_like(goal)
    count = np.zeros(len(goal), dtype=np.int64)
    k1,k2,k3,k4,buf = (np.empty_like(s),np.empty_like(s),np.empty_like(s),
                       np.empty_like(s),np.empty_like(s))
    optical = np.empty_like(goal)
    history = np.empty((len(samples),len(goal),9))
    summary = np.empty((len(samples),6))
    center = np.zeros(3)
    peak = peak_rms = duty_max = max_individual = 0.
    min_gap = proj = 1.e30
    outside = False
    first = back = shape_out = contact = unsafe = -1
    duration = num_clip = transitions = 0
    cursor = 0
    inside = 0
    for tick in range(stop//h+1):
        t = tick*h
        duty = controls(s, goal, ratio, a0, n, local, pr, trim, calibrated, cmd, count)
        derivatives(s, ratio, a0, n, gm, pr, cmd, k1, optical)
        duty_max = max(duty_max, min(1., duty))
        if duty>1. and t<stop:
            num_clip += h
        center[:] = 0.
        for i in range(len(s)):
            for k in range(3):
                center[k] += s[i,k]/len(s)
        err = sqrt(center[0]**2 + center[1]**2 + center[2]**2)
        peak = max(peak, err)
        if err > BOUND:
            if first<0:
                first = t
            outside = True
        else:
            if outside:
                if back<0:
                    back = t
                transitions += 1
            outside = False
            if t<stop:
                inside += h
        rms = spread = 0.
        for i in range(len(s)):
            e2 = 0.
            for k in range(3):
                e2 += (s[i,k]-center[k]-goal[i,k])**2
            rms += e2/len(s)
            spread = max(spread, sqrt(e2))
        rms = sqrt(rms)
        peak_rms = max(peak_rms, rms)
        max_individual = max(max_individual, spread)
        if rms>RMS_LIMIT and shape_out<0:
            shape_out = t
        if local and np.min(count)==0 and t<stop:
            duration += h
        if cursor < len(samples) and samples[cursor] == tick:
            for i in range(len(s)):
                for k in range(3):
                    history[cursor,i,k] = s[i,k]
                    history[cursor,i,3+k] = s[i,k+3]
                    history[cursor,i,6+k] = optical[i,k]
            summary[cursor,0] = err
            summary[cursor,1] = rms
            summary[cursor,2] = min(1., duty)
            summary[cursor,3:6] = center
            cursor += 1
        if t == stop:
            break
        advance(s, ratio, a0, n, gm, pr, cmd, h, k1, k2, k3, k4, buf, optical)
        if len(s)>1:
            # Check swept pair chords and projected separation perpendicular
            # to the reference Sun direction. Contact flags are warnings.
            for i in range(len(s)):
                for j in range(i):
                    rr = rs = ss = proj2 = 0.
                    for k in range(3):
                        start = s[i,k]-s[j,k]
                        step = buf[i,k]-buf[j,k]-start
                        rr += start*start
                        rs += start*step
                        ss += step*step
                        if k>0:
                            proj2 += start*start
                    a = max(0.,min(1.,-rs/max(ss,1.e-50)))
                    gap = sqrt(max(0.,rr+a*(2.*rs+a*ss)))
                    proj = min(proj,sqrt(proj2))
                    min_gap = min(min_gap,gap)
                    if gap<SAFE and unsafe<0:
                        unsafe = t
                    if gap<CONTACT and contact<0:
                        contact = t
        s[:,:] = buf
    metrics = (peak,err,first,back,transitions,inside,peak_rms,rms,max_individual,shape_out,min_gap,
               unsafe,contact,proj,duty_max,num_clip,duration,center[0],center[1],center[2])
    return metrics, history, summary


def kepler(t, dv, n):
    """Independent, cancellation-resistant planar solution for a tangential
    speed increment. Signed eccentricity keeps the initial eccentric anomaly 0.
    """
    theta = t*n
    w = dv/(n*AU)
    e = w*(2.+w)
    mean_delta = theta*expm1(1.5*log1p(-e))
    delta = mean_delta
    for _ in range(8):
        delta = mean_delta + e*sin(theta+delta)
    minor = -e*e/(1.+sqrt(1.-e*e))
    d = minor*sin(theta+delta)
    return AU/(1.-e) * np.array([-2.*sin(.5*delta)**2 + e*(1.-cos(theta)) + d*sin(theta),
                                sin(delta) + e*sin(theta) + d*cos(theta), 0.])


def check():
    checks = []
    assert abs(TX['active']-.001) < 1.e-12 and (1.-ARM_SHARE-ALLOC)*.99*WATTS > TX['active']
    assert SIDE == .025 and MASS == .0025 and ALLOC == .12 and ARM_SHARE == .10
    for shape, (_,mass) in SHAPES.items():
        a0,n = target(mass)
        s = np.zeros((1,6))
        s[0,4] = .0007
        ratio = np.ones(1)
        goal = np.zeros((1,3))
        ticks = np.array([0, YEAR//DT, 3*YEAR//DT])
        _, hist, _ = simulate(s,goal,ratio,a0,n,0.,False,False,False,False,DT,3*YEAR,ticks)
        for tick, state in zip(ticks[1:], hist[1:]):
            ref = kepler(DT*tick,.0007,n)
            err = np.linalg.norm(state[0,:3]-ref)
            assert err < .001, (shape,err)
            checks.append(dict(shape=shape, test='Kepler', years=DT*tick//YEAR, error_m=err))
        s[:] = 0.
        inc = 1.e-6
        s[0,4] = -2.*AU*n*sin(.5*inc)**2
        s[0,5] = AU*n*sin(inc)
        _, hist, _ = simulate(s,goal,ratio,a0,n,0.,False,False,False,False,DT,3*YEAR,ticks)
        for tick, state in zip(ticks[1:],hist[1:]):
            theta = DT*tick*n
            angle = -2.*AU*sin(.5*inc)**2*sin(theta)
            expected = np.array([angle*sin(theta),angle*cos(theta),AU*sin(inc)*sin(theta)])
            err = np.linalg.norm(state[0,:3]-expected)
            assert err<.001, (shape,err)
            checks.append(dict(shape=shape, test='inclined', years=DT*tick//YEAR, error_m=err))
        # Neutral force in a circular state and its first-order drag term.
        s[:] = 0.
        ds = np.zeros_like(s)
        optical = np.zeros_like(goal)
        derivatives(s,ratio,a0,n,0.,True,goal,ds,optical)
        assert np.max(abs(optical[0]-[a0,-a0*n*AU/C,0.])) < 1.e-20
        assert ds[0,4] < 0.
        # Equal-and-opposite gravity increment without radiation control.
        p = np.column_stack((slots(), np.zeros_like(slots())))
        ds = np.empty_like(p)
        free = np.empty_like(p)
        optical = np.zeros((len(p),3))
        for gm, dest in ((0.,free),(G*mass,ds)):
            derivatives(p,np.ones(len(p)),a0,n,gm,False,np.zeros_like(optical),dest,optical)
        assert np.linalg.norm((ds-free).sum(0)) < 1.e-23
    return checks


COLUMNS = ('peak_m end_m first_exit_s first_reentry_s reentries inside_s '
           'rms_peak_m rms_end_m worst_slot_m first_shape_exit_s gap_m '
           'unsafe_s possible_contact_s min_projected_m max_budget_fraction '
           'clipped_s any_isolated_s end_R_m end_T_m end_N_m').split()
SHOW = {
    ('cross3','coast'), ('cross3','local'), ('cross3','drag'), ('cube','drag'),
    ('cross3','trim'), ('cross3','loss'), ('cross3','calibrated')
}


def evaluate(shape, policy, years, h, record):
    mass = SHAPES[shape][1]
    a0,n = target(mass)
    goal, s, ratio = initial(policy)
    stop = YEAR*years
    assert stop%h == 0
    if record:
        # Include initial relaxation (hours) and uniform orbital samples (days).
        ticks = np.unique(np.r_[np.arange(0, 14400//h+1, max(1,1200//h)),
                                np.linspace(0, stop//h, 121, dtype=np.int64)])
    else:
        ticks = np.zeros(0,dtype=np.int64)
    local = policy!='coast'
    pr = policy not in ('coast','local')
    trim = policy not in ('coast','local','drag')
    calibrated = policy=='calibrated'
    metrics,history,summary = simulate(s,goal,ratio,a0,n,G*mass,local,pr,trim,calibrated,h,stop,ticks)
    assert np.isfinite(metrics).all() and np.isfinite(history).all() and np.isfinite(summary).all()
    row = dict(shape=shape,policy=policy,seed=34000 if policy=='injection' else 35001,
               years=years,step_s=h,grams=1000*mass,
               a0_um_s2=1.e6*a0,period_days=2.*np.pi/n/DAY,local=int(local),
               velocity_terms=int(pr),preset_drag=int(trim),area_ratio_1=ratio[0],
               area_calibrated=int(calibrated),common_dv_mm_s=.7 if policy=='offset' else 0.)
    row.update(zip(COLUMNS,metrics))
    row['orbit_ok'] = int(row['first_exit_s']<0)
    row['group_ok'] = int(row['first_shape_exit_s']<0 and row['unsafe_s']<0)
    row['passed'] = row['orbit_ok']*row['group_ok']
    return row, ticks*h, history, summary


def describe(policy):
    return {
        'coast':'各機は光を受ける。通信・位置補正・速度依存項を切って自由な相対運動を比較。',
        'local':'近隣との相対位置と速度だけで補正。光圧の速度依存項は省略。',
        'drag':'局所制御は同じ。吸収と再放射に伴う速度依存の抵抗を加える。',
        'trim':'局所制御に加え、公称円軌道速度で見積もった抵抗をあらかじめ横方向への出射で補償。',
        'loss':'抵抗を事前補償。1 号の有効受光面積を 1% 減らし、制御設定は変えない。',
        'calibrated':'抵抗を事前補償。1 号の受光面積の 1% 減少を既知として、出射の配分も校正。',
        'offset':'抵抗を事前補償。全機を公転方向に 0.7 mm/s 速くして開始。',
        'injection':'抵抗を事前補償。SW34 と同じ 34000 番の初期位置・速度ずれを加えた。'
    }[policy]


def replay(row, times, history, summary):
    shape,policy = row['shape'],row['policy']
    name,mass = SHAPES[shape]
    _,n = target(mass)
    frames = []
    for t,hist,meta in zip(times,history,summary):
        center = meta[3:6]
        p = hist[:,:3]-center
        force = hist[:,6:9]*mass*1.e9
        pairs = [[i,j] for j in range(len(p)) for i in range(j)
                 if row['local'] and np.linalg.norm(p[i]-p[j])<=CAP]
        a,b,z = center/AU
        c,s = cos(n*t),sin(n*t)
        orbit = [float((1.+a)*c-b*s),float((1.+a)*s+b*c),float(z)]
        frames.append(dict(t=int(t),value=round(float(meta[0])*.001,8),
                           p=np.round(p,6).tolist(),f=np.round(force,7).tolist(),
                           q=[[0.,.70710678,0.,.70710678] for _ in p],
                           n=[[1.,0.,0.] for _ in p],links=pairs,stars=[[0.,0.,0.]],orb=orbit,
                           note=f"隊形 RMS {meta[1]:.3g} m · 並進枠使用 {meta[2]*100:.3g}%"))
    first = row['first_exit_s']
    status = '3 年間、重心は目標圏内' if first<0 else f"{first/DAY:.2f} 日で重心が離脱"
    status += '。隊形を維持' if row['group_ok'] else '。隊形または安全距離が基準外'
    return dict(key=f'orbit-{shape}-{policy}',label=f'{name} / {POLICIES[policy]}',
                shape=shape,side=25,grams=1000*mass,beam=[1,0,0],threshold=100.,
                description=describe(policy)+' 全機の太陽追尾は理想化。',
                criterion='3 年間、移動目標から重心まで 100 km 以内、隊形 RMS 1 m 以下、機間 2.5 m 以上。',
                coords='重心追従。X は太陽から外向き、Y は公転方向、Z は軌道面の法線。目標は中立光圧込みの 1 au 円運動。',
                passed=bool(row['passed']),reason=status,
                stats={'最大の重心偏差':f"{row['peak_m']*.001:.6g} km",
                       '終点の重心偏差':f"{row['end_m']*.001:.6g} km",
                       '最大の隊形 RMS':f"{row['rms_peak_m']:.4g} m",
                       '最小間隔':f"{row['gap_m']:.4f} m",
                       '並進枠の最大使用率':f"{row['max_budget_fraction']*100:.3g}%"},
                frames=frames)


def save(out, suffix, data):
    with (out/('orbit-'+suffix+'.csv')).open('w',encoding='utf8',newline='') as f:
        writer = csv.DictWriter(f,fieldnames=list(data[0]),lineterminator='\n')
        writer.writeheader()
        writer.writerows(data)


def cadence_check(shape, h):
    # How much does a fast SW34 capture phase matter? Transfer all five
    # states continuously, with both solar forces active throughout.
    mass = SHAPES[shape][1]
    a0,n = target(mass)
    goal,s,ratio = initial('injection')
    capture = 12*3600
    args = (s,goal,ratio,a0,n,G*mass,True,True,True,False)
    ticks = np.zeros(0,dtype=np.int64)
    early = dict(zip(COLUMNS,simulate(*args,h,capture,ticks)[0]))
    v = s[:,3:].mean(0)*1.e6
    late = dict(zip(COLUMNS,simulate(*args,DT,3*YEAR-capture,ticks)[0]))
    peak = max(early['peak_m'],late['peak_m'])
    rms = max(early['rms_peak_m'],late['rms_peak_m'])
    gap = min(early['gap_m'],late['gap_m'])
    return dict(shape=shape,seed=34000,first_12h_step_s=h,remainder_step_s=DT,
                clipped_s=early['clipped_s']+late['clipped_s'],
                Rdot_12h_um_s=v[0],Tdot_12h_um_s=v[1],Ndot_12h_um_s=v[2],
                peak_m=peak,end_m=late['end_m'],peak_rms_m=rms,min_gap_m=gap,
                passed=int(peak<=BOUND and rms<=RMS_LIMIT and gap>=SAFE))


def run(out):
    out = Path(out)
    out.mkdir(parents=True,exist_ok=True)
    tests = check()
    jobs = [(shape,policy) for shape in SHAPES for policy in POLICIES]
    rows,refined,cases,snaps = [],[],[],[]
    with ThreadPoolExecutor(4) as pool:
        for years in (1,3):
            tasks = [pool.submit(evaluate,s,p,years,DT,years==3) for s,p in jobs]
            for future in tasks:
                row,ts,hist,meta = future.result()
                rows.append(row)
                if years!=3:
                    continue
                shape,policy = row['shape'],row['policy']
                if (shape,policy) in SHOW:
                    cases.append(replay(row,ts,hist,meta))
                for t,m in zip(ts,meta):
                    snaps.append(dict(shape=shape,policy=policy,t_s=t,err_m=m[0],rms_m=m[1],
                                      max_budget_fraction=m[2],R_m=m[3],T_m=m[4],N_m=m[5]))
        fine = [pool.submit(evaluate,s,p,3,DT//2,False) for s,p in jobs]
        for row, future in zip(rows[len(jobs):],fine):
            test = future.result()[0]
            outrow = dict(shape=row['shape'],policy=row['policy'])
            for k in ('step_s','passed','peak_m','end_m','first_exit_s','rms_peak_m','gap_m'):
                outrow[k],outrow['fine_'+k] = row[k],test[k]
            refined.append(outrow)
        tasks = [pool.submit(cadence_check,shape,h) for shape in SHAPES for h in (DT,DT//2,10,5)]
        cadence = [future.result() for future in tasks]
    for r in cadence:
        if r['first_12h_step_s']==DT:
            ref = next(t for t in rows if t['shape']==r['shape'] and t['years']==3 and t['policy']=='injection')
            assert abs(r['peak_m']-ref['peak_m'])<1.e-8
    save(out,'cadence',cadence)
    save(out,'trials',rows)
    save(out,'samples',snaps)
    save(out,'steps',refined)
    save(out,'checks',tests)
    cases.sort(key=lambda c: (c['key']!='orbit-cross3-drag',c['key']=='orbit-cross3-coast'))
    print('SW35',len(rows),'cases,',len(refined),'refinements,',len(cases),'replays',flush=True)
    return [dict(id=35,name='太陽周回での隊形と重心',metric='目標から重心まで',unit='km',cases=cases)]


if __name__=='__main__':
    run(HERE)
