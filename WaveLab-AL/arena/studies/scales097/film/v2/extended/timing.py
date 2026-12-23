"""Localized timing and feedback diagrams for the Phase 097 extended cut.

The geometry and motion are schematic. The timing comparison is the signed
+2 km / +1 mm/s run from disturbance.cjs. The two timestamps in that diagram
are differenced by the analyst, never passed as a pair to the controller.
"""
from functools import lru_cache
from math import pi, cos, sin, sqrt, exp, atan2, radians, asin, tanh
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

X,Y,W,H=745,240,1064,680
C=(104,239,211,255)
B=(138,207,255,255)
G=(255,194,117,255)
RAY=(255,234,177,255)
D=(179,202,223,255)
T=(242,248,254,255)
EDGE=(145,171,194,255)
STEEL=(70,102,132,255)
RIM=(36,65,91,255)
DARK=(14,34,50,255)
INK=(4,13,26,255)
TAU=2*pi

def clamp(a):
    return min(1.,max(0.,a))
def ease(a,b,u):
    t=clamp((u-a)/(b-a))
    return t*t*(3-2*t)
def mix(a,b,t):
    return tuple(round(x+(y-x)*t) for x,y in zip(a,b))
def fade(a,t):
    return (*a[:3],round(255*clamp(t)))
def point(a,b,t):
    return (a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t)
def add(p,x,y):
    return (p[0]+x,p[1]+y)
def at(p,a,r):
    return add(p,r*cos(a),r*sin(a))
def xy(p):
    return (round(p[0]*16),round(p[1]*16))
def coords(p):
    return (np.asarray(p,dtype=np.float32)*16).astype(np.int32)
def blank():
    return np.zeros((H,W,4),np.uint8)
def line(f,a,b,c,w=1):
    cv.line(f,xy(a),xy(b),c,w,cv.LINE_AA,4)
def path(f,p,c,w=1,closed=False):
    cv.polylines(f,[coords(p)],closed,c,w,cv.LINE_AA,4)
def poly(f,p,c,edge=None,w=1):
    pts=coords(p)
    cv.fillConvexPoly(f,pts,c,cv.LINE_AA,4)
    if edge:cv.polylines(f,[pts],True,edge,w,cv.LINE_AA,4)
def dot(f,p,r,c,w=-1):
    cv.circle(f,xy(p),round(r*16),c,w,cv.LINE_AA,4)
def arrow(f,a,b,c,w=6,h=21):
    angle=atan2(b[1]-a[1],b[0]-a[0])
    tip=at(b,angle,-h)
    line(f,a,tip,c,w)
    poly(f,[b,at(tip,angle+pi/2,h*.5),at(tip,angle-pi/2,h*.5)],c)
def dash(f,a,b,c,n=9,w=1):
    for j in range(n):line(f,point(a,b,j/n),point(a,b,(j+.5)/n),c,w)
def pulse(f,a,b,t,c=RAY,w=4,size=.09):
    t=t%1
    p=point(a,b,t)
    line(f,point(a,b,max(0,t-size)),p,fade(c,.6),w)
    line(f,point(a,b,max(0,t-.41*size)),p,c,w)
    dot(f,p,w,T)
@lru_cache(265)
def stamp(text,size):
    family='YuGothB.ttc' if any(ord(c)>12000 for c in text) else 'seguisb.ttf'
    font=ImageFont.truetype('C:/Windows/Fonts/'+family,size)
    l,t,r,b=font.getbbox(text)
    im=Image.new('L',(r-l+4,b-t+4))
    ImageDraw.Draw(im).text((2-l,2-t),text,font=font,fill=255)
    return im
def label(im,x,y,s,c=T,sz=34):
    mask=stamp(s,sz)
    x0=round(X+x-mask.width/2);y0=round(Y+y-mask.height/2)
    im.paste(c,(x0,y0,x0+mask.width,y0+mask.height),mask)

def rect(f,x0,y0,x1,y1,c,edge=None,w=1):
    poly(f,[(x0,y0),(x1,y0),(x1,y1),(x0,y1)],c,edge,w)

