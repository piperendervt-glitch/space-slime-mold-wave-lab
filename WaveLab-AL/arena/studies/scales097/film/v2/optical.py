"""Daylight optics cutaways for the disturbance film.

The guides, simplified hinge geometry and colour tints illustrate the command
and thermal model. Only the telemetry and the two mirror angles are simulated.
"""
from math import cos, sin, pi, exp
import scenes as s


def _between(a, b, v):
    return (a[0] + (b[0]-a[0])*v, a[1] + (b[1]-a[1])*v)


def _pulse(a, b, v, col, k, scale=1):
    """Travel along a projected glass strand, with a bright head and a fine tail."""
    if k < .015:
        return
    q = _between(a, b, v)
    w = min(1, v*10, (1-v)*10) * k
    if w < .002:
        return
    for radius, alpha in ((18,.05), (13,.1), (9,.23), (6,.55)):
        s.dot(q, radius*scale, col, w*alpha)
    for j in range(7, -1, -1):
        v0 = max(0, v-.017*(j+1))
        v1 = max(0, v-.017*j)
        s.line(_between(a,b,v0), _between(a,b,v1),col,
               max(1,round(scale*(2.9-j*.21))), w*(1-j/8))
    s.dot(q, 3.8*scale, col, w)
    s.dot(q, 2.0*scale, '#fffbe8', w)


def _sunbeam(a,b,t,k):
    """A fan of incident-light rays converging at a schematic coupler."""
    if k<.01:
        return
    for j in (-1,0,1):
        a1 = a[0],a[1]+j*26
        b1 = b[0],b[1]+j*3
        s.line(_between(a1,b1,.085), b1, s.G, 2 if j==0 else 1, (.52-.29*abs(j))*k)
        _pulse(a1,b1,(t*.73+.25*j)%1,'#ffdd92',(.98-.35*abs(j))*k,1.68)
    s.signal(b,s.G,t*.98,.68,k)


def _guides(p,t,a,k,macro=False):
    # Follow the actual positions of the web, including the forked roots
    # at the bearings. No optical propagation time is implied by the pulses.
    if k<.01:
        return
    def pt(x,y):
        return p((x,y,0))
    top,bot=pt(0,1),pt(0,-1)
    if not macro:
        s.line(top,bot,'#ffedab',4,.68*k)
        for j in range(3):
            _pulse(top,bot,(t*.37+j/3)%1,'#ffe999',k,1.06)
    for sign,light,c in [(-1,a,s.G),(1,1-a,s.BLUE)]:
        if macro and sign>0:
            continue
        beam = (.21+.79*light)*k
        for j in range(-4,5):
            y=.25*j
            start,stop=pt(0,y),pt(sign,y)
            s.line(start,stop,c, 3,.61*beam)
            v=(t*(.36 if macro else .79)+.164*j)%1
            _pulse(start,stop,v,c,beam,2.07 if macro else 1.47)
            if macro:
                _pulse(start,stop,(v+.50)%1,c,beam,2.07)
            if j==4:
                continue
            for h in range(4):
                x=sign*(.125+h*.25)
                root,tip=pt(x,y),pt(x,y+.031)
                spark = max(0,1-abs(v-(.125+h*.25))*(10 if macro else 6))**2
                if macro:
                    spark+=max(0,1-abs((v+.5)%1-(.125+h*.25))*10)**2
                    if not (860<tip[0]<1940 and -25<tip[1]<1100):
                        continue
                    pts=[pt(x+.038,y),pt(x+.022,y+.004),pt(x+.009,y+.010),pt(x,y+.020),tip]
                    s.path(pts,c,3,beam*(.33+.53*spark))
                elif spark < .04:
                    continue
                amp = spark*beam
                if amp>.04:
                    s.dot(tip, (24 if macro else 11),c,.22*amp)
                    s.dot(tip, (13 if macro else 6),c,.42*amp)
                    s.dot(tip, (6 if macro else 3), '#fff4d4',amp)


