"""Motion diagrams for the Phase 106 long film. All examples are conceptual.
Coordinates below are local to a 1064 by 682 inset on a 1920 by 1080 frame.
The renderer owns the surrounding sky, titles, chapter marks and captions.
"""
from functools import lru_cache
from math import pi, cos, sin, sqrt, exp, atan2, radians
import cv2 as cv
import numpy as np
from PIL import Image, ImageDraw, ImageFont

X,Y,W,H=745,232,1064,682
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
def shaft(f,p,q,width=9):
    dx=q[0]-p[0];dy=q[1]-p[1];d=max(1.,(dx*dx+dy*dy)**.5)
    direction=1 if dx-dy>=0 else -1
    ox,oy=direction*dy*width*.29/d,-direction*dx*width*.29/d
    line(f,p,q,INK,width+7)
    line(f,p,q,EDGE,width+2)
    line(f,p,q,RIM,width-1)
    line(f,add(p,ox,oy),add(q,ox,oy),D,2)
def pivot(f,p,col=C,r=24):
    for rad,k in [(r+6,INK),(r+4,STEEL),(r,DARK),(r*.72,col),(r*.59,INK),(r*.29,EDGE)]:
        dot(f,p,rad,k)
    line(f,add(p,-r*.16,0),add(p,r*.16,0),DARK,2)

@lru_cache(40)
def spheroid(r,col):
    y,x=np.mgrid[-r:r+1,-r:r+1]/r
    n=x*x+y*y;z=np.sqrt(np.maximum(0.,1.-n))
    diffuse=np.clip(-.44*x-.65*y+.60*z,0,1)
    glint=np.exp(-((x+.31)**2+(y+.48)**2)/.029)
    rim=(1-z)**1.8
    base=(.16+.71*diffuse+.55*rim)[...,None]*np.array(col[:3])
    base+=np.array([166.,190.,204.])*glint[...,None]
    base+=np.array([25.,42.,52.])*np.exp(-((y-.68)/.12)**2)[...,None]
    im=np.zeros((2*r+1,2*r+1,4),np.uint8)
    im[:,:,:3]=np.clip(base,0,255).astype(np.uint8)
    im[:,:,3]=(n<=1)*255
    return im
def ball(f,p,r,c):
    x,y=round(p[0]),round(p[1])
    s=spheroid(r,c)
    dot(f,p,r+3,INK)
    cv.copyTo(s,s[:,:,3],f[y-r:y+r+1,x-r:x+r+1])
    dot(f,p,r,c,1)
@lru_cache(80)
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

# Equal angular rates here mean equal lap times. The cars appear at different
# positions at every instant. Parameterize the oval by arclength.
@lru_cache(1)
def track():
    f=blank()
    s=np.linspace(0,TAU,1025)
    pts=np.column_stack((532+430*np.cos(s),338+214*np.sin(s)))
    dist=np.r_[0.,np.cumsum(np.linalg.norm(np.diff(pts,axis=0),axis=1))]
    dist/=dist[-1]
    def pos(t):
        a=float(np.interp(t%1,dist,s))
        return (532+430*cos(a),338+214*sin(a))
    path(f,pts,INK,61)
    path(f,pts,STEEL,56)
    path(f,pts,DARK,50)
    path(f,pts,RIM,33)
    path(f,pts,STEEL,2)
    for j in range(80):
        t=j/80
        line(f,pos(t),pos(t+.006),EDGE,2)
    for j in range(32):
        t=j/32
        a,b=pos(t-.001),pos(t+.001)
        ang=atan2(b[1]-a[1],b[0]-a[0])-pi/2
        line(f,at(pos(t),ang,29),at(pos(t),ang,40 if j%4==0 else 35),EDGE,2)
    # The hands face upward together at the start.
    pivot0=(532,338)
    for rr,col in ((120,STEEL),(116,DARK),(103,RIM),(94,INK)):dot(f,pivot0,rr,col)
    for j in range(60):
        ang=TAU*j/60
        line(f,at(pivot0,ang,85 if j%5==0 else 96),at(pivot0,ang,103),D if j%5==0 else STEEL,3 if j%5==0 else 1)
    return f,pos

