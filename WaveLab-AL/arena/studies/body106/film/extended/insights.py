"""Illustrations for Phase 106, not solver output.

All coordinates are relative to the transparent inset used by concepts.py.
Sign and timing examples are deliberately magnified. In particular the
laboratory scene shows only a protocol and no predicted sensor readings.
"""
from functools import lru_cache
from math import pi, sin, cos, sqrt, asin, hypot
import cv2 as cv
import numpy as np
from PIL import Image
from concepts import (X,Y,W,H,C,B,G,RAY,D,T,EDGE,STEEL,RIM,DARK,INK,TAU,
                      clamp,ease,mix,fade,point,add,at,blank,line,path,poly,dot,
                      arrow,dash,pulse,shaft,pivot,ball,label)

EMBER=(255,126,72,255)
BLUE=(95,172,244,255)
GOLD=(255,205,73,255)

def rect(f,x0,y0,x1,y1,c,edge=None,w=1):
    poly(f,[(x0,y0),(x1,y0),(x1,y1),(x0,y1)],c,edge,w)

def ripple(f,p,col,r=14,wave=0):
    dot(f,p,r+11+8*wave,fade(col,.68*(1-wave)),2)
    dot(f,p,r+5,INK)
    dot(f,p,r,col,3)
    dot(f,p,r*.60,col)
    dot(f,add(p,-2,-2),r*.27,T)

def spark(f,p,q,t,c=G,n=3):
    line(f,p,q,fade(c,.58),2)
    for k in range(n):
        u=(t+k/n)%1
        line(f,point(p,q,max(0,u-.095)),point(p,q,u),c,4)
        dot(f,point(p,q,u),4,RAY)

def heat(t):
    return mix(BLUE,EDGE,2*t) if t<.5 else mix(EDGE,EMBER,(t-.5)*2)

def rail(f,p,q,t):
    """Thermal edge, with temperature indicated by color and brightness."""
    color=heat(t)
    dx=q[0]-p[0];dy=q[1]-p[1];L=hypot(dx,dy)
    vx,vy=dy/L,-dx/L
    line(f,p,q,INK,29)
    line(f,p,q,EDGE,23)
    line(f,p,q,DARK,18)
    line(f,p,q,mix(RIM,color,.7),14)
    line(f,p,q,color,9)
    line(f,add(p,vx*3,vy*3),add(q,vx*3,vy*3),mix(T,color,.63),2)
    for i in (.045,.17,.34,.50,.66,.83,.955):
        m=point(p,q,i)
        a,b=add(m,-10*vx,-10*vy),add(m,10*vx,10*vy)
        line(f,a,b,RIM,5);line(f,a,b,EDGE,2)
    for m in (p,q):
        dot(f,m,16,INK);dot(f,m,13,EDGE)
        dot(f,m,10,DARK);dot(f,m,6,color)

