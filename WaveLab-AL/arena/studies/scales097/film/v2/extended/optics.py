"""Right-hand optics views for The Feedback Test.

The camera moves around the Sun-facing array. No attitude response is implied.
Physical poses and thermal readings use the original Phase 097 traces. Colours,
pulses, cross sections, dimensions of individual features and the lab are
explanatory. Reflection diagrams use model.js's vector optical pressure law.
"""
from pathlib import Path
import sys
from math import sin,cos,pi,exp,radians,hypot
from functools import lru_cache
import cv2
import numpy as np
from PIL import Image,ImageDraw,ImageFont
from OpenGL import GL as gl
FILM=Path(__file__).resolve().parents[2]
if str(FILM) not in sys.path:sys.path.append(str(FILM))
from render import norm,sat,smooth

C='#68efd3';B='#8acfff';G='#ffc275';D='#b4cadc';W='#f2f8fd';L='#476179'
X=745;Y=240;WIDTH=1070;HEIGHT=678
@lru_cache(8192)
def rgb(c):
    return tuple(bytes.fromhex(c[1:]))
def rgba(c,a=1.):
    return *rgb(c),int(sat(a)*255+.5)
def tint(a,b,k):
    return '#%02x%02x%02x'%tuple(round(i+(j-i)*sat(k)) for i,j in zip(rgb(a),rgb(b)))
def lerp(a,b,k):return a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k
def off(a,x,y):return a[0]+x,a[1]+y

@lru_cache(60)
def _font(sz,ja):
    return ImageFont.truetype('C:/Windows/Fonts/'+('YuGothB.ttc' if ja else 'seguisb.ttf'),sz)
@lru_cache(550)
def _text(txt,size,col,mw):
    ja=any(ord(c)>=0x3000 for c in txt)
    f=_font(size,ja)
    if f.getlength(txt)>mw:f=_font(int(size*mw/f.getlength(txt)),ja)
    l,t,r,b=f.getbbox(txt)
    layer=Image.new('RGBA',(r-l+10,b-t+10))
    ImageDraw.Draw(layer).text((5-l,5-t),txt,font=f,fill=rgba(col),stroke_width=2,stroke_fill=(3,10,22,170))
    return layer
def label(r,x,y,s,color=W,size=32,mw=460):
    layer=_text(s,size,color,mw)
    p=(round(x-layer.width/2),round(y-layer.height/2))
    assert X<=p[0] and Y<=p[1] and p[0]+layer.width<=X+WIDTH and p[1]+layer.height<=Y+HEIGHT,(s,p)
    r.overlay.alpha_composite(layer,p)

