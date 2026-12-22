"""SW11–15. Formation relative to local landmarks, not to a prescribed origin.
Times in seconds, positions in m, velocities in m/s. Normal incidence along +Z.
"""
from pathlib import Path
from math import sqrt
import csv, sys
import numpy as np
from numba import njit

HERE=Path(__file__).resolve().parent
sys.path.insert(0,str(HERE.parent/'swarm'))
from motion import optics, MASS, CONTACT
from links import graph, limits, MODES, pairs, largest

KS, KD = 4.,1.25
HOURS = {11:12,12:16,13:16,14:24,15:24}
TRAIN = tuple(range(100,106))
HELD = tuple(range(200,224))

def slots():
    return np.array([(x,y) for y in (-8.,0.,8.) for x in (-12.,-4.,4.,12.)])

def winners(out=HERE):
    with (Path(out)/'basics-winners.csv').open(encoding='utf8',newline='') as f:
        return {r['mode']:(float(r['ks']),float(r['kd'])) for r in csv.DictReader(f)}

def initial(stage,seed):
    rng=np.random.default_rng(seed)
    p=slots()
    v=np.zeros_like(p)
    cal=np.ones(12)
    sign=np.sign(p[:,0])
    outward=.00045
    if stage==11:
        p+=rng.uniform(-2.2,2.2,p.shape)
        v+=rng.uniform(-.00004,.00004,v.shape)
    if stage==12:
        outward=rng.uniform(.0004,.0005)
    if stage==13:
        # Two initial disconnected groups. The inertial approach is identical in every mode.
        p[:,0]+=sign*rng.uniform(10.8,11.5)
        v[:,0]-=sign*rng.uniform(.000208,.000232)
        p[:,1]+=sign*rng.uniform(-1.4,1.4)
    if stage==14:
        v+=rng.uniform(-.000035,.000035,v.shape)
        cal-=rng.uniform(0.,.08,len(cal))
    if stage==15:
        p+=rng.uniform(-1.7,1.7,p.shape)
        v+=rng.uniform(-.000075,.000075,v.shape)
        v[:,0]+=sign*rng.uniform(-.000065,.000065)
        cal-=rng.uniform(0.,.12,len(cal))
        outward=rng.uniform(.00026,.00055)
    return p,v,cal,outward

@njit(cache=True)
def split(stage,t,a):
    """An onboard open-loop optical schedule with matched position/velocity setpoints."""
    if stage<14:return 0.,0.,0.
    T=7200.
    s=t-21600.
    if s<0 or s>=5*T:return 0.,0.,0.
    if s<2*T:
        w=min(s,2*T-s)
        return (.5*a*w*w if s<T else a*(T*T-.5*w*w)), a*w, (1. if s<T else -1.)
    if s<3*T:return a*T*T,0.,0.
    w=min(s-3*T,5*T-s)
    return (a*(T*T-.5*w*w) if s<4*T else .5*a*w*w), -a*w, (-1. if s<4*T else 1.)


