"""Shared SW37+ model. SI units in the frame accelerating with the nominal solar load."""
from pathlib import Path
import sys, csv, json, hashlib
import numpy as np
from math import sqrt, atan2, sin, cos, pi
from numba import njit

ROOT=Path(__file__).resolve().parent
PARENT=ROOT.parent/'compact'
sys.path.insert(1,str(PARENT))
from school import APERTURE,DETECT,WATT,RANGE,MOVE_SHARE,ARM_SHARE,SIDE,SUN,C,MASS,G,rxpower
from bench import save
PARENT_HASH='fe7f678ad54da0a7617e6645cb7271cca5914b21dc2b679538eab36ec0f519b7'
POLICY_FILE=PARENT/'school.json'
assert hashlib.sha256(POLICY_FILE.read_bytes()).hexdigest()==PARENT_HASH
BASE=np.array(json.loads(POLICY_FILE.read_bytes())['params'])
N=8
P0=SUN*SIDE**2
DAY=86400
TITLE=('三軸交差','立方体')
SHAPE=('cross3','cube')

def initial(seed):
    """Unequal projected coordinates, no slot references passed to feedback."""
    rng=np.random.default_rng(seed)
    a=.37
    r=np.array([[cos(a),0.,sin(a)],[0.,1.,0.],[-sin(a),0.,cos(a)]])
    b=.27
    s=np.array([[cos(b),-sin(b),0.],[sin(b),cos(b),0.],[0.,0.,1.]])
    p=np.array([[i,j,k] for i in (-3.,3.) for j in (-3.,3.) for k in (-3.,3.)])@(s@r).T
    p+=rng.uniform(-.4,.4,p.shape)
    v=rng.uniform(-2.5e-5,2.5e-5,p.shape)
    return p-p.mean(0),v-v.mean(0)


@njit(cache=True)
def power(p,light):
    """Union of forward neighbours' shadows for aligned square silhouettes, light +Z."""
    n=len(p)
    for i in range(n):
        light[i]=P0
        count=0
        for j in range(n):
            if i==j or p[j,2]>p[i,2] or (p[j,2]==p[i,2] and j>i):continue
            dx,dy=p[j,0]-p[i,0],p[j,1]-p[i,1]
            if abs(dx)>=SIDE or abs(dy)>=SIDE:continue
            if count==0:
                x=np.empty(2*n+2)
                y=np.empty(2*n+2)
                x[0]=y[0]=0.
                x[1]=y[1]=SIDE
                box=np.empty((n,4))
            lo,hi=max(0.,dx),min(SIDE,SIDE+dx)
            bot,top=max(0.,dy),min(SIDE,SIDE+dy)
            box[count,0],box[count,1],box[count,2],box[count,3]=lo,hi,bot,top
            count+=1
            x[2*count],x[2*count+1],y[2*count],y[2*count+1]=lo,hi,bot,top
        if count:
            xs,ys=np.sort(x[:2*count+2]),np.sort(y[:2*count+2])
            area=0.
            for a in range(len(xs)-1):
                for b in range(len(ys)-1):
                    cx=.5*(xs[a]+xs[a+1]);cy=.5*(ys[b]+ys[b+1])
                    for j in range(count):
                        if box[j,0]<=cx<=box[j,1] and box[j,2]<=cy<=box[j,3]:
                            area+=(xs[a+1]-xs[a])*(ys[b+1]-ys[b])
                            break
            light[i]=max(0.,P0-SUN*area)


@njit(cache=True)
def interact(p,v,m,tx,w,cmd,acc,links,nearest,counts,cut):
    # w is per member. cut suppresses cross-lane social attraction only.
    n=len(p)
    cmd[:]=0.;acc[:]=0.;links[:]=False;nearest[:]=1e9;counts[:]=0.
    gap=1.e8
    for i in range(n):
        for j in range(i):
            r2=(p[i,0]-p[j,0])**2+(p[i,1]-p[j,1])**2+(p[i,2]-p[j,2])**2
            d=sqrt(r2)
            gap=min(gap,d)
            nearest[i]=min(nearest[i],d)
            nearest[j]=min(nearest[j],d)
            grav=G*m/max(r2,.05**2)**1.5
            for k in range(3):
                g=grav*(p[j,k]-p[i,k])
                acc[i,k]+=g
                acc[j,k]-=g
            if rxpower(r2,min(tx[i],tx[j]))<DETECT:continue
            links[i,j]=links[j,i]=True
            for a,b in ((i,j),(j,i)):
                rest,repel,attract,align,reach=w[a]
                weight=min(1.,max(0.,(reach+.75-d)/1.5))
                if cut[a]*cut[b]<0 and d>=rest:continue
                counts[a]+=weight
                force=(repel if d<rest else attract)*(d-rest)/max(d,1.e-9)
                for k in range(3):
                    cmd[a,k]+=weight*(force*(p[b,k]-p[a,k])+align*(v[b,k]-v[a,k]))
    for i in range(n):
        for k in range(3):cmd[i,k]/=max(1.,counts[i])
    return gap