def ripple(f,p,col,r=14,wave=0):
    dot(f,p,r+11+8*wave,fade(col,.68*(1-wave)),2)
    dot(f,p,r+5,INK)
    dot(f,p,r,col,3)
    dot(f,p,r*.60,col)
    dot(f,add(p,-2,-2),r*.27,T)


def arc(f,p,r,start,stop,col,w=3):
    a=np.linspace(start,stop,max(2,round(abs(stop-start)*.24*r)))
    path(f,np.column_stack((p[0]+r*np.cos(a),p[1]+r*np.sin(a))),col,w)

def tangent(f,p,r,a,c=C):
    arrow(f,at(p,a+.11,r),at(p,a,r),c,4,16)

def lane(f,a,b,col,prog,width=10):
    line(f,a,b,RIM,width+3)
    line(f,a,b,DARK,width)
    if prog>0:line(f,a,point(a,b,clamp(prog)),col,width-1)

def sunbeams(f,u,x1,x2,y,gap,n):
    for j in range(n):
        y0=y+gap*(j-(n-1)*.5)
        line(f,(x1,y0),(x2,y0),fade(G,.35),2)
        arrow(f,(x1,y0),(x1+51,y0),G,3,16)
        for k in range(2):
            pulse(f,(x1+54,y0),(x2,y0),u*2.13+j*.067+k*.5,G,3,.12)

def clock(f,p,r,u,col=C):
    for rad,ink,w in [(r+11,STEEL,2),(r+5,DARK,-1),(r+4,EDGE,2),(r-6,INK,-1)]:
        dot(f,p,rad,ink,w)
    for n in range(60):
        ang=n*TAU/60
        line(f,at(p,ang,r-13),at(p,ang,r-(29 if n%5==0 else 20)),D if n%5==0 else STEEL,4 if n%5==0 else 2)
    a=(u-.25)*TAU
    arc(f,p,r+10,-pi/2,a,col,4)
    line(f,p,at(p,.25+u*.52,r*.51),D,8)
    line(f,at(p,a,-r*.12),at(p,a,r*.80),col,5)
    dot(f,p,11,STEEL)
    dot(f,p,7,T)

def mark(f,p,r=10,color=C):
    dot(f,p,r+5,INK);dot(f,p,r,color,2);dot(f,p,r*.61,color)

def mesh(f,p,sz,tilt=0,col=C):
    # Stylized solar sail glyph, two alternating banks of mirrors.
    a=(sz*cos(tilt),sz*sin(tilt))
    b=(-sz*.75*sin(tilt),sz*.75*cos(tilt))
    def pt(i,j):return add(p,(i-4)*a[0]*.125+(j-4)*b[0]*.125,(i-4)*a[1]*.125+(j-4)*b[1]*.125)
    poly(f,[pt(0,0),pt(0,8),pt(8,8),pt(8,0)],DARK,col,3)
    for j in range(8):
        for i in range(8):
            face=[pt(i+dx,j+dy) for dx,dy in [(.09,.09),(.09,.89),(.89,.89),(.89,.09)]]
            poly(f,face,mix(INK,col,.63 if (i+j)%2 else .90))
            line(f,face[0],face[3],T,1)
    for i,j in [(0,0),(0,8),(8,0),(8,8)]:dot(f,pt(i,j),3,T)