def runner(u,ja,lab):
    grid,pos=track();f=grid.copy()
    p=.52+1.08*u
    q=p+.119
    a,b=pos(p),pos(q)
    arc=[pos(p+(q-p)*j/44) for j in range(45)]
    path(f,arc,G,11);path(f,arc,RAY,3)
    for t,color in ((p,C),(q,G)):
        head=pos(t);trail=[pos(t-j/800) for j in range(38)]
        path(f,trail,fade(color,.44),15);path(f,trail,color,4)
        hud=atan2(head[1]-trail[1][1],head[0]-trail[1][0])
        dot(f,head,26,INK);dot(f,head,23,color,4)
        if color==G:
            poly(f,[at(head,hud+s,17) for s in (0,2.24,pi,4.043)],G)
        else:
            dot(f,head,11,C);dot(f,head,5,T)
    center=(532,338)
    line(f,center,at(center,-pi/2+.16*TAU*u,56),T,7)
    line(f,center,at(center,-pi/2+1.08*TAU*u,83),C,5)
    pivot(f,center,D,10)
    for x,col in [(185,C),(742,G)]:
        dot(f,(x,42),14,col,3);dot(f,(x,42),6,col)
    lab(307,42,'目標地点' if ja else 'Target',C,37)
    lab(868,42,'機体' if ja else 'Sail',G,37)
    lab(532,634,'同じ時刻でも、位置に差がある' if ja else 'Same instant, different positions',T,38)
    return f

@lru_cache(1)
def twin_disks():
    f=blank()
    line(f,(531,106),(531,572),fade(STEEL,.62),2)
    for x in (265,799):
        p=(x,326)
        for d in (73,108,187,224):dot(f,p,d,fade(STEEL,.66),1)
        for j in range(48):
            a=TAU*j/48
            line(f,at(p,a,198 if j%6==0 else 215),at(p,a,224),STEEL,2)
        for j in range(4):
            a=pi*j/2
            dash(f,at(p,a,39),at(p,a,196),fade(STEEL,.65),8)
    return f

def inertia(u,ja,lab):
    f=twin_disks().copy()
    for j,(x,col,rad) in enumerate([(265,C,108),(799,B,108*sqrt(3))]):
        pivot0=(x,326)
        # Two equal point masses and a massless link. At constant angular
        # momentum tripling m r² makes the longer pair rotate 3x slower.
        phase=-.44+TAU*u*(3 if j==0 else 1)
        spin=(3 if j==0 else 1)
        dot(f,pivot0,rad,fade(col,.57),2)
        for angle in (phase,phase+pi):
            for k in range(9):
                t0=angle-k*spin*.082;t1=t0-spin*.082
                path(f,[at(pivot0,t0+(t1-t0)*v/7,rad) for v in range(8)],mix(RIM,col,(9-k)/10),9-k)
        pair=[at(pivot0,phase+i*pi,rad) for i in (0,1)]
        shaft(f,*pair,13)
        for p in pair:
            a=point(pivot0,p,.4)
            line(f,a,point(pivot0,p,.65),col,4)
            ball(f,p,31,col)
        pivot(f,pivot0,T,27)
        lab(x,44,('軸に近い' if j==0 else '軸から遠い') if ja else ('Close to axis' if j==0 else 'Far from axis'),D,36)
        lab(x,613,('速く回る' if j==0 else 'ゆっくり回る') if ja else ('Faster spin' if j==0 else 'Slower spin'),col,40)
    return f

