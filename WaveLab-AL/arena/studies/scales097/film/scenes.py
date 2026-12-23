"""Twelve shots for the Phase 097 short, timed to the spoken narration."""
from render import *
from functools import lru_cache
from PIL import ImageColor
from math import atan2
C='#67f3db';BLUE='#8dc9ff';G='#ffc477';D='#b8d0e1';WHT='#f2f8ff';FAINT='#627f96';RED='#ff9171'
TAU=2*pi

@lru_cache(None)
def font(size,style):
    fn={'b':'segoeuib','s':'seguisb','l':'segoeuil','r':'segoeui','m':'consola','d':'bahnschrift'}[style]
    return ImageFont.truetype('C:/Windows/Fonts/'+fn+'.ttf',int(size))
def color(c,k=1):
    return (*ImageColor.getrgb(c),int(255*sat(k)))
def txt(pos,st,sz,c=WHT,style='s',anchor='lm',alpha=1,shadow=True):
    if alpha<.005:return
    x,y=pos
    opt=dict(font=font(sz,style),anchor=anchor)
    if shadow:ui.text((x+1.4,y+2),st,fill=(1,6,12,round(169*sat(alpha))),**opt)
    ui.text((x,y),st,fill=color(c,alpha),**opt)
def line(a,b,c=C,width=2,k=1):
    ui.line([a,b],fill=color(c,k),width=width)
def dot(xy,r,c,alpha=1,rim=False,width=2):
    x,y=xy
    ui.ellipse((x-r,y-r,x+r,y+r),**{('outline' if rim else 'fill'):color(c,alpha)},width=width)
def signal(p,c,t,big=1,k=1):
    for rr in range(28,7,-3):dot(p,rr*big,c,k*.5*(1-rr/29)**2)
    dot(p,9*big,c,k);dot(p,4.5*big,WHT,k)
    dot(p,(12+12*(t%1))*big,c,k*(1-t%1),True,2)
def arrow(a,b,c,k=1,w=3,tip=17):
    x,y=b;angle=atan2(y-a[1],x-a[0])
    line(a,b,c,w,k)
    pts=[b]+[(x-tip*cos(angle+s),y-tip*sin(angle+s)) for s in (-.48,.48)]
    ui.polygon(pts,color(c,k))
def path(pts,c,width=2,k=1):
    if len(pts)>1:ui.line(pts,fill=color(c,k),width=width,joint='curve')
def dash(a,b,c,w=2,k=.7,pitch=24):
    x,y=a;dx,dy=b[0]-x,b[1]-y;l=math.hypot(dx,dy)
    for d in np.arange(0,l,pitch):
        v=min(d+.45*pitch,l)
        line((x+d*dx/l,y+d*dy/l),(x+v*dx/l,y+v*dy/l),c,w,k)
def eyebrow(x,y,st,k=1,col=C):
    line((x,y+1),(x+52,y+1),col,4,k)
    txt((x+72,y),st,28,col,'d',alpha=k)
def badge(st='SIMULATION'):
    dot((W-118-15*len(st),72),5,C)
    txt((W-88,72),st,23,D,'m','rm')
def orbitpos(m,tr,angle):
    r,a,t,_=tr;u=r*cos(angle);v=r*a*sin(angle)
    x,y=m[0]+u*cos(t)-v*sin(t),m[1]-v*cos(t)-u*sin(t)
    return (x,y)
def tail(m,tr,ang,clock,c=C,ln=.55):
    for j in range(40):
        b=ang-ln*j/40
        path([orbitpos(m,tr,b),orbitpos(m,tr,b-ln/40)],c,5,(1-j/40)*.96)
    p=orbitpos(m,tr,ang)
    signal(p,c,clock*1.3,1.1);return p
def bodydata(r,f,rev=False):
    d=r.trace['daylightPlus' if rev else 'daylight']
    _,lit,route,a,b,ta,tb=d[round(sat(f)*(len(d)-1))]
    return (a,b),(sat((ta-204)/86),sat((tb-204)/86)),lit,ta,tb