@lru_cache(4)
def planet(r):
    f=np.zeros((2*r+1,2*r+1,4),np.uint8)
    x=y=r
    # Light arrives from -x. A dim ambient term keeps the night limb visible.
    m=2*r+1
    v,h=np.mgrid[-r:r+1,-r:r+1]/r
    z=np.sqrt(np.clip(1-v*v-h*h,0,1))
    ndotl=np.maximum(0,-h)
    rng=np.random.default_rng(106)
    albedo=np.full((m,m),1.)
    for size,strength in ((8,.10),(26,.075),(72,.035),(220,.033)):
        albedo+=cv.resize(rng.normal(size=(size,size)),(m,m),interpolation=cv.INTER_CUBIC)*strength
    for _ in range(79):
        a,b=rng.uniform(-.93,.93,2)
        rad=rng.uniform(.012,.105)
        if a*a+b*b>1:continue
        d=np.hypot(v-a,(h-b)/max(.24,sqrt(1-b*b)))/rad
        albedo+=np.exp(-((d-1)/.16)**2)*.12-.19*np.exp(-2*d*d)
    lit=(ndotl**.68*albedo)[:,:,None]*np.array([192,187,166])
    back=(1-z[:,:,None])**3*np.array([17,27,38])
    surface=lit+back+np.array([17,30,47])*albedo[:,:,None]
    buf=np.full((m,m,4),255,np.uint8)
    buf[:,:,:3]=surface.clip(0,255).astype(np.uint8)
    cv.copyTo(buf,((v*v+h*h<=1)*255).astype(np.uint8),f[y-r:y+r+1,x-r:x+r+1])
    dot(f,(x,y),r,EDGE,1)
    return f

def moon(f,p,r):
    x,y=p;tex=planet(r)
    cv.copyTo(tex,tex[:,:,3],f[y-r:y+r+1,x-r:x+r+1])

def sensors(f,u,ja,lab):
    # Light sensor and clock on a shared time axis.
    lab(264,46,'光の検出' if ja else 'Light detector',G,39)
    lab(804,46,'同期した時計' if ja else 'Synchronized clock',C,39)
    p=(798,236)
    clock(f,p,128,u*.92)
    e=1-ease(.26,.28,u)+ease(.69,.71,u)
    if e>.05:
        sunbeams(f,u,40,322,236,39,5)
    for left,inset,col in [(315,0,INK),(321,6,STEEL),(334,18,RIM)]:
        rect(f,left,120+inset,405-inset,352-inset,col,EDGE,2)
    for i in range(6):
        y=143+33*i
        rect(f,323,y,366,y+21,mix(STEEL,RAY,e),T if e>.6 else EDGE,1)
    led=mix(STEEL,G,e)
    line(f,(407,236),(450,236),STEEL,6)
    ripple(f,(450,236),led,13,(u*5)%1)
    lab(178,378,('日照' if e>.5 else '月の影') if ja else ('Sunlight' if e>.5 else 'Shadow'),G if e>.5 else B,29)
    # Timing transitions are schematic, not an interpolated flight trace.
    x0,x1=76,991;top,base=499,590
    x=lambda t:x0+(x1-x0)*t
    t1,t2=.27,.70
    rect(f,x(t1),top-22,x(t2),base+23,fade(RIM,.52))
    for j in range(25):
        p=x(j/24);line(f,(p,626),(p,617 if j%4 else 606),STEEL,2)
    arrow(f,(x0,626),(x1+18,626),D,2,14)
    line(f,(x0,top),(x(t1),top),G,4)
    line(f,(x(t1),base),(x(t2),base),B,4)
    line(f,(x(t2),top),(x1,top),G,4)
    for a,cap in [(t1,'入影' if ja else 'Entry'),(t2,'出影' if ja else 'Exit')]:
        line(f,(x(a),top),(x(a),base),D,3)
        mark(f,(x(a),top),8,C if u>=a else STEEL)
        lab(x(a),442,cap,C if u>=a else D,32)
    dash(f,(x(u),474),(x(u),630),T,12,2)
    ripple(f,(x(u),top if u<t1 or u>=t2 else base),G if e>.5 else B,11,(u*4)%1)
    lab(540,655,'時刻' if ja else 'Time',D,28)

