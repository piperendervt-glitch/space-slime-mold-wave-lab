"""Reproducible, pre-flight only optimization and replay for Wave Lab AL9--AL14."""
from __future__ import annotations
import argparse, csv, io, json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np

from dynamics import (AU,BASE,CAP,D,DAYS,HIGH,LOW,LIMIT,T0,DEG,POWER,ABS,EPS,
                      SIGMA,F0,WIDTH,MASS,integrate,laminate,heat_step,response)
from optics import tables

ROOT = Path(__file__).resolve().parent
SEED = 6014
NAMES = ['反射板','線形NN','非線形NN','熱記憶','姿勢と軌道','世代進化']
NOTES = [
    '完全反射の鏡を太陽に正対させます。光圧は太陽から離れる向きです。',
    '学習した2層に直接日射を入れます。材料の状態を固定し、左右の横向きの力を相殺します。',
    '日射で平衡温度が変わると、左右に光を曲げる割合が変わる材料を仮定。応答は瞬時です。',
    '同じ構造に熱容量を追加。直前に受けた日射の影響が温度に残ります。',
    '正対の拘束を解除し、軌道と面内姿勢を同時に評価して設計を選びました。',
    '光学構造の面積配分や配置を変異・交叉。長く許容圏に留まる設計を選びました。']
# No evaluation case is used for the ranking at any stage.
# IDs : title, tangential and radial mm/s, radial and along-track km, yaw deg, deg/h, K.
TEST = {
    'slow_push': ('進行方向 ＋0.7 mm/s',.7,0,0,0,0,0,0),
    'slow_brake': ('進行方向 −0.7 mm/s',-.7,0,0,0,0,0,0),
    'fast_push': ('進行方向 ＋1 mm/s',1,0,0,0,0,0,0),
    'fast_brake': ('進行方向 −1 mm/s',-1,0,0,0,0,0,0),
    'outgoing': ('太陽から遠ざかる ＋6 mm/s',0,6,0,0,0,0,0),
    'incoming': ('太陽へ近づく −6 mm/s',0,-6,0,0,0,0,0),
    'angle': ('傾き ＋0.3°・進行 ＋0.7 mm/s',.7,0,0,0,.3,0,0),
    'spin': ('初期回転 −0.6°/h・進行 −0.7 mm/s',-.7,0,0,0,0,-.6,0),
    'warm': ('初期温度 ＋0.1 K・進行 ＋0.7 mm/s',.7,0,0,0,0,0,.1),
    'phase': ('軌道上を150 km先行',0,0,0,150,0,0,0),
    'nominal': ('基準円軌道',0,0,0,0,0,0,0),
}
TRAIN = {
    't1': ('学習 進行 ＋0.5 mm/s',.5,0,0,0,0,0,0),
    't2': ('学習 進行 −0.9 mm/s',-.9,0,0,0,0,0,0),
    't3': ('学習 傾き ＋0.12°',.45,1,0,0,.12,0,0),
    't4': ('学習 傾き −0.2°',-.45,-1,0,0,-.2,0,0),
}
ALL = {**TEST, **TRAIN}
STATS = 'peak_m end_m rms_m first_exit_day last_out_day yaw_rms_deg yaw_max_deg incident_J mechanical_J absorbed_dynamic_J emitted_dynamic_J stored_J reentries vref_m_s final_dr_m final_dphi_rad final_spin_offset_rad_s final_T_K'.split()
PARAM = 'pair_share thermal_signed high_fraction width_K placement capacity_J_K'.split()


def run(stage,g,key,dt=60.,days=DAYS,records=0,tab=None):
    initial = np.array(ALL[key][1:],dtype=float)
    if tab is None:
        tab=laminate(stage,g)
    seconds=days*D
    return integrate(stage,tab,g,initial,seconds,round(seconds/dt),records)


def rank(stage,g):
    # Different training objectives, same in-flight dynamics for 13 and 14.
    tab=laminate(stage,g)
    duration=DAYS if stage!=14 else 3*365.25
    step=1200 if stage==11 else 180
    costs=[]
    for key in TRAIN:
        s,_=run(stage,g,key,step,duration,tab=tab)
        # Angular alignment alone should not hide a large position error.
        pos=(.5*s[2]+.3*s[1]+.2*s[0])/LIMIT
        match=abs(s[5])/.25
        if stage==14:
            cost=(1-s[3]/duration)+.16*np.log1p(pos)+.05*match
        else:
            cost=np.log1p(pos)+.12*match
        costs.append(cost)
    return float(.75*np.mean(costs)+.25*max(costs))


