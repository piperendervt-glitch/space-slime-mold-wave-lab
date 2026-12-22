"""SW36. Evolve a local range and velocity rule. No target slots or global state."""
from team import (rxpower,APERTURE,DETECT,G,contact_load,step_attitude,load_net,
                  exposure,inertia,setup,C,SUN,SIDE,MASS,MOVE_SHARE,ARM_SHARE,
                  clean,save,blank,NAMES,shape_count,SHAPES)
from numba import njit
from math import sqrt,pi
import numpy as np
import json,hashlib

TIME=86400
WATT=.00025
RANGE=sqrt(WATT*APERTURE/(4*pi*DETECT))
D=6.
BASE=np.array([6.,7.e-9,7.e-9,6.e-5,10.5])
TRAIN=range(36000,36008)
HELD=range(36100,36132)
LABELS=['送信なし','手設定','学習後','速度合わせを外す','1 体が停止','送信電力 1/4','自由回転','受信強度のみ','信号から速度を推定','測定に ±0.1 dB の揺れ']
# Use a fixed physical distance range for the grader even with transmitters off.
@njit(cache=True)
def loop(kind,p,v,s,offset,w,policy,mode,h,log,seed):
    n=len(p)
    mass=MASS*(3 if kind==0 else 6)
    J=inertia(kind,SIDE,MASS)
    frames=np.zeros(((TIME//900+1 if log else 1),n,20))
    rest,repel,attract,align,reach=policy
    a=np.empty_like(p)
    cmd=np.empty_like(p)
    count=np.empty(n)
    tx=np.empty(n)
    power=np.empty(n)
    rx=np.empty(n)
    near=np.empty(n)
    # Modes 8 & 9 only see sampled range and bearing every 300 s.
    measured=np.zeros((n,n,3))
    rate=np.zeros((n,n,3))
    observed=np.full((n,n),-10000)
    if mode>=8:np.random.seed(seed+56000)
    flag=np.zeros(n,dtype=np.bool_)
    linked=np.empty((n,n),dtype=np.bool_)
    low=projected=1e9
    tail_error=speed_error=max_power=fraction=0.
    intact=True
    total_tx=total_rx=0.
    for tick in range(TIME//h+1):
        t=h*tick
        dead=0 if mode==4 and t>=21600 else -1
        live=n-(1 if dead>=0 else 0)
        a[:]=0.
        cmd[:]=0.
        count[:]=0.
        rx[:]=0.
        linked[:]=False
        near[:]=1e9
        vx=vy=vz=0.
        for i in range(n):
            power[i]=exposure(kind,s[i,:4],SIDE,SUN)[6] if mode==6 else SUN*SIDE**2
            tx[i]=min(.01*power[i],WATT*(.25 if mode==5 else 1.)) if mode and i!=dead else 0.
            if i!=dead:
                vx+=v[i,0]/live
                vy+=v[i,1]/live
                vz+=v[i,2]/live
        for i in range(n):
            for j in range(i):
                dx=p[j,0]-p[i,0]
                dy=p[j,1]-p[i,1]
                dz=p[j,2]-p[i,2]
                r2=dx*dx+dy*dy+dz*dz
                distance=sqrt(r2)
                projected=min(projected,sqrt(dx*dx+dy*dy))
                low=min(low,distance)
                grav=G*mass/max(r2,.05**2)**1.5
                for k in range(3):
                    g=grav*(p[j,k]-p[i,k])
                    a[i,k]+=g
                    a[j,k]-=g
                if i==dead or j==dead:continue
                near[i]=min(near[i],distance)
                near[j]=min(near[j],distance)
                if distance<=RANGE:
                    linked[i,j]=linked[j,i]=True
                received=rxpower(r2,min(tx[i],tx[j]))
                # Ideal identical, individually identifiable beacons, no external relay.
                if received<DETECT:continue
                rx[i]+=received
                rx[j]+=received
                # Range from known beacon power. Bearing and relative velocity
                # require a directional and time-resolved receiver, tested separately.
                r=sqrt(tx[i]*APERTURE/(4*pi*received))
                if mode>=8:
                    if t%300==0:
                        if mode==9:
                            # Bounded measurement error after demodulation, common to both ends.
                            r*=10**(-np.random.uniform(-.1,.1)/20.)
                        for k in range(3):
                            x=(p[j,k]-p[i,k])*r/max(distance,1.e-12)
                            if observed[i,j]==t-300:
                                rate[i,j,k]=.65*rate[i,j,k]+.35*(x-measured[i,j,k])/300.
                            else:rate[i,j,k]=0.
                            measured[i,j,k]=x
                        observed[i,j]=t
                    if t-observed[i,j]>=300:continue
                    r=sqrt(sum(measured[i,j]**2))
                weight=min(1.,max(0.,(reach+.75-r)/1.5))
                if not weight or mode==7:continue
                count[i]+=weight
                count[j]+=weight
                stiffness=attract if r>=rest else repel
                for k in range(3):
                    ray=(p[j,k]-p[i,k])/max(distance,1.e-12)
                    brake=0. if mode==3 else align*(v[j,k]-v[i,k])
                    if mode>=8:
                        ray=measured[i,j,k]/max(r,1e-12)
                        brake=align*rate[i,j,k]
                    u=weight*(stiffness*(r-rest)*ray+brake)
                    cmd[i,k]+=u
                    cmd[j,k]-=u
        rms=err=0.
        for i in range(n):
            if i!=dead:
                err=max(err,abs(near[i]-D))
                rms+=(v[i,0]-vx)**2+(v[i,1]-vy)**2+(v[i,2]-vz)**2
        rms=sqrt(rms/live)*1.e6
        if t>=TIME-7200:
            tail_error=max(tail_error,err)
            speed_error=max(speed_error,rms)
            # Connectivity used for evaluation only.
            flag[:]=False
            flag[1 if dead==0 else 0]=True
            for _ in range(n):
                growth=False
                for i in range(n):
                    if flag[i]:
                        for j in range(n):
                            if linked[i,j] and not flag[j]:
                                flag[j]=True
                                growth=True
                if not growth:break
            if sum(flag)<live:intact=False
        if t<TIME:
            total_tx+=sum(tx)*h
            total_rx+=sum(rx)*h
        max_power=max(max_power,max(rx))
        for i in range(n):
            factor=C*mass/(power[i]*max(1.,count[i]))
            u,vv,z=cmd[i,0]*factor,cmd[i,1]*factor,cmd[i,2]*factor
            cap=max(1.,(abs(u)+abs(vv)+abs(z))/MOVE_SHARE)
            u/=cap
            vv/=cap
            z/=cap
            fraction=max(fraction,abs(u)+abs(vv)+abs(z)+ARM_SHARE+tx[i]/power[i])
            if mode==6:
                ux,uy,uz,_,_=contact_load(kind,s[i],SIDE,offset[i],SUN,w,h,(u,vv,z))
            else:ux=uy=uz=0.
            scale=power[i]/C
            a[i,0]+=scale*u/mass
            a[i,1]+=scale*vv/mass
            a[i,2]+=scale*(1.+z)/mass
            if log and t%900==0:
                f=frames[t//900,i]
                f[:3]=p[i]
                f[3:7]=s[i,:4]
                f[7:10]=u*scale*1e9,vv*scale*1e9,(1.+z)*scale*1e9
                f[10:13]=tx[i],rx[i],near[i]
                f[13:17]=err,rms,(1. if i!=dead else 0.),count[i]
                f[17:20]=v[i]
            if t<TIME and mode==6:step_attitude(s[i],ux,uy,uz,h,J)
        if t<TIME:
            for i in range(n):
                for k in range(3):
                    p[i,k]+=h*(v[i,k]+.5*h*a[i,k])
                    v[i,k]+=h*a[i,k]
    assert total_rx<=total_tx and fraction<=.23+1e-8
    return frames,(low,projected,tail_error,speed_error,intact,total_tx,total_rx,max_power,fraction)


def scatter(seed,n=8):
    rng=np.random.default_rng(seed)
    pos=[]
    for _ in range(10000):
        p=rng.uniform(-8,8,3)
        if all(np.linalg.norm(p-other)>3.5 for other in pos):pos.append(p)
        if len(pos)==n:break
    assert len(pos)==n
    p=np.array(pos)
    v=rng.uniform(-.00013,.00013,(n,3))
    s=np.array([setup(rng.uniform(4,20),rng.uniform(-pi,pi),rng.uniform(-90,90,3)) for _ in p])
    offsets=rng.uniform(-2e-6,2e-6,(n,3))
    return p-p.mean(0),v-v.mean(0),s,offsets

def passed(r):
    return bool(r[0]>=2.5 and r[2]<=1.25 and r[3]<=30. and r[4])

def cost(policy):
    total=[]
    for seed in TRAIN:
        r=loop(0,*scatter(seed),blank(),policy,2,120,False,seed)[1]
        total.append(min(12.,r[2])+min(6.,r[3]/30)+5*max(0.,2.5-r[0])+3*(not r[4])+2*(not passed(r)))
    return float(np.mean(total)+.08*max(total))

def learn(out):
    rng=np.random.default_rng(36001)
    track=[]
    w=BASE.copy()
    score=cost(w)
    for i in range(9):
        candidates=[(score,w)]
        for _ in range(12):
            perturb=rng.normal(size=5)*np.array([.16,1.,1.,.85,.18])*(1.-.075*i)
            y=np.clip(w*np.exp(perturb),[5.,1e-9,1e-9,1e-5,7.],[9.,2e-7,2e-7,9e-4,12.5])
            candidates.append((cost(y),y))
        score,w=min(candidates,key=lambda e:e[0])
        track.append(dict(generation=i+1,loss=score,rest_m=w[0],repel=w[1],attract=w[2],align=w[3],range_m=w[4]))
    save(out,'school-learning.csv',track)
    spec=dict(params=w.tolist(),preset=BASE.tolist(),train=list(TRAIN),held=list(HELD),
        memory_sha256=hashlib.sha256((out/'memory.json').read_bytes()).hexdigest())
    (out/'school.json').write_bytes((json.dumps(spec,indent=2)+'\n').encode())
    print('SW36 train',track[-1],flush=True)
    return w

def one(kind,mode,seed,trained,net,h,log=False):
    p,v,s,offset=scatter(seed)
    if mode!=6:s[:]=setup()
    return loop(kind,p,v,s,offset,net,BASE if mode==1 else trained,mode,h,log,seed)


def replay(kind,mode,seed,data,r,ok,n):
    frames=[]
    for index,s in enumerate(data):
        p=s[:,:3]-s[:,:3].mean(0)
        links=[];levels=[]
        for i in range(len(p)):
            for j in range(i):
                rx=rxpower(np.sum((p[i]-p[j])**2),min(s[i,10],s[j,10]))
                if rx>=DETECT:
                    links.append([j,i])
                    levels.append(round(10*np.log10(rx*1.e3),3))
        active=sum(s[:,10]>0)
        frames.append(dict(t=index*900,value=round(s[0,13],6),p=[clean(u) for u in p],
            q=[clean(u) for u in s[:,3:7]],f=[clean(u) for u in s[:,7:10]],
            links=links,levels=levels,tx_mW=clean(s[:,10]*1.e3),alive=list(map(bool,s[:,15])),
            note=f'送信 {active} 体　受信 {len(links)} 組　速度のばらつき {s[0,14]:.1f} µm/s'))
    return dict(key=f'school-{kind}-{mode}-{seed}',label=NAMES[kind]+' / '+LABELS[mode]+('・別の初期値' if seed!=36100 else ''),
       shape=SHAPES[kind],side=25,grams=shape_count(kind)*2.5,beam=[0,0,1],threshold=1.25,
       description=f'8 体に担当位置を与えない。{LABELS[mode]}。'+
       ('6 時間で 1 号が停止し漂流。' if mode==4 else '')+
       ('強度だけでは方向が不明で、ここでは補正を止める。' if mode==7 else '')+
       ('姿勢は SW32 の学習値を使用。' if mode==6 else '姿勢は固定。')+
       '受信感度 −96 dBm。リンクは受信可能な組を示す。'+('300 秒ごとに強度と到来方向を取得し、位置差の履歴から相対速度を推定。' if mode>=8 else '方向と相対速度の観測は理想化。'),
       criterion='全期間 2.5 m 以上。最後の 2 時間で全稼働機の最近接距離 6±1.25 m、速度のばらつき 30 µm/s 以下、12.54 m 圏の連結を維持。',
       coords='全機の重心に追従。光は＋Z。60 GHz 送信を太陽光で賄い、並進には外光の運動量を使う。',
       passed=passed(r),reason='間隔と速度を維持' if passed(r) else '安全間隔を割った' if r[0]<2.5 else '群れが分離' if not r[4] else '間隔または速度が範囲外',
       stats={'同条件の成功':f'{ok} / {n}','初期値':str(seed),'最短間隔':f'{r[0]:.3f} m',
       '終盤の速度差 RMS':f'{r[3]:.3f} µm/s','送信電力 / 体':f'{data[0,0,10]*1000:g} mW',
       '全体の送信量':f'{r[5]:.3g} J'},frames=frames)


def run(out):
    w=learn(out)
    rows=[];reports=[];cases=[]
    assert not set(TRAIN)&set(HELD)
    for kind in range(2):
        net=load_net(out,kind)
        for mode in range(len(LABELS)):
            samples=[]
            for seed in HELD:
                h=10 if mode==6 else 60
                a,b=[one(kind,mode,seed,w,net,dt)[1] for dt in (h,h//2)]
                mid=int(passed(b))
                step=1 if mode==6 else h//2
                if mode==6:b=one(kind,mode,seed,w,net,step)[1]
                rec=dict(shape=SHAPES[kind],mode=mode,seed=seed,step_s=step,intermediate=mid,
                    clearance_m=b[0],projected_m=b[1],max_nearest_error_m=b[2],velocity_spread_um_s=b[3],
                    in_range=int(b[4]),tx_J=b[5],rx_J=b[6],peak_rx_W=b[7],peak_budget=b[8],
                    coarse=int(passed(a)),passed=int(passed(b)))
                samples.append(rec);rows.append(rec)
            ok=sum(r['passed'] for r in samples)
            changed=sum(r['passed']!=r['coarse'] for r in samples)
            reports.append(dict(shape=SHAPES[kind],mode=mode,n=len(samples),passed=ok,
                changed=changed,median_range_error_m=np.median([r['max_nearest_error_m'] for r in samples]),
                median_velocity_um_s=np.median([r['velocity_spread_um_s'] for r in samples])))
            print('SW36',kind,mode,ok,changed,flush=True)
            if kind==0 or mode in [2,6]:
                selected=[HELD[0]]
                if mode==2 and 0<ok<len(samples):
                    selected.append(next(r['seed'] for r in samples if r['passed']!=samples[0]['passed']))
                for seed in selected:
                    data,r=one(kind,mode,seed,w,net,step,True)
                    assert passed(r)==samples[seed-HELD[0]]['passed']
                    cases.append(replay(kind,mode,seed,data,r,ok,len(samples)))
    save(out,'school-trials.csv',rows)
    save(out,'school-counts.csv',reports)
    return [dict(id=36,name='近くの仲間と間隔を学習',metric='最近接距離と 6 m の最大差',unit='m',cases=cases)]