def eclipse(f,u,ja,lab):
    p=(430,249);x,y=p;r=140;orb=203
    boundary=asin(r/orb)
    rect(f,x,y-r,1031,y+r,(3,9,18,245))
    for dy in (-r,r):line(f,(x,y+dy),(1031,y+dy),STEEL,2)
    for j in range(-3,4):
        yy=y+j*40
        end=x-sqrt(max(0.,r*r-(yy-y)**2)) if abs(yy-y)<r else 1002
        sunbeams(f,u,34,end,yy,0,1)
    dot(f,p,orb,STEEL,2)
    moon(f,p,r)
    start,end=1.82,-1.82
    phase=start+(end-start)*u
    lab(120,67,'太陽光' if ja else 'Sunlight',G,32)
    lab(841,248,'月の影' if ja else 'Lunar shadow',B,38)
    lab(431,248,'月' if ja else 'Moon',T,34)
    for a,sign in ((boundary,1),(-boundary,-1)):
        pos=at(p,a,orb);col=C if phase<=a else D
        mark(f,pos,11,col)
        line(f,add(pos,19,0),(864,pos[1]),col,2)
        lab(773,pos[1]+sign*39,('入影' if sign==1 else '出影') if ja else ('Shadow entry' if sign==1 else 'Shadow exit'),col,32)
    arc(f,p,orb,start,phase,C,3)
    ripple(f,at(p,phase,orb),C,12,(u*5)%1)
    # The same position drives the horizontal daylight indicator.
    lo,hi=76,989
    a,b=[lo+(hi-lo)*(start-v)/(start-end) for v in (boundary,-boundary)]
    for z,w,col in [(lo,a,G),(a,b,RIM),(b,hi,G)]:line(f,(z,548),(w,548),col,27)
    for z in (a,b):
        line(f,(z,518),(z,579),D,3)
    px=lo+(hi-lo)*u
    line(f,(px,508),(px,586),C,4)
    mark(f,(px,548),11)
    lab(532,634,'日照を失う区間' if ja else 'Time spent in shadow',D,33)


def midpoint(f,u,ja,lab):
    # Same duration on the two bars isolates timing. The shift is magnified.
    shift=-133*ease(.13,.43,u)
    if not ja:shift+=266*ease(.68,.82,u)
    m=618
    for j,(y,mid,col,cap) in enumerate([(171,m,D,'予定' if ja else 'Expected'),(399,m+shift,C,'機体の例' if ja else 'Example')]):
        a,b=mid-198,mid+198
        lab(117,y,cap,col,34)
        rect(f,242,y-22,992,y+22,DARK,STEEL,2)
        for x0,x1,c in [(245,a,G),(a,b,RIM),(b,989,G)]:
            rect(f,x0,y-16,x1,y+16,c)
        for px in (a,b):
            line(f,(px,y-37),(px,y+37),D,3)
            lab(px,y-80,('入影' if px==a else '出影') if ja else ('Entry' if px==a else 'Exit'),D,28)
        line(f,(mid,y-51),(mid,y+50),col,3)
        lab(mid,y-81,'中点' if ja else 'Midpoint',col,32)
        mark(f,(mid,y),11,col)
        for n in range(21):
            x=245+n*37.2;line(f,(x,y+20),(x,y+29),STEEL,2)
    dash(f,(m,229),(m,284),D,5,2)
    dash(f,(m,354),(m,548),D,16,2)
    dash(f,(m+shift,457),(m+shift,548),C,9,2)
    if abs(shift)>14:arrow(f,(m,528),(m+shift,528),C,5,17)
    text=('早く通過  →  先行' if shift<0 else '遅く通過  →  遅れ') if ja else ('Earlier  →  Ahead' if shift<0 else 'Later  →  Behind')
    lab(m+.5*shift,604,('予定通り' if ja else 'On time') if abs(shift)<10 else text,C,40)
    # Both rows are sampled by one pointer.
    x=245+744*((u*2)%1)
    for y in (171,399):
        dot(f,(x,y),9,INK);dot(f,(x,y),5,T)