def train():
    rng=np.random.default_rng(SEED)
    trace=[]
    scores={}
    def screen(pool,stage,generation,batch):
        batch=np.asarray(batch).clip(LOW,HIGH)
        new={tuple(g):g for g in batch if (stage,tuple(g)) not in scores}
        for key,fit in zip(new,pool.map(lambda g:rank(stage,g),new.values())):
            scores[stage,key]=fit
        result=[(scores[stage,tuple(g)],i,g) for i,g in enumerate(batch)]
        for fit,i,g in result:
            trace.append([stage,generation,i,fit,*g])
        result.sort(key=lambda a:a[0])
        print('AL',stage,'gen',generation,'loss',round(result[0][0],6),flush=True)
        return np.array([r[2] for r in result])
    # Initialize JIT compilation and build optical table outside threads.
    tables()
    run(9,BASE,'t1',days=.01)
    with ThreadPoolExecutor(max_workers=6) as pool:
        grid=[]
        for strength in [-.6,-.3,0,.1,.3,.5,.6]:
            for width in [.05,.1,.25,1.0]:
                g=BASE.copy()
                g[1],g[3]=strength,width
                grid.append(g)
        selected=screen(pool,11,0,grid)[0]
        # AL13: randomized search over a deformed layout and optical/thermal material.
        pool13=rng.uniform(LOW,HIGH,(30,6))
        pool13[:,3]=np.exp(rng.uniform(np.log(LOW[3]),np.log(HIGH[3]),len(pool13)))
        joint=screen(pool,13,0,[selected,BASE,*pool13])[0]
        pop=np.vstack([joint,selected,rng.uniform(LOW,HIGH,(10,6))])
        for generation in range(12):
            best=screen(pool,14,generation,pop)
            children=list(best[:2])
            for ix in range(10):
                parents=best[rng.integers(0,5,2)]
                g=np.where(rng.random(6)<.5,*parents)
                mutation=rng.normal(size=6)*(.14*.76**generation)*(HIGH-LOW)
                children.append(g+mutation*(rng.random(6)<.55))
            pop=np.array(children)
    winners=[BASE,selected,selected,selected,joint,best[0]]
    return winners,trace


def grade(s,days):
    return '圏内' if s[4]<0 else '復帰' if s[4]<days*.75 else '再進入' if s[1]<=LIMIT else '離脱'


def csvtext(header,rows):
    dst=io.StringIO()
    writer=csv.writer(dst,lineterminator='\n')
    writer.writerow(header)
    for row in rows:
        writer.writerow([format(x,'.12g') if isinstance(x,(float,np.floating)) else x for x in row])
    return dst.getvalue()


def dump(filename,text):
    (ROOT/filename).write_bytes(text.encode('utf8'))


def descriptor(stage,g):
    if stage==9:
        return '理想鏡・正対'
    if stage==10:
        return '2層の位相板・材料固定'
    s=f'切替幅 {g[3]:.3f} K'
    if stage>=12:
        s+=f' ／ 熱容量 {g[5]:.2f} J/K'
    return s


