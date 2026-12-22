"""SW21: loss of a drifting beacon and a three-axis spare taking its place.

Only the reserve actuates. All objects coast in the frame following neutral
solar pressure on a 10 g plate. SI internally. No collision resolution.
"""
from itertools import product
from pathlib import Path
import argparse
import csv
import sys
import numpy as np

HERE = Path(__file__).resolve().parent
sys.path.insert(1,str(HERE.parent/'formation'))
sys.path.insert(2,str(HERE.parent/'swarm'))
from solar import BASE, MASS, CONTACT, envelope
from links import graph, pairs, largest

FAIL, PERIOD, TIMEOUT = 3600,300,300
DURATION, MOVE = 14*3600,9*3600
SAFETY, MARGIN = 2.5,.15
OLD, SPARE = 8,9
GOAL = np.array([1.1,.4,.7])
PARK = np.array([-6.9,-2.8,-1.4])
DELTA = GOAL-PARK
FORWARD = DELTA/np.linalg.norm(DELTA)
LEFT = np.cross([0.,0.,1.],FORWARD)
LEFT /= np.linalg.norm(LEFT)
BOX = np.array(list(product((-4.5,4.5),repeat=3)))
BOX[:,0] += BOX[:,2]/9.  # stagger the two decks
SLOTS = np.vstack((BOX,GOAL,PARK))
I,J = np.triu_indices(len(SLOTS),1)
ROUTES = ((0.,'直行'),(4.,'左へ迂回'),(-4.,'右へ迂回'))
CASES = (
    ('direct','すぐに直行','active',False,.23,.22),
    ('avoid','予測して迂回','active',True,.23,.22),
    ('light','反射光で引継ぎ','passive',True,.23,.22),
    ('still','停止機が残る','active',True,0.,0.),
    ('blind','通信なし','off',True,.23,.22),
)


def velocity(speed,angle):
    """Initial and coasting velocity in the common accelerating frame."""
    return speed*.001*(-np.cos(angle)*FORWARD+np.sin(angle)*LEFT)


def monitor(mode,v):
    """Spare only sees packets from the guide until they cease."""
    last = None
    for t in range(0,FAIL+3*PERIOD,PERIOD):
        p = SLOTS.copy()
        p[OLD] += (t-FAIL)*v
        alive = np.ones(10,bool)
        alive[OLD] = t<FAIL
        g = graph(p,alive,mode)
        if g[OLD,SPARE]>0 and g[SPARE,OLD]>0:
            last = t, p[OLD]-PARK, v.copy()
        elif last is not None and t-last[0]>TIMEOUT:
            return t,last
    return -1,None


def path(t,begin,bow):
    """Zero-order hold of analytically differentiated smooth paths.

    Position template s=10z^3-15z^4+6z^5, bow=64 z^3(1-z)^3.
    Command is sampled at each interval midpoint. No state resets.
    """
    dt = t[1]-t[0]
    a = np.zeros((len(t),3))
    if begin>=0:
        u = np.clip((t[:-1]+dt/2-begin)/MOVE,0.,1.)
        dd = 60*u*(1-u)*(1-2*u)
        arc = 384*u*(1-u)*(1-5*u+5*u*u)
        a[:-1] = (dd[:,None]*DELTA+bow*arc[:,None]*LEFT)/MOVE**2
    lo,hi,side = envelope()
    ratio = np.maximum(np.abs(a[:,:2]).sum(axis=1)/side,np.maximum(a[:,2]/hi,a[:,2]/lo))
    # Preserve direction if either available switching area runs out.
    a /= np.maximum(1.,ratio[:,None])
    v = np.zeros_like(a)
    v[1:] = np.cumsum(a[:-1]*dt,axis=0)
    p = np.empty_like(a)
    p[0] = PARK
    p[1:] = PARK + np.cumsum((v[1:]+v[:-1])*(.5*dt),axis=0)
    return p,v,a,float(ratio.max())


def lower_gap(p0,p1,a,dt):
    """Minimum distance on a swept chord minus a bound for its curvature."""
    dr = p1-p0
    f = np.clip(-np.sum(p0*dr,axis=-1)/np.maximum(1.e-30,np.sum(dr*dr,axis=-1)),0.,1.)
    dist = np.linalg.norm(p0+dr*f[...,None],axis=-1)
    return np.maximum(0.,dist-np.linalg.norm(a,axis=-1)*dt**2/8)