def align(f,u,ja,lab):
    # X < 0 and a downward crossing of y = 0 in physical coordinates.
    # The Moon is directly anti-solar at this crossing.
    p=(654,313);r=151;orb=235
    sunbeams(f,u,37,344,313,52,5)
    lab(146,105,'太陽光' if ja else 'Sunlight',G,35)
    dot(f,p,orb,STEEL,2)
    moon(f,p,r)
    lab(p[0],p[1],'月' if ja else 'Moon',T,35)
    dash(f,(42,313),(606,313),G,28,2)
    a=pi+.98-1.96*(.21*u+.79*ease(.015,.985,u))
    spot=at(p,a,orb)
    arc(f,p,orb,pi+.99,a,C,4)
    line(f,spot,p,fade(B,.64),2)
    x0=p[0]-orb
    line(f,(x0-7,313),(x0+7,313),T,2)
    dot(f,(x0,313),21,T,3)
    dash(f,(x0,341),(x0,561),C,20,2)
    line(f,(x0,561),(288,561),C,2)
    lab(305,619,'太陽側の通過点' if ja else 'Sunward crossing',C,34)
    ripple(f,spot,C,13,5*u%1)
    if abs(a-pi)<.15:
        z=1-abs(a-pi)/.15
        dot(f,(x0,313),23+z*19,fade(C,z),2)
    clock(f,(900,554),66,.10+.7*min(u,.5),B if u<.5 else C)
    lab(861,660,('時刻を検出' if u>=.5 else '通過前') if ja else ('Time recorded' if u>=.5 else 'Approaching'),C if u>=.5 else D,28)

@lru_cache(1)
def cases():
    # The same integrated cases also feed the parent charts.
    import json
    from pathlib import Path
    source=Path(__file__).resolve().parents[7]/'verify-sun097'/'feedback-extended'/'sample.json'
    data=json.loads(source.read_text(encoding='utf8'))
    results={s['dv']:s for s in data['rows'] if s['mode']=='live' and s['offset']==2000 and s['dv'] in (0,1)}
    live=results[1]['events']
    old=results[0]['events']
    dt=(live[40]['tout']-40*data['period'])/60
    lag=(live[40]['tout']-old[40]['tout'])*1000
    assert round(dt,2)==82.13 and round(lag,2)==6.35
    assert abs(live[39]['e']-live[38]['e']-live[39]['delta'])<1e-6
    return live,dt,lag

def estimate(f,u,ja,lab):
    # One representative pair of neighboring shadow exits.
    records=cases()[0]
    prev,now=records[38],records[39]
    origin=346;scale=8.70
    lab(528,50,'前方 2 km から出発した例' if ja else 'Example starting 2 km ahead',T,37)
    arrow(f,(278,197),(1012,197),D,2,18)
    for k in range(16):
        x=origin+k*5*scale;line(f,(x,187),(x,207),STEEL,2)
    lab(origin,137,'目標' if ja else 'Target',D,32)
    lab(848,137,'進行方向' if ja else 'Direction of travel',D,30)
    dash(f,(origin,210),(origin,492),D,22,2)
    for y,s,step,col,n in [(292,prev,0,B,39),(436,now,.22,C,40)]:
        p=origin+scale*s['e']
        t=ease(.04+step,.38+step,u)
        lane(f,(origin,y),(p,y),col,t,13)
        ripple(f,(origin+(p-origin)*t,y),col,12,4*u%1)
        lab(132,y,(f'{n} 回目の出影' if ja else f'Exit {n}'),col,31)
        lab(origin+(p-origin)*.51,y-57,('e  ' if n==40 else '')+f"{s['e']:+.2f} m",col,36)
    xa=origin+scale*prev['e'];xb=origin+scale*now['e']
    for x,y in [(xa,316),(xb,461)]:dash(f,(x,y),(x,557),EDGE,14,2)
    a=ease(.56,.83,u)
    if a>.11:arrow(f,(xa,546),(xa-(xa-xb)*a,546),G,6,19)
    lab(523,618,('前回からの変化' if ja else 'Change from prior exit')+f"    Δe   {now['delta']:+.2f} m",G,39)

