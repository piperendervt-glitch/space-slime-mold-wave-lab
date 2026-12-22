"""Pre-flight curriculum. Only training cases 0 and 1 rank designs.
No simulation state is carried across trials. Each descendant inherits the
selected material parameters, including failed designs, never the answers.
"""
import argparse, csv, io, json, math
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
import lab, gravity
from body import GENES, LOW, HIGH, BASE, T0, force, tables

HERE=Path(__file__).resolve().parent
SEED=601532
STAGES=range(15,33)
def env(s):return lab if s<27 else gravity

def case_run(s,g,t,c,q=0):
    value=env(s).run(s,g,t,c,q)
    assert value[0]>=0 and math.isfinite(value[0])
    return value

def training(s,g,t):
    a,b=(case_run(s,g,t,c) for c in (0,1))
    return .25*(a[0]+b[0])+.5*max(a[0],b[0])+.5*((not a[1])+(not b[1]))

def candidates(s,parent,tab,rng):
    # 24 trials. The parent competes unchanged. Include symmetric layouts
    # and a neutral-material ablation; the rest are local/random mutations.
    def child(**parts):
        g=parent.copy()
        for key,v in parts.items():g[GENES.index(key)]=v
        return g
    options=[parent]
    if s<=16:
        indices=[2,8]
        options.extend(child(bias=b) for b in np.linspace(-.20,.20,11))
    elif s<=18:
        indices=[0,1,2,8,9]
        options.extend(child(imbalance=0.,placement=p) for p in (0.,.03,.1,.22,.35))
    elif s<=22:
        indices=[2,3,4,5,6,7] if s>=21 else [2,3,5]
        if s<=20:
            options.extend(child(bias=0.,thermal=k,band_K=b) for k in (-.32,.32,-.65) for b in (.25,1.,2.))
        else:
            options.extend(child(bias=0.,contrast=k,lag_band_K=b) for k in (-.25,.25,-.6) for b in (.1,.4,1.))
    elif s<=26:
        indices=[3,4,5,6,7,8,1]
        for a in (-.20,-.40,-.8):
            for b in (-.1,-.3,-.6):
                options.append(child(bias=0.,imbalance=0.,thermal=a,contrast=b,band_K=.6,lag_band_K=.3))
    else:
        indices=[0,1,3,4,5,6,7,8]
        options.extend([child(imbalance=0.,bias=0.),child(imbalance=0.,bias=0.,thermal=0.,contrast=0.)])
        if s<=28:
            # Interpolate the two passive limit cases for gravity balance.
            at=lambda f:force(child(high=f),tab,1.,0.,T0)[0]
            high=np.clip((4.e-9-at(0.))/(at(1.)-at(0.)),LOW[8],HIGH[8])
            options.extend(child(high=high,imbalance=0.,bias=0.,thermal=k,contrast=0.) for k in (0.,.1,-.1))
        else:
            for a in (-.6,0.,.2,.6):
                for b in (.05,.4):
                    options.append(child(imbalance=0.,bias=0.,thermal=a,band_K=b))
    while len(options)<24:
        g=parent.copy()
        if s>=23:
            g[2]=g[9]=0.
        for i in indices:
            if rng.random()<.55:
                if rng.random()<.25:
                    g[i]=rng.uniform(LOW[i],HIGH[i])
                else:
                    g[i]+=rng.normal()*(HIGH[i]-LOW[i])*.12
        options.append(g.clip(LOW,HIGH))
    return options

def encode(rows):
    out=io.StringIO()
    w=csv.DictWriter(out,fieldnames=list(rows[0]),lineterminator='\n')
    w.writeheader()
    w.writerows(rows)
    return out.getvalue()

def reason(s,ok,m):
    if s==15 or s==16:
        return ('方向と前進量を達成' if ok else '進む方向が許容角を超過' if m['end']>.5 else '前進量が不足')
    if s==17:return '自転を抑制' if ok else '姿勢角または角速度が過大'
    if s==18:return '終盤の姿勢が安定' if ok else '傾き・角速度が終盤にも残存'
    if 19<=s<=22:return ('横力が目標範囲内' if ok else '終点の横力が目標範囲外')+f"（{m['fy_nN']:+.3f} nN）"
    if s==23:return '中心領域に到達' if ok else '中心に届かず'
    if s==24:return '外側から中心へ帰還' if ok else '外へ出てからの帰還を確認できず'
    if s==25:return '終盤の振れを抑制' if ok else '終盤の偏差が大きい'
    if s==26:return '外乱後に2回復帰' if ok else '2回の復帰・滞在を確認できず'
    if s==30:return ('円軌道への接近に成功' if ok else '終盤の位置または離心率が基準外')
    if ok:return '全期間で許容内'
    return '最大偏差が許容範囲を超過'