def split(r,t,u,sec):
    """Compare the first commanded allocations on representative poses."""
    s.ui=r.ui
    e=s.smooth(u)
    sun=(960,369-31*e)
    r.start(t,shift=(105*u,-53*u),dim=.74,haze=.77,sun=(*sun,39+2*e))
    q1,q2=(sec[1],sec[2]) if sec and len(sec)>2 else (.29,.64)
    f1=s.smooth((u-q1+.015)/.085)
    f2=s.smooth((u-q2+.015)/.085)
    for x,sign,label,show,key in [(518,1,'2 km ahead',f1,'daylightPlus'),(1402,-1,'2 km behind',f2,'daylight')]:
        angles,heat,_,_,_=s.bodydata(r,.12,sign==1)
        data=r.trace[key]
        a=float(data[round(.12*(len(data)-1)),2])/100
        emph=1-.29*f2 if sign==1 else 1-.49*f1*(1-f2)
        sc=235+12*e+7*show
        p=r.mesh(t,(x,495),sc,(sign*(.75+.25*e),.37-.17*e,.95-.11*e),
                 sign*(-.22+.08*e),angles,heat,emph)
        _sunbeam(sun,p((0,1,0)),t,(.46+.54*show)*emph)
        _guides(p,t,a,(.43+.57*show)*emph)
        s.txt((x,160),label,47,s.WHT,'s','mm',.63+.37*emph)
        x0,x1=x-323,x+323
        mid=x0+(x1-x0)*a
        s.line((x0,826),(x1,826),s.FAINT,2,.63)
        for x2,x3,col in [(x0,mid-4,s.G),(x1,mid+4,s.BLUE)]:
            s.line((x2,826),(x2+(x3-x2)*show,826),col,12,show)
        for xx,caption,col,anchor in [(x0,f'A   {a:.0%}',s.G,'lm'),(x1,f'B   {1-a:.0%}',s.BLUE,'rm')]:
            s.txt((xx,888+12*(1-show)),caption,53,col,'s',anchor,show)
    s.eyebrow(94,77,'L I G H T    T O    T H E    H I N G E S')
    s.badge()
    s.txt((960,996),'First update     /     Mirror angles from orbit 4     /     Illustrative light paths',
          28,s.D,'r','mm')


def _tint(a,b,w):
    x=s.ImageColor.getrgb(a)
    y=s.ImageColor.getrgb(b)
    return '#%02x%02x%02x'%tuple(round(j+(k-j)*s.sat(w)) for j,k in zip(x,y))


