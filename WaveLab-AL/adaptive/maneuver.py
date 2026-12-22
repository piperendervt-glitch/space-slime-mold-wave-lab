"""SW37-39. Collective turn, split round an exclusion sphere, and contact recovery."""
from core import *
from numba.extending import register_jitable
alloc=register_jitable(arrays)
STEPS=(60,30)
TAGS={
 37:['合図なし','1 体だけが反応','近隣に中継','全機が同時に受信','中継・大きな初速'],
 38:['気付かず直進','手前 10 m で検出','手前 24 m で検出','遠方検出・高速'],
 39:['捜索なし','最終位置へ','速度から捜索','速度から捜索・強い漂流','電源喪失・追跡のみ']}
NAMES={37:'群れの方向転換',38:'障害物を避けて再集合',39:'途絶した 1 体を捜索'}
UNITS={37:'°',38:'m',39:'m'}
METRICS={37:'＋Y との進路角',38:'中心から最も近い機体',39:'途絶機との最短距離'}
END={37:18*3600,38:32*3600,39:30*3600}
START={37:37000,38:38000,39:39000}
KEYS=['gap_m','last_nearest_error_m','rms_um_s','min_connected_tail','budget','minimum_lit','trigger_s','tx_J',
      'angle_deg','forward_mm_s','closest_obstacle_m','side_A','side_B','all_past','first_contact_s',
      'first_radio_s','closest_lost_m','last_lost_m','first_all_s','uplink_s','min_speed_mm_s']

@njit(cache=True)
def propagate(links,roles):
    active=roles.copy()
    for i in range(len(links)):
        if active[i]==1:
            for j in range(len(links)):
                if links[i,j]:roles[j]=1