def unit(f,u,ja,lab):
    # A single signed response curve, with the horizontal input traversed
    # from negative to positive. The ratio is an illustration of the rule.
    cy=327
    base=(489,cy)
    z=-3.2+6.4*(.2*u+.8*ease(.10,.9,u))
    fraction=(52.-40.*tanh(z))*.01
    for j,(col,sym,title) in enumerate(((C,'e','ずれ' if ja else 'Offset'),(G,'Δe','変化' if ja else 'Change'))):
        p=(122,cy-140+280*j)
        dot(f,p,54,DARK);dot(f,p,54,col,3)
        lab(*p,sym,col,47)
        lab(p[0],p[1]+96,title,D,33)
        a=add(p,57,0);b=add(base,-122,(j*2-1)*63)
        arrow(f,a,b,col,3,19)
        pulse(f,a,point(a,b,.88),u*4+.33*j,col,5,.19)
    dot(f,base,138,DARK)
    dot(f,base,138,STEEL,3)
    dash(f,add(base,-116,0),add(base,116,0),EDGE,16,1)
    line(f,add(base,0,-93),add(base,0,93),STEEL,2)
    curve=lambda h:add(base,h*33,67*tanh(h))
    path(f,[curve(h) for h in np.linspace(-3.2,3.2,70)],T,4)
    ripple(f,curve(z),C,10,(u*6)%1)
    lab(490,108,'一つの計算規則' if ja else 'One control rule',T,36)
    lab(490,548,'手動で設定' if ja else 'Set by hand',D,31)
    arrow(f,(634,cy),(747,cy),C,4,17)
    pulse(f,(634,cy),(725,cy),u*4,C,5,.22)
    lab(895,108,'配光' if ja else 'Light split',T,36)
    for j,frac in enumerate((fraction,1-fraction)):
        x=818+j*148;col=B if j else G
        rect(f,x-44,177,x+44,475,DARK,STEEL,2)
        rect(f,x-37,469-285*frac,x+37,469,col)
        for k in range(1,10):line(f,(x-37,469-28.5*k),(x+37,469-28.5*k),RIM,1)
        lab(x,526,'B' if j else 'A',col,38)
        lab(x,591,f'{round(frac*100)}%',col,38)
    lab(495,649,'規則の応答例' if ja else 'Illustrative response',D,26)


def clone(f,u,ja,lab):
    # Display lanes separate the controllers, not their spatial positions.
    start=(54,325);joint=(340,325)
    colset=[B,G,C]
    labels=['固定','記録再生','観測更新'] if ja else ['Frozen','Replay','Live']
    lab(281,73,'同じ状態から' if ja else 'Identical state',T,39)
    lab(227,228,'40 周後' if ja else 'After 40 orbits',T,32)
    lab(536,637,'3 通りの比較を表す模式図' if ja else 'Three control modes, shown separately',D,29)
    line(f,start,joint,D,4);dash(f,(340,252),(340,395),D,10,2)
    for j,col in enumerate(colset):
        y=133+192*j
        # Smooth cubic branch with horizontal endpoints.
        def xy_at(t):
            return (340+360*t,325+(y-325)*ease(0,1,t))
        xx=np.linspace(0,1,66)
        path(f,[xy_at(h) for h in xx],fade(col,.34),3)
        x1=clamp((u-.29)/.59)
        path(f,[xy_at(h*x1) for h in xx],col,4)
        if u>.29:
            p=xy_at(x1)
            mesh(f,p,76,-.09,col)
        lab(886,y,labels[j],col,38)
    if u<=.29:mesh(f,point(start,joint,u/.29),76,-.09,T)
    if u>.34:ripple(f,joint,D,10,(u*5)%1)