def vane(u,ja,lab):
    f=blank()
    origin=(463,357)
    # A free first swing of the restoring moment. The position of the mesh
    # follows the rotating body. Incident light remains horizontal.
    phase=clamp((u-.115)/.885)
    a=-.66*cos(phase*1.94)
    tail=at(origin,a,299)
    normal=a+pi/2
    def tip(x,y):return at(at(tail,normal,y),a,x)
    dash(f,(83,357),(998,357),STEEL,30,2)
    for j in range(7):
        y=144+58*j
        off=(y-tail[1])/cos(a)
        xmax=tip(-7,off)[0] if abs(off)<119 else 977
        line(f,(45,y),(xmax,y),fade(G,.35),2)
        for k in range(5):
            x=39+((k/5+u*1.73+j*.049)%1)*977
            if x<xmax:
                line(f,(max(42,x-28),y),(x,y),G,3)
                dot(f,(x,y),4,RAY)
        arrow(f,(48,y),(106,y),G,3,14)
    # Restoring moment about the mass center.
    if abs(a)>.058:
        d=1 if a<0 else -1
        arc=[at(origin,a*(1-j/32),175) for j in range(33)]
        path(f,arc,C,5)
        arrow(f,arc[-3],arc[-1],C,4,17)
        x,y=tail
        dash(f,(x,y),(x,357),B,10,2)
        line(f,(x-13,357),(x+13,357),B,3)
    shaft(f,at(origin,a,-194),tail,11)
    # Tiny cross-section of the central assembly, balanced masses.
    shoulder=at(origin,a,0)
    for s in (-1,1):
        ball(f,at(origin,a,138*s),24,D)
        shaft(f,shoulder,at(origin,normal,s*87),14)
    pivot(f,origin,C,29)
    poly(f,[tip(dx,dy) for dx,dy in ((-12,-119),(12,-119),(12,119),(-12,119))],DARK,B,2)
    for j in range(-6,7):line(f,tip(-10,j*17),tip(10,j*17),B,2)
    line(f,tip(-2,-116),tip(-2,116),B,3)
    dot(f,tail,14,INK);dot(f,tail,10,G)
    arrow(f,add(tail,10,0),add(tail,178,0),INK,16,33)
    arrow(f,add(tail,10,0),add(tail,178,0),G,10,28)
    line(f,(463,397),(463,549),D,2)
    dot(f,(463,549),5,C)
    end=tip(0,120)
    line(f,end,(835,546),B,2);dot(f,(835,546),5,B)
    lab(119,77,'太陽光' if ja else 'Sunlight',G,35)
    lab(856,65,'光の押す力' if ja else 'Push of light',G,34)
    lab(463,602,'重心' if ja else 'Mass center',C,36)
    lab(835,602,'後ろの網' if ja else 'Rear mesh',B,36)
    return f


@lru_cache(1)
def supports():
    f=blank()
    line(f,(531,75),(531,572),fade(STEEL,.62),2)
    for x in (265,799):
        p=(x,133)
        for j in range(2):
            path(f,[at(p,pi/2+.65*(z/50-1),317+j*63) for z in range(101)],STEEL,2)
        for j in range(-12,13):
            a=pi/2+j*.052
            line(f,at(p,a,366 if j%3==0 else 373),at(p,a,380),EDGE if j%3==0 else STEEL,2)
        a=pi/2
        dash(f,at(p,a,40),at(p,a,405),EDGE,20,2)
        for s in (-1,1):
            a=pi/2+s*.60
            dash(f,at(p,a,55),at(p,a,375),STEEL,14)
        for dx,dy,col in [(109,14,EDGE),(106,12,DARK)]:
            poly(f, [add(p,dx*i,-29+dy*j) for i,j in ((-1,-1),(-1,1),(1,1),(1,-1))],col)
        for s in (-1,1):
            pivot(f,add(p,83*s,-29),D,8)
        poly(f,[add(p,dx,dy) for dx,dy in ((-47,-41),(47,-41),(24,14),(-24,14))],RIM,EDGE,2)
    return f

