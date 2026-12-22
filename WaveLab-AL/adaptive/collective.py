"""SW41-42. Local group division and radio-mediated delegation."""
from maneuver import alloc, STEPS, propagate
from core import *

TAGS={41:['分かれない','分かれたまま','環境変化で帰還','帰還が遅い'],
      42:['偵察役を維持','故障・交代なし','故障・再選出','再選出・通信電力 1/16','故障・中継なし']}
NAMES={41:'分裂と再合流',42:'偵察と中継の交代'}
DURATION={41:48*3600,42:20*3600}
MODES={41:('通信網の数','群',1.),42:('新しい進路との角度','°',5.)}
KEYS=['gap_m','tail_error_m','tail_um_s','tail_connected','budget','min_lit','max_split_s',
      'first_split_s','reunion_s','side_positive','first_scout','last_scout','all_cued_s','angle_deg',
      'forward_mm_s','n_cued','tx_J','selected_s','peak_nets','smallest_component']

@njit(cache=True)
def groups(links):
    used=np.zeros(len(links),np.bool_)
    nets=0
    smallest=len(links)
    for i in range(len(links)):
        if used[i]:continue
        part=component(links,i)
        smallest=min(smallest,np.sum(part))
        used|=part
        nets+=1
    return nets,smallest

@njit(cache=True)
def vote(links,winner,score):
    # Each node retains the strongest advertised forward view in its own network.
    prior=winner.copy()
    for i in range(len(links)):
        for j in range(len(links)):
            if links[i,j] and score[prior[j]]>score[winner[i]]:winner[i]=prior[j]

