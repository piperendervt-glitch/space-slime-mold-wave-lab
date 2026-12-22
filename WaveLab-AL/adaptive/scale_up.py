"""SW40: local schooling at fixed initial density. All quantities SI unless noted.

The reference frame removes just the common acceleration of a fully illuminated
absorber. Every relative acceleration is due to light pressure or pair gravity.
The optical ports use the SW36 12% L1 bound. Attitude is externally fixed.
"""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path
from math import sqrt, pi, sin, cos
import argparse
import csv
import json

import numpy as np
from numba import njit

ROOT = Path(__file__).resolve().parent
PARENT = ROOT.parent / "compact"
PARENT_HASH = "fe7f678ad54da0a7617e6645cb7271cca5914b21dc2b679538eab36ec0f519b7"
C, SUN, MASS, SIDE, G = 299792458., 1361., .0075, .025, 6.67430e-11
LIGHT = SUN*SIDE**2
A0 = LIGHT/(MASS*C)
BUDGET = .12
CARRIER = 60.e9
TX = .00025
RX = 10.**(-9.6)*.001
K = (C/CARRIER/(4.*pi))**2
RANGE2 = TX*K/RX
HORIZON = 86400
FINAL = HORIZON-7200
CLEAR = 2.5
SEEDS = (40000, 40001, 40002)
DIMS = {8:(2,2,2), 100:(5,5,4), 1000:(10,10,10)}
SCENARIOS = ("nominal", "off", "quarter", "outage")
DESCR = dict(nominal="通常", off="送信なし", quarter="送信電力 1/4",
             outage="6〜12 時間は通信断", transparent="相互遮光を省略")


def frozen():
    data = (PARENT/"school.json").read_bytes()
    assert sha256(data).hexdigest() == PARENT_HASH
    parent = json.loads(data)
    assert sha256((PARENT/"memory.json").read_bytes()).hexdigest() == parent["memory_sha256"]
    assert not set(SEEDS).intersection(parent["train"]+parent["held"])
    return np.array(parent["params"], dtype=np.float64)


def cloud(n, seed):
    rng = np.random.default_rng(seed)
    p = np.indices(DIMS[n], dtype=float).reshape(3, -1).T * 6.
    p += rng.uniform(-1., 1., (n, 3))
    # Break the coincidence of entire projected grid columns in the launch state.
    b, d = np.radians([23., 37.])
    ry = np.array([[cos(b),0.,sin(b)], [0.,1.,0.], [-sin(b),0.,cos(b)]])
    rx = np.array([[1.,0.,0.], [0.,cos(d),-sin(d)], [0.,sin(d),cos(d)]])
    p = p @ (rx @ ry).T
    v = rng.uniform(-.00013, .00013, (n, 3))
    return np.ascontiguousarray(p-p.mean(0)), v-v.mean(0)


@njit(cache=True)
def block_area(i,p):
    # Axial light. Integrate the union of upstream silhouettes over square i.
    n = len(p)
    xy = np.empty((n,4))
    edges = np.empty(2*n)
    m = 0
    for j in range(n):
        if p[j,2]>=p[i,2]:
            continue
        x, y = p[j,0]-p[i,0], p[j,1]-p[i,1]
        if abs(x) >= SIDE or abs(y) >= SIDE:
            continue
        # Put the receiving square at [0, SIDE]². Sort blockers by lower y.
        a,b,c,d = max(0.,x),min(SIDE,SIDE+x),max(0.,y),min(SIDE,SIDE+y)
        edges[2*m],edges[2*m+1] = a,b
        k = m
        while k>0 and c < xy[k-1,2]:
            for l in range(4):
                xy[k,l] = xy[k-1,l]
            k -= 1
        xy[k,0],xy[k,1],xy[k,2],xy[k,3] = a,b,c,d
        m += 1
    if not m:return 0.
    if m == 1:return (xy[0,1]-xy[0,0])*(xy[0,3]-xy[0,2])
    edge = np.sort(edges[:2*m])
    area = 0.
    for k in range(1,2*m):
        x0,x1 = edge[k-1],edge[k]
        if x0==x1:continue
        high = 0.
        for j in range(m):
            if xy[j,0]>=x1 or xy[j,1]<=x0:continue
            lo,hi = xy[j,2],xy[j,3]
            area += (x1-x0)*max(0.,hi-max(high,lo))
            high = max(high,hi)
    return min(SIDE**2,area)