def kick(f,u,ja,lab):
    # Local tangent frame, translated to the point of the impulse. The
    # arrow length exaggerates the velocity increment. No position reset.
    lab(528,50,'進行方向の速度を変える' if ja else 'A push along the orbit',T,38)
    p=(514,-566);r=857
    arc(f,p,r,pi/2+.56,pi/2-.56,STEEL,3)
    q=at(p,pi/2,r)
    dash(f,add(q,0,-73),add(q,0,79),D,16,2)
    phase=.5
    h=.94*(phase-u)
    pos=at(p,pi/2+h,r)
    if u<phase:arc(f,p,r,pi/2+.47,pi/2+h,B,4)
    else:
        arc(f,p,r,pi/2+.47,pi/2,B,4)
        arc(f,p,r,pi/2,pi/2+h,C,4)
        dot(f,q,16+40*ease(.50,.65,u),fade(G,1.-ease(.51,.74,u)),3)
        mark(f,q,9,G)
    if u>.28:
        end=add(q,210*ease(.28,.50,u),0)
        if end[0]-q[0]>15:arrow(f,q,end,G,5,20)
    lab(656,210,'+1 mm/s',G,38)
    ripple(f,pos,C if u>=phase else B,13,u*6%1)
    for n in range(2):
        y=450+n*92
        lab(168,y,('直前' if n==0 else '直後') if ja else ('Just before' if n==0 else 'Just after'),D,31)
        a=(330,y);b=(724,y);c=(897,y)
        if n==0 or u>=phase:
            dot(f,a,9,T)
            if n==0:arrow(f,a,b,B,9,26)
            else:
                line(f,a,b,B,9)
                arrow(f,b,c,G,9,26)
                line(f,add(b,0,-20),add(b,0,20),D,2)
        else:dash(f,a,c,STEEL,32,2)
    lab(523,636,'速度の変化を拡大' if ja else 'Velocity change exaggerated',D,28)

def delay(f,u,ja,lab):
    _,dt,lag=cases()
    # Elapsed time on top, magnification of the two exit events below.
    lab(521,50,f'{dt:.2f} '+('分' if ja else 'min'),C,56)
    l=118;r=935;y=136
    t=ease(.01,.50,u)
    lane(f,(l,y),(r,y),C,t,9)
    for j in range(16):
        x=l+(r-l)*j/15
        line(f,(x,y+14),(x,y+20),STEEL,2)
    mark(f,(l,y),10,G)
    ripple(f,(l+(r-l)*t,y),C,12,(u*5)%1)
    lab(l,208,'外乱' if ja else 'Kick',G,34)
    lab(851,211,'最初の出影' if ja else 'First exit',C,32)
    # The gap in the lower inset represents a few milliseconds, not
    # the physical ratio of the two intervals in the simulation.
    path(f,[(806,110),(964,110),(964,167),(806,167)],STEEL,2,closed=True)
    for i,x in enumerate((806,964)):line(f,(x,168),((349,1011)[i],286),fade(EDGE,.6),2)
    a,b=504,828
    lab(675,324,'出影時刻を拡大' if ja else 'Exit times magnified',D,31)
    for j,(name,x,c) in enumerate([('外乱なし' if ja else 'No kick',a,D),('外乱あり' if ja else 'With kick',b,C)]):
        y=392+j*88
        lab(164,y,name,c,34)
        line(f,(318,y),(x,y),RIM,20)
        line(f,(x,y),(998,y),G,20)
        line(f,(x,y-20),(x,y+20),c,4)
        dash(f,(x,y+22),(x,565),c,12,2)
    v=318+680*ease(.43,.96,u)
    line(f,(v,364),(v,506),T,2)
    for y in (392,480):mark(f,(v,y),8,T)
    if v>a+9:arrow(f,(a,548),(min(v,b),548),C,4,15)
    lab(666,589,f'+{lag:.2f} ms',C,38)
    lab(534,651,'飛行後に比較した時刻差' if ja else 'Difference calculated after the flight',D,27)

_SHOTS={k.__name__:k for k in (sensors,eclipse,midpoint,align,estimate,unit,clone,kick,delay)}

def draw(ui,key,u,ja):
    """Paint one frame on a transparent 1920 x 1080 PIL foreground."""
    f=blank();labels=[]
    _SHOTS[key](f,clamp(u),ja,lambda *item:labels.append(item))
    canvas=ui._image
    canvas.paste(Image.fromarray(f),(X,Y))
    for item in labels:label(canvas,*item)