def cases(winners,summary):
    data=dict(au=AU,days=DAYS,mass_g=10,side_mm=50,stages=[])
    rows,precision=[],[]
    def job(args):
        i,key=args
        stage=i+9
        g=winners[i]
        tab=laminate(stage,g)
        s,path=run(stage,g,key,15,records=420,tab=tab)
        q,_=run(stage,g,key,30,tab=tab)
        return i,key,s,path,q
    with ThreadPoolExecutor(max_workers=6) as pool:
        for i,key,s,path,q in pool.map(job,[(i,k) for i in range(6) for k in ALL]):
            stage=i+9
            if key==next(iter(ALL)):
                data['stages'].append(dict(id=stage,name=NAMES[i],description=NOTES[i],
                                          free=stage>=13,design=descriptor(stage,winners[i]),cases=[]))
            assert np.isfinite(s).all() and np.isfinite(path).all()
            # All physics steps enter the score, including those not displayed.
            label=grade(s,DAYS)
            kind='訓練' if key in TRAIN else '検証'
            precision.append([stage,key,q[0],s[0],q[1],s[1],abs(q[1]-s[1]),grade(q,DAYS),label])
            rows.append([stage,key,kind,label,*ALL[key][1:],*s[:-1],s[-1] if stage!=9 else ''])
            samples=[]
            for point in path:
                vals=[round(v,p) for v,p in zip(point.tolist(), (7,12,12,12,7,7,7,10,10,8))]
                if stage==9:
                    vals[-1]=None
                samples.append(vals)
            data['stages'][-1]['cases'].append(dict(name=ALL[key][0],split=kind,status=label,
                peak_km=s[0]/1000,end_km=s[1]/1000,limit_km=LIMIT/1000,samples=samples))
            if key=='t4':
                print('Finished AL',stage,flush=True)
    summary['convergence_max_m']=max(row[6] for row in precision)
    summary['grade_disagreements']=sum(row[7]!=row[8] for row in precision)
    dump('precision.csv',csvtext(['stage','case','peak30_m','peak15_m','end30_m','end15_m','difference_m','grade30','grade15'],precision))
    dump('trials.csv',csvtext(['stage','case','split','result','dv_mm_s','vr_mm_s','dr_km','phase_km','yaw_deg','spin_deg_h','bias_K',*STATS],rows))
    dump('results.json',json.dumps(data,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n')


def sensitivity(winners):
    """Out-of-objective controls. No genes/weights re-fit in these trials."""
    extra=[]
    for stage in range(9,15):
        g=winners[stage-9]
        for key in ('slow_push','slow_brake','phase'):
            extra.append(('10_years',stage,g,key,3652.5,90,False))
        if stage>9:
            for key in ('nominal','slow_push','slow_brake'):
                extra.append(('absorbed_drag',stage,g,key,DAYS,60,True))
    for key in ('slow_push','angle','spin','warm'):
        # Track the same AL12 material after releasing the pointing constraint.
        extra.append(('released_AL12',13,winners[3],key,DAYS,15,False))
    for stage in (13,14):
        for key in ('angle','spin'):
            extra.append(('refined',stage,winners[stage-9],key,DAYS,7.5,False))
    def one(spec):
        what,stage,g,key,days,step,pr=spec
        s,_=integrate(stage,laminate(stage,g),g,np.array(ALL[key][1:],float),
                      days*D,round(days*D/step),0,pr)
        return [what,stage,key,days,step,grade(s,days),*s[:7],s[12]]
    with ThreadPoolExecutor(max_workers=6) as pool:
        rows=list(pool.map(one,extra))
    dump('sensitivity.csv',csvtext(['variant','model','case','days','dt_s','result',*STATS[:7],'reentries'],rows))
    # Two absorbers with identical illumination now but opposite recent histories.
    # A one-hour, +/-0.1% flux excursion, then back to the same 1 au intensity.
    g=winners[3]
    tab=laminate(12,g)
    replay=[]
    for sgn in (-1,1):
        temp=T0
        for second in range(-3600,10801):
            flux=1+sgn*.001 if second<0 else 1.
            equilibrium=T0*flux**.25
            if second%60==0:
                line=[sgn,second,flux,equilibrium,temp]
                for stage,t in [(11,equilibrium),(12,temp)]:
                    _,ct,_=response(tab,stage,0.,t,g[3])
                    line.append(ct*F0*flux*1e9)
                replay.append(line)
            temp=heat_step(temp,equilibrium,1.,g[5])
    dump('memory.csv',csvtext(['prior','second','flux_relative','equilibrium_K','temp_K',
                               'instant_nN','delayed_nN'],replay))


def main():
    global ROOT
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--out',type=Path,default=ROOT)
    parser.add_argument('--replay',action='store_true',help='skip optimization, use saved winners')
    args=parser.parse_args()
    source=ROOT
    ROOT=args.out.resolve()
    ROOT.mkdir(parents=True,exist_ok=True)
    if args.replay:
        winners=np.array(json.loads((source/'winners.json').read_text()))
    else:
        winners,trace=train()
        dump('training.csv',csvtext(['stage','generation','index','cost',*PARAM],trace))
        dump('winners.json',json.dumps([x.tolist() for x in winners],indent=2)+'\n')
    summary={}
    cases(winners,summary)
    sensitivity(winners)
    from approach import crossings
    dump('crossing.csv',csvtext(*crossings(winners[3])))
    print('Refinement (30 vs 15 s):',summary,flush=True)


if __name__=='__main__':
    main()
