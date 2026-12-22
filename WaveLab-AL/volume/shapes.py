"""SW19–20: 3D local formation control and reunion in a uniform beam.
SI for integration. Fixed attitude, gravity-free environment. Each craft steers
its own incident optical flux. No true springs or hidden centroid controller.
"""
from pathlib import Path
from itertools import product
from math import sqrt, cos, sin
import csv,sys
import numpy as np
from numba import njit
HERE=Path(__file__).resolve().parent
sys.path.append(str(HERE.parent/'formation'))
import solar
from links import MODES,limits,graph,pairs,largest
from motion import CONTACT
from basics import winners,save
H=3600
LABELS={'tetra':'正四面体','cube':'立方体','shell':'球殻・正二十面体','twins':'分離と再合流'}
CARRIERS={'off':'通信なし','passive':'受動光','active':'60 GHz'}
SEEDS=tuple(range(71900,71916))
EDGE=9.
AXIS=np.array([.48,-.36,.8])  # split obliquely, including depth

def geometry(shape):
    tetra=np.array([[1,1,1],[1,-1,-1],[-1,1,-1],[-1,-1,1]],dtype=float)
    if shape=='tetra':
        q=tetra*EDGE/sqrt(8.)
    elif shape=='cube':
        q=np.array(list(product((-1.,1.),repeat=3)))*EDGE/2.
    elif shape=='shell':
        phi=(1.+sqrt(5.))/2
        q=EDGE/2.*np.array([np.roll([0.,a,b*phi],j)
                        for j in range(3) for a,b in product((-1.,1.),repeat=2)])
    elif shape=='twins':
        # Each half has four non-coplanar points. A fixed spatial rotation
        # avoids lining the wings up along the light direction.
        a=tetra*7.5/sqrt(8.)
        x=np.array([.6,.8,0.]);y=np.cross(AXIS,x)
        a=a@np.array([x,y,AXIS])
        return np.vstack([a-6.75*AXIS,a+6.75*AXIS])
    else:raise ValueError(shape)
    # Present the cube and shell obliquely so that no two plates are coaxial.
    c,s=cos(.38),sin(.38)
    b,d=cos(.57),sin(.57)
    return q@np.array([[1.,0.,0.],[0.,c,-s],[0.,s,c]])@np.array([[b,0.,d],[0.,1.,0.],[-d,0.,b]])

def initial(shape,seed,derate):
    rng=np.random.default_rng(seed)
    grid=geometry(shape)
    p=grid.copy()
    p[:,2]*=.57 if shape!='twins' else .95
    p+=rng.uniform(-.65,.65,p.shape)
    v=rng.uniform(-.000045,.000045,p.shape)
    cal=1.-rng.uniform(0.,derate,len(p))
    return grid,p-p.mean(0),v-v.mean(0),cal

@njit(cache=True)
def schedule(t):
    # 8 h acquire, four 7 h light-pressure pulses with one 7 h coast at the apex.
    # No position is set by this schedule. Return is preprogrammed by each clock.
    h=7.*H
    a=2.25e-8
    s=t-8*H
    if s<0 or s>=5*h:return 0.,0.,0.
    if s<2*h:
        w=min(s,2*h-s)
        return (.5*a*w*w if s<h else a*(h*h-.5*w*w)), a*w, (a if s<h else -a)
    if s<3*h:return a*h*h,0.,0.
    w=min(s-3*h,5*h-s)
    return (a*(h*h-.5*w*w) if s<4*h else .5*a*w*w), -a*w, (-a if s<4*h else a)

