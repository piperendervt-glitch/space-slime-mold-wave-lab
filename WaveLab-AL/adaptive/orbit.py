"""SW44. Return the SW36/SW43 unassigned schools to heliocentric motion.

Run after inherited.json has been written. Local feedback cannot read the
reference orbit, centre or grader. The trim is an explicit preset.
"""
from concurrent.futures import ThreadPoolExecutor
from math import cos, sin, sqrt
from pathlib import Path
import csv
import json
import sys

import numpy as np
from numba import njit

HERE = Path(__file__).resolve().parent
_saved = sys.path[:]
try:
    sys.path.insert(0, str(HERE))
    import core
    import heliocentric as sun
    from heliocentric import AU, C, YEAR, DAY, BOUND, SAFE, ALLOC, ARM_SHARE, WATTS
    from school import WATT, RANGE, D, scatter
finally:
    sys.path[:] = _saved

# Compile the very same square-mask union routine without a file cache.
project = njit(core.power.py_func)
MASS = 3*sun.MASS
A0, OMEGA = sun.target(MASS)
GM = sun.G*MASS
SEEDS = range(44000, 44008)
END = 3*YEAR
POLICIES = {
    # key: (coefficient source, include velocity terms, PR trim, common dV, label)
    'drag43': (43, True, False, 0., '継承・補償なし'),
    'trim43': (43, True, True, 0., '継承・事前補償'),
    'kick43': (43, True, True, .0007, '継承・初速ずれ'),
    'drag36': (36, True, False, 0., '固定・補償なし'),
    'trim36': (36, True, True, 0., '固定・事前補償'),
    'kick36': (36, True, True, .0007, '固定・初速ずれ'),
    'off':    (0, True, True, 0., '通信なし・事前補償'),
    'ideal':  (36, False, False, 0., '固定・速度項なし'),
}


@njit
def control(s, coeff, active, pr, trim, cmd, tx, nearest, weights, graph,
            cross, ratio, irradiance):
    """SW36 radio law with projected shadows along +X. No assigned slots."""
    n = len(s)
    rest, repel, attract, align, reach = coeff
    for i in range(n):
        cross[i,0], cross[i,1], cross[i,2] = s[i,1], s[i,2], s[i,0]
    project(cross, ratio)
    for i in range(n):
        ratio[i] /= WATTS
        x,y,z,u,v,w = s[i]
        rho2 = 1.+(2*x+(x*x+y*y+z*z)/AU)/AU
        vr = ((1.+x/AU)*u+(y*v+z*w)/AU)/sqrt(rho2)
        irradiance[i] = ratio[i]*(1.-2.*vr/C if pr else 1.)/rho2
        tx[i] = min(WATT, .01*WATTS*irradiance[i]) if active else 0.
        cmd[i,0] = cmd[i,1] = cmd[i,2] = weights[i] = 0.
        nearest[i] = 1.e30
        graph[i] = 1 << i
    for i in range(n):
        for j in range(i):
            r2 = (s[j,0]-s[i,0])**2+(s[j,1]-s[i,1])**2+(s[j,2]-s[i,2])**2
            d = sqrt(r2)
            nearest[i] = min(nearest[i], d)
            nearest[j] = min(nearest[j], d)
            # Range connectivity is scored independently of the radio switch.
            if d <= RANGE:
                graph[i] |= 1 << j
                graph[j] |= 1 << i
            if min(tx[i],tx[j])*RANGE**2 < max(.05**2, r2)*WATT:
                continue
            weight = max(0., min(1., (reach+.75-d)/1.5))
            weights[i] += weight
            weights[j] += weight
            gain = (repel if d<rest else attract)*(d-rest)/max(1.e-12,d)
            for k in range(3):
                u = weight*(gain*(s[j,k]-s[i,k])+align*(s[j,3+k]-s[i,3+k]))
                cmd[i,k] += u
                cmd[j,k] -= u
    peak = steering = 0.
    saturated = False
    for i in range(n):
        if irradiance[i] <= 0.:
            cmd[i,0] = cmd[i,1] = cmd[i,2] = 0.
            continue
        scale = 1./(A0*irradiance[i]*max(1.,weights[i]))
        cmd[i,0] *= scale
        cmd[i,1] = cmd[i,1]*scale + (OMEGA*AU/C if trim else 0.)
        cmd[i,2] *= scale
        demand = abs(cmd[i,0])+abs(cmd[i,1])+abs(cmd[i,2])
        clamp = max(1., demand/ALLOC)
        saturated = saturated or demand>ALLOC
        steering += demand/clamp*WATTS*irradiance[i]
        for k in range(3):
            cmd[i,k] /= clamp
        peak = max(peak, demand/clamp+ARM_SHARE+tx[i]/(WATTS*irradiance[i]))
    return peak, saturated, steering