class Panel:
    """Antialiased vector detail drawn into a bounded transparent inset."""
    def __init__(self,r):
        self.r=r
        self.f=np.zeros((HEIGHT,WIDTH,4),np.uint8)
        self.labels=[]
    def line(self,a,b,col,w=3,k=1):
        cv2.line(self.f,self.pt(a),self.pt(b),rgba(col,k),w,cv2.LINE_AA,4)
    @staticmethod
    def pt(a):return round((a[0]-X)*16),round((a[1]-Y)*16)
    def curve(self,points,c,w=3,k=1):
        ar=np.rint((np.asarray(points)-(X,Y))*16).astype(np.int32)
        cv2.polylines(self.f,[ar],False,rgba(c,k),w,cv2.LINE_AA,4)
    def poly(self,points,col,k=1):
        cv2.fillConvexPoly(self.f,np.array([self.pt(p) for p in points],dtype=np.int32),rgba(col,k),cv2.LINE_AA,4)
    def dot(self,a,r,col,k=1,h=-1):
        cv2.circle(self.f,self.pt(a),round(r*16),rgba(col,k),h,cv2.LINE_AA,4)
    def dash(self,a,b,col,n=18,w=2,k=.6):
        for j in range(n):self.line(lerp(a,b,j/n),lerp(a,b,(j+.45)/n),col,w,k)
    def text(self,*args):self.labels.append(args)
    def draw(self):
        self.r.overlay.paste(Image.fromarray(self.f),(X,Y))
        for args in self.labels:label(self.r,*args)
    def arrow(self,a,b,c,w=5,n=20):
        d=hypot(a[0]-b[0],a[1]-b[1])
        if d<2:return
        n=min(.65*d,n)
        x,y=(a[0]-b[0])*n/d,(a[1]-b[1])*n/d
        self.line(a,off(b,x*.8,y*.8),c,w)
        self.poly([b,off(b,x+.50*y,y-.50*x),off(b,x-.50*y,y+.50*x)],c)
    def pulse(self,a,b,v,c,w=6):
        v=v%1
        p=lerp(a,b,v);m=sat(min(v,1-v)*12.)
        if m<.05:return
        for j in range(6,0,-1):
            self.line(lerp(a,b,max(0,v-.016*j)),lerp(a,b,max(0,v-.016*(j-1))),c,
                      round(w*(1-j*.103)),m*(1-j*.135))
        self.dot(p,1.5*w,c,.28*m);self.dot(p,.87*w,c,m);self.dot(p,.46*w,W,m)
    def pivot(self,p,r=17):
        for f,col in [(1.,'#0a172a'),(.9,'#779bb1'),(.74,'#dab16f'),(.56,'#443421'),(.33,G),(.18,W)]:
            self.dot(p,f*r,col)
    def foil(self,p,v,n=145):
        c,s=cos(v),sin(v)
        F=lambda f,j:off(p,n*f*c-j*s,n*f*s+j*c)
        for j,w,col in [(5,23,'#102638'),(4,18,'#59738b'),(-1,14,'#bad8ec'),(-6,6,'#638893'),(-9,4,'#ebfcff')]:
            self.line(F(-1,j),F(1,j),col,w)
        for f in (-1.,1.):
            self.line(F(f,-8),F(f,12),W,3)
            self.line(F(f*.91,-7),F(f*.91,12),'#3b536b',3)
        self.pivot(p,17)
    def beam(self,a,b,t,col,width=3):
        self.line(a,b,col,width,.65)
        for j in range(3):self.pulse(a,b,t+j/3,col,6)
        self.arrow(lerp(a,b,.65),lerp(a,b,.762),col,width,15)

def _project(eye,bank,rect,fill=.98):
    """Fit the perspective extrema of all four edges with bezel clearance."""
    l,t,r,b=rect
    z=norm(eye);x=norm(np.cross((0,1,0),z));y=np.cross(z,x)
    R=np.array([cos(bank)*x+sin(bank)*y,-sin(bank)*x+cos(bank)*y,z])
    box=np.array([(i,j,k) for i in (-1.016,1.016) for j in (-1.016,1.016) for k in (-.012,.012)])@R.T
    q=box[:,:2]/(1-box[:,2:]/6.8)
    scale=fill*min(np.array([r-l,b-t])/np.ptp(q,axis=0))
    center=np.array([l+r,t+b])*.5-np.array([1,-1])*scale*(q.max(0)+q.min(0))*.5
    return center,scale

def _phase(r,f):
    a=r.trace['daylight'];ix=sat(f)*(len(a)-1)
    k=min(len(a)-2,int(ix))
    _,_,_,g,h,ta,tb=a[k]+(a[k+1]-a[k])*(ix-k)
    return (g,h),(sat((ta-190)/100.),sat((tb-190)/100.)),ta,tb

def _route(s,p,t,a):
    def P(x,y):return p((x,y,0.))
    a0=P(0,1);b0=P(0,-1)
    s.line(a0,b0,'#ffe090',3,.71)
    for j in range(4):s.pulse(a0,b0,t*.33+j/4,'#fff0b2',5)
    for sign,k,c in [(-1,a,G),(1,1-a,B)]:
        for j in range(-4,5):
            y=.25*j;start,end=P(0,y),P(sign,y)
            s.line(start,end,c,2,.3+.35*k)
            v=(.56*t+.081*j)%1
            for h in range(2):
                q=(v+h*.5)%1
                s.pulse(start,end,q,c,4.5)
                if j!=4:
                    for z in range(4):
                        d=.125+.25*z
                        f=sat(1-abs(q-d)*7)
                        if f>.05:s.dot(P(sign*d,y+.035),7,c,.60*f)
    s.pivot(a0,11)

