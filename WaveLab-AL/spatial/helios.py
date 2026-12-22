"""SW25/26. Transfer the frozen SW16 feedback to a 3D solar orbit.

SI internally. Controlled accelerations are increments to an always-on radial
reflected-light force at 1 au. See helios.md for scoring and model limits.
"""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from math import sqrt, sin, cos, atan2, hypot
import csv
import sys
import numpy as np
from numba import njit

HERE = Path(__file__).resolve().parent
SRC = HERE.parent / "formation"
sys.path.insert(1, str(SRC))
import solar as s
from links import limits, graph, pairs, SUN, AREA, C, FRACTION

AU, N, N2, Gm, YEAR, DAY = s.AU, s.N, s.N2, s.Gm, s.YEAR, s.DAY
BOUND, CONTACT, MASS = s.BOUND, s.CONTACT, s.MASS
SAFE = 2.5
FAIL = 90*DAY
TWOPI = np.pi*2


def read_rows(path):
    with path.open(encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def save(out, stem, rows):
    with (out / ("helios"+stem+".csv")).open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(rows)


# Reuse the elected settings, without rerunning the selection.
POLICY = {r["mode"]:(float(r["ks"]), float(r["kd"]))
          for r in read_rows(SRC/"basics-winners.csv")}
G = {r["stage"][-1]:float(r["gain"]) for r in read_rows(SRC/"solar-primary.csv")
     if r["mode"] == "active"}


@njit(cache=True)
def kick(p, v, drive, h):
    """Constant velocity impulse. The centrifugal term is absent on the N axis."""
    for i in range(len(p)):
        x, y, z = p[i]
        d = (2*x+(x*x+y*y+z*z)/AU)/AU
        rho = sqrt(1.+d)
        fac = N2*d*(1.+d+rho+1.)/(rho+1.)
        dt = h/((1.+d)*rho)
        a, b, c = 1.+x/AU, y/AU, z/AU
        fr, ft, fn = drive[i]
        # Right-handed local tangent frame on the solar sphere.
        if z == 0.:
            v[i,0] += dt*((AU+x)*fac+fr*a-ft*b)
            v[i,1] += dt*(y*fac+ft*a+fr*b)
            v[i,2] += dt*(fn*rho)
        else:
            q = sqrt(a*a+b*b)
            v[i,0] += dt*((AU+x)*fac+fr*a-(ft*b*rho+fn*a*c)/q)
            v[i,1] += dt*(y*fac+fr*b+(ft*a*rho-fn*b*c)/q)
            v[i,2] += dt*(-N2*z+fr*c+fn*q)
        for j in range(i):
            dx, dy, dz = p[j,0]-x, p[j,1]-y, p[j,2]-z
            r2 = max(CONTACT**2, dx*dx+dy*dy+dz*dz)
            f = h*Gm/(r2*sqrt(r2))
            v[i,0] += f*dx
            v[i,1] += f*dy
            v[i,2] += f*dz
            v[j,0] -= f*dx
            v[j,1] -= f*dy
            v[j,2] -= f*dz


@njit(cache=True)
def drift(p, v, h):
    """Exact free motion with the Coriolis term in a frame rotating around N."""
    co, si = cos(2*N*h), sin(2*N*h)
    a, b = si/(2*N), sin(N*h)**2/N
    for i in range(len(p)):
        u, w = v[i,0], v[i,1]
        p[i,0] += a*u+b*w
        p[i,1] += a*w-b*u
        p[i,2] += h*v[i,2]
        v[i,0], v[i,1] = co*u+si*w, -si*u+co*w


@njit(cache=True)
def bow_accel(t, start, span, amplitude):
    """SW21 lateral arc 64 u³(1-u)³. No position or velocity resets."""
    if start < 0 or t < start or t >= start+span:
        return 0.
    u = (t-start)/span
    return amplitude*384*u*(1-u)*(1-5*u+5*u*u)/(span*span)


# Metrics are cumulative except for the terminal quarter, independently
# accumulated for each requested horizon of the same flight.
FIELDS = """start_m end_m peak_m late_peak_m first_out_s first_return_s last_return_s returns
inside_fraction live_end_m live_peak_m live_late_peak_m live_first_out_s live_inside_fraction
active_fraction core_fraction min_core_late min_gap_m pair_i pair_j closest_s contact_s
handover_s receivers max_side_fraction clipped_fraction end_z_m peak_abs_z_m
shape_late_rms_m shape_end_rms_m final_depth_m final_live final_all_radius_m
last_out_s final_radial_m final_along_m min_radius_au max_radius_au
first_reexit_s live_first_return_s live_returns first_split_s""".split()


@njit(cache=True, nogil=True)
def solve(p, v, slots, times, step, sub, radio, reach, ks, kd, nav, gain,
          normal, fault, bow, span, sample, bounds):
    count = len(p)
    end = times[-1]
    lower, upper, side = bounds
    drive = np.zeros_like(p)
    cmd = np.zeros_like(p)
    prev = np.zeros_like(p)
    flux = np.empty(count)
    alive = np.ones(count, np.bool_)
    near = np.zeros(count, np.int64)
    degree = np.zeros(count, np.int64)
    stamp = np.full(count, -1)
    trigger = np.full(count, -1)
    trace = np.zeros((len(sample),count,8))
    meta = np.zeros((len(sample),11))
    results = np.empty((len(times),42))
    tail = np.zeros((len(times),4))
    tail[:,2] = count
    current = at = 0
    first = first_back = back = first_live = last_out = -1.
    outside = False
    reentry = live_returns = 0
    first_again = live_back = split = -1.
    live_outside = False
    total_ok = live_ok = active_steps = core_ok = clipped = 0
    contact = -1.
    peak = peak_live = init = peak_z = usage = 0.
    close = 1.e100
    closest = ci = cj = -1
    rmin, rmax = 1.e9, 0.
    for tick in range(end//step+1):
        t = tick*step
        if fault and t==FAIL:
            alive[5] = False
        cx = cy = cz = lx = ly = lz = sx = sy = sz = 0.
        live = 0
        for i in range(count):
            x, y, z = p[i]
            cx += x
            cy += y
            cz += z
            if alive[i]:
                live += 1
                lx += x
                ly += y
                lz += z
                sx += slots[i,0]
                sy += slots[i,1]
                sz += slots[i,2]
            r2 = 1.+(2*x+(x*x+y*y+z*z)/AU)/AU
            rmin, rmax = min(rmin, r2), max(rmax, r2)
            flux[i] = 1./r2
            near[i] = 1 if alive[i] else 0
            degree[i] = 0
            cmd[i,0] = cmd[i,1] = cmd[i,2] = 0.
        cx /= count
        cy /= count
        cz /= count
        lx /= live
        ly /= live
        lz /= live
        sx, sy, sz = sx/live, sy/live, sz/live
        err = sqrt(cx*cx+cy*cy+cz*cz)
        live_err = sqrt(lx*lx+ly*ly+lz*lz)
        if not tick:
            init = err
        peak, peak_live, peak_z = max(peak, err), max(peak_live, live_err), max(peak_z, abs(cz))
        if err > BOUND:
            if not outside and reentry>0 and first_again<0:
                first_again = t
            if first < 0:
                first = t
            outside = True
            last_out = t
        elif outside:
            if first_back < 0:
                first_back = t
            reentry += 1
            back = t
            outside = False
        if live_err > BOUND:
            if first_live < 0:
                first_live = t
            live_outside = True
        elif live_outside:
            if live_back < 0:
                live_back = t
            live_returns += 1
            live_outside = False
        spread = rms = 0.
        zmin, zmax = 1.e100, -1.e100
        for i in range(count):
            x, y, z = p[i]
            spread = max(spread, (x-cx)**2+(y-cy)**2+(z-cz)**2)
            if alive[i]:
                rms += (x-lx-slots[i,0]+sx)**2+(y-ly-slots[i,1]+sy)**2+(z-lz-slots[i,2]+sz)**2
                zmin, zmax = min(zmin,z), max(zmax,z)
            for j in range(i):
                dx, dy, dz = p[j,0]-x, p[j,1]-y, p[j,2]-z
                dd = dx*dx+dy*dy+dz*dz
                if dd < close:
                    close, ci, cj, closest = dd, j+1, i+1, float(t)
                if not (alive[i] and alive[j]):
                    continue
                if dd <= 2500.:
                    near[i] += 1
                    near[j] += 1
                light = min(flux[i],flux[j])
                if radio:
                    light = min(light,1.)
                if dd > reach*reach*light or reach == 0.:
                    continue
                if j==5:
                    stamp[i] = t
                if i==5:
                    stamp[j] = t
                degree[i] += 1
                degree[j] += 1
                for k in range(3):
                    u = ks*((p[j,k]-p[i,k])-(slots[j,k]-slots[i,k]))/10.+kd*(v[j,k]-v[i,k])/.0005
                    cmd[i,k] += u
                    cmd[j,k] -= u
        rms = sqrt(rms/live)
        if close < CONTACT**2 and contact < 0:
            contact = closest
        core = near.max()
        if core<6 and split<0:
            split=t
        for a in range(current, len(times)):
            if 4*t >= 3*times[a]:
                tail[a,0] = max(tail[a,0],err)
                tail[a,1] = max(tail[a,1],live_err)
                tail[a,2] = min(tail[a,2],core)
                tail[a,3] = max(tail[a,3],rms)
        if nav==5:
            for i in range(count):
                if trigger[i]<0 and stamp[i]>=0 and t-stamp[i]>300:
                    trigger[i] = t
        guide = 5 if nav>=4 and alive[5] else (6 if nav==5 and trigger[6]>=0 else -1)
        if t == times[current]:
            results[current] = np.array([init,err,peak,tail[current,0],first,first_back,back,float(reentry),
                total_ok/tick,live_err,peak_live,tail[current,1],first_live,live_ok/tick,
                active_steps/(count*tick),core_ok/tick,tail[current,2],sqrt(close),float(ci),float(cj),
                float(closest),contact,float(trigger[6]),float(np.sum(trigger>=0)),usage,clipped/(count*tick),
                cz,peak_z,tail[current,3],rms,zmax-zmin,float(live),sqrt(spread),last_out,cx,cy,sqrt(rmin),sqrt(rmax),
                first_again,live_back,float(live_returns),split])
            current += 1
        if t < end:
            total_ok += int(err<=BOUND)
            live_ok += int(live_err<=BOUND)
            active_steps += live
            core_ok += int(core>=6)
        for i in range(count):
            x,y,z = p[i]
            d = (2*x+(x*x+y*y+z*z)/AU)/AU
            signal = -d/(1.+d)
            sh = sqrt(1.+signal)
            r = -AU*signal/(sh*(1.+sh))
            u = (r-prev[i,0])/step if tick else 0.
            prev[i,0] = r
            r -= slots[i,0]
            ar = atp = an = 0.
            if nav==1:
                atp = -gain*N2*r
            elif nav>=2:
                phi = AU*atan2(y,AU+x)
                w = (phi-prev[i,1])/step if tick else 0.
                prev[i,1] = phi
                ar = -(3.+gain*gain)*N2*r-2*N*w-2*gain*N*u
                atp = 2*N*u-2*gain*N*w
                if nav==3 or i==guide:
                    atp -= gain*gain*N2*(phi-slots[i,1])
            if normal:
                # Ideal solar latitude and its measured rate. Normal component
                # has a natural restoring frequency N even without any steering.
                h = AU*atan2(z,hypot(AU+x,y))
                dh = (h-prev[i,2])/step if tick else 0.
                prev[i,2] = h
                an = N2*h-16.*N2*(h-slots[i,2])-8.*N*dh
            if bow != 0.:
                an += bow_accel(t+.5*step,trigger[i],span,bow)
            a,b,c = cmd[i,0]/max(1,degree[i]),cmd[i,1]/max(1,degree[i]),cmd[i,2]/max(1,degree[i])
            den = max(1.,abs(a)+abs(b)+abs(c))
            ar = ar/flux[i]+a/den*min(-lower,upper)
            atp = atp/flux[i]+b/den*side
            an = an/flux[i]+c/den*side
            if not alive[i]:
                ar = atp = an = 0.
            need = abs(atp)+abs(an)
            if t<end and (not lower<=ar<=upper or need>side):
                clipped += 1
            scale = max(1.,need/side)
            drive[i,0] = max(lower,min(upper,ar))
            drive[i,1] = atp/scale
            drive[i,2] = an/scale
            usage = max(usage,need/scale/side)
        if at<len(sample) and sample[at]==t:
            meta[at] = np.array([float(t),cx,cy,cz,err,lx,ly,lz,float(core),float(guide),rms])
            for i in range(count):
                for k in range(3):
                    trace[at,i,k] = p[i,k]
                    trace[at,i,k+3] = drive[i,k]
                trace[at,i,6] = 1. if alive[i] else 0.
                trace[at,i,7] = flux[i]
            at += 1
        if t==end:
            break
        h = step/sub
        for part in range(sub):
            kick(p,v,drive,.5*h)
            # Never discard failed bodies. Interpolate closest approach inside
            # a drift step with the start tangent, checking both endpoints too.
            for i in range(count):
                for j in range(i):
                    x,y,z = p[j,0]-p[i,0],p[j,1]-p[i,1],p[j,2]-p[i,2]
                    d2 = x*x+y*y+z*z
                    u,w,b = v[j,0]-v[i,0],v[j,1]-v[i,1],v[j,2]-v[i,2]
                    speed2 = u*u+w*w+b*b
                    # Relative arc length is h*speed. Cauchy gives a safe skip.
                    if d2>2.*(close+h*h*speed2):
                        continue
                    tau = min(h,max(0.,-(x*u+y*w+z*b)/max(1.e-35,speed2)))
                    d2 = (x+tau*u)**2+(y+tau*w)**2+(z+tau*b)**2
                    if d2 < close:
                        close,ci,cj,closest = d2,j+1,i+1,t+part*h+tau
            drift(p,v,h)
            kick(p,v,drive,.5*h)
    return results,trace,meta



def initial(subject, seed, depth, height, vn, sign):
    _, _, nav, dv, phase = s.SCENARIOS[ord(subject)-65]
    p2, v2, q2 = s.start(dv*sign, phase*sign, seed)
    q = np.zeros((12,3))
    q[:,:2] = q2
    p = np.zeros_like(q)
    v = np.zeros_like(q)
    p[:,:2], v[:,:2] = p2, v2
    ids = np.arange(len(q))
    q[:,2] = np.where((ids%4+ids//4)%2, depth,-depth)
    p[:,2] = height + q[:,2]
    v[:,2] = vn
    return p,v,q,nav


def trial(key, subject, years=(2,), seed=61601, depth=3., height=0., vn=0., normal=False,
          mode="active", bow=0., span=48*3600, sign=1, step=300, sub=1, record=False):
    p,v,q,nav = initial(subject,seed,depth,height,vn,sign)
    times = np.array(years,dtype=np.int64)*YEAR
    assert np.all(times%step==0) and FAIL%step==0 and np.all(np.diff(times)>0)
    fault = subject in "HI"
    sample = np.array([],dtype=np.int64)
    if record:
        schedule = set()
        for left, right in zip([0]+list(times[:-1]),times):
            n = 102 if years==(2,) else (50 if left == 0 else 32)
            schedule.update(np.rint(np.linspace(left//step,right//step,n+1)).astype(np.int64)*step)
        if fault:
            schedule.update(FAIL+i*step for i in (-1,0,1,2))
            schedule.update(range(FAIL-6*3600,FAIL+54*3600+1,1800))
        sample = np.array(sorted(x for x in schedule if x<=times[-1]),dtype=np.int64)
    results,trace,meta = solve(p,v,q,times,step,sub,mode=="active",limits(mode),*POLICY[mode],
                               nav,G[subject],normal,fault,float(bow),int(span),sample,s.envelope())
    assert results.shape==(len(years),len(FIELDS)) and np.all(np.isfinite(results))
    assert np.all(np.isfinite(trace)) and np.all(np.isfinite(meta))
    rows=[]
    for year,res in zip(years,results):
        a=dict(zip(FIELDS,map(float,res)))
        assert a["max_side_fraction"]<=1.00000001
        orbit = a["late_peak_m"]<=BOUND if a["start_m"]>BOUND else a["peak_m"]<=BOUND
        live = a["live_late_peak_m"]<=BOUND if a["start_m"]>BOUND else a["live_peak_m"]<=BOUND
        group = a["min_core_late"]>=6 and a["min_gap_m"]>=SAFE
        shape = a["shape_late_rms_m"]<=1.
        valid = a["contact_s"]<0
        rows.append(dict(key=key,years=year,subject=subject,mode=mode,seed=seed,depth_m=depth,
            height_m=height,vn_m_s=vn,normal=int(normal),bow_m=bow,span_s=span,sign=sign,
            step_s=step,sub=sub,**a,orbit_ok=int(orbit and valid),live_ok=int(live and valid),
            group_ok=int(group),shape_ok=int(shape),legacy_ok=int(orbit and group and valid),
            passed=int(orbit and group and valid and shape)))
    return rows,trace,meta



PLAN = {
    "normal-free": dict(subject="D",height=30000.,vn=.025),
    "normal-rate": dict(subject="D",height=30000.,vn=.025,normal=True),
    "brightness": dict(subject="C"),
    "guide": dict(subject="G",normal=True),
    "handover": dict(subject="I",bow=4.),
}
SHORT = {
    "planar": dict(subject="I",depth=0.),
    "short-bow": dict(subject="I",depth=0.,bow=4.,span=9*3600),
    "plane-bow": dict(subject="I",depth=0.,bow=4.),
    "layers": dict(subject="I"),
    "lose": dict(subject="H"),
    "normal-z": dict(subject="D",height=30000.),
    "normal-v": dict(subject="D",vn=.025),
    "rate-blind": dict(subject="E",normal=True),
    "phase": dict(subject="F",normal=True),
}
HORIZONS = (2,10,30,100)
VISIBLE = ("normal-free","normal-rate","rate-blind","planar","short-bow","plane-bow","handover")


def job(params):
    return trial(**params)


def validate_plane(pool,out):
    """Re-run frozen SW16 with the new 3D integrator restricted to the plane."""
    base = [r for r in read_rows(SRC/"solar-primary.csv") if r["stage"][-1] in "ABCDEFGHI"]
    tasks = [dict(key=r["stage"],subject=r["stage"][-1],mode=r["mode"],depth=0.) for r in base]
    rows = []
    for ref,(runs,_,_) in zip(base,pool.map(job,tasks)):
        m = runs[0]
        rows.append(dict(case=m["key"],mode=m["mode"],stored=int(ref["joint_ok"]),
            restored=m["legacy_ok"],contact=m["contact_s"],**{
                "delta_"+k:m[k]-float(ref[k]) for k in ("end_m","peak_m","min_gap_m","inside_fraction")}))
    save(out,"-plane",rows)
    return rows


def study(out, workers=8):
    """Compute all horizons on one trajectory, including all failed timesteps."""
    out.mkdir(parents=True,exist_ok=True)
    trial("warm","I",years=(1,),record=True)
    with ThreadPoolExecutor(max_workers=workers) as pool:
        restored = validate_plane(pool,out)
        print("SW25 restored",sum(r["stored"]==r["restored"] for r in restored),len(restored),flush=True)
        runs = {}
        long_jobs = [dict(key=k,years=HORIZONS,record=True,**kw) for k,kw in PLAN.items()]
        long_futures = [pool.submit(job,r) for r in long_jobs]
        for k,r in zip(SHORT,pool.map(job,[dict(key=k,record=True,**v) for k,v in SHORT.items()])):
            runs[k] = r
        for k,f in zip(PLAN,long_futures):
            runs[k] = f.result()
        rows = [r[0][0] for r in runs.values()]
        save(out,"-two",rows)
        save(out,"-years",[row for k in PLAN for row in runs[k][0]])
        print("SW25/26 main flights complete",flush=True)
        # The original SW21 timing vs a slower fixed response, including both signs.
        tasks = [dict(key="avoid",subject="I",depth=dep,seed=seed,sign=sign,bow=bow,span=span)
            for dep in (0.,3.) for seed in (62000,62001,62002,62003) for sign in (1,-1)
            for bow,span in ((0.,172800),(4.,32400),(4.,172800),(-4.,172800))]
        # Hold the command interval and refine the force integration, then refine both.
        refinements = [dict(key=k,years=HORIZONS,step=step,sub=sub,**kw)
            for step,sub in ((300,2),(150,1)) for k,kw in PLAN.items()]
        refinements += [dict(key=k,step=step,sub=sub,**kw)
            for step,sub in ((300,2),(150,1)) for k,kw in SHORT.items()]
        tests = [pool.submit(job,p) for p in refinements]
        convergence = []
        for f in tests:
            for row in f.result()[0]:
                ref=next(a for a in runs[row["key"]][0] if a["years"]==row["years"])
                row["same_grade"]=int(row["passed"]==ref["passed"])
                for field in ("peak_m","end_m","live_end_m","first_out_s","min_gap_m","inside_fraction"):
                    row["delta_"+field]=row[field]-ref[field]
                convergence.append(row)
        save(out,"-refine",convergence)
        print("SW26 step checks",sum(m["same_grade"] for m in convergence),len(convergence),flush=True)
        stress = [r[0][0] for r in pool.map(job,tasks)]
        save(out,"-avoid",stress)
        print("SW25 bow trials",len(stress),flush=True)
    return runs



NAMES = {
    "normal-free": "面外速度・補正なし",
    "normal-rate": "面外速度・補正あり",
    "rate-blind": "150 km 先行・位相不明",
    "planar": "平面・直行",
    "short-bow": "平面・9 時間の迂回",
    "plane-bow": "平面・48 時間の迂回",
    "handover": "二層・48 時間の迂回",
}
LONG = (("handover",10),("handover",30),("handover",100),("normal-rate",100))


def orbit_frame(t, center):
    a,b,c = center/AU
    th = N*t
    return [round(v,12) for v in ((1+a)*cos(th)-b*sin(th),(1+a)*sin(th)+b*cos(th),c)]


def playback(runs, out):
    log=[]
    def case(key,years):
        records, trace, meta = runs[key]
        r = next(a for a in records if a["years"]==years)
        long = years>2
        crossing = not long and r["subject"]=="I"
        name = NAMES[key]
        title = key if not long else f"{key}-{years}y"
        if long:
            name = ("測位交代" if key=="handover" else "面外補正")+f"・{years} 年"
        start = FAIL-6*3600 if crossing else 0
        stop = FAIL+54*3600 if crossing else YEAR*years
        frames=[]
        for snap, block in zip(meta,trace):
            t = int(snap[0])
            if not start<=t<=stop:
                continue
            center, live_center = snap[1:4], snap[5:8]
            live_error = float(np.linalg.norm(live_center))
            alive = block[:,6]>.5
            points = block[:,:3]
            min_gap = min(np.linalg.norm(points[i]-points[j])
                          for i in range(len(points)) for j in range(i))
            link = pairs(graph(points,alive,r["mode"],block[:,7]))
            log.append(dict(case=title,t_s=t-start,after_launch_s=t,
                     R_m=center[0],T_m=center[1],N_m=center[2],distance_m=snap[4],
                     live_m=live_error,count=int(alive.sum()),links=len(link),core=int(snap[8]),
                     guide=int(snap[9])+1,shape_rms_m=snap[10],gap_m=min_gap))
            value = float(min_gap if crossing else snap[4]/1000.)
            if crossing:
                note = f"投入 {t/DAY:.2f} 日　" + ("6 号測位" if t<FAIL else
                    "7 号へ交代" if int(snap[9])==6 else "6 号停止")
            elif long:
                note = f"稼働 {int(alive.sum())} 体　稼働重心 {live_error/1000.:.3f} km"
            else:
                note = f"面外 {center[2]/1000:+.2f} km"
            frame=dict(t=t-start,value=round(value,8),note=note)
            if long:
                frame.update(p=[center.round(5).tolist()],ref=[0.,0.,0.])
            else:
                frame.update(p=(points-live_center).round(4).tolist(),alive=alive.tolist(),links=link)
                if not crossing:
                    frame.update(orb=orbit_frame(t,center),stars=[[0.,0.,0.]])
            frames.append(frame)
        assert frames[0]["t"]==0 and frames[-1]["t"]==stop-start
        common = "1 au、太陽光と重力、理想的な姿勢保持。"
        if key.startswith("normal"):
            common += "進行方向 +0.7 mm/s、面外 +30 km と +25 mm/s。日射と見かけの角速度で面内を補正。"
            common += "面外角と角速度も使う。" if r["normal"] else "面外の共通ずれは補正しない。"
        elif key=="rate-blind":
            common += "基準より 150 km 先行。日射と見かけの角速度だけでは公転位相差が残る。"
        else:
            common += "150 km 先行。6 号が 90 日で停止し、最終受信後 300 秒を超えると 7 号が測位を開始。"
            common += (f"稼働機は {int(r['span_s']/3600)} 時間かけ面外へ 4 m 迂回。" if r["bow_m"] else "迂回なし。")
        if crossing:
            common += "画面は投入後 89.75〜92.25 日の抜粋。判定は 2 年全体。"
        if long:
            common += "長期の表示は間引き、補間により短周期変動が見えない。判定は 300 秒ごと。"
        window = "最後の 1/4 期間" if r["start_m"]>BOUND else "全期間"
        rule = (f"{window}で停止機を含む重心が目標から 100 km 以内。"
                "最後の 1/4 期間は半径 50 m に稼働 6 体以上かつ稼働機の相対配置誤差 RMS が 1 m 以下。全期間で最短間隔 2.5 m 以上。")
        reasons=[]
        if r["contact_s"]>=0:
            reasons.append("接触後は参考値")
        if not r["orbit_ok"]:
            reasons.append("全体重心が許容域外")
        if r["min_gap_m"]<SAFE:
            reasons.append("安全間隔を下回った")
        if r["min_core_late"]<6 or not r["shape_ok"]:
            reasons.append("隊形が崩れた")
        stats={"最大偏差":f"{r['peak_m']/1000:.3f} km","圏内時間":f"{r['inside_fraction']:.2%}",
               "終点・全機":f"{r['end_m']/1000:.3f} km","終点・稼働":f"{r['live_end_m']/1000:.4f} km",
               "最短間隔":f"{r['min_gap_m']:.3f} m","最接近":f"{int(r['pair_i'])}・{int(r['pair_j'])} 号"}
        return dict(key=title,label=name,description=common,criterion=rule,passed=bool(r["passed"]),
            reason="、".join(reasons) or "重心・隊形・安全間隔を維持",stats=stats,
            coords=("目標を原点とする全体重心。" if long else "稼働群の重心を原点とする各機。")+
                   "X は太陽から外向き、Y は進行方向、Z は軌道面の法線。",
            metric="最短間隔" if crossing else "目標と全体重心の距離",unit="m" if crossing else "km",
            threshold=SAFE if crossing else 100.,centroid=long,frames=frames)
    data=[dict(id=25,name="立体の太陽周回",metric="重心偏差",unit="km",cases=[case(k,2) for k in VISIBLE]),
          dict(id=26,name="長期生存",metric="重心偏差",unit="km",cases=[case(k,y) for k,y in LONG])]
    save(out,"-track",log)
    return data


def rebuild_frames(out=HERE):
    """Reintegrate only the visible tracks. Refuse to mix them with stale scores."""
    expected = {(r["key"],int(r["years"])):r for f in ("-years","-two")
                for r in read_rows(out/("helios"+f+".csv"))}
    jobs = [dict(key=k,years=HORIZONS if k in PLAN else (2,),record=True,**{**PLAN,**SHORT}[k])
            for k in VISIBLE]
    with ThreadPoolExecutor(max_workers=6) as pool:
        runs = dict(zip(VISIBLE,pool.map(job,jobs)))
    for key,(rows,_,_) in runs.items():
        for r in rows:
            original=expected[key,r["years"]]
            assert abs(float(original["end_m"])-r["end_m"])<1.e-6 and int(original["passed"])==r["passed"]
    return playback(runs,out)


def run(out):
    out=Path(out)
    data=playback(study(out),out)
    validate(out)
    return data



@njit(cache=True)
def inclination(step):
    """Single neutral craft in a known circular orbit tilted through i."""
    # The speed normal to the plane at the ascending node is 25 mm/s.
    inc = .025/(N*AU)
    diff = -2.*sin(inc*.5)**2
    p=np.zeros((1,3))
    v=np.zeros((1,3))
    v[0,1],v[0,2] = N*AU*diff,N*AU*sin(inc)
    drive=np.zeros((1,3))
    worst = 0.
    for tick in range(1,YEAR//step+1):
        kick(p,v,drive,step*.5)
        drift(p,v,step)
        kick(p,v,drive,step*.5)
        theta=N*tick*step
        # Rotate a tilted Kepler circle back to the moving frame.
        x=AU*diff*sin(theta)**2
        y=AU*diff*sin(theta)*cos(theta)
        z=AU*sin(inc)*sin(theta)
        worst=max(worst,sqrt((p[0,0]-x)**2+(p[0,1]-y)**2+(p[0,2]-z)**2))
    return worst


def check():
    lo,hi,side = s.envelope()
    # Incident momentum in the directable tile channel. Combined transverse
    # TV and normal switching must fit the same non-transmitted power.
    f=SUN*AREA/C
    assert 0 < s.BASE+MASS*lo < s.BASE+MASS*hi
    for da in (lo,hi):
        assert hypot(f-s.BASE-MASS*da,MASS*side)<.8*(1.-FRACTION)*f
    p=np.array([[1.,4.,3.],[2.,-4.,5.],[.2,-.6,1.8]])
    drive=np.zeros_like(p)
    v=np.zeros_like(p)
    kick(p,v,drive,1.)
    for i in range(len(p)):
        kick(p[i:i+1],v[i:i+1],drive[:1],-1.)
    assert np.linalg.norm(v.sum(axis=0)) < 1.e-25
    assert np.linalg.norm(np.cross(p,v).sum(axis=0)) < 1.e-24
    coarse,fine=inclination(300),inclination(150)
    assert coarse<.001 and fine<.3*coarse
    print("SW25 circular reference maximum error, m",coarse,fine,flush=True)
    return True


def validate(out):
    """Check consistency without making the observed number of successes a target."""
    plane = read_rows(out/"helios-plane.csv")
    assert len(plane)==27 and all(r["stored"]==r["restored"] for r in plane)
    assert max(abs(float(r["delta_end_m"])) for r in plane)<.001
    long = read_rows(out/"helios-years.csv")
    for key in PLAN:
        seq=[r for r in long if r["key"]==key]
        assert tuple(int(r["years"]) for r in seq)==HORIZONS
        assert all(float(a["peak_m"])<=float(b["peak_m"]) and
                   float(a["min_gap_m"])>=float(b["min_gap_m"]) for a,b in zip(seq,seq[1:]))
    for name in ("-two","-years","-refine","-avoid"):
        for r in read_rows(out/("helios"+name+".csv")):
            if float(r["contact_s"])>=0 or float(r["min_gap_m"])<SAFE:
                assert not int(r["passed"])
            assert 0<=float(r["inside_fraction"])<=1
            assert 0<=float(r["active_fraction"])<=1
    return True


if __name__=="__main__":
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out",type=Path,default=HERE)
    dst=parser.parse_args().out
    check()
    run(dst)