def select(stage,parent,tab,pool):
    rng=np.random.default_rng(SEED+stage)
    children=candidates(stage,parent,tab,rng)
    losses=list(pool.map(lambda g:training(stage,g,tab),children))
    best=min(range(len(losses)),key=losses.__getitem__)
    return children[best],losses[0],losses[best],[
        dict(stage=stage,candidate=i,selected=int(i==best),train_cost=value,**dict(zip(GENES,g)))
        for i,(g,value) in enumerate(zip(children,losses))]


def export_series(s,m):
    # Decimal rounding is for display only. Ranking uses the full calculation.
    assert np.isfinite(m).all() and m.shape[1]==14
    prec=[4,6,6,6,6,6,6,9,7,9,11,11,9,10]
    return [[round(x,p) for x,p in zip(row,prec)] for row in m.tolist()]


def experiment(folder):
    folder.mkdir(exist_ok=True,parents=True)
    def write(name,content):
        (folder/name).write_bytes(content.encode('utf8'))
    tab=tables()
    history=[]
    selected={}
    parent=BASE.copy()
    project=dict(seed=SEED,parameters=GENES,stages=[])
    report=[]
    matrix=[]
    # Compile before the thread pool to avoid oversubscribing the compiler.
    training(15,parent,tab)
    training(27,parent,tab)
    with ThreadPoolExecutor(6) as pool:
        for s in STAGES:
            g,before,after,rows=select(s,parent,tab,pool)
            selected[s]=g
            history.extend(rows)
            d=env(s).info(s)
            case_names=d.pop('cases')
            model=dict(id=s,**d,genes=g.tolist(),trainBefore=before,trainAfter=after,
                       cases=[],retest=[],passed=False)
            def replay(pair):
                j,c=pair
                return case_run(j,g,tab,c,1)
            # Only after selecting the current design, open its holdouts.
            cases=list(pool.map(replay,[(s,c) for c in range(4)]))
            for c,(cost,ok,m,path) in enumerate(cases):
                assert np.isfinite(list(m.values())).all()
                label='訓練' if c<2 else '検証'
                why=reason(s,ok,m)
                model['cases'].append(dict(name=case_names[c],split=label,passed=ok,reason=why,metrics=m,
                                           samples=export_series(s,path)))
                report.append(dict(stage=s,case=c,condition=case_names[c],split=label,passed=int(ok),
                  cost=cost,unit=d['unit'],peak=m['peak'],end=m['end'],rms=m['rms'],reason=why))
            model['passed']=all(v[1] for v in cases[2:])
            retests=list(pool.map(replay,[(j,c) for j in range(15,s) for c in (2,3)]))+cases[2:]
            for a,j in enumerate(range(15,s+1)):
                pair=retests[2*a:2*a+2]
                passed=all(v[1] for v in pair)
                matrix.append(dict(design=s,task=j,pass_both=int(passed),pass_2=int(pair[0][1]),pass_3=int(pair[1][1]),
                                   loss_2=pair[0][0],loss_3=pair[1][0]))
                model['retest'].append(passed)
            parent=g
            project['stages'].append(model)
            print('AL%d'%s,round(before,4),round(after,4),'pass',model['passed'],
                  'peak',round(cases[2][2]['peak'],6),'kept',sum(model['retest']),flush=True)
    write('results.json',json.dumps(project,ensure_ascii=False,allow_nan=False,separators=(',',':'))+'\n')
    write('training.csv',encode(history))
    write('trials.csv',encode(report))
    write('retests.csv',encode(matrix))
    return selected


if __name__=='__main__':
    p=argparse.ArgumentParser()
    p.add_argument('--out',type=Path,default=HERE)
    experiment(p.parse_args().out)