@njit(cache=True)
def component(links,root):
    n=len(links)
    found=np.zeros(n,np.bool_)
    found[root]=True
    for _ in range(n-1):
        change=False
        for i in range(n):
            if not found[i]:continue
            for j in range(n):
                if links[i,j] and not found[j]:
                    found[j]=True
                    change=True
        if not change:break
    return found


@njit(cache=True)
def apply(p,v,acc,cmd,light,tx,m,h,forces):
    # Commands in m/s². Actual radiation force in nN, graded independently of gravity.
    peak=0.
    for i in range(len(p)):
        a=light[i]/(C*m)
        demand=abs(cmd[i,0])+abs(cmd[i,1])+abs(cmd[i,2])
        factor=min(1.,MOVE_SHARE*a/max(1e-30,demand))
        used=factor*demand
        peak=max(peak,used/max(1e-30,a))
        assert used<=a*MOVE_SHARE+1e-20
        assert tx[i]+used*m*C+ARM_SHARE*light[i]<=light[i]+1e-13
        for k in range(3):
            external=cmd[i,k]*factor+(a if k==2 else 0.)
            forces[i,k]=external*m*1e9
            acc[i,k]+=external-(P0/(C*m) if k==2 else 0.)
            p[i,k]+=h*(v[i,k]+.5*h*acc[i,k])
            v[i,k]+=h*acc[i,k]
        assert forces[i,2]>=-1.e-12
    return peak


@njit(cache=True)
def metrics(v,nearest,links):
    n=len(v)
    speed=0.
    for j in range(3):
        mean=np.mean(v[:,j])
        for i in range(n):speed+=(v[i,j]-mean)**2
    return max(np.max(nearest)-6.,6.-np.min(nearest)),sqrt(speed/n)*1e6,np.sum(component(links,0))


@njit(cache=True)
def observe(data,p,v,tx,role,force):
    data[:,:3]=p
    data[:,3:6]=v
    data[:,6]=tx
    data[:,7]=role
    data[:,8:11]=force


def frame(record,t,value,note,names=None):
    p=record[:,:3]
    tx=record[:,6]
    pairs=[];db=[]
    for i in range(len(p)):
        for j in range(i):
            k=rxpower(float(sum((p[i]-p[j])**2)),min(tx[i],tx[j]))
            if k>=DETECT:
                pairs.append([j,i])
                db.append(round(10*np.log10(k*1e3),3))
    f=dict(t=int(t),value=round(float(value),6),note=note,p=p.round(4).tolist(),
           v=record[:,3:6].round(9).tolist(),tx_mW=(1e3*tx).round(6).tolist(),
           levels=db,links=pairs,alive=(tx>0).tolist(),f=record[:,8:11].round(7).tolist())
    if names:f['roles']=[names[int(x)] for x in record[:,7]]
    return f


def replay(kind,key,label,desc,criterion,passed,reason,stats,frames,**extra):
    return dict(key=key,label=TITLE[kind]+' / '+label,description=desc,criterion=criterion,
        shape=SHAPE[kind],side=25,grams=(7.5,15.)[kind],threshold=extra.pop('threshold',1.25),
        coords='正対を仮定。位置と速度は基準光圧と共に加速する座標、力は入射・出射の合計。外光は ＋Z。',
        beam=[0,0,1],passed=bool(passed),reason=reason,stats=stats,frames=frames,**extra)


def partial(stages,out=ROOT):
    (out/'records.json').write_bytes((json.dumps(dict(stages=stages),ensure_ascii=False,
                 allow_nan=False,separators=(',',':'))+'\n').encode())


def arrays(n):
    return (np.zeros((n,3)),np.zeros((n,3)),np.zeros((n,3)),np.zeros((n,n),np.bool_),
            np.empty(n),np.empty(n),np.zeros(n),np.zeros(n),np.zeros(n),np.zeros(n))