@njit(cache=True,nogil=True)
def integrate(grid,p,v,cal,ks,kd,reach,step,duration,record,bounds,split,noz,miss_return,stride,pulse_gain=0.,damping_z=0.):
    count=len(p)
    lo,hi,side=bounds
    zcap=min(-lo,hi)
    steps=duration//step
    nframe=duration//stride+1 if record else 0
    data=np.zeros((nframe,count,12))
    meta=np.zeros((nframe,6))
    orient=np.zeros(count)
    if split:
        for i in range(count):orient[i]=1. if i>=count//2 else -1.
    accel=np.zeros_like(grid)
    u=np.zeros_like(grid)
    ref=grid.copy()
    vr=np.zeros_like(grid)
    d=np.zeros(count,np.int64)
    mean=np.zeros(3)
    mv=np.zeros(3)
    w=np.zeros_like(grid)
    gap2=1.e15
    initial_rms=tail=tail_speed=peak_cross=last=peak_xy=peak_z=0.
    low_depth=1.e9
    disconnect=rejoin=contact=-1.
    disconnected_s=0
    for k in range(steps+1):
        t=step*k
        offset,rate,drive=schedule(t) if split else (0.,0.,0.)
        mean[:]=0.
        mv[:]=0.
        u[:,:]=0.
        d[:]=0
        for i in range(count):
            for a in range(3):
                ref[i,a]=grid[i,a]+orient[i]*offset*AXIS[a]
                vr[i,a]=orient[i]*rate*AXIS[a]
                mean[a]+=(p[i,a]-ref[i,a])/count
                mv[a]+=(v[i,a]-vr[i,a])/count
        rss=rv=0.
        var_z=0.
        for i in range(count):
            for a in range(3):
                rss+=(p[i,a]-ref[i,a]-mean[a])**2
                rv+=(v[i,a]-vr[i,a]-mv[a])**2
            var_z+=(p[i,2]-mean[2])**2/count
        last=sqrt(rss/count)
        if k==0:initial_rms=last
        if t>=duration-H:
            tail=max(tail,last)
            tail_speed=max(tail_speed,sqrt(rv/count))
            low_depth=min(low_depth,sqrt(var_z))
        cross=1.e15
        for i in range(count):
            for j in range(i):
                d2=0.
                for a in range(3):d2+=(p[j,a]-p[i,a])**2
                gap2=min(gap2,d2)
                if orient[j]!=orient[i]:cross=min(cross,d2)
                if reach<=0. or d2>reach**2:continue
                d[i]+=1
                d[j]+=1
                # Only relative measurements of heard neighbors and assigned
                # offsets enter this local rule. mean and mv above are grading only.
                for a in range(3):
                    e=p[j,a]-p[i,a]-(ref[j,a]-ref[i,a])
                    de=v[j,a]-v[i,a]-(vr[j,a]-vr[i,a])
                    cmd=ks*e/10.+kd*de/.0005
                    if a==2 and damping_z:
                        cmd+=damping_z*de/.0005
                    u[i,a]+=cmd
                    u[j,a]-=cmd
        if split:
            cross=sqrt(cross)
            peak_cross=max(peak_cross,cross)
            if reach>0:
                if cross>reach:
                    if disconnect<0:disconnect=t
                    if k<steps:disconnected_s+=step
                elif disconnect>=0 and rejoin<0:rejoin=t
        else:cross=0.
        for i in range(count):
            norm=max(1,d[i])
            drive_i=orient[i]*drive
            # Optional calibrated schedule. This factor acts before physical clipping.
            if pulse_gain:drive_i*=1.+pulse_gain*(1.-cal[i])
            if miss_return and t>=29*H:drive_i=0.
            x=side*u[i,0]/norm+drive_i*AXIS[0]
            y=side*u[i,1]/norm+drive_i*AXIS[1]
            xy=max(1.,(abs(x)+abs(y))/side)
            accel[i,0]=cal[i]*x/xy
            accel[i,1]=cal[i]*y/xy
            z=zcap*u[i,2]/norm+drive_i*AXIS[2]
            accel[i,2]=0. if noz else cal[i]*min(hi,max(lo,z))
            peak_xy=max(peak_xy,(abs(accel[i,0])+abs(accel[i,1]))/side)
            peak_z=max(peak_z,accel[i,2]/hi,accel[i,2]/lo)
        if gap2<CONTACT**2 and contact<0:contact=t
        if record and t%stride==0:
            r=t//stride
            for i in range(count):
                for a in range(3):
                    data[r,i,a]=p[i,a]
                    data[r,i,3+a]=v[i,a]
                    data[r,i,6+a]=accel[i,a]
                    data[r,i,9+a]=ref[i,a]+mean[a]
            meta[r,:]=np.array([float(t),last,sqrt(rv/count),sqrt(var_z),cross,sqrt(gap2)])
        if k==steps:break
        # Exact constant-acceleration steps. Also check closest approach along
        # every swept chord, with a conservative curvature allowance below.
        for i in range(count):
            for a in range(3):w[i,a]=step*(v[i,a]+.5*step*accel[i,a])
            for j in range(i):
                dot=ww=0.
                for a in range(3):
                    dot+=(w[j,a]-w[i,a])*(p[j,a]-p[i,a])
                    ww+=(w[j,a]-w[i,a])**2
                b=max(0.,min(1.,-dot/max(ww,1.e-35)))
                dd=0.
                for a in range(3):dd+=(p[j,a]-p[i,a]+b*(w[j,a]-w[i,a]))**2
                gap2=min(gap2,dd)
        for i in range(count):
            for a in range(3):
                p[i,a]+=w[i,a]
                v[i,a]+=step*accel[i,a]
    return np.array([initial_rms,last,tail,tail_speed*1000,sqrt(gap2),low_depth,peak_cross,
                     disconnect,rejoin,float(disconnected_s),peak_xy,peak_z,contact]),data,meta