def shot(r,num,t,u,sec=None):
    global ui
    ui=r.ui
    # u in [0,1]; sec is the list of sentence onset fractions in the shot.
    e=smooth(u);op=smooth(u*10)
    if num==1:
        # A sunrise over a foreshortened lunar horizon. The organism is shown enlarged.
        m=(1720-110*u,1900-60*u,1280+20*u)
        r.start(t,moon=m,sun=(1383+85*u,691-458*e,63+4*u),key=(-.41,.83,-.72),longitude=.03+.016*u,shift=(55*u,20*u))
        r.mesh(t,(1630-395*e,732-164*e),105+171*e,(-1.,.36-.32*e,.44+.21*e),-.58+.93*e,(30,0))
        k=smooth((u-.12)/.23)
        eyebrow(103,329,'L U N A   6 0     /     0 9 7',k)
        txt((95,446+24*(1-k)),'SPACE',133,WHT,'b',alpha=k)
        txt((95,580+24*(1-k)),'SLIME MOLD',133,WHT,'b',alpha=k)
        txt((105,707),'An artificial life simulation',45,D,'l',alpha=k)
    elif num==2:
        x=1270+72*sin(pi*u);z=371-27*e;ang=-.43+.78*e
        r.start(t,moon=(-550+70*u,2008,1240),key=(.9,.48,-.38),longitude=.15+.023*u,shift=(170+86*u,50),haze=1.19)
        q=r.mesh(t,(x,505),z,(-1.1+.42*e,.36-.49*e,.67+.19*e),ang,(30.8,0))
        badge();eyebrow(107,227,'L U N A R    S A I L',op)
        txt((102,329),'Phase 097',92,alpha=op)
        for j,(n,label,at) in enumerate([('51.2 mm','width',.32),('10 g','mass',.44),('64','mirror scales',.67)]):
            a=smooth((u-at)/.10);y=495+119*j
            line((110,y-58),(610,y-58),FAINT,1,.55*a)
            txt((110,y+10*(1-a)),n,58,WHT,'s',alpha=a);txt((609,y),label,33,D,'r','rm',a)
        a=smooth((u-.56)/.12)
        p=q((.625,-.625,0))
        if a>0:dot(p,11,BLUE,a,True,2)
    elif num==3:
        m=(1215-200*e,550,338-51*e)
        tr=(537-50*e,.56+.29*e,.33-.21*u,.9)
        r.start(t,moon=m,key=(-.85,.39,.32),sun=(85,200,25),track=tr,longitude=-.15+.12*e,shift=(-70*u,124))
        # Follow the near-side arc, clear of the lunar limb.
        a=pi*(1.05+.91*e)
        p=tail(m,tr,a,t)
        eyebrow(92,428,'L U N A R    O R B I T')
        txt((87,514),'The target',80)
        txt((90,604),'100 km above the Moon',36,D,'r')
        txt((90,658),'1 orbit in 118 minutes',36,D,'r')
        txt((92,1003),'Orbit widened for clarity',25,D,'r')
        badge()
    elif num==4:
        m=(1020-175*u,2480,1740)
        tr=(2040,1.,0.,1.)
        r.start(t,moon=m,track=tr,key=(-.72,.81,-.18),longitude=.075+.039*u,shift=(120+67*u,10),haze=.9)
        badge();eyebrow(103,108,'T W O    S T A R T I N G    P O I N T S')
        for ix,off,name,col,gate in [(0,0,'Target',C,0),(1,.268,'2 km ahead',G,.18),(2,-.268,'2 km behind',BLUE,.56)]:
            a=pi/2+.06*(u-.5)+off
            p=orbitpos(m,tr,a);x,y=p;k=smooth((u-gate)/.1)
            if ix==0:
                signal(p,C,t,1.24)
                arrow((x+70,y-2),(x-70,y-2),C,.95,3)
            elif k>.01:
                r.mesh(t,(x,y),53*k,(-1.,.35,.69),.46 if ix==1 else -.31,(30,0) if ix==2 else (0,29),(.89,.15) if ix==2 else (.08,.87))
                dot(p,84,col,k*.78,True)
            line((x,y-95 if ix else y-28),(x,y-142),col,2,k)
            txt((x,y-190+15*(1-k)),name,45,col,'s','mm',k)
        ui.rounded_rectangle((611,891,1309,971),40,fill=(2,11,21,221))
        txt((960,930),'Two separate tests    /    Spacing enlarged',31,WHT,'r','mm')
    elif num==5:
        m=(1040,545,350);tr=(350*1837.4/1737.4,1.,0.,1.)
        r.start(t,moon=m,track=tr,key=(-1.,0,.035),sun=(135,545,81),penumbra=1,longitude=.13+.009*u,shift=(120+20*u,55))
        badge();eyebrow(94,106,'N A T U R A L    C L U E S')
        a2=sec[2] if sec else .5
        f=interp(u,[0,.1,.10+(a2-.10)*.38,.10+(a2-.10)*.91,a2,.83,1.],[.04,.12,.303,.697,.733,1.,1.])
        p=tail(m,tr,pi+TAU*f,t,ln=.31)
        for i,(a,label) in enumerate([(.303,'Enter shadow'),(.697,'Leave shadow')]):
            b=orbitpos(m,tr,pi+TAU*a)
            x,y=b;k=smooth((f-a+.03)*23)
            line(b,(1445,y),BLUE,2,.6*k);dot(b,7,BLUE,k)
            txt((1473,y),label,34,BLUE,'s',alpha=k)
        txt((1510,544),'Shadow',40,BLUE,'r',alpha=.84)
        k=smooth((u-a2)/.22)
        if k>0:
            dash((240,545),(1028,545),G,3,.95*k,22)
            txt((468,489),'Alignment',40,G,'s','mm',k)
        txt((100,990),'Sun and sail enlarged for clarity',26,D,'r')
    elif num==6:
        r.start(t,moon=(2180,1490,840),key=(-.78,.42,-.49),shift=(120*u,200))
        badge();eyebrow(99,119,'O N B O A R D    R E S P O N S E')
        txt((96,214),'Timing the light',74)
        # A one-neuron timing controller moves power between the two banks.
        x,y=303,535
        dot((x,y),116,FAINT,.72,True,2)
        for i in range(60):
            a=TAU*i/60
            line((x+103*cos(a),y+103*sin(a)),(x+cos(a)*(91 if i%5==0 else 97),y+sin(a)*(91 if i%5==0 else 97)),D,3 if i%5==0 else 1,.87)
        for a,ln,wid in [(t*.7,84,4),(-2.1+t*.08,55,7)]:
            line((x,y),(x+ln*cos(a),y+ln*sin(a)),C,wid)
        dot((x,y),8,WHT);txt((x,711),'Internal clock',36,WHT,'s','mm')
        k=smooth((u-.26)/.14)
        arrow((437,y),(592,y),C,k)
        dot((680,y),66,C,.14*k);dot((680,y),66,C,.85*k,True)
        for j in range(4):
            angle=TAU*j/4+t*.26
            line((680,y),(680+42*cos(angle),y+42*sin(angle)),C,3,k)
            dot((680+42*cos(angle),y+42*sin(angle)),7,C,k)
        dot((680,y),14,WHT,k);txt((680,711),'One neuron',36,WHT,'s','mm',k)
        fade=smooth((u-.43)/.16)
        for j,(yy,col,st) in enumerate([(405,G,'A   92%'),(665,BLUE,'B     8%')]):
            pts=[(760,y),(902,yy),(1030,yy)]
            path(pts,col,4,fade)
            v=(t*.89+j*.44)%1
            signal((760+270*v,y+(yy-y)*min(1,v*1.9)),col,t,.53,fade)
            txt((956,yy-41),st,36,col,'s','mm',fade)
        if fade>.01:r.mesh(t,(1427,534),334*(.55+.45*fade),(-1.,.13,.58+.21*u),-.29+.31*e,(30.8,0),(.94,0.),fade)
        txt((102,956),'Light sent to each side    /    Example from orbit 4',31,D,'r',alpha=fade)
    elif num==7:
        r.start(t,shift=(112*u,-179),dim=.66,haze=1.06)
        a0,b0,on,ta,tb=bodydata(r,.696+.131*e)
        sc=572+132*u
        q=r.mesh(t,(1560-126*u,583-40*u),sc,(-1,.40-.24*e,.38+.34*e),.24+.16*u,a0,b0,.3+.7*smooth(u*7))
        eyebrow(89,139,'H E A T    T O    M O T I O N')
        txt((86,233),'A bending hinge',65)
        # Magnified equal-thickness bilayer strip in cross section.
        beta=a0[0]*pi/180.;x,y=148,580;L=435
        def hinge(f,dy):
            a=f*beta
            return (x+(L*sin(a)/beta if beta>.00001 else L*f)+dy*sin(a),y-(L*(1-cos(a))/beta if beta>.00001 else 0)+dy*cos(a))
        for j in range(3):line((130-j*11,y-57),(130-j*11,y+61),FAINT,6)
        for off,col in [(-14,BLUE),(14,G)]:
            ps=[hinge(i/48,off) for i in range(49)]
            path(ps,col,24);path([hinge(i/48,off-6) for i in range(49)],WHT,3,.58)
        tip=hinge(1,0)
        line(hinge(1,-83),hinge(1,83),WHT,11)
        dot(tip,13,G);dot(tip,6,WHT)
        txt((132,405),'Two bonded layers',33,D,'r')
        txt((111,758),f'{ta:.0f} K',60,G);txt((408,758),f'{a0[0]:.1f}°',60,C)
        txt((113,826),'Hinge temperature',27,D,'r');txt((411,826),'Mirror tilt',27,D,'r')
        txt((110,970),'Layer thickness exaggerated',24,D,'r')
    elif num==8:
        r.start(t,sun=(77,518,100),moon=(1812,1440,690),key=(-.8,.31,-.04),shift=(95*u,100))
        badge();eyebrow(100,110,'S O L A R    S A I L I N G')
        x=928;y=518;angle=.36+e*.185;v=2*angle
        def xy(q):return x+q*cos(angle),y-q*sin(angle)
        line(xy(-212),xy(212),FAINT,24);line(xy(-212),xy(212),G,14);line(xy(-212),xy(212),WHT,5)
        txt((778,740),'Mirror',38,G,'s','mm')
        a=smooth((u-.08)/.15);b=smooth((u-.27)/.13);c=smooth((u-.51)/.14)
        arrow((274,y),(x-6,y),G,a,5,25);txt((538,453),'Sunlight',44,G,'s','mm',a)
        out=(x+466*cos(v),y-466*sin(v))
        arrow((x,y),out,C,b,5,25)
        txt((out[0]+31,out[1]+9),'Reflected light',40,C,'s',alpha=b)
        for j in range(4):
            phase=(t*.52+j*.25)%1.
            if phase<.55:signal((mix(267,x,phase/.55),y),G,t,.6,a)
            else:signal((mix(x,out[0],(phase-.55)/.45),mix(y,out[1],(phase-.55)/.45)),C,t,.59,b)
        arrow((x+6,y+8),(x+338*sin(angle),y+338*cos(angle)),BLUE,c,9,29)
        txt((x+338*sin(angle)+36,y+338*cos(angle)),'Push on the sail',44,BLUE,'s',alpha=c)
        txt((94,987),'Close-up of a single scale',27,D,'r')
    elif num==13:
        # Fly past on a perspective-enhanced pass. Real flight data set the opening.
        a=pi*(1.006+1.018*e);fo=(a-pi)/TAU
        m=(983+94*u,471-26*u,365+21*u)
        tr=(647-37*e,.432+.211*e,.27-.41*u,.72)
        r.start(t,moon=m,sun=(112,225,54),key=(-.87,.31,.27),track=tr,longitude=-.111+.062*u,shift=(187*u,48*u))
        pt=orbitpos(m,tr,a)
        b,heat,lit,ta,tb=bodydata(r,fo)
        light=1.-.81*smooth((fo-.297)/.011)
        # Foreground size is exaggerated, solar-facing orientation assumed.
        for j in range(38):
            q=a-.016*j
            line(orbitpos(m,tr,q),orbitpos(m,tr,q-.016),C,5,(1.-j/38)*.9)
        r.mesh(t,pt,41+126*max(0,-sin(a))**3,(-1.,.16-.37*u,.8-.36*u),.45-.76*e,b,heat,light)
        txt((89,964),'Lunar orbit    /    Sail enlarged',29,D,'r');badge()
    elif num==9:draw_curves(r,t,u,sec)
    elif num==10:draw_zoom(r,t,u)
    elif num==11:draw_limits(r,t,u,sec)
    elif num==12:
        m=(1685-182*u,1132-170*u,639+42*u)
        r.start(t,moon=m,sun=(1774-63*u,276+52*u,53),key=(.28,.85,-.68),longitude=.048+.043*u,shift=(-169+92*u,305))
        r.mesh(t,(1298+50*e,539-188*e),354-318*e,(-.94,.29,.74-.48*e),-.46+.92*e,(30.8,0))
        k=smooth(u*6)
        eyebrow(101,272,'L U N A   6 0    /    P H A S E   0 9 7',k)
        txt((94,408),'Space Slime Mold',88,WHT,'b',alpha=k)
        txt((103,523),'A simulation study',54,C,'l',alpha=k)
        txt((105,659),'Ideal clock   /   Planar orbit',34,D,'r',alpha=k)
        txt((105,718),'Sun-facing body   /   No flight hardware',34,D,'r',alpha=k)
        txt((104,974),'Lunar texture    Three.js examples',25,D,'r',alpha=smooth((u-.61)*6))