def _body(r,t,u,key,ja):
    e=.27*u+.73*smooth(u)
    s=Panel(r)
    rect=(760,244,1800,914)
    angles,heat,ta,tb=_phase(r,.02+.26*e)
    illumination=1.
    if key=='hero':
        rect=(945,137,1795,924)
        eye=(-1.21+.88*e,.39+.20*e,.75+.26*e);bank=.27-.50*e
    elif key=='body':
        eye=(-.37-1.12*e,.22+.33*e,1.0-.33*e);bank=-.19+.53*e
    elif key=='web':
        eye=(.68-.95*e,.65-.30*e,1);bank=.23-.31*e
        rect=(840,250,1720,817)
    elif key=='shadowbody':
        rect=(765,245,1795,814)
        eye=(-.61-.24*e,.36+.04*e,.81);bank=-.19+.32*e
        phase=.288+.064*u
        angles,heat,ta,tb=_phase(r,phase)
        sunset=r.trace['stats']['daylight']['sunset']
        illumination=1.-.88*smooth((phase-sunset)/.0018)
    elif key=='split':
        rect=(821,252,1739,785)
        eye=(.40-.79*e,.24,.95);bank=.06-.14*e
        # Baseline pose a few minutes after launch, before first eclipse.
        data=r.trace['fixedPlus']
        k=.075+.16*e
        angles=tuple(float(np.interp(k,data[:,0],data[:,i])) for i in [4,5])
        heat=(.59,.56)
    else:raise KeyError(key)
    origin,scale=_project(eye,bank,rect)
    save=r.org.parts
    try:
        if key=='web':
            # The first batch carries all the mirror tiles and the axles.
            r.org.parts=save[1:]
        p=r.mesh(t,origin,scale,eye,bank,angles,heat,illumination)
    finally:r.org.parts=save
    if key=='web':
        # Show only the support, never count the microscopic strand widths as the model area.
        for j in range(-4,5):
            h=.25*j
            for r0,r1 in [((-1,h,0),(1,h,0)),((h,-1,0),(h,1,0))]:
                aa,bb=p(r0),p(r1)
                s.line(aa,bb,C,1,.38);s.pulse(aa,bb,t*.23+j*.041,C,4)
        s.text(1280,866,'網だけを表示  /  太さを拡大' if ja else 'Web only   /   Strand thickness exaggerated',C,30,950)
    if key=='split':
        _route(s,p,t,.52)
        s.line((920,824),(1289,824),G,11);s.line((1300,824),(1640,824),B,11)
        s.text(1075,878,'A    52%',G,40)
        s.text(1485,878,'B    48%',B,40)
    if key=='shadowbody':
        sun=phase<sunset
        s.text(918,869,('日照' if sun else '月の影') if ja else ('Sunlight' if sun else 'Lunar shadow'),G if sun else B,32)
        s.text(1280,869,'A    %.0f K'%ta,G,34)
        s.text(1619,869,('開き角   ' if ja else 'Opening   ')+f'{angles[0]:.1f}°',C,34,316)
    if key in ('split','web','shadowbody'):s.draw()