@njit(cache=True)
def irradiance(p,cover):
    n = len(p)
    cover[:] = 0.
    order = np.argsort(p[:,0])
    for k in range(n):
        i = order[k]
        for h in range(k-1,-1,-1):
            j = order[h]
            if p[i,0]-p[j,0]>=SIDE:break
            if abs(p[i,1]-p[j,1])>=SIDE:continue
            low = i if p[i,2] > p[j,2] else j
            if cover[low]==0.:
                cover[low] = block_area(low,p)/(SIDE**2)


@njit(cache=True,inline="always")
def join(parent,i,j):
    while parent[i]>=0:
        k = parent[i]
        if parent[k]>=0:parent[i]=parent[k]
        i=k
    while parent[j]>=0:
        k=parent[j]
        if parent[k]>=0:parent[j]=parent[k]
        j=k
    if i==j:return -parent[i]
    if parent[i]>parent[j]:i,j=j,i
    parent[i] += parent[j]
    parent[j] = i
    return -parent[i]


@njit(cache=True)
def interaction(p,v,policy,tx,near,count,radio,ideal,grav,ctrl):
    """One pair visit for exact distant gravity, local graph and observations."""
    rest,repel,attract,align,reach=policy
    n=len(p)
    near[:]=1.e20
    count[:]=0.
    radio[:]=-1
    ideal[:]=-1
    grav[:]=0.
    ctrl[:]=0.
    links=0
    component=largest=1
    received=0.
    minxy2=1.e20
    for i in range(n):
        for j in range(i):
            dx=p[j,0]-p[i,0]
            dy=p[j,1]-p[i,1]
            dz=p[j,2]-p[i,2]
            xy2=dx*dx+dy*dy
            rr=xy2+dz*dz
            minxy2=min(minxy2,xy2)
            near[i]=min(near[i],rr)
            near[j]=min(near[j],rr)
            r2=max(rr,.05**2)
            r=sqrt(r2)
            g=G*MASS/(r2*r)
            grav[i,0]+=g*dx
            grav[j,0]-=g*dx
            grav[i,1]+=g*dy
            grav[j,1]-=g*dy
            grav[i,2]+=g*dz
            grav[j,2]-=g*dz
            if rr>RANGE2:continue
            largest=max(largest,join(ideal,i,j))
            if min(tx[i],tx[j])*K < r2*RX:continue
            component=max(component,join(radio,i,j))
            links+=1
            received+=(tx[i]+tx[j])*K/r2
            weight=min(1.,max(0.,(reach+.75-r)/1.5))
            count[i]+=weight
            count[j]+=weight
            slope=(attract if r>=rest else repel)*(r-rest)/r
            for axis in range(3):
                signal=weight*(slope*(p[j,axis]-p[i,axis])+align*(v[j,axis]-v[i,axis]))
                ctrl[i,axis]+=signal
                ctrl[j,axis]-=signal
    return component,largest,links,received,sqrt(minxy2)

