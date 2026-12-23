"""Flight counts and duration comparisons for the feedback film.
All twelve nonzero live cases come from the replayed simulation. The
timestep comparison follows the 20 pairings in disturbance.test.cjs.
"""
from functools import lru_cache
from pathlib import Path
import json
from math import pi
from PIL import Image
from timing import (X,Y,W,H,C,B,G,D,T,STEEL,EDGE,RIM,INK,DARK,clamp,ease,mix,
                    point,add,at,blank,line,path,poly,dot,arrow,dash,pulse,
                    rect,ripple,arc,mark,moon,label)
RED=(255,154,131,255)
OFFSETS=(2000,-2000)
AMPL=(.1,1,10)
ORDER=((2000,1),(2000,-1),(-2000,1),(-2000,-1))

@lru_cache(1)
def data():
    src=Path(__file__).resolve().parents[7]/'verify-sun097'/'feedback-extended'/'sample.json'
    raw=json.loads(src.read_text('utf8'))
    d={(r['offset'],r['mode'],r['dv']):r for r in raw['rows']}
    ext={r['offset']:r for r in raw['extended']}
    for case in d.values():
        assert (case['peak']<=1000 and case['speed']<=50)==case['pass']
    for x in OFFSETS:
        assert d[x,'live',0]['pass'] and ext[x]['speed']>50 and ext[x]['gap']<120
    flags=[[d[x,'live',m*s]['pass'] for x,s in ORDER] for m in AMPL]
    assert flags==[[True]*4,[False,True,False,True],[False]*4]
    # In the test, all seven live cases plus the +1 held/replay/fixed
    # comparisons are repeated for both starts at the finer step.
    checks=[d[x,mode,v]['pass'] for x in OFFSETS for mode in ('live','held','replay','fixed')
            for v in ((0,.1,-.1,1,-1,10,-10) if mode=='live' else (1,))]
    assert len(checks)==20
    return d,ext,flags,checks

def check(f,p,ok,col,size=21):
    x,y=p
    dot(f,p,size+5,INK);dot(f,p,size+1,col,2)
    if ok:
        path(f,[(x-.56*size,y),(x-.15*size,y+.40*size),(x+.55*size,y-.42*size)],col,4)
    else:
        for s in (-1,1):
            line(f,(x-.39*size,y-s*.39*size),(x+.39*size,y+s*.39*size),col,4)

def grid(f,u,ja,lab,results=False):
    flags=data()[2]
    cols=(311,470,657,816)
    lab(390,51,'前方 2 km' if ja else '2 km ahead',B,36)
    lab(741,51,'後方 2 km' if ja else '2 km behind',B,36)
    lab(115,122,'mm/s',D,32)
    if results:lab(975,122,'合格' if ja else 'Pass',D,30)
    else:lab(975,122,'件数' if ja else 'Trials',D,30)
    for j,x in enumerate(cols):
        pos=j%2==0
        lab(x,122,('加速' if pos else '減速') if ja else ('Boost' if pos else 'Brake'),T,30)
    line(f,(43,176),(1021,176),STEEL,2)
    for x in (223,564,904):line(f,(x,89),(x,553),RIM,2)
    for i,strength in enumerate(AMPL):
        y=242+i*126
        lab(121,y,f'{strength:g}',T,45)
        for j,((offset,sign),x) in enumerate(zip(ORDER,cols)):
            p=(x,y);ok=flags[i][j]
            if results:
                t=ease(i*.31+.015*j,i*.31+.13+.015*j,u)
                col=mix(STEEL,C if ok else RED,t)
                if t<.16:dot(f,p,23,STEEL,2)
                else:check(f,p,ok,col,18+6*t)
            else:
                t=ease(.035+.25*i+.035*j,.17+.25*i+.035*j,u)
                col=mix(STEEL,G if sign==1 else B,t)
                lab(x,y,f'{sign*strength:+g}',col,36)
                a,b=add(p,-36*sign,34),add(p,36*sign,34)
                if t>.18:arrow(f,a,point(a,b,t),col,3,11)
        line(f,(41,y+63),(1021,y+63),RIM,2)
        passed=sum(flags[i])
        q=ease(.31*i+.10,.31*i+.235,u)
        if results:
            if q>.05:lab(973,y,f'{passed}/4',mix(STEEL,C if passed else RED,q),42)
        else:lab(971,y,'4',mix(STEEL,T,q),38)
    if results:
        check(f,(217,625),True,C)
        lab(328,625,'合格' if ja else 'Pass',C,33)
        check(f,(656,625),False,RED)
        lab(775,625,'未達' if ja else 'Miss',RED,33)
    else:
        lab(534,620,'3 × 2 × 2  =  12',C,48)

def scores(f,u,ja,lab):grid(f,u,ja,lab,True)