def decide(mode,v,predict):
    begin,packet = monitor(mode,v)
    if packet is None:
        return -1,None,-1.
    if not predict:
        return begin,0.,-1.
    # A previous bearing, range and velocity estimate, plus the known box
    # geometry. No read of the failed beacon's actual path after signal loss.
    stamp,observed,slope = packet
    t = np.arange(begin,DURATION+1,PERIOD)
    expected = np.broadcast_to(SLOTS[:SPARE]-PARK,(len(t),SPARE,3)).copy()
    expected[:,OLD] = observed+(t-stamp)[:,None]*slope
    candidates = []
    for bow,_ in ROUTES:
        pos,_,a,_=path(t,begin,bow)
        sep = pos[:,None,:]-PARK-expected
        gap = float(lower_gap(sep[:-1],sep[1:],a[:-1,None,:],PERIOD).min())
        if bow==0 and gap>=SAFETY+MARGIN:
            return begin,bow,gap
        candidates.append((gap,bow))
    gap,bow=max(candidates)
    return begin,bow if gap>=SAFETY+MARGIN else None,gap


def simulate(mode,predict,speed,angle,dt=60,record=False):
    assert PERIOD%dt==0 and DURATION%dt==0
    drift = velocity(speed,angle)
    begin,bow,forecast = decide(mode,drift,predict)
    moved = bow is not None
    t = np.arange(0,DURATION+1,dt)
    p = np.broadcast_to(SLOTS,(len(t),10,3)).copy()
    v = np.zeros_like(p)
    a = np.zeros_like(p)
    p[:,OLD] = GOAL+(t-FAIL)[:,None]*drift
    v[:,OLD] = drift
    p[:,SPARE],v[:,SPARE],a[:,SPARE],usage = path(t,begin if moved else -1,bow or 0.)
    # Every pair including disabled hardware, every interval.
    delta = p[:,I,:]-p[:,J,:]
    da = a[:-1,I,:]-a[:-1,J,:]
    gaps = lower_gap(delta[:-1],delta[1:],da,dt)
    idx,k = np.unravel_index(gaps.argmin(),gaps.shape)
    gap = float(gaps[idx,k])
    err = np.linalg.norm(p[:,SPARE]-GOAL,axis=1)
    tail = float(np.max(err[t>=DURATION-7200]))
    live = np.ones((len(t),10),bool)
    live[t>=FAIL,OLD] = False
    # Electrical continuity of role is checked at each post-arrival heartbeat.
    connected = min(largest(graph(p[i],live[i],mode),live[i])
                    for i in np.flatnonzero((t>=DURATION-7200)&(t%PERIOD==0)))
    assigned = moved and tail<=.1 and connected==9
    ok = assigned and gap>=SAFETY
    route = dict(ROUTES)[bow] if moved else ('保留' if begin>=0 else '未検出')
    row = dict(mode=mode,forecast=int(predict),drift_mm_s=speed,angle_rad=angle,dt_s=dt,
               timeout_s=begin,route=route,estimate_m=forecast,
               min_clearance_m=gap,interval_start_s=int(t[idx]),body_a=int(I[k]+1),body_b=int(J[k]+1),
               contact_alert=int(gap<CONTACT),unsafe=int(gap<SAFETY),role_ok=int(assigned),
               end_error_m=float(err[-1]),late_max_error_m=tail,min_network=connected,
               peak_requested_fraction=usage,passed=int(ok))
    if not record:
        return row
    lo,hi,side=envelope()
    assert np.min(a[:,:,2])>=lo and np.max(a[:,:,2])<=hi
    assert np.max(np.abs(a[:,:,:2]).sum(axis=2))<=side
    full = a*MASS
    full[:,:,2] += BASE
    assert np.min(full[:,:,2])>0.
    assert np.allclose(v[1:]-v[:-1],dt*a[:-1],atol=1.e-16)
    assert np.allclose(p[1:]-p[:-1],(v[1:]+v[:-1])*(.5*dt),atol=1.e-13)
    frames=[]
    record_at=set(range(0,DURATION+1,600)) | {FAIL-PERIOD,FAIL,FAIL+PERIOD,FAIL+PERIOD+MOVE}
    record_at.add(int(t[idx]))
    for z in sorted(record_at):
        i=z//dt
        g=graph(p[i],live[i],mode)
        guide=OLD if z<FAIL else (SPARE if moved and z>=begin else -1)
        slots=SLOTS.copy()
        if guide==SPARE:
            slots[SPARE]=GOAL
        if z<FAIL:
            note='9号が測位中'
        elif z<FAIL+PERIOD:
            note='9号の通信が停止'
        elif not moved:
            note='停止機が占有・交代保留' if begin>=0 else '通信履歴なし・待機'
        elif z<begin+MOVE:
            note='10号が担当・'+route
        else:
            note='10号の位置を確認'
        current=float(np.linalg.norm(delta[i],axis=1).min())
        frames.append(dict(t=z,p=p[i].round(6).tolist(),v=(v[i]*1000).round(7).tolist(),
                           force=(full[i]*1.e9).round(7).tolist(),alive=live[i].tolist(),
                           links=pairs(g),value=round(current,6),note=note,guide=guide,
                           slots=slots.round(5).tolist()))
    return row,frames