def _bilayer(t,beta,hot,lamp,show):
    """A side view of a bonded strip. The longer, expanding layer is outside."""
    x,y,L=177,517,442
    def arm(f,h=0):
        a=f*beta
        dx=L*sin(a)/beta if beta>.00001 else L*f
        dy=L*(1-cos(a))/beta if beta>.00001 else 0.
        return x+dx+h*sin(a),y-dy+h*cos(a)
    def mirror(along,d=0):
        px,py=arm(1,along)
        return px+d*cos(beta), py-d*sin(beta)
    def tag(text,at,pt,col):
        if show<.01:
            return
        s.path([pt,(pt[0],at[1]),(at[0]-14,at[1])],col,2,.86*show)
        s.dot(pt,5,col,show)
        s.txt(at,text,30,col,'s','lm',show)
    # Thin reference at zero angle, with opening arc relative to the vertical.
    if beta>.001:
        origin=arm(1)
        s.dash((origin[0],origin[1]-138),origin,s.D,2,.61,16)
        s.path([(origin[0]-105*sin(beta*j/30),origin[1]-105*cos(beta*j/30))
                for j in range(31)],s.C,3,.93)
    # Two layers in relief with an upper polished lip and a recessed joint.
    sides=[(-30,-1,'#214f78','#94dbff','#497698','#dcf5ff'),
           (1,30,_tint('#68483b','#ae5a18',hot),
            _tint('#c79b72','#ffc15c',hot),'#744433','#ffedba')]
    for low,high,base,lit,edge,top in sides:
        for i in range(18,-1,-1):
            h=low-i*.49
            tone=_tint(edge,lit,(i/18)**2*.81)
            s.path([(a+i,b) for a,b in [arm(j/48,h) for j in range(49)]],tone,3)
        for h in range(low,high+1):
            f=(h-low)/(high-low)
            weight=.21+.57*exp(-((f-.25)/.24)**2)+.23*exp(-((f-.88)/.12)**2)
            tone=_tint(base,lit,weight)
            if h==low or h==high:
                tone=top if h==low else edge
            s.path([arm(j/48,h) for j in range(49)],tone,3)
    # A metallic clamp and the incident pulse in the glass feed.
    for shift,wide,col in [(-14,39,'#30465b'),(-18,12,'#728fa4'),(-24,3,'#d7ebfb'),
                           (2,5,'#abc7db'),(6,2,'#314b60')]:
        s.line((x+shift,y-60),(x+shift,y+60),col,wide)
    v=t*1.18%1
    ux=(x+4)*v
    glow=lamp*min(1,v*8,(1-v)*8)
    for radius, alpha in ((38,.05),(31,.1),(25,.18),(17,.38),(12,.59)):
        s.dot((ux,y),radius,s.G,glow*alpha)
    for off,w,col in [(0,17,'#273e51'),(-5,3,s.D),(5,2,s.FAINT),(0,5,'#ffcd83')]:
        s.line((0,y+off),(x+3,y+off),col,w,lamp if off==0 and w==5 else 1)
    if glow>.03:
        s.line((ux-39,y),(ux,y),_tint('#ffd292','#fff1c0',glow),5)
        s.dot((ux,y),6,_tint('#ffd292','#fff5ca',glow))
    s.dot((x+3,y),11,'#634822')
    s.dot((x+3,y),8,_tint('#72502a',s.G,lamp))
    s.dot((x+3,y),5,_tint('#b6844a',s.WHT,lamp))
    # Edge-on mirror seen in profile. Its axis follows the local tangent.
    for off,w,col in [(12,15,'#334f65'),(17,5,'#82b2d1'),(0,18,'#7996af'),
                      (-5,9,'#dcf3ff'),(-6,4,s.WHT),(5,4,'#5a7188')]:
        s.line(mirror(-138,off),mirror(138,off),col,w)
    s.line(mirror(-138,-7),mirror(-138,19),s.WHT,3)
    for radius,col in [(22,'#1b2937'),(19,'#8a6438'),(16,'#ffd485'),(11,'#293d4e'),(6,'#fcdfaa')]:
        s.dot(arm(1),radius,col)
    tag('Less expansion',(298,349),arm(.18,-31),s.BLUE)
    tag('More expansion',(298,655),arm(.18,31),s.G)
    tag('Mirror',(718,620),mirror(90,15),s.WHT)


def heat(r,t,u,sec):
    """Follow side A through an eclipse exit on the trailing run."""
    s.ui=r.ui
    e=s.smooth(u)
    r.start(t,shift=(112*u,-179),dim=.67,haze=.89)
    # Smooth in orbital time between 4th-orbit samples rather than indexing
    # them discretely. This keeps the close-up angle continuous on screen.
    phase=.695+.112*e
    d=r.trace['daylight']
    k=phase*(len(d)-1)
    j=int(k)
    _,_,_,a,b,ta,tb=d[j]+(d[j+1]-d[j])*(k-j)
    h=s.sat((ta-204)/86)
    lamp=s.smooth((phase-.697)/.004)
    p=r.mesh(t,(1615+102*e,574-20*e),990+140*e,(-1,.24-.14*e,.61+.14*e),
             -.19-.08*e,(a,b),(h,s.sat((tb-204)/86)),.23+.77*lamp)
    _guides(p,t,.92,lamp,True)
    s.eyebrow(90,102,'H E A T    T O    M O T I O N')
    s.txt((88,198),'A two-layer hinge',64)
    show=s.smooth((u-.17)/.12)
    _bilayer(t,a*pi/180,h,lamp,show)
    for x,value,caption,col in [(104,f'{ta:.0f} K','Side A temperature',s.G),
                                (492,f'{a:.1f}°','Mirror opening',s.C)]:
        s.txt((x,797),value,69,col,'d')
        s.txt((x,866),caption,30,s.D,'r')
    s.txt((99,978),'Orbit 4    /    Schematic hinge and light paths',27,s.D,'r')