def bounds(f,u,ja,lab):
    # Time of the kick is fixed by the investigator, not sensed on board.
    lab(527,49,'12 件とも同じ時刻に外乱' if ja else 'One kick time for all 12 cases',T,39)
    x0,x1=161,984
    x=(x0+x1)*.5
    top,space=189,31
    for j in range(12):
        y=top+j*space
        lab(85,y,f'{j+1:02d}',D,23)
        line(f,(x0,y),(x1,y),RIM,3)
        q=ease(.015,.47,u)
        line(f,(x0,y),(x0+(x-x0)*q,y),B,3)
        if q>=1:
            line(f,(x,y),(x+(x1-x)*ease(.54,.92,u),y),C,3)
            dot(f,(x,y),9,INK);dot(f,(x,y),6,G)
    for xx,n in [(x0,0),(x,40),(x1,80)]:
        lab(xx,122,str(n),G if n==40 else D,37)
        line(f,(xx,148),(xx,560),G if n==40 else STEEL,2)
    lab(x,620,'月を回った周数' if ja else 'Orbits completed',D,32)

def long(f,u,ja,lab):
    # Windows are (70,80] and (150,160] in orbit numbers. Both endpoints
    # of each continuous interval enter the actual maximum calculation.
    lab(536,52,'外乱なしで期間を延長' if ja else 'A longer flight with no kick',T,38)
    X0=102
    xx=lambda n:X0+n*5.34
    for j,n in enumerate((80,160)):
        y=222+j*219
        active=min(n,160*ease(.012,.86,u))
        col=B if j==0 else C
        lab(229,y-82,(str(n)+' 周' if ja else str(n)+' orbits'),col,38)
        line(f,(xx(0),y),(xx(n),y),RIM,16)
        if active>0:
            line(f,(xx(0),y),(xx(active),y),col,10)
            ripple(f,(xx(active),y),col,9,u*5%1)
        for k in range(0,n+1,20):
            x=xx(k);line(f,(x,y+19),(x,y+33),STEEL,2)
            if k%40==0:lab(x,y+63,str(k),D,26)
        left=xx(n-10);right=xx(n)
        path(f,[(left,y+16),(left,y-22),(right,y-22),(right,y+16)],G,3)
        if active>n-10:line(f,(left,y),(xx(active),y),G,12)
    dash(f,(xx(80),308),(xx(80),417),EDGE,8,2)
    line(f,(262,614),(343,614),G,9)
    lab(609,614,'判定する最後の10周' if ja else 'Last ten orbits scored',G,33)

def drift(f,u,ja,lab):
    d,ext=data()[:2]
    lab(530,39,'最終 10 周の最大速度差  (cm/s)' if ja else 'Peak velocity error in the last ten orbits  (cm/s)',T,35)
    lo=307;scale=99;limit=lo+5*scale
    for k in range(7):
        x=lo+k*scale
        line(f,(x,125),(x,550),RIM,2)
    for i,start in enumerate(OFFSETS):
        y=195+i*240
        lab(150,y+37,('前方 2 km' if i==0 else '後方 2 km') if ja else ('2 km ahead' if i==0 else '2 km behind'),T,33)
        for j,v in enumerate((d[start,'live',0]['speed'],ext[start]['speed'])):
            yy=y+j*78
            factor=ease(.03+.31*j+.08*i,.43+.31*j+.08*i,u)
            x=lo+v*.1*scale*factor
            col=B if j==0 else G
            line(f,(lo,yy),(x,yy),col,19)
            dot(f,(x,yy),10,col)
            if factor>=.975:lab(973,yy,f'{v*.1:.2f}',col,37)
    dash(f,(limit,131),(limit,548),RED,25,3)
    lab(limit,94,'上限  5' if ja else 'Limit  5',RED,31)
    for j,n in enumerate((80,160)):
        x=265+411*j;col=B if j==0 else G
        line(f,(x-99,617),(x-41,617),col,11)
        lab(x+95,617,str(n)+(' 周' if ja else ' orbits'),col,34)

def step(f,u,ja,lab):
    flags=data()[3]
    lab(528,47,'同じ時間を細かく区切る' if ja else 'Smaller steps over the same interval',T,38)
    for i,k in enumerate((8,16)):
        y=165+111*i
        lab(129,y,('約 2 秒' if i==0 else '約 1 秒') if ja else ('~ 2 s' if i==0 else '~ 1 s'),B if i==0 else C,35)
        a,b=261,983
        line(f,(a,y),(b,y),STEEL,3)
        for j in range(k+1):
            p=(a+(b-a)*j/k,y)
            active=ease(.02+.44*j/k,.12+.44*j/k,u)
            col=mix(STEEL,B if i==0 else C,active)
            dot(f,p,14,INK);dot(f,p,10,col);dot(f,p,4,T)
    line(f,(56,353),(1008,353),RIM,2)
    lab(536,413,'判定が一致した件数' if ja else 'Matching verdicts',D,35)
    for j in range(len(flags)):
        x=70+48.6*j
        level=ease(.45+j*.021,.5+j*.021,u)
        if level>.05:check(f,(x,510),True,mix(STEEL,C,level),14+level*3)
        else:dot(f,(x,510),15,STEEL,2)
    lab(526,612,'20 / 20',C,46)

_SHOTS={x.__name__:x for x in (grid,scores,bounds,long,drift,step)}

def draw(ui,key,u,ja):
    f=blank();items=[]
    _SHOTS[key](f,clamp(u),ja,lambda *v:items.append(v))
    canvas=ui._image
    canvas.paste(Image.fromarray(f),(X,Y))
    for item in items:label(canvas,*item)
