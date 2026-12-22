"""SW24. Five sails, local ranges and rates, no assigned slots for evolution."""
from pathlib import Path
from math import sqrt
import csv, sys, json, hashlib
import numpy as np
from numba import njit

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent/'volume'))
import heritage, shapes

G0, G1 = shapes.POLICY['active']
LINK = shapes.limits('active')
LO, HI, SIDE = shapes.BOUNDS
NEUTRAL = shapes.solar.BASE/shapes.solar.MASS
DAMPING = heritage.branch(heritage.RELEASE, 2)[1]
END = 48*3600
TRAIN = range(72400,72408)
PILOT = range(92400,92424)
HELD = range(82400,82432)
# Scales for spring, dissipation, range gate in metres, response to illumination loss.
BASE = np.array([1.,1.,12.,0.])
SLOTS = np.array([[0., 9./sqrt(3),0.],[-4.5,-4.5/sqrt(3),0.],[4.5,-4.5/sqrt(3),0.],
                  [0.,0.,sqrt(54.)],[0.,0.,-sqrt(54.)]])


def initial(seed, env):
    rng = np.random.default_rng(seed)
    q, _ = np.linalg.qr(rng.normal(size=(3,3)))
    slots = SLOTS@q
    p = .93*slots + rng.uniform(-1.4,1.4,(5,3))
    v = rng.uniform(-4.e-5,4.e-5,(5,3))
    eta = rng.uniform(.72,1.,5)
    lost = int(rng.integers(5)) if env in ('fault','both') else -1
    # An externally cast stripe, centred at an initial x coordinate. It stays
    # stationary in this frame; no instantaneous knowledge of future positions.
    cx = p[int(rng.integers(5)),0]
    dark = rng.uniform(.18,.65) if env in ('shadow','both') else 0.
    return slots, p-p.mean(0), v-v.mean(0), eta, lost, cx-p[:,0].mean(), dark


