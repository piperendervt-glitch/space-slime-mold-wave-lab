"""AL15–26: source, planar body dynamics and separate grading."""
import math
import numpy as np
from numba import njit
from body import force,advance,equilibrium,DEG,MASS,I,T0

# label, description, rule, metric, unit, threshold, duration (s)
TASKS = [
 ('直進','一方向の光で静止から出発。姿勢は固定。','速度方向の終点誤差 0.5° 以内、前進 1 mm 以上。','速度方向の誤差','°',.5,600),
 ('指定角へ','同じ照射条件で速度を＋5°へ向ける。直進と競合する。','目標 ＋5° からの終点誤差 0.5° 以内、前進 1 mm 以上。','速度方向の誤差','°',.5,600),
 ('回転の抑制','姿勢を解放し、正対・静止からの回転を観測。','全期間の姿勢角が ±0.2° 以内かつ最大角速度 0.001°/s 以下。','姿勢角の絶対値','°',.2,5400),
 ('姿勢の復元','傾けて離す。復元トルクがあっても振動が残れば未達。','最後の 25% で常に ±0.5° 以内、最大角速度 0.001°/s 以下。','姿勢角の絶対値','°',.5,14400),
 ('強い光','正対を固定し、強い照射で −Y 側へ偏向させる。','終点で横力 −0.70 nN、許容誤差 0.18 nN。','横力の誤差','nN',.18,3600),
 ('弱い光','弱い照射では反対の ＋Y 側へ。','終点で横力 ＋0.70 nN、許容誤差 0.18 nN。','横力の誤差','nN',.18,3600),
 ('増減の識別','異なる強度から同じ日射まで直線的に変化させる。','終点で増加中は −0.5 nN、減少中は ＋0.5 nN。誤差 0.22 nN 以内。','横力の誤差','nN',.22,1200),
 ('履歴で反応','過去 1 時間の照射を変え、同じ日射に戻して 300 秒待つ。','終点で以前が強いと ＋0.5 nN、弱いと −0.5 nN。誤差 0.22 nN 以内。','横力の誤差','nN',.22,3900),
 ('領域へ接近','明るさが ＋Y へ増える仮想光場で中心線へ近づく。X 方向は自由。','一度でも中心線から 20 mm 以内に入る。','中心線からの距離','m',.02,4500),
 ('通過後の帰還','中心を通過する瞬間の横速度を与える。反対向きに戻れるか調べる。','20 mm より外へ出てから 20 mm 以内へ戻る。','中心線からの距離','m',.02,8000),
 ('振動の減衰','中心からずらして静かに離し、往復ごとの振幅を比較。','最後の 25% が 20 mm 以内、後半の最大偏差が初期の半分以下。','中心線からの距離','m',.02,21600),
 ('外乱後の復帰','2,400 秒と 12,000 秒で逆向きの横速度変化を与える。','各外乱後に一度 25 mm を超え、次の外乱または終点の前 1,800 秒間は 25 mm 以内。','中心線からの距離','m',.025,21600),
]
VALUES = [
  (.995,1.005,.99,1.01),(.995,1.005,.99,1.01),(.98,1.02,.96,1.04),
  (3.,-3.,5.,-5.),(.02,.04,.015,.05),(-.02,-.04,-.015,-.05),
  (.02,-.02,.015,-.015),(.02,-.02,.015,-.015),
  (.10,-.10,.13,-.13),(.00005,-.00005,.000065,-.000065),
  (.10,-.10,.13,-.13),(.00007,-.00007,.00009,-.00009)]
def label(s,v):
    if s<=17:return f'照射 {v*100:g}%'
    if s==18:return f'傾き {v:+g}°'
    if s<=20:return f'照射 {100*(1+v):g}%'
    if s==21:return f'{100*(1-v):g}% → 100%'
    if s==22:return f'直前 {100*(1+v):g}%'
    if s in (23,25):return f'初期 Y {1000*v:+g} mm'
    return ('外乱 ' if s==26 else '横速度 ')+f'{1000*v:+g} mm/s'

def info(s):
    name,description,criterion,metric,unit,limit,duration=TASKS[s-15]
    return dict(name=name,description=description,criterion=criterion,metric=metric,
                unit=unit,limit=limit,cases=[label(s,v) for v in VALUES[s-15]],mode='local')

@njit(cache=True)
def light(stage,v,t,y):
    if stage<=17:return v
    if stage==18:return 1.
    if stage<=20:return 1.+v
    if stage==21:return 1.-v*(1.-t/1200)
    if stage==22:return 1.+v if t<3600 else 1.
    return 1.+.01*math.tanh(y/.15)