@njit
def observe(s, graph, nearest, center):
    """Grader only. Connectivity, nearest-neighbour error and speed dispersion."""
    n = len(s)
    for j in range(6):
        x = 0.
        for i in range(n):
            x += s[i,j]
        center[j] = x/n
    err = var = 0.
    for i in range(n):
        err = max(err,abs(nearest[i]-D))
        for k in range(3,6):
            var += (s[i,k]-center[k])**2
    full = (1 << n)-1
    mask = graph[0]
    for _ in range(n):
        if mask == full:
            break
        prev = mask
        for i in range(n):
            if mask & (1 << i):
                mask |= graph[i]
        if mask == prev:
            break
    dist = sqrt(center[0]**2+center[1]**2+center[2]**2)
    return dist, err, sqrt(var/n)*1.e6, mask == full


@njit
def chord_gap2(s, nxt, gap2):
    """Closest pair on linear within-step paths, including between samples."""
    for i in range(len(s)):
        for j in range(i):
            x,y,z = s[i,0]-s[j,0], s[i,1]-s[j,1], s[i,2]-s[j,2]
            a = nxt[i,0]-nxt[j,0]-x
            b = nxt[i,1]-nxt[j,1]-y
            c = nxt[i,2]-nxt[j,2]-z
            u = min(1.,max(0.,-(a*x+b*y+c*z)/max(a*a+b*b+c*c,1.e-30)))
            gap2 = min(gap2,(x+u*a)**2+(y+u*b)**2+(z+u*c)**2)
    return gap2


FIELDS = ('peak_m','end_m','radial_m','along_m','normal_m','first_exit_s',
          'first_return_s','outside_s','gap_m','nearest_err_m','speed_rms_um_s',
          'disconnect_s','first_group_loss_s','peak_reserved','shadow_s',
          'total_tx_J','peak_shadow','outside_count','saturation_s',
          'day_steering_J','day_along_um_s')


