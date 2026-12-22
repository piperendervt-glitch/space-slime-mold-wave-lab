"""SW34. Assigned five-body tests using the phase and memory coefficients of SW32."""
from bench import *
from heliocentric import slots
from links import limits, LAMBDA, TX, MIN
G=6.67430e-11
RADIO=TX['active']
DETECT=MIN['active']
APERTURE=LAMBDA**2/(4*pi)
LABELS=['信号なし','正対を拘束','位相のみ','履歴あり','履歴あり・偏心拡大','途中で 1 機停止']
T=12*3600


@njit(cache=True)
def rxpower(distance2,tx):
    return tx*APERTURE/(4*pi*max(distance2,.05**2))


@njit(cache=True)
def fly(kind,goal,p,v,s,off,net,mode,h,interval):
    n=len(p)
    mass=MASS*(3 if kind==0 else 6)
    J=inertia(kind,SIDE,MASS)
    counts=np.empty(n)
    tx=np.empty(n)
    incident=np.empty(n)
    a=np.zeros_like(p)
    cmd=np.zeros_like(p)
    torque=np.zeros_like(p)
    tilt=np.zeros(n)
    out=np.zeros((T//interval+1,n,18))
    gap=shade=1e10
    peak_formation=peak_tilt=tail=tail_angle=tail_rate=0.
    maxout=0.
    minlinks=1.e10
    first_alarm=-1.
    for tick in range(T//h+1):
        t=tick*h
        dead=0 if mode==5 and t>=14400 else -1
        m=n-int(dead>=0)
        a[:]=0.
        cmd[:]=0.
        counts[:]=0.
        centre=np.zeros(3)
        for i in range(n):
            incident[i]=exposure(kind,s[i,:4],SIDE,SUN)[6]
            tx[i]=min(RADIO,incident[i]*.01) if mode and i!=dead else 0.
            if i!=dead:
                for k in range(3):centre[k]+=(p[i,k]-goal[i,k])/m
        err=0.
        speed=0.
        for i in range(n):
            if i!=dead:
                for k in range(3):err+=(p[i,k]-goal[i,k]-centre[k])**2
            for j in range(i):
                rr=dv=0.
                for k in range(3):
                    rr+=(p[i,k]-p[j,k])**2
                    dv+=(v[i,k]-v[j,k])**2
                gap=min(gap,sqrt(rr))
                shade=min(shade,sqrt(max(0.,rr-(p[i,2]-p[j,2])**2)))
                mutual=rxpower(rr,min(tx[i],tx[j]))>=DETECT
                if mutual:
                    counts[i]+=1
                    counts[j]+=1
                if dead!=i and dead!=j:speed=max(speed,sqrt(dv))
                for k in range(3):
                    delta=p[j,k]-p[i,k]
                    grav=G*mass*delta/max(rr,.05**2)**1.5
                    a[i,k]+=grav
                    a[j,k]-=grav
                    if mutual:
                        act=4.e-8*(delta-(goal[j,k]-goal[i,k]))+3.6e-4*(v[j,k]-v[i,k])
                        cmd[i,k]+=act
                        cmd[j,k]-=act
        minlinks=min(minlinks,sum(counts)/2)
        rms=sqrt(err/m)
        if first_alarm<0 and (gap<2.5 or rms>1.):first_alarm=t
        peak_formation=max(peak_formation,rms)
        ma=0.
        for i in range(n):
            P=incident[i]
            frac=mass*C/(P*max(1.,counts[i]))
            for k in range(3):cmd[i,k]*=frac
            demand=abs(cmd[i,0])+abs(cmd[i,1])+abs(cmd[i,2])
            cap=max(1.,demand/MOVE_SHARE)
            cmd[i]/=cap
            maxout=max(maxout,demand/cap+ARM_SHARE+tx[i]/P)
            if mode==1:
                x=y=z=0.
                kz=1.
            elif dead==i:
                # The silent craft remains an absorber. Its phase readout is off.
                kx,ky,kz=rot(s[i,:4],0.,0.,1.,-1.)
                rx,ry,rz=off[i]
                x,y,z=(rz*ky-ry*kz)*P/C,(rx*kz-rz*kx)*P/C,(ry*kx-rx*ky)*P/C
            else:
                x,y,z,_,kz=contact_load(kind,s[i],SIDE,off[i],SUN,net,h,
                        (cmd[i,0],cmd[i,1],cmd[i,2]))
            torque[i,0],torque[i,1],torque[i,2]=x,y,z
            tilt[i]=atan2(sqrt(max(0.,1.-kz*kz)),kz)/RAD
            if i!=dead:ma=max(ma,tilt[i])
            for k in range(3):a[i,k]+=P/(C*mass)*(cmd[i,k]+(1 if k==2 else 0))
        peak_tilt=max(peak_tilt,ma)
        if t>=T-3600:
            tail=max(tail,rms)
            tail_rate=max(tail_rate,speed)
            tail_angle=max(tail_angle,ma)
        if t%interval==0:
            for i in range(n):
                f=out[t//interval,i]
                f[:3]=p[i]
                f[3:7]=s[i,:4]
                f[7:10]=Pforce(incident[i],cmd[i])
                f[10:13]=rot(s[i,:4],torque[i,0]*1e12,torque[i,1]*1e12,torque[i,2]*1e12)
                f[13:]=tilt[i],rms,tx[i],(1. if i!=dead else 0.),speed
        if t==T:break
        for i in range(n):
            if mode!=1:
                step_attitude(s[i],torque[i,0],torque[i,1],torque[i,2],h,J)
            for k in range(3):
                p[i,k]+=h*(v[i,k]+.5*h*a[i,k])
                v[i,k]+=h*a[i,k]
    assert maxout<=.23000000001
    return out,(gap,shade,peak_formation,peak_tilt,tail,tail_angle,tail_rate*1e6,minlinks,maxout,first_alarm)


@njit(cache=True)
def Pforce(p,cmd):
    scale=p*1e9/C
    return scale*cmd[0],scale*cmd[1],scale*(cmd[2]+1)


def initial(seed,mode):
    rg=np.random.default_rng(seed)
    target=slots()
    p=target+rg.uniform(-.6,.6,(5,3))
    v=rg.uniform(-6e-5,6e-5,(5,3))
    s=np.array([setup(rg.uniform(4.,20.),rg.uniform(-pi,pi),rg.uniform(-90.,90.,3)) for _ in p])
    if mode==1:s[:]=setup()
    offset=rg.uniform(-1.,1.,(5,3))*(20. if mode==4 else 2.)*1e-6
    return target,p-p.mean(0),v-v.mean(0),s,offset


def edges(p,tx):
    return [[j,i] for i in range(len(p)) for j in range(i)
            if rxpower(np.sum((p[i]-p[j])**2),min(tx[i],tx[j]))>=DETECT]


def run(out):
    trials=[];cases=[];summary=[]
    for kind in range(2):
        for mode in range(6):
            net=load_net(out,kind,'phase' if mode==2 else 'memory')
            scores=[]
            for seed in range(34000,34016):
                for h in (10,5,1):
                    record,results=fly(kind,*initial(seed,mode),net,mode,h,600)
                    gap,shade,peak,tilt,tail,angle,rate,links,used,first=results
                    passed=gap>=2.5 and tail<=.35 and rate<=50
                    joint=passed and angle<=1.
                    trials.append(dict(shape=SHAPES[kind],mode=mode,seed=seed,step_s=h,
                        min_gap_m=gap,min_projected_m=shade,max_rms_m=peak,max_tilt_deg=tilt,
                        tail_rms_m=tail,tail_angle_deg=angle,tail_speed_um_s=rate,min_pairs=links,
                        peak_energy_share=used,first_alarm_s=first,formation=int(passed),joint=int(joint)))
                    if h==1:
                        scores.append([passed,joint])
                        if seed==34000 and (kind==0 or mode in (1,3,4)):
                            frames=[]
                            for i,r in enumerate(record):
                                p=r[:,:3]-r[:,:3].mean(0)
                                alive=list(map(bool,r[:,16]))
                                frames.append(dict(t=i*600,p=[clean(u) for u in p],
                                    q=[clean(u) for u in r[:,3:7]],f=[clean(u) for u in r[:,7:10]],
                                    tau=[clean(u) for u in r[:,10:13]],value=round(r[0,14],7),
                                    links=edges(p,r[:,15]),alive=alive,
                                    note=f'稼働 {sum(alive)} 体　最大傾き {max(r[alive,13]):.2f}°'))
                            cases.append(dict(key=SHAPES[kind]+str(mode),label=NAMES[kind]+' / '+LABELS[mode],
                                shape=SHAPES[kind],side=25,grams=shape_count(kind)*2.5,beam=[0,0,1],
                                description='担当位置あり。辺 9 m の三角両錐を 5 体で作る。照射は ＋Z。'
                                +LABELS[mode]+('。4 時間で 1 号の通信・制御が停止。' if mode==5 else '。'),
                                criterion='全期間 2.5 m 以上。最後の 1 時間で稼働群の配置 RMS 0.35 m 以下、速度差 50 µm/s 以下、軸の傾き 1° 以下。',
                                passed=joint,reason=('姿勢と隊形を維持' if joint else '隊形のみ合格' if passed else '隊形または間隔が範囲外'),
                                coords='全機の重心に追従。個体間の電波は 60 GHz、受信しきい値 −96 dBm。',threshold=.35,
                                stats={'終盤の配置誤差':f'{tail:.4g} m','終盤の傾き':f'{angle:.4g}°','最短間隔':f'{gap:.4g} m','初期値':str(seed)},frames=frames))
            ok=np.array(scores).sum(0)
            sub=trials[-48:]
            changed=sum((a['joint'],a['formation'])!=(b['joint'],b['formation']) for a,b in zip(sub[::3],sub[2::3]))
            summary.append(dict(shape=SHAPES[kind],mode=mode,formation=int(ok[0]),joint=int(ok[1]),n=len(scores),changed=changed))
            print('SW34',kind,mode,ok,changed,flush=True)
    save(out,'formation.csv',trials)
    save(out,'formation-counts.csv',summary)
    return [dict(id=34,name='5 体で隊形を作る',metric='配置の誤差 RMS',unit='m',cases=cases)]