@njit(cache=True,nogil=True)
def propagate(stage,g,tab,v,duration,dt,count):
    free=stage==17 or stage==18 or stage>=23
    yaw=v*DEG if stage==18 else 0.
    w=0.
    x=vx=0.
    y=v if stage==23 or stage==25 else 0.
    vy=v if stage==24 else 0.
    theta=5*DEG if stage==16 else 0.
    # Uniform initial body at thermal equilibrium for 19/20; 21/22 expose
    # an identical body to prescribed histories before comparing the forces.
    temp=equilibrium(light(stage,v,0.,y),yaw) if stage!=22 else T0
    goal=-.7 if stage==19 else .7
    if stage==21:goal=-math.copysign(.5,v)
    if stage==22:goal=math.copysign(.5,v)
    steps=int(round(duration/dt))
    data=np.empty((count+1 if count else 0,14))
    pk=late=half=total=rate=0.
    minerr=after=1.e12
    peak1=peak2=tail1=tail2=0.
    entered=False
    late_rate=0.
    turns=0
    at=0
    prev=vy
    for i in range(steps+1):
        t=i*dt
        if stage==26:
            if t==2400: vy+=v
            if t==12000:vy-=v
        flux=light(stage,v,t,y)
        fx,fy,m=force(g,tab,flux,yaw,temp)
        if stage<=16:
            err=abs(math.atan2(vy,vx)-theta)/DEG if t else abs(math.atan2(fy,fx)-theta)/DEG
        elif stage<=18:err=abs(yaw)/DEG
        elif stage<=22:err=abs(fy*1e9-goal)
        else:err=abs(y)
        total+=err**2
        pk=max(pk,err)
        minerr=min(minerr,err)
        if i*2>=steps:half=max(half,err)
        rate=max(rate,abs(w)/DEG)
        if 4*i>=3*steps:
            late=max(late,err)
            late_rate=max(late_rate,abs(w)/DEG)
        if err>.02:entered=True
        if entered:after=min(after,err)
        if prev*vy<0:turns+=1
        prev=vy
        if 2400<=t<12000:peak1=max(peak1,err)
        if t>=12000:peak2=max(peak2,err)
        if 10200<=t<12000:tail1=max(tail1,err)
        if t>=19800:tail2=max(tail2,err)
        if count>0 and at<=count and i==(at*steps+count//2)//count:
            tx,ty=x,0.
            if stage<=16:
                distance=math.hypot(x,y)
                tx,ty=distance*math.cos(theta),distance*math.sin(theta)
            data[at,:]=(t,x,y,0.,tx,ty,0.,err,yaw/DEG,temp,fx*1e9,fy*1e9,flux,m*1.e12)
            at+=1
        if i==steps:break
        # Velocity Verlet. Advance temperature with a midpoint flux. A jump
        # in imposed flux is applied on the right side of the time boundary.
        vx+=.5*fx/MASS*dt
        vy+=.5*fy/MASS*dt
        if free:w+=.5*m/I*dt
        eq=equilibrium(light(stage,v,t+.5*dt,y+.5*dt*vy),yaw+.5*dt*w)
        temp=advance(g,temp,eq,dt)
        x+=vx*dt
        y+=vy*dt
        yaw+=w*dt
        if abs(yaw)>math.pi:yaw=(yaw+math.pi)%(2*math.pi)-math.pi
        f2=flux if stage==22 else light(stage,v,t+dt,y)
        ax,ay,m2=force(g,tab,f2,yaw,temp)
        vx+=.5*ax/MASS*dt
        vy+=.5*ay/MASS*dt
        if free:w+=.5*m2/I*dt
    rms=math.sqrt(total/(steps+1))
    # No success merely by stalling in place.
    if stage<=16:
        ok=err<=.5 and x>=.001
        loss=err/.5+100*max(0.,.001-x)
    elif stage==17:
        ok=pk<=.2 and rate<=.001
        loss=pk/.2+rate/.001
    elif stage==18:
        ok=late<=.5 and late_rate<=.001
        loss=late/.5+late_rate/.001+.2*rms
    elif stage<=22:
        threshold=.18 if stage<=20 else .22
        ok=err<=threshold
        loss=err/threshold
    elif stage==23:
        ok=minerr<=.02
        loss=minerr/.02+.1*rms/.1
    elif stage==24:
        ok=entered and after<=.02
        loss=(after/.02 if entered else 2.+(.02-pk)/.02)+.2*rms/.1
    elif stage==25:
        ok=late<=.02 and half<=.5*abs(v)
        loss=late/.02+half/abs(v)+.1*rms/.02
    else:
        ok=peak1>.025 and peak2>.025 and max(tail1,tail2)<=.025
        loss=max(tail1,tail2)/.025+.2*rms/.025+(1. if min(peak1,peak2)<=.025 else 0.)
    return loss,ok,np.array([pk,err,rms,late,rate,late_rate,minerr,half,peak1,peak2,
                             tail1,tail2,turns,x,y,fy*1e9]),data

def run(stage,g,tab,case,quality=0):
    dt=(12.,3.,1.5)[quality]
    loss,ok,m,data=propagate(stage,g,tab,VALUES[stage-15][case],TASKS[stage-15][-1],dt,
                             0 if not quality else 180)
    keys='peak end rms late rate late_rate minimum half peak1 peak2 tail1 tail2 turns x y fy_nN'
    return loss,bool(ok),dict(zip(keys.split(),map(float,m))),data