def spring(u,ja,lab):
    f=supports().copy()
    for j,(x,col) in enumerate(((265,G),(799,C))):
        p=(x,133)
        # Small-angle visual analogy with a fixed frequency. Both examples
        # start at rest and show the contrast in loss per swing.
        def angle(t):
            w=TAU*3.25
            return pi/2-.60*exp(-4.3*j*t)*(cos(w*t)+4.3*j/w*sin(w*t))
        a=angle(u)
        for k in range(14):
            t=max(0.,u-(14-k)*.0036);t1=max(0.,u-(13-k)*.0036)
            line(f,at(p,angle(t),317),at(p,angle(t1),317),mix(RIM,col,(k+.1)/15),3+k)
        b=at(p,a,317)
        shaft(f,p,b,12)
        line(f,at(p,a,68),at(p,a,93),col,5)
        ball(f,b,40,col)
        pivot(f,p,T,25)
        lab(x,600,('揺れ続ける' if j==0 else '揺れが小さくなる') if ja else
            ('Keeps swinging' if j==0 else 'Gradually settles'),col,38)
    return f

def mirror(u,ja,lab):
    f=blank()
    line(f,(65,341),(527,341),fade(STEEL,.50),2)
    for j,sgn in enumerate((1,-1)):
        p=(476,220+242*j)
        # In the plane of incidence, d' = d - 2 (d . n) n. In this view both
        # sails tip toward the Sun, one above the other, with opposite tilts.
        a=radians(71.5+2.5*cos(TAU*u))
        n=(cos(a),sgn*sin(a))
        d=(1-2*cos(a)**2,-sgn*sin(2*a))
        def surf(e,k=0.):
            return add(p,e*sin(a)+k*n[0],-e*sgn*cos(a)+k*n[1])
        def packet(src,lo,hi,v,c):
            space=143.
            for index in range(-4,4):
                end=((u*1540+index*space+37*(row%3))%(8*space))-4*space
                if lo<end<hi:
                    p0=add(src,v[0]*max(lo,end-37),v[1]*max(lo,end-37))
                    p1=add(src,v[0]*end,v[1]*end)
                    line(f,p0,p1,c,4)
                    dot(f,p1,4,T)
        # The lit face is the edge facing the incident beam.
        poly(f,[surf(e,k) for e,k in ((-122,0),(122,0),(122,20),(-122,20))],STEEL,EDGE,2)
        line(f,surf(-120,14),surf(120,14),DARK,5)
        for e in range(-105,110,21):line(f,surf(e,7),surf(e,15),EDGE,2)
        line(f,surf(-122,0),surf(122,0),T,7)
        for row,e in enumerate((-78,0,78)):
            strike=surf(e,-2)
            lo=64-strike[0]
            hi=abs((strike[1]-(84+514*j))/d[1])
            entry=add(strike,lo,0)
            leave=add(strike,hi*d[0],hi*d[1])
            line(f,entry,strike,fade(G,.49),2)
            arrow(f,entry,add(entry,67,0),G,4,17)
            line(f,strike,leave,fade(B,.56),3)
            arrow(f,point(strike,leave,.76),leave,B,4,16)
            packet(strike,lo,0,(1,0),G)
            packet(strike,0.,.91*hi,d,B)
            dot(f,strike,6,RAY)
        # Incoming momentum minus the reflected fraction, using model R=.86.
        fwd=1-.86*d[0];up=-.86*d[1]
        start=surf(0,20)
        end=add(start,152*fwd,152*up)
        arrow(f,start,end,INK,17,30)
        arrow(f,start,end,C,10,26)
        dot(f,start,7,C)
    lab(185,33,'入射光' if ja else 'Sunlight',G,36)
    lab(650,33,'反射光' if ja else 'Reflected light',B,36)
    lab(826,341,'鏡が受ける力' if ja else 'Force on each mirror',C,35)
    return f

_SHOTS={'runner':runner,'inertia':inertia,'vane':vane,'spring':spring,'mirror':mirror}
def draw(ui,shot,u,ja):
    labels=[]
    buf=_SHOTS[shot](clamp(u),ja,lambda *args:labels.append(args))
    dst=ui._image
    dst.paste(Image.fromarray(buf),(X,Y))
    for args in labels:label(dst,*args)