def web(f,p,w,h,skew,left=.5,right=.5,top=.5,bottom=.5,rigid=False,count=14):
    """Oblique projection of the mesh. Inputs are illustrative intensities."""
    def place(x,y):
        return add(p,x*w/2+skew*y/2,y*h/2)
    corners=[place(x,y) for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    poly(f,[add(v,0,8) for v in corners],fade(DARK,.86),RIM,7)
    poly(f,corners,INK)
    for j in range(1,count):
        u=j/count;x=2*u-1
        c=mix(STEEL,heat(left+(right-left)*u),.65)
        line(f,place(x,-1),place(x,1),c,1 if j%2 else 2)
        line(f,place(-1,x),place(1,x),EDGE if j%2 else STEEL,1)
    for j in range(2,count,2):
        for k in range(2,count,2):
            dot(f,place(j/count*2-1,k/count*2-1),2,EDGE)
    for y,t in ((-1,top),(1,bottom)):
        a,b=place(-1,y),place(1,y)
        if rigid:shaft(f,a,b,10)
        else:rail(f,a,b,t)
    for x,t in ((-1,left),(1,right)):
        a,b=place(x,-1),place(x,1)
        if rigid:shaft(f,a,b,10)
        else:rail(f,a,b,t)
    return place

def meter(f,x,y,w,t,c):
    rect(f,x-w/2-6,y-20,x+w/2+6,y+20,INK,STEEL,2)
    cells=16
    for i in range(cells):
        x0=x-w/2+w*i/cells
        rect(f,x0,y-13,x0+w/cells-4,y+13,mix(RIM,c,clamp(t*cells-i)))

def hypothesis(u,ja,lab):
    f=blank()
    # An incident direction with a positive component along the horizontal
    # mesh axis sends a larger share of the edge heat input to the right.
    shift=.415*ease(.05,.70,u)
    mesh=web(f,(532,313),574,221,-94,.50-shift,.50+shift)
    for j in range(7):
        x=-.93+j*.31
        q=mesh(x,-.18+.17*(j%3))
        p=add(q,-139,-218)
        line(f,p,q,fade(G,.39),3)
        spark(f,p,point(p,q,.91),j*.069+u*3.2,G,2)
        arrow(f,point(p,q,.9),q,G,4,17)
        dot(f,q,12,fade(G,.38),2)
    lab(408,38,'斜めからの光' if ja else 'Sunlight at an angle',G,36)
    for i,x in enumerate((222,842)):
        p=mesh(2*i-1,.68)
        elbow=add(p,(2*i-1)*65,0)
        path(f,[p,elbow,(elbow[0],462),(x,476)],B if not i else G,2)
        dot(f,(x,476),5,D)
        t=.50+shift*(2*i-1)
        meter(f,x,526,314,t,heat(t))
        lab(x,604,('左端の熱' if not i else '右端の熱') if ja else
            ('Heat on the left' if not i else 'Heat on the right'),B if not i else G,35)
    return f

def pressure(u,ja,lab):
    f=blank()
    # Equivalent two-edge reduction at x = +/- a. The total is fixed.
    # The resultant position is the first moment divided by that total.
    share=.50+.275*ease(.025,.30,u)-.55*ease(.45,.90,u)
    mesh=web(f,(532,294),574,218,-94,1-share,share)
    for x,part in [(-1,1-share),(1,share)]:
        hit=mesh(x,-.4)
        length=242*part
        p=add(hit,0,-length)
        arrow(f,p,hit,INK,16,27)
        arrow(f,p,hit,heat(part),10,22)
        dot(f,p,6,heat(part))
    mid=mesh(0,0)
    pivot0=mesh(2*share-1,0)
    line(f,mesh(-1,0),mesh(1,0),INK,9)
    dash(f,mesh(-1,0),mesh(1,0),EDGE,21,2)
    dot(f,mid,10,T,2)
    line(f,add(mid,0,-18),add(mid,0,18),T,2)
    line(f,pivot0,(532,447),INK,8);line(f,pivot0,(532,447),GOLD,3)
    dot(f,(532,447),5,GOLD)
    ripple(f,pivot0,GOLD,17,(u*5)%1)
    lab(532,490,'受光中心' if ja else 'Center of pressure',GOLD,37)
    lab(532,46,'光の押す力' if ja else 'Push of light',D,35)
    a,b=165,899
    div=a+(b-a)*(1-share)
    rect(f,a-6,545,b+6,587,INK,EDGE,2)
    rect(f,a,551,div-3,581,heat(1-share))
    rect(f,div+3,551,b,581,heat(share))
    line(f,(div,541),(div,591),T,3)
    lab(532,634,'合計は一定' if ja else 'Same total light',T,35)
    return f

# A local, deterministic, shaded sphere. The roughness is generated
# procedurally; no site or regional features are intended to be identifiable.
@lru_cache(1)
def lunar():
    f=blank()
    x,y,r,orb=429,228,126,198
    # Parallel-light construction, cylindrical shadow.
    rect(f,x,y-r,1022,y+r,(5,11,23,242))
    for dy in (-r,r):
        line(f,(x,y+dy),(1022,y+dy),STEEL,2)
        line(f,(x,y+dy),(1022,y+dy+(4 if dy<0 else -4)),fade(STEEL,.26),3)
    for i,dy in enumerate((-161,-105,-60,-12,36,82,140,184)):
        end=x-sqrt(max(0,r*r-dy*dy)) if abs(dy)<r else 998
        line(f,(50,y+dy),(end,y+dy),fade(G,.24),2)
    dot(f,(x,y),orb,STEEL,2)
    ang=asin(r/orb)
    for sign in (-1,1):
        p=at((x,y),ang*sign,orb)
        dot(f,p,7,INK);dot(f,p,5,D)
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
    return f,(x,y),orb,r

def eclipse(u,ja,lab):
    grid,p,r,rm=lunar();f=grid.copy()
    for i,dy in enumerate((-161,-105,-60,-12,36,82,140,184)):
        end=p[0]-sqrt(max(0,rm*rm-dy*dy))-3 if abs(dy)<rm else 998
        y=p[1]+dy
        arrow(f,(48,y),(117,y),G,4,17)
        for n in range(6):
            t=47+((u*1118+251*n+i*32)%1506)
            if t<end:
                line(f,(max(46,t-36),y),(t,y),G,3);dot(f,(t,y),4,RAY)
    lab(139,29,'太陽光' if ja else 'Sunlight',G,33)
    lab(836,223,'月の影' if ja else 'Lunar shadow',D,35)
    # One clock advances the orbital markers and the time cursor. A
    # deliberately exaggerated angular lead gives earlier crossings.
    halfspan=1.39;lead=.17
    lab(839,450,'早めに通過' if ja else 'Early crossing',G,33)
    a,b=269,1004
    for idx,(offset,col,y) in enumerate(((-lead,C,513),(lead,G,608))):
        phase=(u*2-1)*halfspan+offset
        v=at(p,phase,r)
        trail=[at(p,phase-.21*j/12,r) for j in range(13)]
        path(f,trail,fade(col,.58),6)
        dot(f,v,19,INK);dot(f,v,16,col,3)
        if not idx:dot(f,v,7,C)
        else:
            ang=phase+pi/2
            poly(f,[at(v,ang+d,12) for d in (0,2.22,4.06)],G)
        a1,a2=[a+(b-a)*(.5+(s*asin(rm/r)-offset)/(2*halfspan)) for s in (-1,1)]
        rect(f,a,y-12,b,y+12,DARK,STEEL,2)
        rect(f,a,y-9,a1,y+9,fade(G,.82));rect(f,a2,y-9,b,y+9,fade(G,.82))
        for x in (a1,a2):
            line(f,(x,y-20),(x,y+20),col,4)
            dot(f,(x,y),6,col)
            if not idx:
                shift=(b-a)*lead/halfspan
                path(f,[(x,y+20),(x,y+46),(x-shift,y+46),(x-shift,y+75)],STEEL,2)
                arrow(f,(x,y+46),(x-shift,y+46),T,3,13)
        lab(124,y,('予定' if not idx else '機体の例') if ja else
            ('Expected' if not idx else 'Sail (example)'),col,33)
    x=a+(b-a)*u
    line(f,(x,478),(x,643),T,2)
    for y in (513,608):
        dot(f,(x,y),10,INK);dot(f,(x,y),6,T)
    return f

def store(f,x,y,t):
    # A graphical energy indicator rather than a physical tank.
    c=heat(.45+.55*t)
    for dx,dy,col in [(60,147,INK),(56,143,EDGE),(53,140,RIM),(45,127,INK)]:
        rect(f,x-dx,y-dy,x+dx,y+dy,col)
    for side in (-1,1):
        y0=y+side*141
        shaft(f,(x-61,y0),(x+61,y0),16)
        for dx in (-48,48):pivot(f,(x+dx,y0),D,7)
    for j in range(14):
        y0=y+110-j*17
        v=clamp(t*14-j)
        rect(f,x-37,y0-5,x+37,y0+6,mix(RIM,c,v))
        line(f,(x-35,y0-4),(x+35,y0-4),mix(STEEL,RAY,v),2)
    line(f,(x-43,y-126),(x-43,y+126),EDGE,2)
    line(f,(x+43,y-126),(x+43,y+126),STEEL,2)

def twoheat(u,ja,lab):
    f=blank()
    line(f,(532,60),(532,623),STEEL,2)
    phase=TAU*(.78*u+.14)
    q=.29*sin(phase)
    s=.18*cos(phase)
    mesh=web(f,(265,279),330,280,-41,.50-q,.50+q,.5+s,.5-s,count=12)
    cp=mesh(.65*q,-.65*s)
    ripple(f,cp,GOLD,12,(u*4)%1)
    for j in range(2):
        x=705+j*184
        t=.25+.44*ease(.1,.55,u)+(.17 if j==0 else -.17)*sin(phase-.7)
        store(f,x,279,t)
    lab(265,51,'網の四辺' if ja else 'Mesh edges',D,36)
    lab(799,51,'別の蓄熱部' if ja else 'Two other heat stores',D,36)
    for x in (265,799):
        arrow(f,(x,455),(x,510),EDGE,4,17)
    # Short, moving symbols indicate the two distinct outputs.
    p=(146,577)
    angle=-pi/2+.53*cos(phase)
    dot(f,p,47,STEEL,2)
    for j in range(8):
        a=TAU*j/8
        line(f,at(p,a,38),at(p,a,46),STEEL,2)
    arrow(f,at(p,angle,-27),at(p,angle,55),C,5,18)
    pivot(f,p,C,12)
    p=(674,577)
    path(f,[add(p,63*cos(TAU*j/64),33*sin(TAU*j/64)) for j in range(65)],B,3)
    ball(f,p,19,D)
    q=add(p,63*cos(phase*2),33*sin(phase*2))
    dot(f,q,11,INK);dot(f,q,8,B)
    lab(316,577,'姿勢' if ja else 'Pointing',C,40)
    lab(854,577,'軌道' if ja else 'Orbit',B,40)
    return f

def lamp(f,p,q,on):
    # Section through a collimator. Axis points from lens to sample.
    L=hypot(q[0]-p[0],q[1]-p[1])
    easecol=mix(STEEL,G,on)
    def pos(x,y):
        return add(p,((q[0]-p[0])*x-(q[1]-p[1])*y)/L,
                 ((q[1]-p[1])*x+(q[0]-p[0])*y)/L)
    def slab(x1,x2,y1,y2,c,edge=None):
        poly(f,[pos(x1,y1),pos(x1,y2),pos(x2,y2),pos(x2,y1)],c,edge,1)
    slab(-137,-75,-27,27,RIM,EDGE)
    slab(-145,-125,-19,19,STEEL,D)
    slab(-108,-10,-48,48,STEEL,EDGE)
    slab(-105,-11,-42,43,RIM)
    slab(-105,-11,-39,-18,DARK)
    slab(-105,-11,14,36,STEEL)
    for x in (-90,-78,-66,-54):
        slab(x,x+7,-52,52,DARK,EDGE)
    slab(-23,-4,-55,55,STEEL,D)
    slab(-16,-4,-51,51,DARK)
    slab(-6,5,-42,42,easecol,D)
    line(f,pos(5,-36),pos(5,36),mix(RIM,RAY,on),6)
    for i in (-1,1):pivot(f,pos(-35,i*31),easecol,6)

def test(u,ja,lab):
    f=blank()
    # Bench assembly and neutral sample; there are no experimental readings.
    for x in (177,887):
        shaft(f,(x,430),(x,550),31)
        rect(f,x-56,522,x+56,557,RIM,EDGE,2)
        rect(f,x-49,533,x+49,547,STEEL)
        for dx in (-35,35):pivot(f,(x+dx,540),D,7)
        shaft(f,(x,442),(x+(96 if x<532 else -96),442),18)
    shaft(f,(80,563),(984,563),17)
    for j in range(26):
        x=110+j*34
        line(f,(x,559),(x,567 if j%5 else 571),INK,2)
    lab(532,622,'試験片' if ja else 'Test sample',T,37)
    mesh=web(f,(532,439),556,90,-32,rigid=True,count=13)
    for j in range(2):
        side=2*j-1;x=532+side*279
        rect(f,x-21,412,x+21,470,RIM,D,2)
        for y in (425,457):pivot(f,(x,y),EDGE,8)
    # Alternating beams have the same nominal irradiance.
    for j in range(2):
        side=2*j-1
        p=(532+204*side,200);q=(532,439)
        on=ease(-.15,.15,-side*cos(1.5*TAU*u))
        if on>0:
            d=43;spread=57
            poly(f,[add(p,-d,-side*d*.85),add(p,d,side*d*.85),add(q,spread,0),
                    add(q,-spread,0)],fade(G,on*.12))
            for k in (-1,0,1):
                src=add(p,26*k,side*.85*26*k)
                stop=add(q,k*45,0)
                a=point(src,stop,1-on)
                c=mix(RIM,G,on)
                line(f,a,stop,fade(c,.64*on),3)
                if on>.35:
                    for i in (0,.5):pulse(f,a,stop,3.5*u+.04*k+i,c,4,.13)
                    arrow(f,point(a,stop,.88),stop,G,4,16)
        lamp(f,p,q,on)
        x=90 if j==0 else 974
        dot(f,(x,262),14,INK)
        dot(f,(x,262),12,mix(STEEL,G,on),3)
        dot(f,(x,262),6,mix(STEEL,G,on))
        lab(x,210,('左から' if not j else '右から') if ja else
            ('Left' if not j else 'Right'),mix(EDGE,G,on),35)
    # The normal and small arc specify the change in incidence angle.
    dash(f,(532,109),(532,391),EDGE,15,2)
    for side in (-1,1):
        path(f,[at((532,439),-pi/2+side*.705*k/18,126) for k in range(19)],D,3)
    return f

_SCENES={'hypothesis':hypothesis,'map':pressure,'eclipse':eclipse,'twoheat':twoheat,'test':test}

def draw(ui,key,u,ja):
    labels=[]
    buf=_SCENES[key](clamp(u),ja,lambda *args:labels.append(args))
    dst=ui._image
    dst.paste(Image.fromarray(buf),(X,Y))
    for args in labels:label(dst,*args)
