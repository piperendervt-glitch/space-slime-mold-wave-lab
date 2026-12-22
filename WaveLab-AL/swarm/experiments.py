"""SW01-06. Communication and dropout tests, SI, one full symbol per relay tick."""
from itertools import combinations
from math import comb, exp
from pathlib import Path
import csv
import numpy as np
from links import MODES, MIN, TX, limits, ring, graph, power, pairs, largest

HERE=Path(__file__).resolve().parent
IDS=(2,6,10)  # zero-based IDs disabled in the visual example

def save(path,rows):
    with path.open('w',encoding='utf-8-sig',newline='') as f:
        w=csv.DictWriter(f,fieldnames=list(rows[0]),lineterminator='\n')
        w.writeheader()
        w.writerows(rows)

def frame(t,p,a,q,value,signals,note=''):
    return dict(t=t,p=np.round(p,6).tolist(),alive=a.tolist(),links=pairs(q),
                value=round(float(value),7),signals=np.round(signals,4).tolist(),note=note)

def case(mode,ok,reason,stats,frames):
    return dict(mode=mode,passed=bool(ok),reason=reason,stats=stats,frames=frames)

def sweep(mode,logs):
    a=np.ones(2,bool)
    frames=[]
    for k in range(101):
        d=5+k/4
        p=np.array([[-d/2,0,0],[d/2,0,0]])
        w=power(p,a,mode)[0,1]
        q=graph(p,a,mode)
        ratio=w/MIN[mode]
        if d==20:
            ok=bool(q[0,1] and q[1,0])
            ref=w
        logs.append(dict(mode=mode,range_m=d,rx_W=w,signal_to_threshold=ratio,
                         tx_W=TX[mode],bidirectional=int(bool(q[0,1] and q[1,0]))))
        frames.append(frame(k,p,a,q,ratio,[1 if TX[mode] else 0,float(q[0,1]>0)],
                            f'{d:g} m　'+('双方向に到達' if q[0,1] else '信号なし・感度未満')))
    return case(mode,ok,'20 m で双方向通信が成立' if ok else '20 m で通信できない',
                {'信号出力':f'{TX[mode]*1000:g} mW','到達距離':f'{limits(mode):.2f} m',
                 '20 m 受信':f'{ref*1.e12:.3g} pW','受信下限':f'{MIN[mode]*1.e12:g} pW' if TX[mode] else '—'},frames)

def transmit(mode,logs,dt=5):
    """A heats by illumination. At every 30 s boundary publish previous sample.
    A and B are constrained. B is a local switch powered by B, not by A's signal."""
    A=.05**2*.99
    eps=.8
    sigma=5.670374419e-8
    capacity=8.
    temp0=(.2*1361./(2*eps*sigma))**.25
    p=np.array([[-5.,0,0],[5.,0,0]])
    a=np.ones(2,bool)
    temp=temp0
    prev=state=0
    frames=[]
    received=0
    peak=0
    balance=0.
    onset=None
    max_after=0
    for t in range(0,3601,dt):
        light=1.+.012*(300<=t<1500)
        q=graph(p,a,mode,np.array([light,1.]))
        code=int(temp-temp0>=.15)
        if not t%30:
            received=prev if q[0,1] else 0
            prev=code
            if received and onset is None:onset=t
            logs.append(dict(mode=mode,time_s=t,temperature_K=temp,input_A=light,bit_A=code,
                             decoded_B=received,response_B=state,power_AB_W=q[0,1]))
            frames.append(frame(t,p,a,q,100*state,[code,state],
                          'B が高温信号を受信' if received else 'A が加熱中' if light>1 else '通常照度'))
        peak=max(peak,state)
        if t>=3300:max_after=max(max_after,state)
        if t==3600:break
        # Heater is an imposed change of the ambient flux at A only.
        def net(T):
            return A*(.2*1361.*light-2*eps*sigma*T**4)
        Q=dt*net(temp+.5*dt*net(temp)/capacity)
        temp+=Q/capacity
        balance+=Q
        state=received+(state-received)*exp(-dt/60.)
    assert abs(balance-(temp-temp0)*capacity)<1.e-8
    ok=peak>.90 and max_after<.10
    return case(mode,ok,'B で応答し、通常状態へ復帰' if ok else 'B に変化が届かなかった',
                {'A・B 間':'10 m','初回受信':f'{onset} s' if onset else 'なし',
                 '最大応答':f'{100*peak:.2f}%','終盤最大':f'{100*max_after:.3f}%'},frames)