@njit(cache=True)
def fly(nr,mode,kind,p,v,w,h,duration,slip):
    n=len(p)
    mass=MASS*(3 if kind==0 else 6)
    cmd,acc,F,links,near,counts,tx,light,roles,cut=alloc(n)
    stride=1800 if nr==38 else duration//72
    assert duration%stride==0 and stride%h==0
    log=np.zeros((duration//stride+1,n,11))
    plot=np.zeros((duration//stride+1,4))
    known=np.zeros(n)
    tx_energy=budget=tail_rate=tail_err=0.
    safe=min_r=lost_gap=minimum_speed=1e9
    min_conn=n
    min_lit=1.
    angle=forward=side_a=side_b=past=lost_end=0.
    first=found=radio=all_cued=delivered=-1.
    passed_plane=np.zeros(n)
    speed=.00030 if mode!=4 else .00078
    if nr==37:v[:,0]+=speed
    if nr==38:
        p[:,0]-=27.
        speed=.00052 if mode!=3 else .00090
        v[:,0]+=speed
    if nr==39:
        # One member drifts out of normal range after losing its radio.
        # The radio outage is external; the same solar acceleration still acts.
        speed=.00035 if mode!=3 else .00064
        p[0,0]=6.
        v[0,0]+=speed+slip
        start=p.copy()
        last=p[0].copy()
        drift=v[0].copy()
        drift[0]-=slip
        roles[0]=1
    for step in range(duration//h+1):
        t=step*h
        power(p,light)
        for i in range(n):
            tx[i]=min(WATT,.01*light[i])
            min_lit=min(min_lit,light[i]/P0)
        if nr==39 and radio<0:tx[0]=0.
        gap=interact(p,v,mass,tx,w,cmd,acc,links,near,counts,cut)
        safe=min(safe,gap)
        error,rms,conn=metrics(v,near,links)
        if t>=duration-7200:
            tail_err=max(tail_err,error)
            tail_rate=max(tail_rate,rms)
            min_conn=min(min_conn,conn)
        if nr==37:
            if t>=14400 and mode:
                roles[0]=1
                if mode==3:roles[:]=1.
                if (mode==2 or mode==4) and t>14400 and t%300==0:propagate(links,roles)
            if all_cued<0 and np.min(roles)>0:all_cued=t
            for i in range(n):
                if roles[i]:
                    cmd[i,0]-=v[i,0]/4200.
                    cmd[i,1]+=(speed-v[i,1])/4200.
                    cmd[i,2]-=v[i,2]/4200.
            vx,vy,vz=np.mean(v[:,0]),np.mean(v[:,1]),np.mean(v[:,2])
            angle=atan2(sqrt(vx*vx+vz*vz),vy)*180/pi
            forward=vy*1000.
            minimum_speed=min(minimum_speed,sqrt(vx*vx+vy*vy+vz*vz)*1000)
            if angle<=5. and first<0:first=t
            value=angle
        if nr==38:
            value=1.e9
            past=1.
            for i in range(n):
                x,y,z=p[i]
                value=min(value,sqrt(x*x+y*y+z*z))
                if mode and x>=(-10. if mode==1 else -24.) and roles[i]==0:
                    roles[i]=1. if y>0 else 2.
                    cut[i]=1. if y>0 else -1.
                    known[i]=y
                    if first<0:first=t
                if x<6.:past=0.
                if x>=0 and not passed_plane[i]:
                    passed_plane[i]=1.
                    if y>0:side_a+=1
                    else:side_b+=1
                if mode and roles[i]:
                    cmd[i,0]+=(speed-v[i,0])/5500.
                    if x<17.:
                        y0=cut[i]*(7.5 if x<4.5 else 2.35)+(.48 if x<4.5 else .25)*known[i]
                        cmd[i,1]+=(y0-y)*1.5e-8-.00021*v[i,1]
                    else:
                        cut[i]=0.
                        roles[i]=3.
            min_r=min(min_r,value)
        if nr==39:
            lost_end=1.e9
            for i in range(1,n):
                d=sqrt(sum((p[i]-p[0])**2))
                lost_end=min(d,lost_end)
                if t>=36000 and mode and radio<0:
                    if d<=8. and found<0:found=t
                    roles[i]=2.
                    for j in range(3):
                        goal=last[j] if mode==1 else start[i,j]+drift[j]*t
                        target=0. if mode==1 else drift[j]
                        cmd[i,j]+=(goal-p[i,j])*4.e-9+(target-v[i,j])*.00012
                    if d<6.:
                        for j in range(3):
                            cmd[i,j]+=(p[i,j]-p[0,j])/max(d,.01)*(6.-d)*6.e-8+(v[0,j]-v[i,j])*.00015
            lost_gap=min(lost_gap,lost_end)
            if found>=0 and radio<0 and lost_end<=8. and t>=found+300 and mode!=4:
                radio=t+h
                roles[:]=3.
            if radio>=0 and t>=radio and conn==n and delivered<0:delivered=t
            value=lost_end
        if step% (stride//h)==0:
            frame=step//(stride//h)
            observe(log[frame],p,v,tx,roles,F)
            plot[frame,0]=value
            plot[frame,1]=rms
            plot[frame,2]=conn
            plot[frame,3]=error
        dt=h if t<duration else 0
        budget=max(budget,apply(p,v,acc,cmd,light,tx,mass,dt,F))
        tx_energy+=sum(tx)*dt
        if step%(stride//h)==0:log[frame,:,8:11]=F
    return log,plot,(safe,tail_err,tail_rate,min_conn,budget,min_lit,first,tx_energy,angle,forward,
         min_r,side_a,side_b,past,found,radio,lost_gap,lost_end,all_cued,delivered,minimum_speed)


def judge(nr,mode,r):
    cohesive=r['last_nearest_error_m']<=1.25 and r['rms_um_s']<=30. and r['min_connected_tail']==N
    if r['gap_m']<2.5:return False,'安全間隔を割った'
    if nr==37:
        speed=.78 if mode==4 else .30
        if r['angle_deg']>5. or abs(r['forward_mm_s']/speed-1.)>.1:return False,'進路または速度が未達'
    if nr==38:
        if r['closest_obstacle_m']<5.5:return False,'安全域に侵入'
        if not r['side_A']*r['side_B'] or not r['all_past']:return False,'両側の通過が未完了'
    if nr==39:
        if r['first_contact_s']<0:return False,'光学捕捉なし'
        if r['first_radio_s']<0:return False,'無線を復帰できず'
    if not cohesive:return False,'隊形が未収束'
    return True,{37:'進路と群れを維持',38:'両側を通って再集合',39:'再接続して再集合'}[nr]


def simulate(nr,kind,mode,seed,h):
    p,v=initial(seed)
    slip=np.random.default_rng(seed+100).uniform(-.000045,.000045)
    log,plot,z=fly(nr,mode,kind,p,v,np.tile(BASE,(N,1)),h,END[nr],slip)
    keep=KEYS[:8]+({37:KEYS[8:10]+['first_all_s','min_speed_mm_s'],38:KEYS[10:14],39:KEYS[14:18]+['uplink_s']}[nr])
    r={k:x for k,x in zip(KEYS,z) if k in keep}
    ok,reason=judge(nr,mode,r)
    return log,plot,dict(seed=seed,shape=SHAPE[kind],mode=mode,h=h,passed=int(ok),reason=reason,**r)


def view(nr,kind,mode,log,plot,r,total):
    desc=TAGS[nr][mode]
    title=NAMES[nr]
    stats={'未使用の初期値':str(r['seed']),'同条件の成功':f'{total} / 16','全期間の最短間隔':f"{r['gap_m']:.2f} m",
           '終盤の速度差':f"{r['rms_um_s']:.2f} µm/s"}
    extra={}
    if nr==37:
        roles=['待機','転向']
        info='初め ＋X。4 時間目に ＋Y への進路変更。中継は 300 秒ごとに直接受信できる隣へ 1 段進む。'
        cond='終点の角度差 5° 以内、進路方向の速さは指示の ±10%。'
        stats['終点の ＋Y 速度']=f"{r['forward_mm_s']:.3f} mm/s"
        threshold=5.
    if nr==38:
        roles=['直進','＋Y 側','−Y 側','集合']
        info='中心を 0 とする半径 5 m の進入禁止域。検出時の横位置で左右に分かれ、通過後に元の流れへ戻る。'
        cond='中心と 5.5 m 以上離れて両側を通過し、全機が X=6 m を越える。'
        stats['中心への最接近']=f"{r['closest_obstacle_m']:.2f} m"
        stats['＋Y 側 / −Y 側']=f"{int(r['side_A'])} / {int(r['side_B'])} 体"
        threshold=5.5
        extra=dict(obstacles=[dict(p=[0,0,0],r=5.)],lowerBound=True)
    if nr==39:
        roles=['待機','通信途絶','捜索','再接続']
        info='1 体が無線を喪失。10 時間後から最終観測をもとに捜索する。8 m 以内で光学捕捉後、復帰可能な無線に再起動信号を送る。'
        cond='光学捕捉と無線復帰の両方を確認。'
        stats['光学捕捉']=f"{r['first_contact_s']/3600:.2f} h" if r['first_contact_s']>=0 else 'なし'
        stats['無線復帰']=f"{r['first_radio_s']/3600:.2f} h" if r['first_radio_s']>=0 else 'なし'
        threshold=8.
    frames=[]
    for i,(data,f) in enumerate(zip(log,plot)):
        t=i*(END[nr]//(len(log)-1))
        note=f'1 号の通信網 {int(f[2])} / {N}　速度差 {f[1]:.1f} µm/s'
        frames.append(frame(data,t,f[0],note,roles))
    return replay(kind,f'sw{nr}-{kind}-{mode}-{r["seed"]}',desc,info+desc+'。',cond+
        '全期間 2.5 m 以上。最後の 2 時間は連結、最近接 6±1.25 m、速度差 RMS 30 µm/s 以下。',
        r['passed'],r['reason'],stats,frames,threshold=threshold,**extra)


def run(out,nr):
    trials=[];groups=[];cases=[]
    for kind in (0,1):
        for mode in range(len(TAGS[nr])):
            sample=[]
            for seed in range(START[nr],START[nr]+16):
                for h in STEPS:
                    d,plot,row=simulate(nr,kind,mode,seed,h)
                    trials.append(row)
                    if h==STEPS[-1]:sample.append((d,plot,row))
            s=trials[-32:]
            changed=sum(a['passed']!=b['passed'] for a,b in zip(s[::2],s[1::2]))
            total=sum(c[2]['passed'] for c in sample)
            groups.append(dict(shape=SHAPE[kind],mode=mode,passed=total,n=len(sample),changed=changed,
                min_gap_m=min(t[2]['gap_m'] for t in sample),min_lit=min(t[2]['minimum_lit'] for t in sample)))
            print('SW',nr,kind,mode,total,changed,sample[0][2]['reason'],flush=True)
            if kind==0 or mode==2:cases.append(view(nr,kind,mode,*sample[0],total))
    save(out,f'sw{nr}-trials.csv',trials)
    save(out,f'sw{nr}-counts.csv',groups)
    return [dict(id=nr,name=NAMES[nr],metric=METRICS[nr],unit=UNITS[nr],cases=cases)]