def _macro(r,t,u,ja):
    # Magnify A's actual motion in the fourth orbit as the vehicle leaves shadow.
    ph=.698+.090*u
    angles,heat,ta,tb=_phase(r,ph)
    sc=1425+165*smooth(u)
    cam=(-.27+.22*u,.42-.23*u,1)
    left,top,width,height=773,266,1014,519
    old=gl.glIsEnabled(gl.GL_SCISSOR_TEST)
    box=gl.glGetIntegerv(gl.GL_SCISSOR_BOX) if old else None
    gl.glEnable(gl.GL_SCISSOR_TEST)
    try:
        gl.glScissor(left,1080-top-height,width,height)
        # Frame the two neighbouring banks. As the view approaches normal,
        # the edge-on foils on the right become almost invisible.
        r.mesh(t,(1330-80*u,530),sc,cam,-.145+.16*u,angles,heat,1)
    finally:
        if old:gl.glScissor(*box)
        else:gl.glDisable(gl.GL_SCISSOR_TEST)
    r.ui.rectangle((left-1,top-1,left+width,top+height),outline=rgba(L),width=2)
    for x,dx in ((left,1),(left+width,-1)):
        for y,dy in ((top,1),(top+height,-1)):
            r.ui.line([(x+dx*32,y),(x,y),(x,y+dy*32)],fill=rgba(C),width=4)
    label(r,1027,855,f'A     {ta:.0f} K    /    {angles[0]:.1f}°',G,34,448)
    label(r,1534,855,f'B     {tb:.0f} K    /    {angles[1]:.1f}°',B,34,448)