@njit(cache=True)
def solve(slots,p,v,eta,lost,cx,dark,g,assigned,step,record,damping,gated):
    n = len(p)
    stream = np.zeros(((END//1800+1) if record else 0,n,9))
    u = np.zeros_like(p)
    a = np.zeros_like(p)
    dp = np.zeros_like(p)
    power = np.ones(n)
    nlink = np.zeros(n)
    short = np.zeros(n,np.bool_)
    dead = -1
    closest = 1e12
    err = worst = fast = 0.
    peak_mom = 0.
    shadow_seconds = 0.
    for k in range(END//step+1):
        t = step*k
        if t == 4*3600: dead = lost
        u[:,:] = 0.
        nlink[:] = 0
        for i in range(n):
            # 5 cm square aperture crossing the edge of an attenuating band.
            cover = max(0., min(1., (1.025-abs(p[i,0]-cx))/.05))
            power[i] = 1.-dark*cover if 21600<=t<23400 else 1.
            if power[i] < 1.: shadow_seconds += step
        if gated:
            # Count only mutually audible neighbours. No knowledge of who failed.
            for i in range(n):
                count=0
                for j in range(n):
                    if j!=i and dead!=j and dead!=i and sum3(p,i,j)<=LINK**2*min(power[i],power[j]):count+=1
                short[i]=count>=4
        for i in range(n):
            for j in range(i):
                if dead==i or dead==j: continue
                d = sqrt(sum3(p,i,j))
                if d>LINK*sqrt(min(power[i],power[j])):continue
                # Only the assigned control has access to slots or vertex IDs.
                w = 1. if assigned else min(1.,max(0.,g[2]+.5-d))
                wi = min(1.,max(0.,12.5-d)) if short[i] else w
                wj = min(1.,max(0.,12.5-d)) if short[j] else w
                if wi+wj==0.:continue
                nlink[i]+=wi
                nlink[j]+=wj
                for r in range(3):
                    delta=p[j,r]-p[i,r]
                    pos = delta-(slots[j,r]-slots[i,r]) if assigned else delta*(1.-9./max(d,1.e-8))
                    rate=v[j,r]-v[i,r]
                    spring=G0*pos/10.
                    brake=(G1+(damping if r==2 else 0.))*rate/.0005
                    cmd=g[0]*spring+g[1]*brake
                    u[i,r]+=(spring+brake if short[i] else cmd)*wi
                    u[j,r]-=(spring+brake if short[j] else cmd)*wj
        for i in range(n):
            w=max(1.,nlink[i])
            scale = max(w,abs(u[i,0])+abs(u[i,1]))
            z = min(-LO,HI)*u[i,2]/w + (0. if short[i] else g[3])*NEUTRAL*(1.-power[i])
            a[i,0]=eta[i]*power[i]*SIDE*u[i,0]/scale
            a[i,1]=eta[i]*power[i]*SIDE*u[i,1]/scale
            a[i,2]=(power[i]-1.)*NEUTRAL
            if i!=dead:a[i,2]+=eta[i]*power[i]*min(HI,max(LO,z))
            flux = power[i]*1361.*.0025/(299792458.*.01)
            peak_mom=max(peak_mom,sqrt(a[i,0]**2+a[i,1]**2+(flux-NEUTRAL-a[i,2])**2)/flux)
            for r in range(3):
                dp[i,r] = step*(v[i,r]+.5*step*a[i,r])
        if t>=END-3600 or (record and t%1800==0):
            err, speed = grade(p,v,dead)
            if t>=END-3600:
                worst=max(worst,err)
                fast=max(fast,speed)
        if record and t%1800==0:
            for i in range(n):
                stream[t//1800,i,:3]=p[i]
                stream[t//1800,i,3:6]=a[i]
                stream[t//1800,i,6]=power[i]
                stream[t//1800,i,7]=1. if i!=dead else 0.
                stream[t//1800,i,8]=err
        if t==END:break
        for i in range(n):
            for j in range(i):
                dot=0.
                for r in range(3): dot+=(p[j,r]-p[i,r])*(dp[j,r]-dp[i,r])
                s=min(1.,max(0.,-dot/max(sum3(dp,i,j),1.e-30)))
                d2=0.
                for r in range(3): d2+=(p[j,r]-p[i,r]+s*(dp[j,r]-dp[i,r]))**2
                closest=min(closest,d2)
        for i in range(n):
            for r in range(3):
                p[i,r]+=dp[i,r]
                v[i,r]+=a[i,r]*step
    # Upper bound on the two chord-to-arc displacements combined.
    gap=sqrt(closest)-sqrt((NEUTRAL+HI)**2+SIDE**2)*step**2/4
    return worst,fast,gap,peak_mom,shadow_seconds,stream


@njit(cache=True)
def sum3(p,i,j):
    return (p[i,0]-p[j,0])**2+(p[i,1]-p[j,1])**2+(p[i,2]-p[j,2])**2


@njit(cache=True)
def grade(p,v,dead):
    # Scoring only. Every survivor must have 3 near neighbours at the chosen distance.
    err = speed=0.
    for i in range(len(p)):
        if i==dead:continue
        distances=np.full(len(p),1.e20)
        for j in range(len(p)):
            if j==dead or i==j: continue
            distances[j]=sqrt(sum3(p,i,j))
            speed=max(speed,sqrt(sum3(v,i,j))*1.e3)
        distances.sort()
        for r in range(3):err=max(err,abs(distances[r]-9.))
    return err,speed


def trial(seed,env,genes,assigned=False,step=60,record=False,gated=False):
    args=initial(seed,env)
    e,d,gap,mom,sh,stream=solve(*args,genes,assigned,step,record,DAMPING,gated)
    assert mom < .8*.99 and np.isfinite(e+d+gap)
    result = dict(seed=seed,environment=env,failed_node=args[4]+1,opacity=args[-1],shade_body_s=sh,
                  gap_m=gap,tail_error_m=e,tail_speed_mm_s=d,output_momentum_ratio=mom,
                  passed=int(e<=.75 and d<=.05 and gap>=2.5))
    return result,stream


def evolve():
    rng=np.random.default_rng(2408)
    lo=np.array([.3,.35,10.,0.])
    hi=np.array([2.,2.,19.,1.4])
    pop=rng.uniform(lo,hi,(10,4))
    pop[0] = BASE
    log=[]
    for generation in range(6):
        losses=[]
        for j,genes in enumerate(pop):
            reports=[trial(s,('clean','fault','shadow','both')[s%4],genes)[0] for s in TRAIN]
            score=[min(12.,r['tail_error_m'])+10.*min(.5,r['tail_speed_mm_s'])+
                   3.*(1-r['passed'])+5.*max(0.,2.5-r['gap_m']) for r in reports]
            losses.append(float(np.mean(score)+.35*max(score)))
            log.append(dict(generation=generation,index=j,**dict(zip(('position','rate','range_m','shade'),genes)),
                        score=losses[-1],passes=sum(r['passed'] for r in reports)))
        elite=pop[np.argsort(losses,kind='stable')[:3]].copy()
        pop[:2]=elite[:2]
        for j in range(2,len(pop)):
            a,b=rng.integers(0,3,2)
            x=np.where(rng.random(4)<.5,elite[a],elite[b])
            pop[j]=np.clip(x+rng.normal(size=4)*.18*(hi-lo)/(generation+1)**.5,lo,hi)
    return elite[0], log

def check():
    heritage.audit()
    assert not set(TRAIN)&set(HELD) and not set(PILOT)&set(HELD)
    args=initial(72402,'clean')
    idx=np.array([4,2,3,0,1])
    other=tuple(v[idx] for v in args[:4])+args[4:]
    for gate in (False,True):
        a=solve(*args,BASE,False,60,True,DAMPING,gate)[-1]
        b=solve(*other,BASE,False,60,True,DAMPING,gate)[-1]
        assert np.max(np.abs(a[:,idx,:3]-b[:,:,:3]))<1.e-8
    # No contact, dark band or initial motion: all relative coordinates stay put.
    tiled=SLOTS*8
    z=solve(tiled,tiled.copy(),np.zeros_like(tiled),np.ones(5),-1,0.,0.,BASE,False,60,True,DAMPING,True)[-1]
    assert (z[:,:,:3]==tiled).all()


TAGS={'assigned':'担当あり','base':'担当なし・固定','evolved':'追加学習のみ','local':'近隣数で切替'}
ENVS={'clean':'通常','fault':'故障','shadow':'遮光帯','both':'故障＋遮光帯'}


def run(out):
    check()
    winner,log=evolve()
    shapes.save(out,'evolve-training.csv',log)
    root=heritage.digest(heritage.RELEASE/'v2.json')
    params = dict(parent=root,active_ks=G0,active_kd=G1,delta_kd_z=DAMPING,
        range_original=12,delta=winner.tolist(),restore_if_direct_neighbors=4,
        train=list(TRAIN),pilot=list(PILOT),validation=list(HELD))
    (out/'evolve-winner.json').write_text(json.dumps(params,indent=2)+'\n',encoding='utf8',newline='\n')
    def evaluate(s,env,kind,step=60,replay=False):
        return trial(s,env,BASE if kind in ('assigned','base') else winner,
                     kind=='assigned',step,replay,kind=='local')
    pilot=[]
    for env in ENVS:
        for name in ('assigned','base','evolved'):
            for seed in PILOT:
                row=evaluate(seed,env,name)[0]
                pilot.append(dict(policy=name,**row))
    shapes.save(out,'evolve-pilot.csv',pilot)
    rows=[]
    scores={}
    for env in ENVS:
        for name in TAGS:
            tests=[]
            for seed in HELD:
                a=evaluate(seed,env,name)[0]
                b=evaluate(seed,env,name,30)[0]
                row=dict(policy=name,**a,fine_pass=b['passed'],fine_error_m=b['tail_error_m'],
                         fine_gap_m=b['gap_m'],fine_speed_mm_s=b['tail_speed_mm_s'])
                rows.append(row)
                tests.append(row)
            scores[env,name]=sum(a['passed'] for a in tests)
            print(env,name,scores[env,name],sum(a['passed']!=a['fine_pass'] for a in tests),
                  sum(a['shade_body_s']>0 for a in tests),flush=True)
    shapes.save(out,'evolve-trials.csv',rows)
    cases=[]
    for idx,(env,name) in enumerate([('clean','assigned'),('clean','base'),('clean','evolved'),('clean','local'),
                     ('both','assigned'),('both','base'),('both','evolved'),('both','local'),('both','base'),('both','local')]):
        seed=82403 if idx>=8 else HELD[0]
        a,stream=evaluate(seed,env,name,replay=True)
        frames=[]
        for k,data in enumerate(stream):
            force=(data[:,3:6]+[0,0,NEUTRAL])*1.e7
            alive=data[:,7].astype(bool)
            graph=shapes.graph(data[:,:3],alive,'active',data[:,6])
            note='稼働 '+str(sum(alive))+' 体　最小受光率 '+str(round(min(data[:,6])*100))+'%'
            frames.append(dict(t=k*1800,value=round(float(data[0,8]),7),
                         p=data[:,:3].round(5).tolist(),alive=alive.tolist(),note=note,
                         links=shapes.pairs(graph),f=force.round(6).tolist()))
        ok=bool(a['passed'])
        reason='間隔・速度を維持' if ok else ('安全間隔不足' if a['gap_m']<2.5 else '間隔または速度が未収束')
        cases.append(dict(key=name+'-'+env+'-'+str(seed),label=('再試験 82403' if idx>=8 else ENVS[env])+' / '+TAGS[name],passed=ok,reason=reason,threshold=.75,
            description=('担当ありは頂点を指定。他は近くの相手との距離を9 mにする局所制御。切替は4体の信号が届くと固定版に戻る。'
                         '故障時も物体は残り、4時間で1体停止、6時間から30分間は幅2 mの減光帯を置く。通常は故障・帯ともなし。'),
            criterion='全期間2.5 m以上。最後の1時間は各稼働機から近い3体の距離が9±0.75 m、稼働機間の速度差が0.05 mm/s以内。',
            coords='中立光圧で加速する座標系。光は +Z。固定姿勢。',
            stats={'初期値':str(seed),'未学習の32条件':f'{scores[env,name]} / 32','最短間隔の下限':f"{a['gap_m']:.3f} m",
                   '終盤最大誤差':f"{a['tail_error_m']:.4f} m",
                   '終盤最大速度差':f"{a['tail_speed_mm_s']:.4f} mm/s"}, frames=frames))
    return [dict(id=24,name='担当を与えずに集まる',metric='近い3体との最大距離誤差',unit='m',cases=cases)]


if __name__=='__main__':
    import argparse
    cli=argparse.ArgumentParser()
    cli.add_argument('--out',type=Path,required=True)
    destination=cli.parse_args().out
    destination.mkdir(exist_ok=False,parents=True)
    run(destination)