def loop(mode,logs,break_at=None):
    # Token carries a sequence number. Only the addressed next node forwards it.
    p=ring(3,11.)
    a=np.ones(3,bool)
    who=0
    hops=0
    frames=[]
    for t in range(61):
        if t==break_at:a[1]=False
        q=graph(p,a,mode)
        if t and t%5==0 and who>=0:
            target=(who+1)%3
            if q[who,target]:
                who=target
                hops+=1
            else:who=-1
        logs.append(dict(mode=mode,time_s=t,source_id=who+1,transfers=hops,returns=hops//3))
        frames.append(frame(t,p,a,q,hops//3,[float(who==i) for i in range(3)],
                            '転送停止' if who<0 else '保持中　'+str(who+1)+' 号'))
    return case(mode,hops==12,'4 周の転送を完了' if hops==12 else '途中で信号が消失',
                {'間隔':'11 m','転送周期':'5 s','転送':str(hops)+' 回','帰還':str(hops//3)+' 回'},frames)

def flood(heard,net):
    # Synchronous store-and-forward. No end-to-end path oracle.
    return heard|np.any((net>0)&heard[:,None],axis=0)

def spread(mode,logs):
    p=ring()
    a=np.ones(12,bool)
    q=graph(p,a,mode)
    heard=np.arange(12)==0
    frames=[]
    first=None
    for t in range(81):
        if t and t%10==0:
            heard=flood(heard,q)
        if heard.all() and first is None:first=t
        if not t%10:
            logs.append(dict(mode=mode,time_s=t,receivers=int(heard.sum())-1,
                             known_ids=' '.join(str(i+1) for i in np.flatnonzero(heard))))
        frames.append(frame(t,p,a,q,heard.sum(),heard*1.,'1 号の観測を共有'))
    return case(mode,first is not None and first<=60,
                '12 体に共有' if first is not None else '発信元のみ',
                {'間隔':'10 m','直結先':f'{int((q[0]>0).sum())} 体',
                 '全体へ':f'{first} s' if first else '未到達','共有率':f'{100*heard.mean():.1f}%'},frames)
def enumerate_faults(mode,summary,rows):
    for losses in range(7):
        connected=six=count=0
        worst=12
        for failed in combinations(range(12),losses):
            alive=np.ones(12,bool)
            alive[list(failed)]=False
            net=graph(ring(),alive,mode)
            n=largest(net,alive)
            connected+=int(n==12-losses)
            six+=int(n>=6)
            worst=min(worst,n)
            count+=1
            rows.append(dict(mode=mode,failed_ids=' '.join(str(i+1) for i in failed),
                             survivors=12-losses,largest=n,all_connected=int(n==12-losses)))
        assert count==comb(12,losses)
        summary.append(dict(mode=mode,losses=losses,subsets=count,all_connected=connected,
                            six_or_more=six,minimum_largest=worst))
        if losses==3:score=connected
    # Separate example for the viewer, not the average case.
    p=ring()
    a=np.ones(12,bool)
    frames=[]
    for t in range(61):
        if t in (15,30,45):a[IDS[t//15-1]]=False
        net=graph(p,a,mode)
        n=largest(net,a)
        heard=np.arange(12)==0
        for _ in range(11):heard=flood(heard,net)
        frames.append(frame(t,p,a,net,n,heard*1.,
                            f'停止 {int((~a).sum())} 体　1 号の到達範囲を表示'))
    return case(mode,score==220,'全 220 通りで残り 9 体が接続' if score==220 else '孤立する組み合わせあり',
                {'全接続':str(score)+' / 220','全接続率':f'{score/2.2:.2f}%',
                 '表示例':'3・7・11 号停止','例の最大群':f'{n} 体'},frames)

def rejoin(mode,logs):
    """Constant relative velocity, no propulsion. At closest approach, ring side 5 m.
    Each neighbor forwards its freshest time stamp once every 30 s.
    """
    start=ring()
    tangent=np.stack([-start[:,1],start[:,0],start[:,2]],axis=1)
    v=(-.75*start+np.sqrt(3.)/4*tangent)/14400.
    alive=np.ones(12,bool)
    stamp=np.full(12,-100000)
    frames=[]
    first=lost=None
    duration=0
    longest=0
    for t in range(0,28801,30):
        if t==3600:
            alive[list(IDS)]=False
        p=start+v*t
        net=graph(p,alive,mode)
        # At t=0 only node 1 has its report. Each subsequent slot adds one hop.
        stamp=np.maximum(stamp,np.max(np.where(net>0,stamp[:,None],-100000),axis=0))
        stamp[0]=t
        fresh=alive & (stamp>=t-330)
        # Grade only information originating after the fault. Stale retained
        # data cannot count as evidence of a restored route.
        if t>=3600:
            fresh&=stamp>=3600
            if fresh.sum()==9:
                if first is None:first=t
                duration+=30 if t<28800 else 0
                longest=max(longest,duration)
            else:
                if first is not None and lost is None:lost=t
                duration=0
        n=largest(net,alive)
        logs.append(dict(mode=mode,time_s=t,spacing_m=float(np.linalg.norm(p[0]-p[1])),
                         live=int(alive.sum()),component=n,fresh=int(fresh.sum()),
                         oldest_report_age_s=t-int(stamp[alive].min()) if np.all(stamp[alive]>=0) else ''))
        if t%300==0 or t in (first,lost,3570,3630):
            note='分離後も追跡' if lost else '全員が更新を受信' if first else '停止後の新しい観測を中継' if t>=3600 else '停止前'
            frames.append(frame(t,p,alive,net,fresh.sum(),fresh*1.,note))
    ok=longest>=1800
    return case(mode,ok,'復旧後に再分断' if ok and lost else '全員へ再配信' if ok else '孤立を解消できず',
                {'停止後の全配信':f'{(first-3600)/60:.1f} 分後' if first else 'なし',
                 '最長継続':f'{longest/60:g} 分','終了時':f'{fresh.sum()} / 9','更新周期':'30 秒'},frames)

DESCRIPTIONS=[
    ('2 体の通信','間隔 5〜30 m の通信試験。距離を順に変え、受信電力を下限で割った値を表示。','20 m で双方が感度下限以上。通信なしは比を 0 とする。','受信電力 / 下限','倍'),
    ('温度の共有','A の照度を 20 分間だけ 1.2% 増加。A の昇温を 1 ビットで送り、B の局所スイッチで再現。','B の最大応答が 90% 超で、最後の 5 分間は 10% 未満。','B の応答','%'),
    ('3 体の循環','11 m 間隔。1 号の信号を 2 号、3 号、1 号の順に再送。色の濃い点が現在の保持者。','5 秒に 1 回転送し、60 秒で信号が 4 周する。','信号の帰還','周'),
    ('12 体の共有','10 m 間隔の円形配置。1 号の観測を知った個体だけが 10 秒ごとに周囲へ中継。','60 秒以内に発信元を含む 12 体へ共有。','共有済み','体'),
    ('脱落への耐性','12 体中 3 体を停止する全 220 通りを採点。表示例は 3・7・11 号を順に停止。','すべての組み合わせで残った 9 体が相互に通信できる。','最大の接続群','体'),
    ('通信網の復旧','初速により間隔が 10 → 5 → 10 m と変わる。1 時間で 3 体停止。各個体が受け取った最新の観測を中継。','停止後の新規情報が 330 秒以内に 9 体全員へ届く状態を、30 分以上連続で維持。','最新情報を保持','体')]

def run(out):
    stages=[]
    for i,fn in enumerate((sweep,transmit,loop,spread,enumerate_faults,rejoin),1):
        print(f'SW{i:02} {fn.__name__}',flush=True)
        logs=[]
        rows=[]
        name,description,criterion,metric,unit=DESCRIPTIONS[i-1]
        cases=[fn(m,logs,rows) if i==5 else fn(m,logs) for m in MODES]
        save(out/f'sw{i:02}.csv',logs)
        if rows:save(out/'dropouts.csv',rows)
        stages.append(dict(id=i,name=name,description=description,criterion=criterion,
                           metric=metric,unit=unit,cases=cases))
    return stages

def check():
    for mode in MODES:
        coarse=transmit(mode,[])
        fine=transmit(mode,[],1)
        assert coarse['passed']==fine['passed']==(mode!='off')
        assert max(abs(a['value']-b['value']) for a,b in zip(coarse['frames'],fine['frames']))<1.e-5
        assert not loop(mode,[],break_at=16)['passed']
        assert spread(mode,[])['stats']['全体へ']=={'off':'未到達','passive':'60 s','active':'30 s'}[mode]
        log=[]
        rejoin(mode,log)
        assert min(r['spacing_m'] for r in log)>4.9999
        assert log[120]['fresh']==1 and log[120]['time_s']==3600
        assert all(r['fresh']<=r['live'] for r in log)
        assert bool(log[-1]['fresh']==9)==(mode=='active')
    return True

if __name__=='__main__':
    for s in run(HERE):
        for c in s['cases']:print(s['id'],c['mode'],c['passed'],c['stats'])
    check()