@njit(nogil=True)
def integrate(s, coeff, active, pr, trim, h, times):
    n = len(s)
    cmd, optical, cross = (np.empty((n,3)),np.empty((n,3)),np.empty((n,3)))
    tx, nearest, weights = np.empty(n), np.empty(n), np.empty(n)
    ratio, irradiance = np.empty(n), np.empty(n)
    graph, center = np.empty(n,np.int64), np.empty(6)
    k1,k2,k3,k4,buf = (np.empty_like(s),np.empty_like(s),np.empty_like(s),
                        np.empty_like(s),np.empty_like(s))
    scores = np.empty((2,len(FIELDS)))
    log = np.empty((len(times)+3,n,11))
    grading = np.empty((len(times)+3,7))
    index = planned = 0
    gap2 = 1.e60
    saturated_s = steering_day = along_day = tx_roundoff = 0.
    loss = first = back = -1.
    outside = disconnected = shadow = exits = 0.
    was_out = False
    max_d = max_e = max_v = peak = max_shade = total_tx = 0.
    for tick in range(END//h+1):
        t = tick*h
        duty,sat,steering = control(s,coeff,active,pr,trim,cmd,tx,nearest,weights,graph,
                       cross,ratio,irradiance)
        sun.derivatives(s,ratio,A0,OMEGA,GM,pr,cmd,k1,optical)
        dist,err,speed,connected = observe(s,graph,nearest,center)
        assert np.isfinite(dist+err+speed+duty) and duty <= .23+1.e-12
        peak = max(peak,duty)
        max_d = max(max_d,dist)
        shade = 1.-np.min(ratio)
        max_shade = max(max_shade,shade)
        out = dist > BOUND
        if out and not was_out:
            exits += 1
            if first < 0:
                first = t
        if was_out and not out and back < 0:
            back = t
        was_out = out
        gap2 = min(gap2,np.min(nearest)**2)
        if t >= DAY:
            max_e = max(max_e,err)
            max_v = max(max_v,speed)
        if loss < 0 and (gap2 < SAFE**2 or
                         (t >= DAY and (err>1.25 or speed>30. or not connected))):
            loss = t
        scheduled = planned<len(times) and t==times[planned]
        if scheduled:
            planned += 1
        if scheduled or (len(times)>0 and (t==first or t==back or t==loss)):
            grading[index,6] = t
            for i in range(n):
                for k in range(6):
                    log[index,i,k] = s[i,k]-center[k]
                log[index,i,6] = tx[i]
                for k in range(3):
                    log[index,i,8+k] = optical[i,k]*MASS*1.e9
            grading[index,0:3] = center[:3]
            grading[index,3:6] = (dist,err,speed)
            index += 1
        if t==DAY:
            along_day = center[4]*1.e6
        if t==YEAR or t==END:
            slot = 0 if t==YEAR else 1
            scores[slot,:] = (max_d,dist,center[0],center[1],center[2],
                first,back,outside,sqrt(gap2),max_e,max_v,disconnected,
                loss,peak,shadow,total_tx,max_shade,exits,saturated_s,steering_day,along_day)
        if t == END:
            break
        if out:
            outside += h
        if t>=DAY and not connected:
            disconnected += h
        if shade>1.e-12:
            shadow += h
        # Compensate the rounding drift of up to 631,152 transmit cycles.
        add = np.sum(tx)*h-tx_roundoff
        new_total = total_tx+add
        tx_roundoff = (new_total-total_tx)-add
        total_tx = new_total
        if sat:
            saturated_s += h
        if t<DAY:
            steering_day += steering*h
        sun.advance(s,ratio,A0,OMEGA,GM,pr,cmd,h,k1,k2,k3,k4,buf,optical)
        gap2 = chord_gap2(s,buf,gap2)
        s,buf = buf,s
    assert planned==len(times)
    return scores, log[:index], grading[:index]


def unit_checks():
    """Static analytic checks, independent of the inherited coefficients."""
    assert np.isclose(core.P0,WATTS,rtol=1.e-14)
    s = np.zeros((1,6))
    ds = np.empty_like(s)
    cmd = np.zeros((1,3))
    opt = np.empty_like(cmd)
    for pr in (False,True):
        cmd[0,1] = OMEGA*AU/C if pr else 0.
        sun.derivatives(s,np.ones(1),A0,OMEGA,GM,pr,cmd,ds,opt)
        assert np.max(np.abs(ds)) < 1.e-24
        assert abs(opt[0,0]-A0) < 1.e-20
    # Three aligned panels, second hidden by first, third half visible.
    p = np.array([[0.,0.,0.],[0.,0.,6.],[sun.SIDE*.5,0.,12.]])
    power = np.empty(3)
    project(p,power)
    assert np.allclose(power/WATTS,[1.,0.,.5])
    # One pair, no photon clipping. Their requested transverse forces cancel.
    pair = np.zeros((2,6))
    pair[1,2] = 7.
    cmd = np.empty((2,3))
    tx, nearest, weights = np.empty(2), np.empty(2), np.empty(2)
    graph, cross = np.empty(2,dtype=np.int64), np.empty_like(cmd)
    ratio, irradiance = np.empty(2), np.empty(2)
    args = (cmd,tx,nearest,weights,graph,cross,ratio,irradiance)
    control(pair,core.BASE,True,False,False,*args)
    assert cmd[0,2]>0. and abs(cmd[0,2]+cmd[1,2])<1.e-15
    assert np.all(tx==WATT) and np.all(graph==3)
    control(pair,core.BASE,False,False,False,*args)
    assert np.all(cmd==0.) and np.all(tx==0.)
    pair[1,2] = RANGE+.01
    control(pair,core.BASE,True,False,False,*args)
    assert np.all(cmd==0.) and np.all(graph==[1,2])
    pair[1,2],pair[1,3] = 7., 1.
    peak,sat,steering = control(pair,core.BASE,True,True,True,*args)
    assert peak<=.23 and sat and np.allclose(np.abs(cmd).sum(axis=1),ALLOC)
    assert abs(steering-irradiance.sum()*ALLOC*WATTS)<1.e-12
    assert chord_gap2(pair,-pair,100.)==0.


def sample_times(h):
    # Common times in all eight replays. Include acquisition and annual boundaries.
    times = [0,3600,10800,21600,43200,DAY,2*DAY,7*DAY]
    return np.unique(np.array(times+[round(i*YEAR/20/h)*h for i in range(1,61)],
                              dtype=np.int64))


def trial(key,seed,h,policy):
    source,pr,trim,dv,_ = POLICIES[key]
    p,v,*_ = scatter(seed)
    v[:,1] += dv
    times = sample_times(h) if h==sun.DT else np.empty(0,dtype=np.int64)
    result,log,grading = integrate(np.column_stack((p,v)),policy,source!=0,pr,trim,h,times)
    rows = []
    for years,values in zip((1,3),result):
        r = dict(policy=key,seed=seed,step_s=h,years=years,source=source,
                 pr=pr,trim=trim,dv_m_s=dv,**dict(zip(FIELDS,values.tolist())))
        r['group_ok'] = r['first_group_loss_s']<0
        r['orbit_ok'] = r['first_exit_s']<0
        r['passed'] = r['group_ok'] and r['orbit_ok']
        r['contact_bound'] = r['gap_m']<=sun.CONTACT
        assert r['orbit_ok']==(r['peak_m']<=BOUND)
        assert not r['group_ok'] or (r['gap_m']>=SAFE and r['nearest_err_m']<=1.25 and
                                     r['speed_rms_um_s']<=30. and r['disconnect_s']==0.)
        assert abs(r['total_tx_J'])<=len(p)*WATT*years*YEAR+1.e-6
        rows.append(r)
    return rows,(grading[:,6],log,grading)



def replay(row,history,summary):
    times,log,grading = history
    frames = []
    for t,record,meta in zip(times,log,grading):
        x,y,z = meta[:3]/AU
        c,s = cos(OMEGA*t),sin(OMEGA*t)
        orb = [(1.+x)*c-y*s,(1.+x)*s+y*c,z]
        note = f"最近接のずれ {meta[4]:.3g} m · 速度差 RMS {meta[5]:.3g} µm/s"
        frame = core.frame(record,t,meta[3]*.001,note)
        # The velocity arrows are relative to the rotating school centre.
        frame.update(orb=orb,stars=[[0,0,0]],q=[[0,.70710678,0,.70710678]]*8,
                     n=[[1,0,0]]*8)
        frames.append(frame)
    source,pr,trim,dv,label = POLICIES[row['policy']]
    desc = (f'SW{source} の局所則を凍結。' if source else '送受信と間隔調整を停止。')
    if source==43:
        desc += '低応答の補正を公称応答 100% の機体に転用し、過補正の有無を調べる。'
    if pr:
        desc += '光圧の速度依存を含む。'
        desc += '抵抗を公称値で事前補償。' if trim else '抵抗の補償なし。'
    else:
        desc += '光圧の速度依存を省略した対照。'
    if dv:
        desc += '全機の公転速度に +0.7 mm/s。'
    desc += f"目標位置の入力なし。太陽への正対を仮定。共通の初期値 {row['seed']}。"
    reason = ('重心は 3 年間圏内' if row['orbit_ok'] else
              f"{row['first_exit_s']/DAY:.2f} 日に重心が初離脱")
    reason += ('。群れを維持' if row['group_ok'] else
               f"。{row['first_group_loss_s']/DAY:.2f} 日に群れの基準外")
    stats = {'3 年間の両条件達成':f"{summary['passed']} / {len(SEEDS)}",
             '群れの維持':f"{summary['group_ok']} / {len(SEEDS)}",
             '重心の維持':f"{summary['orbit_ok']} / {len(SEEDS)}",
             '表示例の最大偏差':f"{row['peak_m']*.001:.5g} km",
             '終点の公転方向偏差':f"{row['along_m']*.001:+.5g} km",
             '最小間隔':f"{row['gap_m']:.4g} m",
             '初日の並進用出射':f"{row['day_steering_J']:.4g} J"}
    return dict(key='sun-'+row['policy'],label='三軸交差 / '+label,shape='cross3',
                side=25,grams=7.5,threshold=100.,beam=[1,0,0],description=desc,
                criterion='3 年間、重心は移動目標の 100 km 以内、間隔は 2.5 m 以上。'
                          '24 時間後から全機が連結圏内、各機の最近接距離 6 ± 1.25 m、速度差 RMS 30 µm/s 以下。',
                coords='位置と速度は回転枠の重心基準。X は太陽から外向き、Y は公転方向、Z は軌道面の法線。目標は中立光圧込みの 1 au 円運動。',
                passed=row['passed'],reason=reason,stats=stats,frames=frames)


def save(out,name,rows):
    with (out/('sun-'+name+'.csv')).open('w',encoding='utf-8',newline='') as f:
        writer = csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        writer.writeheader()
        writer.writerows(rows)


def counts(rows):
    output = []
    for key in POLICIES:
        for years in (1,3):
            subset = [r for r in rows if r['policy']==key and r['years']==years]
            exits = [r['first_exit_s']/DAY for r in subset if not r['orbit_ok']]
            output.append(dict(policy=key,years=years,step_s=subset[0]['step_s'],
                trials=len(subset),group_ok=sum(r['group_ok'] for r in subset),
                orbit_ok=sum(r['orbit_ok'] for r in subset),
                passed=sum(r['passed'] for r in subset),
                earliest_exit_day=min(exits) if exits else '',
                median_peak_km=np.median([r['peak_m'] for r in subset])/1000.,
                max_peak_km=max(r['peak_m'] for r in subset)/1000.,
                min_gap_m=min(r['gap_m'] for r in subset),
                saturated_trials=sum(r['saturation_s']>0 for r in subset),
                median_day_steering_J=np.median([r['day_steering_J'] for r in subset]),
                shaded_trials=sum(r['shadow_s']>0 for r in subset),
                contact_bounds=sum(r['contact_bound'] for r in subset)))
    return output


def compare(coarse,fine):
    assert (coarse['seed'],coarse['years'],coarse['policy']) == (
        fine['seed'],fine['years'],fine['policy'])
    key = {k:coarse[k] for k in ('policy','seed','years')}
    return dict(**key,coarse_s=coarse['step_s'],fine_s=fine['step_s'],
                group_changed=coarse['group_ok']!=fine['group_ok'],
                orbit_changed=coarse['orbit_ok']!=fine['orbit_ok'],
                verdict_changed=coarse['passed']!=fine['passed'],
                abs_peak_delta_m=abs(coarse['peak_m']-fine['peak_m']),
                abs_gap_delta_m=abs(coarse['gap_m']-fine['gap_m']),
                coarse_exit_s=coarse['first_exit_s'],fine_exit_s=fine['first_exit_s'])


def run(out=HERE):
    out = Path(out)
    inherited = np.array(json.loads((out/'inherited.json').read_bytes())['params'],float)
    assert inherited.shape==(5,) and np.all(np.isfinite(inherited)) and min(inherited)>0.
    unit_checks()
    trials,steps,summary = [],[],[]
    history = {}
    for step in (sun.DT,sun.DT//2):
        jobs = [(key,seed,step,inherited if spec[0]==43 else core.BASE)
                for key,spec in POLICIES.items() for seed in SEEDS]
        print('SW44',step,'seconds,',len(jobs),'three-year trials',flush=True)
        with ThreadPoolExecutor(max_workers=6) as pool:
            batch = list(pool.map(lambda j: trial(*j),jobs))
        rows = [row for outputs,_ in batch for row in outputs]
        if step==sun.DT:
            history = {(key,seed):(outputs[-1],frames)
                       for (key,seed,*_), (outputs,frames) in zip(jobs,batch)}
        else:
            steps = [compare(a,b) for a,b in zip(trials,rows)]
            save(out,'steps',steps)
        trials.extend(rows)
        summary.extend(counts(rows))
        save(out,'trials',trials)
        save(out,'summary',summary)
    # Prefer a matched contrast for illustration. Counts always use all seeds.
    show = SEEDS[0]
    for seed in SEEDS:
        drag = history['drag43',seed][0]
        if drag['group_ok'] and not drag['orbit_ok'] and history['trim43',seed][0]['passed']:
            show = seed
            break
    cases = []
    for key in POLICIES:
        totals = next(r for r in summary if r['step_s']==sun.DT and
                      r['policy']==key and r['years']==3)
        cases.append(replay(*history[key,show],totals))
    stages = [dict(id=44,name='群れの太陽周回',metric='目標から重心まで',unit='km',cases=cases)]
    size = len(json.dumps(stages,ensure_ascii=False,allow_nan=False,separators=(',',':')).encode())
    print('SW44 replay',show,size,'bytes. Changes in verdict',sum(r['verdict_changed']
          for r in steps),'of',len(steps),flush=True)
    return stages


if __name__=='__main__':
    import argparse
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--selfcheck',action='store_true',help='Static checks only')
    parser.add_argument('--out',type=Path,default=HERE,help='Directory with inherited.json')
    args = parser.parse_args()
    if args.selfcheck:
        unit_checks()
        print('SW44 static checks passed')
    else:
        run(args.out)