FIELDS=('initial_m end_m tail_rms_m tail_speed_mm_s gap_m min_z_std_tail_m peak_cross_m '
        'lost_s rejoined_s separated_s peak_xy_ratio peak_z_ratio contact_detect_s').split()
POLICY=winners(HERE.parent/'formation')
BOUNDS=solar.envelope()

def trial(shape,mode,seed=SEEDS[0],variant='normal',step=30,record=False,extra=(0.,0.)):
    grid,p,v,cal=initial(shape,seed,.28 if variant=='weak' else .06)
    if variant in ('flat','flat_xy'):
        p[:,2]=0.
        v[:,2]=0.
    split=shape=='twins'
    hours=60 if split else 30
    stride=1800 if split else 900
    assert stride%step==0 and H%step==0
    summary,data,meta=integrate(grid,p,v,cal,*POLICY[mode],limits(mode),step,H*hours,record,
                               BOUNDS,split,variant in ('xy','flat_xy'),variant=='coast',stride,*extra)
    row=dict(stage='SW20' if split else 'SW19',shape=shape,mode=mode,variant=variant,seed=seed,
             hours=hours,step_s=step,ks=POLICY[mode][0],kd=POLICY[mode][1],**dict(zip(FIELDS,map(float,summary))))
    row['min_z_ratio']=row['min_z_std_tail_m']/grid[:,2].std()
    # Relative acceleration magnitude <= 2 * hypot(side, max normal deviation).
    row['gap_bound_m']=row['gap_m']-np.hypot(BOUNDS[2],max(-BOUNDS[0],BOUNDS[1]))*step**2/4
    reasons=[]
    if row['gap_bound_m']<2.5:reasons.append('安全間隔を割る')
    if split and row['peak_cross_m']<26:reasons.append('分離不足')
    if row['tail_rms_m']>1:reasons.append('位置のずれが残る')
    if row['min_z_ratio']<.8:reasons.append('厚みが不足')
    if row['tail_speed_mm_s']>.05:reasons.append('速度差が残る')
    row.update(passed=int(not reasons),reason='、'.join(reasons) if reasons else
               ('分離して立体に復帰' if split else '最後の1時間、立体配置を維持'))
    return row,data,meta