@njit(cache=True)
def trial(nr,mode,kind,p,v,w,h,duration):
    n=len(p)
    mass=MASS*(3 if kind==0 else 6)
    cmd,acc,F,links,near,counts,tx,light,roles,cut=alloc(n)
    stride=2400 if nr==41 else 900
    log=np.zeros((duration//stride+1,n,11))
    plot=np.zeros((duration//stride+1,5))
    winner=np.arange(n)
    score=np.zeros(n)
    lane=p[:,1].copy()
    informed=np.zeros(n)
    speed=.0003
    if nr==42:v[:,0]+=speed
    cost=budget=tail_rms=tail_err=longest=continuous=angle=forward=peak_nets=0.
    safe=1.e9
    min_conn=n
    min_lit=1.
    first_split=reunion=old=chosen=all_cued=selected=-1
    small=plus=0
    failed=np.zeros(n,np.bool_)
    for step in range(duration//h+1):
        t=h*step
        power(p,light)
        for i in range(n):
            weak=nr==42 and mode==3 and t>=3*3600
            tx[i]=min(WATT/(16. if weak else 1.),light[i]*.01)
            min_lit=min(min_lit,light[i]/P0)
        safe=min(safe,interact(p,v,mass,tx,w,cmd,acc,links,near,counts,cut))
        err,rms,conn=metrics(v,near,links)
        if t>=duration-7200:
            tail_err=max(tail_err,err);tail_rms=max(tail_rms,rms)
            min_conn=min(min_conn,conn)
        nets,smallest=groups(links)
        peak_nets=max(peak_nets,nets)
        if nr==41:
            # A spatial cue repels from Y=0. Once the cue fades the sign reverses.
            back=20*3600 if mode==2 else (39*3600 if mode==3 else duration+1)
            if mode and t==3600:
                lane[:]=p[:,1]
                for i in range(n):
                    cut[i]=1. if lane[i]>0 else -1.
                    if cut[i]>0:plus+=1
            if mode and t>=3600:
                for i in range(n):
                    if t<back+14*3600:
                        goal=cut[i]*(11.5 if t<back else 2.4)+.32*lane[i]
                        cmd[i,1]+=(goal-p[i,1])*1.1e-8-.000185*v[i,1]
                        roles[i]=(1. if cut[i]>0 else 2.) if t<back else 3.
                    else:roles[i]=4.;cut[i]=0.
            if nets==2 and smallest>=2:
                if first_split<0:first_split=t
                if continuous==0.:small=smallest
                if t<back:
                    continuous+=h
                    longest=max(longest,continuous)
            else:continuous=0.
            if nets==1 and t>=back and reunion<0:reunion=t
            value=float(nets)
        else:
            # Strongest forward-facing observation wins. The sensor fails, radio remains active.
            if t==0 or (t==10800 and mode):
                for i in range(n):
                    if t>0 and winner[i]==i:failed[i]=True
                    if t==0 or mode>=2:
                        winner[i]=i
                        score[i]=p[i,0] if not failed[i] else -1.e6
            if t%300==0 and (0<t<3600 or (mode>=2 and 10800<t<14400)):
                vote(links,winner,score)
            for i in range(n):
                scout=winner[i]==i and not failed[i]
                if scout and t==3600:old=i
                if scout and t==14400:chosen=i
                if scout and t>=14400:informed[i]=1.
            if t>14400 and t%300==0 and mode!=4:
                propagate(links,informed)
            if np.min(informed)>0 and all_cued<0:all_cued=t
            if t>=10800 and selected<0 and np.min(winner)==np.max(winner) and not failed[winner[0]]:
                selected=t
            for i in range(n):
                roles[i]=1. if standby(winner,failed,i) else (2. if failed[i] else 0.)
                if informed[i]:
                    if roles[i]==0:roles[i]=3.
                    cmd[i,0]-=v[i,0]/4200.
                    cmd[i,1]+=(speed-v[i,1])/4200.
                    cmd[i,2]-=v[i,2]/4200.
            vx,vy,vz=np.mean(v[:,0]),np.mean(v[:,1]),np.mean(v[:,2])
            angle=atan2(sqrt(vx*vx+vz*vz),vy)*180/pi
            forward=vy*1000.
            value=angle
        if step%(stride//h)==0:
            index=t//stride
            observe(log[index],p,v,tx,roles,F)
            plot[index,0]=value;plot[index,1]=nets;plot[index,2]=rms
            plot[index,3]=np.sum(informed);plot[index,4]=smallest
        dt=h if t<duration else 0
        budget=max(budget,apply(p,v,acc,cmd,light,tx,mass,dt,F))
        cost+=dt*sum(tx)
        if step%(stride//h)==0:log[index,:,8:11]=F
    return log,plot,(safe,tail_err,tail_rms,min_conn,budget,min_lit,longest,first_split,reunion,plus,
        old,chosen,all_cued,angle,forward,np.sum(informed),cost,selected,peak_nets,small)

@njit(cache=True)
def standby(winner,failed,i):
    return winner[i]==i and not failed[i]


def judge(nr,r):
    if r['gap_m']<2.5:return False,'安全間隔を割った'
    if nr==41:
        if r['max_split_s']<7200:return False,'二群を維持できず'
        if r['reunion_s']<0:return False,'通信網が合流しない'
    if nr==42:
        if r['selected_s']<0:return False,'偵察役が不在または未合意'
        if r['all_cued_s']<0:return False,'進路の伝達不足'
        if r['angle_deg']>5 or abs(r['forward_mm_s']-.30)>.03:return False,'新しい進路が未達'
    if r['tail_error_m']>1.25 or r['tail_um_s']>30 or r['tail_connected']<N:return False,'隊形が未収束'
    return True,'二群から再合流' if nr==41 else '偵察役から全機へ伝達'


def sample(nr,mode,kind,seed,h):
    p,v=initial(seed)
    log,plot,z=trial(nr,mode,kind,p,v,np.tile(BASE,(N,1)),h,DURATION[nr])
    keep=KEYS[:6]+KEYS[16:17]+KEYS[18:19]+(KEYS[6:10]+KEYS[19:] if nr==41 else KEYS[10:16]+KEYS[17:18])
    r={k:x for k,x in zip(KEYS,z) if k in keep}
    passed,reason=judge(nr,r)
    return log,plot,dict(seed=seed,shape=SHAPE[kind],mode=mode,h=h,passed=int(passed),reason=reason,**r)


def view(nr,kind,mode,log,plot,r,total):
    frames=[]
    desc=TAGS[nr][mode]
    stats={'初期値':str(r['seed']),'同条件の成功':f'{total} / 16','最小間隔':f"{r['gap_m']:.2f} m",
        '終盤の速度差':f"{r['tail_um_s']:.2f} µm/s"}
    if nr==41:
        roles=['待機','＋Y 側','−Y 側','帰還','合流待ち']
        info='1 時間後に中心面から離れる合図。通常は 20 時間後に戻る合図を各機が検出する。群れ同士の通信が切れても合図は見える。'
        cond='2 体以上の通信網が二つ、帰還前に連続 2 時間以上。その後一つに戻る。'
        stats['分離の継続']=f"{r['max_split_s']/3600:.2f} h"
        stats['再接続']=f"{r['reunion_s']/3600:.2f} h" if r['reunion_s']>=0 else 'なし'
    else:
        roles=['受信待ち','偵察候補','センサー故障','中継']
        info='電波で前方の観測位置を比べて偵察役を選ぶ。故障は 3 時間後、4 時間後に偵察役が ＋Y の進路を観測。故障機も受信と運動はできる。'
        cond='全機で一人の偵察役に合意、進路を全機へ伝達し、角度差 5° 以内、＋Y 速度 0.30±0.03 mm/s。'
        stats['最初の偵察役']=f"{int(r['first_scout'])+1} 号"
        stats['4 時間目']=f"{int(r['last_scout'])+1} 号" if r['selected_s']>=0 else '合意なし'
    for i,(data,f) in enumerate(zip(log,plot)):
        note=f'最小群 {int(f[4])} 体' if nr==41 else f'進路受信 {int(f[3])} / 8'
        frames.append(frame(data,i*(DURATION[nr]//(len(log)-1)),f[0],note+f'　速度差 {f[2]:.1f} µm/s',roles))
    return replay(kind,f'sw{nr}-{kind}-{mode}',desc,desc+'。'+info,cond+
        '最短 2.5 m 以上。終盤 2 時間は全機連結、最近接 6±1.25 m、速度差 RMS 30 µm/s 以下。',
        r['passed'],r['reason'],stats,frames,threshold=MODES[nr][-1])


def run(out,nr):
    trials=[];groups=[];cases=[]
    for kind in (0,1):
        for mode in range(len(TAGS[nr])):
            sample0=[]
            for seed in range(nr*1000,nr*1000+16):
                for h in STEPS:
                    d,plot,row=sample(nr,mode,kind,seed,h)
                    trials.append(row)
                    if h==STEPS[-1]:sample0.append((d,plot,row))
            s=trials[-32:]
            changed=sum(a['passed']!=b['passed'] for a,b in zip(s[::2],s[1::2]))
            total=sum(c[2]['passed'] for c in sample0)
            groups.append(dict(shape=SHAPE[kind],mode=mode,passed=total,n=len(sample0),changed=changed,
                min_gap_m=min(t[2]['gap_m'] for t in sample0),min_lit=min(t[2]['min_lit'] for t in sample0)))
            print('SW',nr,kind,mode,total,changed,sample0[0][2]['reason'],flush=True)
            if kind==0 or mode==2:cases.append(view(nr,kind,mode,*sample0[0],total))
    save(out,f'sw{nr}-trials.csv',trials)
    save(out,f'sw{nr}-counts.csv',groups)
    return [dict(id=nr,name=NAMES[nr],metric=MODES[nr][0],unit=MODES[nr][1],cases=cases)]