@njit(cache=True)
def solve(stage,duration,step,reach,g,p,v,cal,kick,grid,amax,record):
    """The evaluator recentres the template; the local controller cannot access that shift."""
    ks,kd=g
    live=np.ones(12,np.bool_)
    goals=np.empty_like(grid)
    target=np.empty_like(grid)
    ref_v=np.zeros(12)
    acc=np.zeros_like(grid)
    degree=np.zeros(12,np.int64)
    seen=-1000000
    assumed=False
    takeover=-1
    gap=1.e10
    contact=-1.
    peak_split=tail=reserve_tail=speed_tail=0.
    ever_broken=False
    first_relink=-1
    initial_rms=0.
    last_rms=0.
    steps=duration//step
    # t, formation rms, slot 12 miss, cross gap, nearest, power usage; fleet p, live, u, desired slots.
    path=np.zeros((duration//300+1 if record else 0,12,10))
    for k in range(steps+1):
        t=k*step
        if stage==12 or stage==15:
            if t==7200:
                live[10]=False
                v[10,1]+=kick
            # Backup 12 uses the loss of a formerly received direct beacon.
            # There is no knowledge of the configured failure instant.
            if live[10] and reach>0.:
                d2=(p[11,0]-p[10,0])**2+(p[11,1]-p[10,1])**2
                if d2<=reach*reach: seen=t
            if not assumed and seen>=0 and t-seen>300:
                assumed=True
                takeover=t
        offset,offset_v,pulse=split(stage,t,.95*amax)
        sx=sy=svx=svy=0.
        count=0
        for i in range(12):
            direction = 1. if grid[i,0]>0 else -1.
            # Control uses the backup's local claim. Scoring uses the requested assignment.
            goals[i,0]=grid[10 if i==11 and assumed else i,0]+direction*offset
            goals[i,1]=grid[i,1]
            target[i,0]=grid[10 if i==11 and not live[10] else i,0]+direction*offset
            target[i,1]=grid[i,1]
            ref_v[i]=direction*offset_v
            degree[i]=0
            acc[i,0]=acc[i,1]=0.
            if live[i]:
                count+=1
                sx+=p[i,0]-target[i,0]
                sy+=p[i,1]-target[i,1]
                svx+=v[i,0]-ref_v[i]
                svy+=v[i,1]
        sx/=count
        sy/=count
        svx/=count
        svy/=count
        rss=rv=0.
        cross=1.e10
        nearest=1.e10
        for i in range(12):
            if live[i]:
                rss+=(p[i,0]-sx-target[i,0])**2+(p[i,1]-sy-target[i,1])**2
                rv+=(v[i,0]-svx-ref_v[i])**2+(v[i,1]-svy)**2
            for j in range(i+1,12):
                dx=p[j,0]-p[i,0]
                dy=p[j,1]-p[i,1]
                d2=dx*dx+dy*dy
                nearest=min(nearest,d2)
                if not (live[i] and live[j]):continue
                if grid[i,0]*grid[j,0]<0:cross=min(cross,d2)
                if reach<=0. or d2>reach*reach:continue
                # Local range, bearing, relative velocity and exchanged slot displacement.
                ux=ks*(dx-goals[j,0]+goals[i,0])/10.+kd*(v[j,0]-v[i,0]-ref_v[j]+ref_v[i])/.0005
                uy=ks*(dy-goals[j,1]+goals[i,1])/10.+kd*(v[j,1]-v[i,1])/.0005
                acc[i,0]+=ux
                acc[i,1]+=uy
                acc[j,0]-=ux
                acc[j,1]-=uy
                degree[i]+=1
                degree[j]+=1
        last_rms=sqrt(rss/count)
        miss=sqrt((p[11,0]-sx-target[11,0])**2+(p[11,1]-sy-target[11,1])**2)
        cross=sqrt(cross)
        peak_split=max(peak_split,cross)
        if k==0:initial_rms=last_rms
        if cross>reach:ever_broken=True
        if ever_broken and cross<=reach and first_relink<0:first_relink=t
        if t>=duration-3600:
            tail=max(tail,last_rms)
            reserve_tail=max(reserve_tail,miss)
            speed_tail=max(speed_tail,1000*sqrt(rv/count))
        for i in range(12):
            ux=acc[i,0]/max(1,degree[i])
            uy=acc[i,1]/max(1,degree[i])
            if live[i]:ux+=.95*pulse*(1. if grid[i,0]>0 else -1.)
            power=cal[i]/max(1.,abs(ux)+abs(uy))
            acc[i,0]=amax*ux*power
            acc[i,1]=amax*uy*power
            if record and t%300==0:
                r=path[t//300,i]
                r[0]=p[i,0]
                r[1]=p[i,1]
                r[2]=live[i]
                r[3]=power*(abs(ux)+abs(uy))
                r[4]=target[i,0]+sx
                r[5]=target[i,1]+sy
                r[6]=last_rms
                r[7]=miss
                r[8]=cross
                r[9]=sqrt(nearest)
        if k==steps:break
        # Minimum centre distance on every chord, including the drifting failed unit.
        for i in range(12):
            for j in range(i+1,12):
                dx=p[j,0]-p[i,0]
                dy=p[j,1]-p[i,1]
                vx=v[j,0]-v[i,0]+.5*step*(acc[j,0]-acc[i,0])
                vy=v[j,1]-v[i,1]+.5*step*(acc[j,1]-acc[i,1])
                h=min(step,max(0.,-(dx*vx+dy*vy)/max(1.e-30,vx*vx+vy*vy)))
                gap=min(gap,sqrt((dx+h*vx)**2+(dy+h*vy)**2))
                if gap<CONTACT and contact<0:contact=float(t)
        for i in range(12):
            for j in range(2):
                p[i,j]+=step*(v[i,j]+.5*step*acc[i,j])
                v[i,j]+=step*acc[i,j]
    return np.array([initial_rms,tail,last_rms,speed_tail,gap,peak_split,cross,reserve_tail,
                     float(takeover),float(first_relink),contact]),path



FIELDS='initial_rms_m tail_rms_m end_rms_m tail_speed_mm_s gap_m max_cross_m end_cross_m reserve_tail_m takeover_s intergroup_restored_s contact_step_start_s'.split()

def simulate(stage,mode,seed,g=(KS,KD),dt=30,record=False,variant='standard'):
    if dt not in (60,30,15):raise ValueError('Only integral clock divisions')
    p,v,cal,kick=initial(stage,seed)
    if variant=='stationary_fault':kick=0.
    elif variant=='no_approach':v[:]=0.
    elif variant=='double_error':
        v*=2.
        cal=2.*cal-1.
    elif variant!='standard':raise ValueError(variant)
    a,d=solve(stage,3600*HOURS[stage],dt,limits(mode),np.array(g,float),p,v,cal,kick,
              slots(),optics()[1]/MASS,record)
    return dict(zip(FIELDS,map(float,a))),d

def issue(stage,m):
    if m['gap_m']<CONTACT:return '外接球の接触'
    if m['gap_m']<2.5:return '安全間隔を下回った'
    if stage in (14,15) and m['max_cross_m']<26.:return '分離距離が不足'
    if stage in (12,15) and m['reserve_tail_m']>1.25:return '予備機が担当位置に届かず'
    if m['tail_rms_m']>1.:return '終盤の形状が許容外'
    if m['tail_speed_mm_s']>.05:return '終盤の相対速度が過大'
    return ''

def loss(stage,m):
    z=m['tail_rms_m']+.5*m['tail_speed_mm_s']/.05
    if stage in (12,15):z+=.5*m['reserve_tail_m']/1.25
    if stage in (14,15):z+=max(0.,26.-m['max_cross_m'])
    z+=3.*max(0.,2.5-m['gap_m'])
    z+=2.*bool(issue(stage,m))+20.*(m['gap_m']<CONTACT)
    return z



def save(out,name,rows):
    with (Path(out)/name).open('w',encoding='utf8',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)

def train(mode,rows):
    rng=np.random.default_rng(61115)
    lo=np.array([.8,.4])
    hi=np.array([12.,3.5])
    pop=rng.uniform(lo,hi,(9,2))
    pop[0]=KS,KD
    for epoch in range(5):
        scores=[]
        for ind,g in enumerate(pop):
            tasks=[(15,s) for s in TRAIN]+[(i,104) for i in range(11,15)]
            run=[(s,simulate(s,mode,q,g,60)[0]) for s,q in tasks]
            cost=[loss(s,m) for s,m in run]
            scores.append(dict(mode=mode,generation=epoch,index=ind,ks=g[0],kd=g[1],
                score=.5*np.mean(cost)+.5*max(cost),
                train_pass=sum(not issue(s,m) for s,m in run if s==15),
                kept=sum(not issue(s,m) for s,m in run if s<15)))
        order=sorted(range(len(pop)),key=lambda x:scores[x]['score'])
        for i,row in enumerate(scores):
            row['generation_best']=int(i==order[0])
        rows.extend(scores)
        if epoch==4:return scores[order[0]]
        elite=pop[order[:3]]
        pop[0:2]=elite[:2]
        for i in range(2,len(pop)):
            a,b=rng.integers(0,3,2)
            child=np.where(rng.random(2)<.5,elite[a],elite[b])
            pop[i]=np.clip(child+rng.normal(size=2)*(.15/(1+epoch*.5))*(hi-lo),lo,hi)

def select(out):
    trials=[]
    best=[train(m,trials) for m in MODES]
    save(out,'basics-training.csv',trials)
    save(out,'basics-winners.csv',best)
    return winners(out)



def trial(stage,mode,seed,g,policy,variant='standard'):
    m,_=simulate(stage,mode,seed,g,30,variant=variant)
    f,_=simulate(stage,mode,seed,g,15,variant=variant)
    return dict(stage=stage,mode=mode,seed=seed,policy=policy,variant=variant,
                ks=g[0],kd=g[1],passed=int(not issue(stage,m)),reason=issue(stage,m) or '成功',
                **m,fine_passed=int(not issue(stage,f)),fine_gap_m=f['gap_m'],
                fine_tail_rms_m=f['tail_rms_m'],fine_tail_speed_mm_s=f['tail_speed_mm_s'])

def challenges(out,policies):
    rows=[]
    for stage,variant in ((12,'stationary_fault'),(13,'no_approach'),(15,'double_error')):
        for mode in MODES:
            for seed in (HELD if stage==15 else range(4)):
                rows.append(trial(stage,mode,seed,policies[mode],'learned',variant))
    save(out,'basics-stress.csv',rows)


NAMES={
    11:('格子の形成','8 m 間隔の格子からランダムにずらした 12 体。通信相手との相対位置と速度で形を整える。','格子の誤差'),
    12:('欠員の補充','2 時間後に 11 号が停止して離れる。12 号は以前届いていた信号が 5 分を超えて途切れると空いた役割を引き継ぐ。','予備機の誤差'),
    13:('二群の合流','6 体ずつの二群に接近する初速を与える。通信が届いてから減速し、1 枚の格子を作れるか試す。','格子の誤差'),
    14:('分離と再合流','6 時間後に事前設定した光圧で左右に離れ、12 時間後から戻る。初速と偏向効率には個体差がある。','二群の最短距離'),
    15:('世代学習と再試験','欠員補充、分離、再合流を組み合わせて 5 世代探索。未学習 24 条件の先頭を表示。再試験は SW11〜14 の各 4 件。','格子の誤差')
}

def replay(stage,mode,g,rows,logs):
    seed=HELD[0] if stage==15 else 0
    m,data=simulate(stage,mode,seed,g,30,True)
    why=issue(stage,m)
    # Scoring uses all integration steps. Replays sample every 10–20 min
    # plus the transition to the standby rule at 2 h 05 min.
    stride={11:2,12:3,13:3,14:4,15:4}[stage]
    frames=[]
    for idx,block in enumerate(data):
        t=idx*300
        if idx%stride and not (stage in (12,15) and t in (6900,7500)):continue
        p=np.column_stack((block[:,:2],np.zeros(12)))
        live=block[:,2]>0
        goals=np.column_stack((block[:,4:6],np.zeros(12)))
        net=graph(p,live,mode)
        links=pairs(net)
        value=block[0,7 if stage==12 else 8 if stage==14 else 6]
        logs.append(dict(mode=mode,time_s=t,live=int(live.sum()),edges=len(links),
            largest_component=largest(net,live),rms_m=block[0,6],backup_error_m=block[0,7],
            intergroup_m=block[0,8],nearest_m=block[0,9],max_pressure_fraction=block[:,3].max()))
        note='近隣とのずれを観測'
        if stage in (12,15):
            if t<7200:note='11 号と 12 号が隣接'
            elif t==7200:note='11 号が停止'
            elif m['takeover_s']<0 or t<m['takeover_s']:note='予備機に交代指示なし'
            else:note='12 号が役割を引き継ぐ'
        if stage==13:note='二群は通信圏外' if block[0,8]>limits(mode) else '二群の間に通信経路'
        if stage>=14 and t>=21600:
            note='左右へ分離' if t<36000 else '二群で飛行' if t<43200 else '合流へ向けて反転' if t<57600 else '合流後のずれを観測'
        if t>=HOURS[stage]*3600-3600:note='最後の 1 時間を判定'
        f=dict(t=t,p=p.round(5).tolist(),alive=live.tolist(),signals=np.clip(block[:,3],0,1).round(5).tolist(),
               links=links,value=round(float(value),7),slots=goals.round(5).tolist(),note=note)
        if stage==12:f['target']=f['slots'][11]
        frames.append(f)
    stats={'終盤の誤差':f"{m['tail_rms_m']:.3f} m",'最短間隔':f"{m['gap_m']:.2f} m"}
    if stage==15:
        group=[r for r in rows if r['mode']==mode]
        for tag,label in [('baseline','学習前'),('learned','学習後')]:
            count=sum(r['passed'] for r in group if r['stage']==15 and r['policy']==tag)
            stats[label]=f"{count} / 24"
        keep=sum(r['passed'] for r in group if r['stage']<15 and r['policy']=='learned')
        stats['再試験']=f"{keep} / 16"
    else:
        stats['終盤の速度差']=f"{m['tail_speed_mm_s']:.3f} mm/s"
        if stage==11:stats['初期の誤差']=f"{m['initial_rms_m']:.2f} m"
        if stage==12:stats['交代開始']='なし' if m['takeover_s']<0 else '2 時間 5 分'
        if stage==13:stats['最初の通信']='なし' if m['intergroup_restored_s']<0 else f"{m['intergroup_restored_s']/3600:.2f} h"
        if stage==14:stats['最大分離']=f"{m['max_cross_m']:.2f} m"
    return dict(mode=mode,passed=not why,reason=why or ('検証例で合格' if stage==15 else '安全に隊形を維持'),
                stats=stats,frames=frames)

def run(out):
    out=Path(out)
    out.mkdir(parents=True,exist_ok=True)
    rows=[]
    stages=[]
    current={m:(KS,KD) for m in MODES}
    for stage in range(11,16):
        name,desc,metric=NAMES[stage]
        print(f'SW{stage} {name}',flush=True)
        for mode in MODES:
            for seed in (HELD if stage==15 else range(4)):
                rows.append(trial(stage,mode,seed,(KS,KD),'baseline'))
        if stage==15:
            current=select(out)
            for mode in MODES:
                for s in (15,11,12,13,14):
                    for seed in (HELD if s==15 else range(4)):
                        rows.append(trial(s,mode,seed,current[mode],'learned'))
        logs=[]
        cases=[replay(stage,m,current[m],rows,logs) for m in MODES]
        rule='全組 2.5 m 以上。最後の 1 時間は格子誤差 1 m 以下、速度差 0.05 mm/s 以下。'
        if stage in (12,15):rule+='同じ時間に予備機の誤差 1.25 m 以下。'
        if stage in (14,15):rule+='二群が一度 26 m 以上離れること。'
        stages.append(dict(id=stage,code=f'SW{stage}',name=name,description=desc,metric=metric,
                           unit='m',criterion=rule,cases=cases))
        save(out,f'basics-sw{stage}.csv',logs)
    save(out,'basics-trials.csv',rows)
    challenges(out,current)
    return stages

def check():
    assert not set(TRAIN).intersection(HELD)
    p=slots()
    assert p.shape==(12,2)
    assert np.all(p.mean(0)==0.)
    # A prescribed separation and return exactly close in the ideal open loop.
    a=optics()[1]/MASS
    for mode in MODES:
        m,d=solve(14,86400,30,limits(mode),np.array([KS,KD]),p.copy(),np.zeros_like(p),
                  np.ones(12),.0,p,a,True)
        assert m[1]<1.e-8 and abs(m[5]-(8.+1.9*a*7200**2))<1.e-8
        assert np.max(d[:,:,3])<=1.+1.e-14
        v,h=simulate(12,mode,0,record=True)
        assert v['takeover_s']==(-1 if mode=='off' else 7500.)
        assert h[23,:,2].sum()==12 and h[24,:,2].sum()==11
        assert np.all(h[24:,10,3]==0.)
        m,d=simulate(13,mode,0,record=True,variant='no_approach')
        assert m['intergroup_restored_s']<0 and abs(m['initial_rms_m']-m['end_rms_m'])<1.e-6
    q,v,c,k=initial(11,0)
    m,d=simulate(11,'off',0,record=True)
    assert np.max(abs(d[-1,:,:2]-q-43200*v))<1.e-8
    # All controllers are translation and Galilean invariant in the XY plane.
    x=solve(11,43200,30,limits('passive'),np.array([KS,KD]),q+3.,v+.0007,c,k,p,a,False)[0]
    m,_=simulate(11,'passive',0)
    assert np.max(abs(x-np.array(list(m.values()))))<1.e-7
    return True

if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=HERE)
    for stage in run(parser.parse_args().out):
        for row in stage['cases']:print(stage['code'],row['mode'],row['passed'],row['stats'])
    check()
