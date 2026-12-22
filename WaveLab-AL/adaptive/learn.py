"""SW43. Learn a local inverse actuator multiplier in flight, freeze it, test new groups."""
from core import *
from maneuver import alloc
from school import scatter

TRAIN=range(43000,43008)
TEST=range(43100,43132)
LABEL=['応答低下・固定','応答低下・飛行中学習','応答低下・継承','標準応答・固定','標準応答・継承','標準応答・継承して再学習','応答低下・旧式の誤差学習']
DURATION=DAY

@njit(cache=True)
def simulate(kind,p,v,w,eff,noise,training,h,legacy):
    n=len(p)
    mass=MASS*(3 if kind==0 else 6)
    cmd,acc,F,links,near,counts,tx,light,roles,cut=alloc(n)
    stride=1200
    log=np.zeros((DURATION//stride+1,n,11))
    plot=np.zeros((len(log),4))
    weights=np.zeros((len(log),n))
    safe=1e9
    budget=cost=tail_err=tail_rms=0.
    min_conn=n
    min_lit=1.
    steps=np.zeros(n)
    # w[1..3] act on both spacing and velocity. Learn a single inverse response per member.
    g=w[:,3].copy()/BASE[3]
    for step in range(DURATION//h+1):
        t=step*h
        power(p,light)
        for i in range(n):
            min_lit=min(min_lit,light[i]/P0)
            tx[i]=min(WATT,light[i]*.01)
        safe=min(safe,interact(p,v,mass,tx,w,cmd,acc,links,near,counts,cut))
        err,rms,conn=metrics(v,near,links)
        if t>=DURATION-7200:
            tail_err=max(tail_err,err)
            tail_rms=max(tail_rms,rms)
            min_conn=min(min_conn,conn)
        if step%(stride//h)==0:
            index=t//stride
            roles[:]=1. if training and t<43200 else 0.
            observe(log[index],p,v,tx,roles,F)
            plot[index,0]=err;plot[index,1]=rms;plot[index,2]=conn;plot[index,3]=np.mean(g)
            weights[index,:]=g
        # Effective actuator slope is unknown to the learner. It is set before clipping.
        raw=cmd.copy()
        for i in range(n):
            for k in range(3):cmd[i,k]*=eff[i]
        dt=h if t<DURATION else 0
        budget=max(budget,apply(p,v,acc,cmd,light,tx,mass,dt,F))
        cost+=sum(tx)*dt
        if step%(stride//h)==0:log[index,:,8:11]=F
        if training and t<43200 and (t+h)%300==0:
            for i in range(n):
                # Inverse normalized LMS. Input x is measured incremental specific force,
                # target d is the actual drive input before the unknown loss. No future observations.
                xx=xe=norm=0.
                for k in range(3):
                    x=F[i,k]/(mass*1e9)-(light[i]/(C*mass) if k==2 else 0.)+noise[t//300,i,k]
                    d=raw[i,k]/g[i] if legacy else raw[i,k]
                    xx+=x*x
                    xe+=x*(d-g[i]*x)
                    norm+=abs(x)
                if xx>1.e-18 and norm<.96*MOVE_SHARE*light[i]/(mass*C):
                    g[i]=min(2.8,max(.65,g[i]+.12*xe/(xx+1.e-18)))
                    steps[i]+=1
                    for k in range(1,4):w[i,k]=BASE[k]*g[i]
    return log,plot,weights,(safe,tail_err,tail_rms,min_conn,budget,min_lit,cost,np.sum(steps))


def experiment(kind,mode,seed,h,params):
    p,v=initial(seed)
    rng=np.random.default_rng(seed+56000)
    p+=rng.uniform(-.7,.7,p.shape)
    v=rng.uniform(-.00013,.00013,p.shape)
    v-=v.mean(0)
    if seed>=43200:p,v,_,_=scatter(seed)
    eff=rng.uniform(.38,.62,N) if mode<3 or mode==6 else np.ones(N)
    noise=rng.normal(0,3.e-11,(144,N,3))
    w=np.tile(params if mode in (2,4,5) else BASE,(N,1))
    log,q,trace,stats=simulate(kind,p,v,w,eff,noise,mode in (1,5,6),h,mode==6)
    gap,err,rms,conn,*_=stats
    ok=gap>=2.5 and err<=1.25 and rms<=30. and conn==N
    reason='群れの維持' if ok else ('安全間隔を割った' if gap<2.5 else '隊形が未収束')
    row=dict(shape=SHAPE[kind],seed=seed,mode=mode,h=h,passed=int(ok),reason=reason,
        **dict(zip(['gap_m','tail_error_m','tail_um_s','tail_connected','budget','min_lit','tx_J','updates'],stats)),
        mean_response=eff.mean(),initial_gain=float(trace[0].mean()),final_gain=float(trace[-1].mean()),
        mean_abs_calibration_error=float(np.mean(abs(trace[-1]*eff-1))))
    return row,log,q,trace,eff


def train(out):
    rows=[];history=[];calib=[]
    for seed in TRAIN:
        row,_,_,trace,eff=experiment(0,1,seed,30,BASE)
        rows.append(row)
        for t,g in enumerate(trace):
            for i,x in enumerate(g):
                history.append(dict(seed=seed,seconds=t*1200,node=i+1,response=eff[i],gain=x))
        calib.extend(trace[-1].tolist())
    g=float(np.median(calib))
    params=BASE.copy()
    params[1:4]*=g
    memory=dict(origin='SW36',parent_sha256=PARENT_HASH,train=list(TRAIN),held_out=list(TEST),scatter=list(range(43200,43232)),
        algorithm='per-node normalized LMS inverse, median of 64 final gains',gain=g,
        params=params.tolist(),delta=(params-BASE).tolist())
    (out/'inherited.json').write_bytes((json.dumps(memory,indent=2)+'\n').encode())
    save(out,'sw43-training.csv',rows)
    save(out,'sw43-history.csv',history)
    print('SW43 parent fixed, inverse gain',g,flush=True)
    return params


def view(kind,mode,record,total,cloud):
    r,log,q,trace,eff=record
    frames=[]
    for i,(data,f) in enumerate(zip(log,q)):
        note=f'平均補正 ×{f[3]:.3f}　速度差 {f[1]:.1f} µm/s'
        frames.append(frame(data,i*1200,f[0],note,['固定','学習中']))
    stats={'初期値':str(r['seed']),'同条件の成功':f'{total} / 32','平均応答':f"{r['mean_response']:.3f}",
        '学習前 → 終了時':f"{r['initial_gain']:.3f} → {r['final_gain']:.3f}",
        '応答補正の平均絶対誤差':f"{100*r['mean_abs_calibration_error']:.2f}%"}
    label=('散開・' if cloud else '')+LABEL[mode]
    return replay(kind,f'sw43-{kind}-{mode}-{cloud}',label,label+'。飛行中は 12 時間、300 秒ごとに観測した加速度から補正倍率を学ぶ。継承値は別の 8 群で学んだ 64 体の中央値。',
        '全期間で間隔 2.5 m 以上、最後の 2 時間に全機が連結し、最近接 6±1.25 m、速度差 RMS 30 µm/s 以下。',
        r['passed'],r['reason'],stats,frames)


def run(out):
    params=train(out)
    rows=[];counts=[];cases=[]
    for kind,cloud in [(0,0),(1,0),(0,1),(1,1)]:
        for mode in range(len(LABEL)):
            batch=[]
            for seed in (range(43200,43232) if cloud else TEST):
                for h in (60,30):
                    trial=experiment(kind,mode,seed,h,params)
                    rows.append(trial[0])
                    if h==30:batch.append(trial)
            s=rows[-64:]
            changed=sum(a['passed']!=b['passed'] for a,b in zip(s[::2],s[1::2]))
            total=sum(c[0]['passed'] for c in batch)
            counts.append(dict(shape=SHAPE[kind],spread=cloud,mode=mode,passed=total,n=len(batch),changed=changed,
                mean_response_error=np.mean([c[0]['mean_abs_calibration_error'] for c in batch]),
                mean_tail_m=np.mean([c[0]['tail_error_m'] for c in batch]),
                mean_tail_um_s=np.mean([c[0]['tail_um_s'] for c in batch])))
            print('SW43',kind,cloud,mode,total,changed,counts[-1]['mean_response_error'],flush=True)
            if (kind==0 and (cloud==0 or mode in (0,1,2))) or (kind==1 and mode==2):
                cases.append(view(kind,mode,batch[0],total,cloud))
    save(out,'sw43-counts.csv',counts)
    save(out,'sw43-trials.csv',rows)
    return [dict(id=43,name='飛行中の学習と継承',metric='最近接距離と 6 m の最大差',unit='m',cases=cases)]