def _heated_strip(s,x,y,length,beta,hot,half=26):
    # A bonded pair follows two concentric arcs. Outer (warm) layer
    # has the greater arc length. Neutral-axis length is held constant.
    def arm(f,h=0):
        v=f*beta
        X=length*sin(v)/beta if beta>1e-7 else length*f
        Y=length*(1-cos(v))/beta if beta>1e-7 else 0.
        return x+X+h*sin(v),y-Y+h*cos(v)
    U=np.linspace(0,1,42)
    q=U*beta
    sn=np.sin(q);cs=np.cos(q)
    xp=x+(length*sn/beta if beta>1e-7 else length*U)
    yp=y-(length*(1.-cs)/beta if beta>1e-7 else 0*U)
    for i in range(half//2,0,-1):
        s.curve(np.c_[xp-half*sn+i,yp-half*cs-i*.64],tint('#31506a','#93ccef',(i/(half//2))**2),3)
    warm=tint('#8c6962','#ffac3c',hot)
    for lo,hi,mid,bright in [(-half,0,'#32597a','#a1ddff'),(0,half,tint('#523123','#a64e10',hot),warm)]:
        for i in range(lo,hi+1):
            f=(i-lo)/half
            w=.15+.76*exp(-((f-.26)/.25)**2)+.3*exp(-((f-.91)/.15)**2)
            col=tint(mid,bright,w)
            if i==lo:col=tint(bright,W,.54)
            if i==hi:col='#122537'
            s.curve(np.c_[xp+i*sn,yp+i*cs],col,2)
    # Machined clamp and luminous coupler.
    for dx,w,col in [(-13,40,'#425b6c'),(-14,11,'#7894ac'),(-22,3,'#d9f4ff'),(3,5,D)]:
        s.line((x+dx,y-2*half),(x+dx,y+2*half),col,w)
    s.pivot((x,y),.64*half)
    return arm

def _heater(r,t,u,ja):
    phase=.698+.086*u
    angles,heat,ta,_=_phase(r,phase)
    beta=radians(angles[0])
    s=Panel(r)
    x,y=946,596
    arm=_heated_strip(s,x,y,510,beta,heat[0])
    for j,w,c in [(0,16,'#294255'),(-6,2,D),(6,2,L),(0,5,G)]:
        s.line((790,y+j),(x-12,y+j),c,w)
    s.pulse((790,y),(x-12,y),t*.91,G,6)
    tip=arm(1)
    s.dash(tip,off(tip,0,-162),D,n=12,k=.78)
    if beta>.0001:
        s.curve([off(tip,-119*sin(beta*i/40),-119*cos(beta*i/40)) for i in range(41)],C,5)
    s.foil(tip,pi/2-beta,153)
    for h,col,lab,pos in [(-36,B,'膨張が小さい層' if ja else 'Less expansion',(1076,335)),
                           (31,G,'膨張が大きい層' if ja else 'More expansion',(1076,748))]:
        p=arm(.26,h)
        s.line(p,(p[0],pos[1]+(44 if h<0 else -44)),col,2,.86)
        s.dot(p,5,col);s.text(*pos,lab,col,33,400)
    s.text(1662,505,'鏡' if ja else 'Mirror',W,35,190)
    p=arm(1,62)
    s.curve([p,(1662,p[1]),(1662,540)],W,2,.79);s.dot(p,5,W)
    s.text(1154,867,('ヒンジ A    ' if ja else 'Hinge A    ')+f'{ta:.0f} K',G,33,400)
    s.text(1562,867,('開き角    ' if ja else 'Opening    ')+f'{angles[0]:.1f}°',C,33,340)
    s.draw()

def _bounce(r,t,u,ja):
    # Incoming radiation (+x) reflected off a surface along (cos a,sin a).
    # Include 14 percent absorption when calculating the net force direction.
    s=Panel(r)
    beta=radians(21+14*(.5-.5*cos(2*pi*u)))
    p=(1257,554);R=.86
    c,z=cos(2*beta),sin(2*beta)
    for i in (-1,1):
        hit=off(p,i*111*cos(beta),i*111*sin(beta))
        a,b=(813,hit[1]),off(hit,c*252,z*252)
        s.line(a,hit,G,2,.3);s.line(hit,b,B,2,.3)
        s.pulse(a,hit,.58*t+.17*i,G,4)
        s.pulse(hit,b,.91*t+.17*i,B,4)
    s.beam((812,p[1]),p,.57*t,G,4)
    s.beam(p,off(p,c*315,z*315),.88*t,B,4)
    s.arrow(p,off(p,267*(1-R*c),-267*R*z),C,9,27)
    s.foil(p,beta,181)
    s.text(945,396,'入射光' if ja else 'Incoming light',G,34,333)
    s.text(1573,288,'鏡を押す力' if ja else 'Push on the mirror',C,34,410)
    s.text(1645,775,'反射光' if ja else 'Reflected light',B,34,296)
    s.draw()

def _balance(r,t,u,ja):
    s=Panel(r)
    # Diagram uses two illustrative openings, not a replay of one run.
    z=smooth((u-.06)/.25)-2*smooth((u-.54)/.31)
    s.text(1101,277,'向きの違う鏡' if ja else 'Opposing mirrors',D,32)
    s.text(1592,277,'横方向の合力' if ja else 'Net sideways push',C,32,392)
    s.line((1386,327),(1386,862),L,2,.7)
    S=0.
    for j,(sign,c) in enumerate([(1,G),(-1,B)]):
        # A projects toward the top of the screen (+Y); B acts in -Y.
        a=sign*radians(19+sign*12*z)
        p=(1093,413+326*j)
        S+=sin(a)*abs(sin(a))*cos(a)
        s.beam((876,p[1]),p,.54*t,G,3)
        s.beam(p,off(p,190*cos(2*a),190*sin(2*a)),.63*t,B,3)
        s.foil(p,a,116)
        s.text(824,p[1],'AB'[j],c,43,73)
        k=330*abs(sin(a))**2*cos(a)
        s.line((1270,p[1]),(1345,p[1]),L,2,.9)
        s.arrow((1308,p[1]),(1308,p[1]-sign*k),c,7,20)
    y=585
    s.dash((1450,y),(1730,y),D,15)
    for j in (-1,1):
        s.line((1590,y),(1590,y+j*187),L,2,.44)
        for v in (1,2,3):s.line((1580,y+j*60*v),(1600,y+j*60*v),L,2,.65)
    if abs(S)>.002:
        s.arrow((1590,y),(1590,y-813*S),C,11,30)
    s.dot((1590,y),11,C);s.dot((1590,y),5,W)
    s.text(1591,851,('つり合う' if ja else 'Balanced') if abs(z)<.03 else
           ('A 側が強い' if ja else 'A is stronger') if z>0 else ('B 側が強い' if ja else 'B is stronger'),
           W if abs(z)<.03 else G if z>0 else B,32,350)
    s.draw()

def _lab(r,t,u,ja):
    # Proposal only. The coupon stays still; no fictitious readings.
    s=Panel(r)
    x=1231;y=631
    a=.52;v=(cos(a),sin(a));n=(-sin(a),cos(a));source=(1038,466)
    P=lambda l,h:off(source,l*v[0]+h*n[0],l*v[1]+h*n[1])
    lamp=.12+.88*smooth((u-.12)/.24)*(1.-smooth((u-.76)/.21))
    end=(1290,610)
    # Bench rail and the two posts under the specimen.
    for h,w,col in [(8,38,'#294558'),(-8,20,'#506a83'),(-15,4,D),(20,3,L)]:
        s.line((824,792+h),(1731,792+h),col,w)
    for i in range(18):
        x0=848+50*i
        s.dot((x0,802),6,'#13253a');s.dot((x0,802),3,'#5a7390')
    for x0,y0 in [(956,407),(1219,645)]:
        for dx,w,c in [(0,25,'#22384b'),(-4,9,'#67859f'),(-8,3,D),(11,3,'#7f97b0')]:
            s.line((x0+dx,y0),(x0+dx,764),c,w)
        for h,w,l,c in [(0,20,50,'#213349'),(-8,12,40,'#678099'),(-14,2,39,W)]:
            s.line((x0-l,765+h),(x0+l,765+h),c,w)
    # Collimated light and a machined lamp housing.
    s.poly([P(4,-39),P(4,39),off(end,0,17),off(end,0,-17)],G,.14*lamp)
    if lamp>.23:
        for j in range(-1,2):
            b=off(end,0,12*j)
            s.line(P(5,25*j),b,G,2,.62*lamp)
            s.pulse(P(5,25*j),b,t*.76+.2*j,G,5)
    for h in range(-50,51):
        s.line(P(-149,h),P(-8,h),tint('#122538','#a1bdd9',.09+.69*exp(-((h+25)/20)**2)),3)
    for f in [-144,-133,-121,-109,-40,-18,0]:
        m=57 if f< -50 else 62
        for i,w,c in [(0,9,'#233b50'),(-4,3,D),(4,2,'#728da4')]:
            s.line(P(f+i,-m),P(f+i,m),c,w)
    s.line(P(6,-48),P(6,48),tint('#795742','#ffdf82',lamp),6)
    s.pivot((956,410),18)
    tip=_heated_strip(s,x,y,286,radians(17),.60,20)(1)
    s.dash(off(tip,0,-137),off(tip,0,133),D,22,2,.75)
    s.curve([off(tip,-117*sin(i*pi/180),-117*cos(i*pi/180)) for i in range(18)],C,4)
    s.foil(tip,pi/2-radians(17),129)
    for p,anchor,c,txt in [
            (P(-99,-54),(957,311),G,'光源' if ja else 'Light source'),
            ((1311,607),(1321,397),G,'温度' if ja else 'Temperature'),
            (off(tip,-15,-121),(1637,346),C,'開き角' if ja else 'Opening angle')]:
        if anchor[0]<1000:
            s.text(*anchor,txt,c,32,366)
        else:
            k=(p[0],anchor[1]+50)
            s.curve([p,k,(anchor[0],k[1])],c,2)
            s.dot(p,5,c);s.text(*anchor,txt,c,32,290)
    s.text(1276,872,'試験装置の構想図' if ja else 'Proposed bench experiment',D,31,800)
    s.draw()

def draw(r,t,u,key,ja):
    """Draw after r.start(), before r.read(). Time t is in seconds."""
    u=sat(u)
    if key in ('hero','body','split','web','shadowbody'):
        _body(r,t,u,key,ja)
    else:
        {'mirrors':_macro,'heater':_heater,'balance':_balance,
         'bounce':_bounce,'lab':_lab}[key](r,t,u,ja)