def draw_curves(r,t,u,sec):
    m=(1573,420,187);tr=(238,.83,.27,1)
    r.start(t,moon=m,track=tr,key=(-.87,.31,.27),shift=(-62*u,-50),haze=.21,dim=.88,longitude=-.086+.034*u)
    badge();eyebrow(100,106,'T H E    R E T U R N')
    txt((94,201),'Distance from the target',70)
    # Compare the same initial condition with and without a feedback loop.
    x0,y0,ww,hh=202,855,1010,500
    def X(v):return x0+ww*v/80.
    def Y(v):return y0-hh*v/2850
    for v in [0,1000,2000]:
        y=Y(v)
        if v==1000:dash((x0,y),(x0+ww,y),D,2,.7,19)
        else:line((x0,y),(x0+ww,y),FAINT,2,.56)
        txt((x0-21,y),str(v//1000)+' km',30,D,'r','rm')
    for v in [0,20,40,60,80]:
        x=X(v);line((x,y0),(x,y0-hh),FAINT,1,.41)
        txt((x,y0+38),str(v),29,D,'m','mm')
    txt((707,964),'Orbits completed',33,D,'r','mm')
    split=sec[2] if sec else .5
    slow=smooth((u-.088)/(split-.07)); fast=smooth((u-split+.035)/(.915-split))
    tgroup=[('fixedPlus',G,slow),('fixedMinus',G,slow),('plus',C,fast),('minus',C,fast)]
    for i,(key,col,z) in enumerate(tgroup):
        if z<=.0001:continue
        points=r.trace[key];ii=np.searchsorted(points[:,0],z*80,side='right')
        pts=[(X(a),Y(b)) for a,b in points[:ii,:2]]
        path(pts,col,4 if i<2 else 5,.98 if i%2==0 else .76);dot(pts[-1],7,col)
    a=smooth((u-.077)*10);b=smooth((u-split+.055)*11)
    for i,(col,st,k) in enumerate([(G,'Fixed light split',a),(C,'With feedback',b)]):
        x=200+438*i;line((x,301),(x+53,301),col,5,k);txt((x+73,301),st,35,col,'s',alpha=k)
    tail(m,tr,pi+TAU*1.1*u,t)
    txt((1573,757),'Both within 1 km',37,WHT,'s','mm',smooth((u-split-.08)*9))
    txt((1573,844),'by orbit 24',57,C,'s','mm',smooth((u-split-.10)*9))
    txt((1573,923),'Less than two days',33,D,'r','mm',smooth((u-.77)*8))

def draw_zoom(r,t,u):
    r.start(t,moon=(1505,585,308),key=(-.89,.48,.09),track=(390,.82,.38,1.),longitude=-.06+.034*u,shift=(-60*u,0))
    badge();eyebrow(101,147,'O R B I T S    7 1    T O    8 0')
    txt((96,266),'Largest gap',85)
    txt((102,381),'Across the last ten orbits',39,D,'r')
    for i,(name,a,c) in enumerate([('Started ahead','plus',G),('Started behind','minus',BLUE)]):
        y=554+i*173;k=smooth((u-.15-i*.15)*6)
        line((105,y-83),(902,y-83),FAINT,1,.58)
        txt((104,y),name,38,D,'r',alpha=k)
        value=r.trace['stats'][a]['maxFinal10_m']
        txt((900,y+18*(1-k)),f'{value:.2f} m',75,c,'s','rm',k)
    txt((106,909),'Two simulated runs    /    One moving target',30,C,'r')
    tail((1505,585,308),(390,.82,.38,1),pi+TAU*1.26*u,t)

def draw_limits(r,t,u,sec):
    r.start(t,moon=(2240,778,638),key=(-.89,.36,-.64),longitude=.17+.045*u,shift=(60+110*u,42),dim=.87)
    badge();eyebrow(100,107,'L O N G E R    T E S T')
    txt((94,215),'Is it moving too fast?',80)
    txt((103,322),'Peak speed relative to the target    /    Last ten orbits',39,D,'r')
    x0=385;scale=14.5;xx=x0+50*scale
    dash((xx,466),(xx,513),WHT,3,.85,21)
    dash((xx,608),(xx,878),WHT,3,.85,21)
    txt((xx,425),'Limit   50 mm/s',34,WHT,'s','mm')
    for i,(lab,col,n) in enumerate([('80 orbits',C,'minus'),('160 orbits',RED,'longPlus')]):
        y=560+208*i;k=smooth((u-.04-i*.33)*4.4)
        value=r.trace['stats'][n]['maxFinal10_mm_s']
        txt((102,y),lab,44,alpha=k)
        line((x0,y),(x0+value*scale*k,y),col,32,k)
        txt((x0+value*scale*k+24,y),f'{value:.2f} mm/s',45,col,'s',alpha=k)
    txt((103,970),'Worst result of the two starting positions',31,D,'r')
    if u>.61:txt((1320,928),'Both over the limit',36,RED,'s','mm',smooth((u-.61)*5))