def replay(shape,mode,variant='normal',label=None,extra=(0.,0.),seed=SEEDS[0]):
    r,data,meta=trial(shape,mode,seed=seed,variant=variant,record=True,extra=extra)
    split=shape=='twins'
    alive=np.ones(len(data[0]),bool)
    frames=[]
    for d,(t,err,speed,height,cross,gap) in zip(data,meta):
        net=graph(d[:,:3],alive,mode)
        force=d[:,6:9]*solar.MASS*1.e9
        force[:,2]+=solar.BASE*1.e9
        if split:
            note=('隊形を整える' if t<8*H else '分離中' if t<22*H else '離れて慣性飛行' if t<29*H
                  else '復帰指令なし' if variant=='coast' else '再合流中' if t<43*H else '復帰を判定')
            note+=f' ・ 群間 {cross:.2f} m'
        else:note=f'高さの標準偏差 {height:.2f} m'
        frames.append(dict(t=int(t),p=d[:,:3].round(5).tolist(),v=(1000*d[:,3:6]).round(6).tolist(),
                 force=force.round(6).tolist(),alive=alive.tolist(),links=pairs(net),slots=d[:,9:12].round(5).tolist(),
                 value=round(float(err),7),note=note))
    stats={'終盤最大誤差':f"{r['tail_rms_m']:.4f} m",'最短間隔':f"{r['gap_m']:.3f} m",
           '終盤の厚み比':f"{r['min_z_ratio']:.1%}",'終盤の速度差':f"{r['tail_speed_mm_s']:.4f} mm/s"}
    if split:
        stats['最大群間距離']=f"{r['peak_cross_m']:.2f} m"
        stats['群間の再接続']=f"{r['rejoined_s']/H:.2f} 時間" if r['rejoined_s']>=0 else 'なし'
    return dict(key='-'.join([shape,mode,variant]),label=label or (('' if split else LABELS[shape]+' / ')+CARRIERS[mode]),
                passed=bool(r['passed']),reason=r['reason'],stats=stats,frames=frames)

def stages():
    criterion='全期間で機体間 2.5 m 以上。最後の1時間は位置誤差 1 m 以下、相対速度 0.05 mm/s 以下、Z 方向の標準偏差が目標の 80% 以上。位置と速度は群平均を引いた二乗平均平方根。'
    s19=dict(id=19,code='SW19',name='立体隊形の復元',metric='隊形の誤差',unit='m',
        description='高さを57%に縮めた配置にばらつきを加え、近隣の情報で指定した立体に戻す。「平面から」は全機の初期 Z と Z 速度がゼロ。球殻は正二十面体の12頂点。',criterion=criterion,
        cases=[replay(shape,m) for shape in ('tetra','cube','shell') for m in MODES])
    s19['cases'].append(replay('shell','active','xy','球殻 / Z 補正なし'))
    s19['cases']+= [replay('cube','active','flat_xy','平面から / Z 補正なし'),
                     replay('cube','active','flat','平面から / 立方体へ')]
    s20=dict(id=20,code='SW20',name='立体の分離と再合流',metric='隊形の誤差',unit='m',
        description='正四面体を二群に分け、共通の時計で斜めに移動。29時間後から光圧を切り替え、元の位置関係に戻る。自発的な分裂ではない。',criterion='二群の最も近い組が一度 26 m 以上離れること。'+criterion,
        cases=[replay('twins',m) for m in MODES]+[replay('twins','active','coast','60 GHz / 復帰指令なし'),
                                                  replay('twins','active','weak','60 GHz / 効率低下')])
    return [s19,s20]

def run(out):
    rows=[]
    for shape in LABELS:
        for mode in MODES:
            variants=['normal','weak']
            if mode=='active':variants.append('coast' if shape=='twins' else 'xy')
            if mode=='active' and shape=='cube':variants+=['flat','flat_xy']
            for variant in variants:
                for seed in SEEDS:
                    r=trial(shape,mode,seed,variant)[0]
                    f=trial(shape,mode,seed,variant,15)[0]
                    for k in ('passed','tail_rms_m','tail_speed_mm_s','gap_m','min_z_ratio','peak_cross_m'):
                        r['fine_'+k]=f[k]
                    rows.append(r)
    save(out,'shapes.csv',rows)
    return stages()

if __name__=='__main__':
    for s in run(HERE):
        for c in s['cases']:print(c['label'],c['passed'],c['stats'])