def save(out,name,rows):
    with (Path(out)/name).open('w',encoding='utf8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)


def paired(row,fine):
    return dict(**row,half_dt_s=fine['dt_s'],half_dt_min_clearance_m=fine['min_clearance_m'],
                half_dt_end_error_m=fine['end_error_m'],half_dt_passed=fine['passed'],
                half_dt_contact=fine['contact_alert'],half_dt_unsafe=fine['unsafe'])


def run(out=HERE):
    out=Path(out)
    out.mkdir(parents=True,exist_ok=True)
    stage=dict(id=21,code='SW21',name='測位の交代',metric='最短間隔',unit='m',
               description='9号が1時間で通信を停止。10号は最後の信号から位置を予測し、9時間かけて交代位置へ。停止した機体も残ります。',
               criterion='全14時間の間隔が2.5 m以上。最後の2時間は10号が担当し、目標から10 cm以内で稼働9体が通信でつながること。',cases=[])
    rows=[]
    for key,label,*args in CASES:
        a,frames=simulate(*args,record=True)
        rows.append(dict(key=key,**paired(a,simulate(*args,dt=30))))
        if a['contact_alert']:
            reason='外接球の接触警告'
        elif a['timeout_s']<0:
            reason='受信履歴なし・交代できず'
        elif a['route']=='保留':
            reason='停止機が目標位置を占有'
        elif a['unsafe']:
            reason='交代中に安全間隔を割った'
        else:
            reason='迂回して10号が交代'
        stats={'経路':a['route'],'最短間隔':f"{a['min_clearance_m']:.3f} m",
               '終点の誤差':f"{a['end_error_m']*1000:.2f} mm",
               '終盤の接続':f"{a['min_network']} / 9 体"}
        stage['cases'].append(dict(key=key,label=label,passed=bool(a['passed']),reason=reason,
                                   stats=stats,frames=frames))
    save(out,'avoid.csv',rows)
    stress=[]
    for seed in range(62100,62124):
        rng=np.random.default_rng(seed)
        speed=float(rng.uniform(.075,.365))
        angle=float(rng.uniform(-.68,.68))
        for mode in ('passive','active'):
            for predict in (False,True):
                args=(mode,predict,speed,angle)
                stress.append(dict(seed=seed,**paired(simulate(*args),simulate(*args,dt=30))))
    save(out,'avoid-stress.csv',stress)
    return stage


def check():
    assert np.isclose(np.linalg.norm(velocity(.23,.22)),.00023)
    assert monitor('off',np.zeros(3))[1] is None
    results={}
    for key,_,*args in CASES:
        a,f=simulate(*args,record=True)
        b=simulate(*args,dt=30)
        assert a['passed']==b['passed']==int(key in ('avoid','light'))
        assert a['peak_requested_fraction']<=1.
        assert f[0]['t']==0 and f[-1]['t']==DURATION
        assert all(ff['alive'][OLD]==(ff['t']<FAIL) for ff in f)
        assert all(ff['guide']==(-1 if ff['t']>=FAIL else OLD)
                   for ff in f if ff['t']<FAIL+PERIOD or key in ('still','blind'))
        if key in ('avoid','light'):
            assert a['timeout_s']==FAIL+PERIOD
            assert all(ff['guide']==SPARE for ff in f if ff['t']>=FAIL+PERIOD)
            # Camera positions in metres, relative to a moving non-thrusting reference.
            axes=np.array([ff['p'][SPARE] for ff in f])
            assert np.min(np.ptp(axes,axis=0))>2.
        if key=='blind':
            assert not any(ff['links'] for ff in f)
        results[key]=a
    assert results['avoid']['min_clearance_m']>results['direct']['min_clearance_m']
    assert results['still']['route']=='保留' and not results['still']['unsafe']
    assert simulate('active',False,0.,0.)['contact_alert']
    assert lower_gap(np.array([1.,2.,3.]),np.array([-1.,-2.,-3.]),np.zeros(3),1.)==0.
    return True


if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('--out',type=Path,default=HERE)
    check()
    for c in run(parser.parse_args().out)['cases']:
        print(c['label'],c['passed'],c['stats'])