@njit(cache=True,nogil=True)
def solve(p,v,policy,mode,h,duration,interval):
    n=len(p)
    nr=duration//interval+1
    trace=np.empty((nr,n,3))
    metrics=np.zeros((nr,13))
    near=np.empty(n)
    weighted=np.empty(n)
    radio=np.empty(n,np.int32)
    ideal=np.empty(n,np.int32)
    grav=np.empty_like(p)
    ctrl=np.empty_like(p)
    tx=np.empty(n)
    cover=np.zeros(n)
    tail_component=tail_standard=n
    tail_ok=n
    tail_err=tail_v=0.
    gap=1.e20
    projected=1.e20
    vmax=0.
    loss=energy=received=direct=blocked=steer=0.
    outage_seconds=0.
    projected_time=0.
    maxuse=peak_shadow=peak_momentum=0.
    maxdeviation=0.
    first_unsafe=-1.
    sat_time=0.
    mincomponent=n
    for tick in range(duration//h+1):
        t=tick*h
        if mode!=4:irradiance(p,cover)
        tx0=TX
        if mode==1 or (mode==3 and 21600<=t<43200):tx0=0.
        if mode==2:tx0=TX*.25
        for i in range(n):
            tx[i]=min(tx0,.01*LIGHT*(1.-cover[i]))
        comp,geo,links,rx,sep=interaction(p,v,policy,tx,near,weighted,radio,ideal,grav,ctrl)
        mincomponent=min(mincomponent,comp)
        projected=min(projected,sep)
        x=y=z=0.
        ux=uy=uz=0.
        spacing=0
        worst=0.
        groupspeed=0.
        rmax=0.
        total=0.
        covered=0.
        for i in range(n):
            x+=v[i,0]
            y+=v[i,1]
            z+=v[i,2]
            ux+=grav[i,0]
            uy+=grav[i,1]
            uz+=grav[i,2]
            err=abs(sqrt(near[i])-6.)
            if err<=1.25:spacing+=1
            worst=max(err,worst)
            gap=min(gap,sqrt(near[i]))
            total+=tx[i]
            peak_shadow=max(peak_shadow,cover[i])
            covered+=cover[i]
            rmax=max(rmax,v[i,0]**2+v[i,1]**2+v[i,2]**2)
        peak_momentum=max(peak_momentum,MASS*sqrt(ux**2+uy**2+uz**2))
        vx,vy,vz=x/n,y/n,z/n
        for i in range(n):
            groupspeed+=(v[i,0]-vx)**2+(v[i,1]-vy)**2+(v[i,2]-vz)**2
        rms=sqrt(groupspeed/n)
        vmax=max(vmax,sqrt(rmax))
        maxdeviation=max(maxdeviation,sqrt(vx**2+vy**2+vz**2))
        if first_unsafe<0 and gap<CLEAR:first_unsafe=t
        if t>=FINAL:
            tail_err=max(tail_err,worst)
            tail_v=max(tail_v,rms)
            tail_ok=min(tail_ok,spacing)
            tail_component=min(tail_component,comp)
            tail_standard=min(tail_standard,geo)
        if t%interval==0:
            k=t//interval
            trace[k]=p
            metrics[k,0]=t
            metrics[k,1]=worst
            metrics[k,2]=rms
            metrics[k,3]=comp
            metrics[k,4]=links
            metrics[k,5]=geo
            metrics[k,6]=spacing
            metrics[k,7]=gap
            metrics[k,8]=covered
            metrics[k,9]=total
            metrics[k,10]=rx
            metrics[k,11]=sqrt(tx0*K/RX)
            metrics[k,12]=min(tx)
        if t==duration:break
        if comp<n:outage_seconds+=h
        if covered>0.:projected_time+=h
        energy+=total*h
        received+=rx*h
        blocked+=covered*LIGHT*h
        direct+=(n-covered)*LIGHT*h
        emitted=directed=0.
        for i in range(n):
            available=A0*(1.-cover[i])
            norm1=abs(ctrl[i,0])+abs(ctrl[i,1])+abs(ctrl[i,2])
            scale=1./max(1.,weighted[i])
            if norm1*scale>available*BUDGET:
                scale=available*BUDGET/norm1
                sat_time+=h
            if available:
                use=norm1*scale/available
                maxuse=max(maxuse,use)
                # Isotropic thermal reradiation and balanced unused ports.
                carrier=tx[i]/(LIGHT*(1.-cover[i]))
                assert use<=BUDGET+1.e-14 and carrier<=.0100000001
                emitted+=(1.-use-carrier)*LIGHT*(1.-cover[i])
                directed+=use*LIGHT*(1.-cover[i])
            for axis in range(3):
                a=grav[i,axis]+ctrl[i,axis]*scale
                if axis==2:a-=A0*cover[i]
                p[i,axis]+=h*(v[i,axis]+.5*h*a)
                v[i,axis]+=h*a
        loss+=emitted*h
        steer+=directed*h
    result=(gap,projected,gap-h*vmax,tail_err,tail_v,tail_ok,tail_component,tail_standard,
            mincomponent,energy,received,direct,blocked,loss,peak_shadow,projected_time,
            peak_momentum,maxuse,sat_time/(n*duration),first_unsafe,outage_seconds,maxdeviation,steer)
    return result,trace,metrics


METRICS=("min_m min_xy_m conservative_min_m worst_tail_m velocity_tail_m_s min_tail_spacing "
         "min_tail_active min_tail_standard min_active tx_J rx_J incident_J shadowed_J "
         "isotropic_J max_shadow_fraction shade_s gravity_residual_N max_steering_share "
         "clipped_fraction first_unsafe_s disconnected_s peak_centroid_speed_m_s steered_J").split()
SAMPLES=("t_s error_m velocity_m_s active_largest pairs standard_largest within_spacing min_so_far_m "
         "shadow_area_in_panels tx_W rx_W nominal_range_m weakest_W").split()


def trial(n,seed,mode,h,policy):
    interval=3600 if n==1000 else 1800
    assert interval%h==0 and FINAL%h==0
    idx=4 if mode=="transparent" else SCENARIOS.index(mode)
    result,trace,metrics=solve(*cloud(n,seed),policy,idx,h,HORIZON,interval)
    row=dict(n=n,seed=seed,mode=mode,step_s=h,**dict(zip(METRICS,result)))
    assert np.isfinite(np.asarray(result)).all()
    assert np.isfinite(trace).all() and np.isfinite(metrics).all()
    assert row["max_steering_share"]<=BUDGET+1.e-12
    assert 0<=row["rx_J"]<=row["tx_J"]<=TX*n*HORIZON+1.e-6
    assert 0<=row["isotropic_J"]<=row["incident_J"]-row["tx_J"]+1.e-4
    assert abs(row["incident_J"]+row["shadowed_J"]-n*LIGHT*HORIZON)<1.e-5
    row["balance_error_J"]=row["incident_J"]-row["isotropic_J"]-row["steered_J"]-row["tx_J"]
    assert abs(row["balance_error_J"])<1.e-10*row["incident_J"]
    assert row["gravity_residual_N"]<1.e-19
    row["pairs_per_step"]=n*(n-1)//2
    row["pair_evaluations"]=row["pairs_per_step"]*(HORIZON//h+1)
    row["end_pairs"]=int(metrics[-1,4])
    row["end_active"]=int(metrics[-1,3])
    row["end_spacing"]=int(metrics[-1,6])
    row["mean_degree"]=2.*float(np.mean(metrics[:,4]))/n
    row["separation_ok"]=int(row["min_m"]>=CLEAR)
    row["spacing_ok"]=int(row["worst_tail_m"]<=1.25)
    row["velocity_ok"]=int(row["velocity_tail_m_s"]<=30.e-6)
    row["connected"]=int(row["min_tail_standard"]==n)
    row["passed"]=row["separation_ok"]*row["spacing_ok"]*row["velocity_ok"]*row["connected"]
    row["connected_pass"]=row["passed"]*int(row["min_tail_active"]==n)
    if row["passed"]:assert row["conservative_min_m"]>=CLEAR
    return row,trace,metrics


def selfcheck():
    # Small analytic controls only. No SW40 launch or integration here.
    policy=frozen()
    p=np.array([[0.,0.,0.],[0.,0.,1.],[0.,0.,2.],[0.,0.,-1.]])
    cover=np.empty(4)
    irradiance(p,cover)
    assert np.allclose(cover,[1.,1.,1.,0.])
    p[3,0]=SIDE/2
    p[1,0]=-SIDE/2
    assert abs(block_area(2,p)-SIDE**2)<1.e-15
    p[0,0]=SIDE*4
    assert abs(block_area(2,p)-SIDE**2)<1.e-15
    p[1,0]=SIDE/2
    assert abs(block_area(2,p)-SIDE**2*.5)<1.e-15
    p=np.array([[0.,0.,0.],[policy[0],0.,0.],[40.,0.,0.]])
    v=np.zeros_like(p)
    gravity=np.empty_like(p)
    cmd=np.empty_like(p)
    near=np.empty(3)
    counts=np.empty(3)
    tx=np.full(3,TX)
    radio=np.empty(3,np.int32)
    ideal=np.empty(3,np.int32)
    def evaluate():
        return interaction(p,v,policy,tx,near,counts,radio,ideal,gravity,cmd)
    a,b,links,rx,_=evaluate()
    assert a==b==2 and links==1 and rx>0.
    assert np.max(np.abs(cmd))<1.e-20
    assert np.linalg.norm(gravity.sum(0))<1.e-24
    assert abs(gravity[0,0]-G*MASS*(1./policy[0]**2+1./40**2))<1.e-24
    for ratio,ok in [(.999,1),(1.001,0)]:
        p[1,0]=sqrt(RANGE2)*ratio
        assert evaluate()[2]==ok
    p[1,0]=7.
    tx[:]=TX*.25
    assert evaluate()[:3]==(1,2,0)
    tx[:]=TX
    assert evaluate()[2]==1 and cmd[0,0]>0.
    p[1,0]=4.
    assert evaluate()[2]==1 and cmd[0,0]<0.
    return policy


def replay(row,trace,samples):
    n,mode=row["n"],row["mode"]
    name=DESCR[mode]
    frames=[]
    for p,m in zip(trace,samples):
        d=dict(zip(SAMPLES,m))
        # The active range equals the nominal radio range for these snapshots.
        # In a rare deep eclipse, it is safer to hide the synthetic links.
        radius=d["nominal_range_m"]
        weak=d["weakest_W"] < radius**2*RX/K-1.e-12
        if weak:radius=0.
        note=(f'通信 {int(d["pairs"]):,} 組　間隔内 {int(d["within_spacing"])}/{n} 体'
              +('　個別に減光・線省略' if weak else ''))
        frames.append(dict(t=int(d["t_s"]),value=round(float(d["error_m"]),6),
                  p=np.round(p-p.mean(0),2 if n==1000 else 3).tolist(),
                  range_m=round(float(radius),8),pairCount=int(d["pairs"]),
                  component=int(d["active_largest"]),rmsSpeed=float("%.7g"%d["velocity_m_s"]),
                  note=note))
    passed=bool(row["passed"])
    reasons=[label for k,label in (("separation_ok","安全間隔"),("spacing_ok","最近接距離"),
             ("velocity_ok","速度差"),("connected","連結")) if not row[k]]
    return dict(key=f'large-{n}-{mode}',label=f'{n:,} 体 / {name}',
        shape="cross3",side=25,grams=7.5,beam=[0,0,1],threshold=1.25,
        range_m=frames[0]["range_m"],
        description=f'{n:,} 体で 24 時間。{name}。間隔 6 m の格子を乱して出発。担当なし。'
            '姿勢は固定。三軸交差の相互遮光、相互重力、光の並進出射枠 12% を計算。',
        criterion='全期間 2.5 m 以上。終盤 2 時間の全機で最近接 6±1.25 m、速度差 RMS 30 µm/s 以下、'
            '標準 12.54 m 圏を介して連結。実際の通信経路数と採点範囲は別集計。',
        coords='重心追従。光は ＋Z。位置を丸めて記録。成績は丸める前の値。'
            '送信は最大 0.25 mW、60 GHz。通信の競合は省略。',
        passed=passed,reason='全機の間隔・速度と連結を維持' if passed else '・'.join(reasons)+'が基準外',
        stats={'初期値':str(row["seed"]),'最短間隔':f'{row["min_m"]:.4g} m',
               '終盤の間隔内・最少':f'{row["min_tail_spacing"]}/{n} 体',
               '終盤の速度差 RMS・最大':f'{row["velocity_tail_m_s"]*1e6:.3g} µm/s',
               '終了時の通信':f'{row["end_pairs"]:,} 組',
               '終盤の最大通信群・最小':f'{row["min_tail_active"]}/{n} 体',
               '最も暗い時の遮光':f'{100*row["max_shadow_fraction"]:.3g}%'},
        frames=frames)


def save(out,name,rows):
    with (out/('large-'+name+'.csv')).open('w',encoding='utf8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)


def summary(rows):
    tables=[]
    for n in DIMS:
        for mode in SCENARIOS:
            subset=[r for r in rows if r["n"]==n and r["mode"]==mode and r["step_s"]==60]
            assert len(subset)==len(SEEDS)
            def mean(k):return float(np.mean([r[k] for r in subset]))
            tables.append(dict(n=n,mode=mode,trials=len(subset),
                passed=sum(r["passed"] for r in subset),
                connected_pass=sum(r["connected_pass"] for r in subset),
                gap_pass=sum(r["separation_ok"] for r in subset),
                spacing_pass=sum(r["spacing_ok"] for r in subset),
                velocity_pass=sum(r["velocity_ok"] for r in subset),
                standard_connect_pass=sum(r["connected"] for r in subset),
                mean_spacing_fraction=mean("min_tail_spacing")/n,
                mean_end_spacing_fraction=mean("end_spacing")/n,
                mean_tail_rms_um_s=mean("velocity_tail_m_s")*1.e6,
                mean_end_largest=mean("end_active"),mean_end_pairs=mean("end_pairs"),
                mean_degree=mean("mean_degree"),mean_tx_J=mean("tx_J"),
                mean_rx_J=mean("rx_J"),max_shadow_fraction=max(r["max_shadow_fraction"] for r in subset),
                mean_clipped_fraction=mean("clipped_fraction")))
    return tables


def compare(rows):
    table=[]
    bykey={(r["n"],r["seed"],r["mode"],r["step_s"]):r for r in rows}
    for (n,seed,mode,h),r in bykey.items():
        if mode=="transparent":
            k=bykey[n,seed,"nominal",60]
            what="no shadow vs nominal"
        elif h in (30,15):
            k=bykey[n,seed,mode,60]
            what=f"{h} vs 60 s"
        elif h==120:
            k=bykey[n,seed,mode,60]
            what="120 vs 60 s"
        else:continue
        table.append(dict(n=n,seed=seed,mode=mode,test=what,
                    passed=r["passed"],baseline=k["passed"],changed=int(r["passed"]!=k["passed"]),
                    delta_tail_m=r["worst_tail_m"]-k["worst_tail_m"],
                    delta_rms_um_s=(r["velocity_tail_m_s"]-k["velocity_tail_m_s"])*1e6,
                    delta_gap_m=r["min_m"]-k["min_m"],
                    delta_end_active=r["end_active"]-k["end_active"],
                    delta_end_pairs=r["end_pairs"]-k["end_pairs"],
                    delta_spacing_members=r["min_tail_spacing"]-k["min_tail_spacing"]))
    return table


def run(out):
    out=Path(out)
    out.mkdir(exist_ok=True,parents=True)
    policy=selfcheck()
    trials=[]
    track=[]
    chosen={}
    examples=[(100,"nominal"),(100,"quarter"),(100,"outage"),(1000,"nominal"),(8,"nominal")]
    with ThreadPoolExecutor(max_workers=4) as pool:
        for n in DIMS:
            jobs=[(seed,mode,h) for seed in SEEDS for mode in SCENARIOS for h in (120,60)]
            jobs+=[(SEEDS[0],"nominal",30),(SEEDS[0],"transparent",60)]
            if n==1000:
                # Post hoc sensitivity controls for a near pass in the 60 s run.
                jobs+=[(40001,"nominal",30),(40001,"nominal",15),(40001,"transparent",60)]
            tasks=[pool.submit(trial,n,seed,mode,h,policy) for seed,mode,h in jobs]
            for future in tasks:
                row,trace,data=future.result()
                trials.append(row)
                if row["step_s"]==60 and row["seed"]==SEEDS[0]:
                    if (n,row["mode"]) in examples:
                        chosen[n,row["mode"]]=replay(row,trace,data)
                    for sample in data:
                        track.append(dict(n=n,mode=row["mode"],seed=row["seed"],**dict(zip(SAMPLES,sample))))
            print("SW40",n,"members",len(tasks),"runs",flush=True)
    save(out,"trials",trials)
    save(out,"counts",summary(trials))
    save(out,"track",track)
    save(out,"steps",compare(trials))
    cases=[chosen[pair] for pair in examples]
    return [dict(id=40,name="100 体と 1,000 体",metric="最近接距離と 6 m の最大差",unit="m",cases=cases)]


if __name__=="__main__":
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out",type=Path)
    ap.add_argument("--selfcheck",action="store_true")
    args=ap.parse_args()
    if args.selfcheck:
        selfcheck()
        print("SW40 physical unit checks passed")
    elif args.out:
        run(args.out)
    else:
        ap.error("choose --selfcheck or --out DIRECTORY")
