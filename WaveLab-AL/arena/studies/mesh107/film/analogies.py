"""Phase 107, right-hand explanatory motion diagrams.  No external assets.

Drawing coordinates are local to a 1060 x 700 clear region of the RGBA
annotation layer.  OpenCV uses RGBA simply as four independent channels.
The door, photon packets and thermal colors are explanatory, not to scale.
Only the beam split percentages are numerical (from the ideal aperture).
"""
from math import sin, cos, pi, atan2, tan, radians, floor
from functools import lru_cache
from PIL import Image, ImageFont, ImageDraw
import cv2 as cv
import numpy as np

X,Y,W,H=755,235,1060,700
MINT=(104,240,212,255)
BLUE=(142,202,255,255)
HONEY=(255,193,114,255)
WHITE=(241,248,255,255)
D=(181,203,220,255)
NAVY=(9,25,39,255)
STEEL=(75,107,132,255)
EDGE=(159,192,209,255)
RIM=(37,64,84,255)
INK=(4,15,26,255)
RAY=(255,222,150,255)

def sat(k):return max(0,min(1,k))
def ease(a,b,u):
    v=sat((u-a)/(b-a))
    return v*v*(3-2*v)
def mix(a,b,k):return tuple(round(x+(y-x)*k) for x,y in zip(a,b))
def alpha(c,k):return (*c[:3],round(255*sat(k)))
def lerp(a,b,k):return (a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k)
def xy(a):return (int(a[0]*16+.5),int(a[1]*16+.5))
def pts(a):return np.asarray(a,dtype=np.float32).__mul__(16).astype(np.int32)
def line(f,a,b,c,w=1):cv.line(f,xy(a),xy(b),c,w,cv.LINE_AA,4)
def path(f,vs,c,w=1,closed=False):cv.polylines(f,[pts(vs)],closed,c,w,cv.LINE_AA,4)
def poly(f,vs,c,edge=None,w=1):
    p=pts(vs)
    cv.fillConvexPoly(f,p,c,cv.LINE_AA,4)
    if edge is not None:cv.polylines(f,[p],True,edge,w,cv.LINE_AA,4)
def box(f,l,t,r,b,c,w=-1):cv.rectangle(f,xy((l,t)),xy((r,b)),c,w,cv.LINE_AA,4)
def dot(f,v,r,c,w=-1):cv.circle(f,xy(v),max(1,int(r*16)),c,w,cv.LINE_AA,4)
def ray(f,a,b,u,bright=RAY,width=3,span=.10):
    v=u%1
    line(f,lerp(a,b,max(0,v-span)),lerp(a,b,v),alpha(bright,.7),width)
    line(f,lerp(a,b,max(0,v-span*.45)),lerp(a,b,v),bright,width)
    dot(f,lerp(a,b,v),width*.90,WHITE)
def arrow(f,a,b,c,w=6,h=24):
    theta=atan2(b[1]-a[1],b[0]-a[0])
    x,y=h*cos(theta),h*sin(theta);p=(b[0]-x,b[1]-y)
    line(f,a,p,c,w)
    poly(f,(b,(p[0]-y*.56,p[1]+x*.56),(p[0]+y*.56,p[1]-x*.56)),c)
def dash(f,a,b,c,n=14,w=1):
    for j in range(n):line(f,lerp(a,b,j/n),lerp(a,b,(j+.47)/n),c,w)
def plate(f,l,t,r,b,fill=NAVY,edge=EDGE,cut=12):
    p=((l+cut,t),(r-cut,t),(r,t+cut),(r,b-cut),(r-cut,b),(l+cut,b),(l,b-cut),(l,t+cut))
    poly(f,p,fill,edge,2)
def bolt(f,v,r=5):
    dot(f,v,r+2,INK);dot(f,v,r,EDGE)
    line(f,(v[0]-2,v[1]+2),(v[0]+2,v[1]-2),RIM,2)
@lru_cache(16)
def face(ja,size):
    return ImageFont.truetype('C:/Windows/Fonts/'+('YuGothB.ttc' if ja else 'seguisb.ttf'),size)
@lru_cache(128)
def lettering(text,size):
    font=face(any(ord(c)>1000 for c in text),size)
    l,t,r,b=font.getbbox(text)
    img=Image.new('L',(r-l+4,b-t+4),0)
    ImageDraw.Draw(img).text((2-l,2-t),text,fill=255,font=font)
    return img
def label(dst,x,y,text,c=WHITE,size=34):
    stamp=lettering(text,size)
    l=round(X+x-stamp.width/2);t=round(Y+y-stamp.height/2)
    dst.paste(c,(l,t,l+stamp.width,t+stamp.height),stamp)
def empty():return np.zeros((H,W,4),np.uint8)

# Orthographic elevation of two otherwise identical doors. Both push vectors
# lie along the door normal. The comparison illustrates the lever arm.
def _door(f,x,far,u):
    a,b=(.48,.84) if far else (.07,.42)
    k=ease(a,b,u)
    theta=(.93 if far else .20)*k
    yaw=.40+theta
    c=cos(yaw);s=sin(yaw)
    def v(t,z,h=0):return x+c*t-s*h,551-.40*(s*t+c*h)-z
    def plane(i,j,r,t,col,edge=None,h=0,w=1):
        poly(f,(v(i,j,h),v(r,j,h),v(r,t,h),v(i,t,h)),col,edge,w)
    # The dotted rectangle marks the initial position.
    def start(t,z):return x+cos(.40)*t,551-.40*sin(.40)*t-z
    path(f,[start(0,0),start(318,0),start(318,412),start(0,412)],alpha(STEEL,.75),2)
    for j in range(5):
        dash(f,start(25,80*j+32),start(304,80*j+32),alpha(STEEL,.39),11)
    # Swing track above the door and a soft contact shadow.
    def arc(a):return (x+318*cos(.40+a),139-127.2*sin(.40+a))
    arc_pts=[arc(.96*j/40) for j in range(41)]
    path(f,arc_pts,alpha(STEEL,.46),2)
    if theta>.01:
        path(f,[arc(theta*j/26) for j in range(27)],MINT,4)
        dot(f,arc(theta),5,MINT)
    for j in range(7):
        p=arc(.15*j);dot(f,p,2,D)
    poly(f,(v(0,-8,-38),v(310,-8,-38),v(320,-8,18),v(0,-8,18)),alpha(RIM,.45))
    # Fixed jamb and hinges.
    plate(f,x-30,118,x+6,572,RIM,EDGE,7)
    line(f,(x-24,137),(x-24,561),STEEL,4)
    for z in (36,115,247,361,406):bolt(f,(x-15,551-z),3)
    # Machined edge and front.
    poly(f,(v(0,410,-11),v(313,410,-11),v(313,410,8),v(0,410,8)),STEEL,EDGE,1)
    poly(f,(v(313,0,-11),v(313,410,-11),v(313,410,8),v(313,0,8)),RIM,EDGE,1)
    plane(0,0,313,410,RIM,EDGE,-11,2)
    for j in range(12):plane(11+j*24,12,35+j*24,397,mix((24,51,73,255),(44,77,101,255),j/11),h=-11)
    plane(12,12,302,398,(27,50,66,255),STEEL,-11,2)
    # Recessed panel, upper window with highlights, handle.
    for z,h in [(35,112),(234,135)]:
        plane(42,z,267,z+h,INK,STEEL,-12,2)
        plane(53,z+10,256,z+h-10,(21,44,62,255),RIM,-12,2)
        if z>200:
            plane(55,z+13,254,z+h-13,(24,76,94,255),MINT,-12,1)
            for j in range(6):
                line(f,v(60,z+19+j*16,-12),v(250,z+19+j*16,-12),(38,97,114,255),1)
            for i,w in ((82,27),(127,11)):
                poly(f,(v(i,247,-12),v(i+71,356,-12),v(i+71+w,356,-12),v(i+w,247,-12)),(60,122,142,255))
    line(f,v(290,392,-12),v(22,392,-12),EDGE,2)
    line(f,v(294,17,-12),v(294,385,-12),STEEL,2)
    for h in (53,340):
        q=v(1,h,-14)
        plane(8,h-9,46,h+9,STEEL,EDGE,-14)
        box(f,q[0]-7,q[1]-18,q[0]+7,q[1]+18,STEEL)
        line(f,(q[0]-3,q[1]-16),(q[0]-3,q[1]+16),WHITE,2)
        bolt(f,v(31,h,-15),3)
    dot(f,v(267,191,-14),11,INK);dot(f,v(267,191,-15),8,EDGE)
    line(f,v(267,191,-15),v(267,191,-31),STEEL,7)
    line(f,v(267,191,-31),v(218,191,-31),EDGE,7)
    line(f,v(267,194,-31),v(218,194,-31),WHITE,2)
    # Same force. Retain the first marker when the second door is pushed.
    q=v(267 if far else 54,191,-28 if far else -13)
    # Normalize the annotation length. Equal screen arrows mean equal force.
    scale=92/(s*s+.16*c*c)**.5
    dx,dy=scale*s,scale*c*.4
    kk=ease(a-.07,a+.025,u)
    t=mix(STEEL,HONEY,kk)
    if kk>0:
        dot(f,q,22+10*sin(pi*k),alpha(HONEY,.25+.45*sin(pi*k)),2)
        dot(f,q,15,HONEY,2)
    dot(f,q,6,t)
    if kk>.04:
        # Oblique projection of the force. A wide tip keeps small arrows legible.
        A=(q[0]+dx*1.65,q[1]+dy*1.65)
        B=(q[0]+dx*.25,q[1]+dy*.25)
        arrow(f,A,B,INK,13,27)
        arrow(f,A,B,t,8,23)
@lru_cache(4)
def frozen_door(far,state):
    f=empty()
    _door(f,587 if far else 88,far,state)
    return f
def doors(f,u,ja,add):
    # The second door remains at rest during the first demonstration.
    if u<.42:
        f[:]=frozen_door(True,0)
        _door(f,88,False,u)
    else:
        f[:]=frozen_door(False,1)
        _door(f,587,True,u)
    add(254,640,'蝶番の近く' if ja else 'Near the hinge',D,37)
    add(783,640,'取っ手の近く' if ja else 'Near the handle',MINT,37)

# A tilted section of framing with two windows.  The lower one contains
# an absorbing panel. Passing packets in the upper window keep their speed.
@lru_cache(1)
def _pane():
    f=empty()
    def v(x,y):return (500+x*.86,344+y+x*.29)
    def bar(p,q,w):
        line(f,p,q,INK,w+7);line(f,p,q,STEEL,w+2)
        line(f,p,q,RIM,w-2)
        line(f,(p[0]-2,p[1]-2),(q[0]-2,q[1]-2),EDGE,2)
    for y in (-244,0,244):
        bar(v(-147,y),v(147,y),14)
    for x in (-147,147):
        bar(v(x,-244),v(x,244),17)
    # Insets and ribs.
    for y in (-223,21):
        path(f,[v(-122,y),v(122,y),v(122,y+200),v(-122,y+200)],RIM,3,True)
    poly(f,[v(-121,22),v(121,22),v(121,221),v(-121,221)],NAVY,EDGE,2)
    for i in range(12):
        x=-113+i*19
        poly(f,[v(x,30),v(x+17,30),v(x+17,213),v(x,213)],mix((46,60,72,255),(14,31,48,255),i/11))
        line(f,v(x,30),v(x,213),RIM,1)
    for y in (41,203):line(f,v(-112,y),v(112,y),STEEL,2)
    for x in (-147,147):
        for y in (-244,0,244):
            dot(f,v(x,y),15,RIM);dot(f,v(x,y),14,EDGE,1);bolt(f,v(x,y),6)
    line(f,(242,554),(299,554),D,2)
    line(f,(299,554),v(-73,182),D,2)
    dot(f,v(-73,182),5,WHITE)
    return f
def light(f,u,ja,add):
    f[:]=_pane()
    # Two co-moving packets per line, bright head towards +X.
    for i in range(3):
        y=172+i*46
        line(f,(40,y),(1010,y),alpha(HONEY,.44),2)
        for j in range(4):
            ray(f,(40,y),(1010,y),u*2.85+i*.077+j*.25,RAY,4,.05)
        arrow(f,(975,y),(1011,y),HONEY,3,13)
        p=lerp((40,y+235),(491,y+235),1-i*.012)
        line(f,(40,y+235),p,alpha(HONEY,.52),2)
        k=(2*u*2.85*970/451+i*.154)%1
        dot(f,p,9+13*k,mix(HONEY,RIM,k),2)
        dot(f,p,9,HONEY);dot(f,p,5,WHITE)
        for j in range(2):
            ray(f,(40,y+235),p,u*2.85*970/451+i*.077+j*.5,RAY,4,.11)
    # Pressure arrow separated from the trajectories of escaping light.
    a=ease(.24,.51,u)
    K=mix(RIM,MINT,a)
    for j in range(4):
        line(f,(533+j*10,447-j*3),(533+j*10,459+j*3),mix(RIM,MINT,.18*j*a),4)
    tip=656+a*319+5*sin(2*pi*3*u)
    arrow(f,(589,453),(tip,453),INK,23,48)
    arrow(f,(589,453),(tip,453),K,15,43)
    add(176,121,'太陽光' if ja else 'Sunlight',HONEY,35)
    add(848,122,'透過' if ja else 'Passes through',WHITE,36)
    add(152,553,'吸収' if ja else 'Absorbed',HONEY,36)
    add(821,536,'光が押す力' if ja else 'Push from light',K,36)

# Cross-section. The schematic compresses the height above the photosites.
# Horizontal overlap is physical. The vertical compression exaggerates angle.
def split(f,u,ja,add):
    deg=ease(.22,.67,u)
    frac=1.25*tan(radians(deg))/.30
    shift=frac*360
    mid=530;w=180;top=175;bottom=460;d=bottom-top;upper=24
    def beam(x,y):return (x+shift*(y-top)/d,y)
    dash(f,(mid,15),(mid,top-8),D,6,2)
    for i in range(-6,7):
        x=mid+60*i
        a,b=beam(x,upper),beam(x,top-23)
        line(f,a,b,alpha(HONEY,.45),2)
        ray(f,a,b,u*5.8+i*.139,RAY,3,.28)
    # Optical mask seen edge on.
    for l,r in ((48,mid-w),(mid+w,1012)):
        plate(f,l,top-21,r,top+20,RIM,EDGE,8)
        line(f,(l+13,top-12),(r-13,top-12),EDGE,2)
        line(f,(l+13,top+11),(r-13,top+11),NAVY,4)
        for x in (l+22,r-22):bolt(f,(x,top),4)
    poly(f,(beam(mid-w,top-18),beam(mid+w,top-18),beam(mid+w,bottom),beam(mid-w,bottom)),(208,155,57,34))
    dash(f,(mid,top-16),(mid,bottom+82),D,15,1)
    for i in range(-3,4):
        x=mid+60*i
        a,b=beam(x,top-17),beam(x,bottom-3)
        line(f,a,b,alpha(HONEY,.5 if i else .99),2 if i else 3)
        for j in (0,.5):
            ray(f,a,b,u*2.6+i*.139+j,RAY,3,.10)
    for c,l,r,onL,onR in ((BLUE,170,528,mid+shift-w,528),(HONEY,532,890,532,mid+shift+w)):
        plate(f,l,bottom,r,bottom+84,NAVY,c,7)
        for i in range(2,22):
            x=l+i*15
            line(f,(x,bottom+13),(x,bottom+70),RIM,1)
        box(f,onL,bottom+3,onR,bottom+80,mix(NAVY,c,.42))
        for i in range(13):
            x=onL+(onR-onL)*i/13
            line(f,(x,bottom+3),(x,bottom+80),mix(NAVY,c,.59),1)
        line(f,(onL,bottom+3),(onR,bottom+3),c,7)
        line(f,(onL,bottom+2),(onR,bottom+2),WHITE,2)
        # Brackets show the relative widths of the two illuminated strips.
        line(f,(onL,bottom+110),(onR,bottom+110),c,2)
        for x in [onL,onR]:line(f,(x,bottom+99),(x,bottom+120),c,2)
    add(175,313,'入射角' if ja else 'Incidence',D,32)
    add(175,366,('+' if deg>=.05 else '')+f'{deg:.1f}°',WHITE,42)
    add(894,313,'角度を拡大' if ja else 'Angle enlarged',D,32)
    add(282,502,'−Y',BLUE,35);add(782,502,'+Y',HONEY,35)
    add(359,625,f'{100*(.5-frac):.1f}%',BLUE,43)
    add(704,625,f'{100*(.5+frac):.1f}%',HONEY,43)

def thermal(f,u,ja,add):
    # Temperature colors and displacements are illustrative. The two pixel
    # reservoirs are linked thermally, not by a signal wire or an active pump.
    heat=ease(0,.35,u);relax=ease(.58,1,u)
    contrast=heat*(1-.89*relax)
    drive=1-ease(.50,.60,u)
    k1=mix(BLUE,(212,207,170,255),.32*heat+.36*relax)
    k2=mix(BLUE,HONEY,.16+.83*heat-.27*relax)
    y=241
    # Thin thermal bridge with heat flux moving toward cooler reservoir.
    box(f,369,y-13,692,y+13,NAVY);box(f,369,y-13,692,y+13,STEEL,2)
    for i in range(24):
        color=mix(k1,k2,i/23)
        line(f,(371+i*13.3,y),(385+i*13.3,y),mix(RIM,color,.69),6)
    for i in range(4):
        x=681-300*((u*3.2+i*.25)%1)
        dot(f,(x,y),5,mix(RIM,WHITE,contrast))
    arrow(f,(619,166),(441,166),mix(STEEL,HONEY,contrast),6,21)
    add(530,99,'熱の流れ' if ja else 'Heat flow',WHITE,36)
    for sign,c,x,count in ((-1,k1,245,3),(1,k2,815,5)):
        # Separate heat collectors with machined end caps.
        plate(f,x-124,y-80,x+124,y+80,NAVY,STEEL,15)
        plate(f,x-113,y-65,x+113,y+65,mix(NAVY,c,.31),c,11)
        for i in range(9):
            s=x-99+22*i
            box(f,s,y-49,s+17,y+44,mix(RIM,c,.48+.30*(1-abs(i-4)*.25)))
            line(f,(s+3,y-45),(s+3,y+39),c,2)
        for dx in (-106,106):
            for dy in (-64,64):bolt(f,(x+dx,y+dy),4)
        box(f,x-108,y-89,x+108,y-77,c)
        if drive>.01:
            for i in range(count):
                s=x+(i-(count-1)/2)*43
                line(f,(s,25),(s,y-92),alpha(HONEY,.51*drive),2)
                a=(u*4.8+i*.26)%1
                line(f,(s,25+max(0,a-.24)*122),(s,25+a*122),alpha(RAY,drive),4)
                dot(f,(s,25+a*122),4,alpha(WHITE,drive))
        add(x-21*sign,369,('受光部  ' if ja else 'Pixel  ')+('−Y' if sign<0 else '+Y'),c,33)
        # Illustrative, broad two-layer flexures and a common differential.
        connection_x=x+sign*91
        line(f,(connection_x,y+80),(connection_x,435),STEEL,11)
        line(f,(connection_x-3,y+80),(connection_x-3,435),EDGE,2)
        end=530+55*contrast+sign*53
        points=[]
        for i in range(33):
            t=i/32
            px=connection_x+(end-connection_x)*t
            py=431+86*t*t+(3+26*heat+15*sign*contrast)*sin(pi*t)
            points.append((px,py))
        path(f,points,INK,26)
        path(f,[(xx,yy-5) for xx,yy in points],mix(c,WHITE,.26),9)
        path(f,[(xx,yy+5) for xx,yy in points],mix(STEEL,c,.23),9)
        dot(f,(connection_x,431),17,STEEL);bolt(f,(connection_x,431))
    # Sliding readout and centre marker.
    plate(f,362,503,698,562,RIM,EDGE,8)
    for i in range(-7,8):
        x=530+i*20
        line(f,(x,549),(x,558),STEEL,2)
    p=530+55*contrast
    plate(f,p-65,492,p+65,543,NAVY,MINT,9)
    for j in (-1,1):bolt(f,(p+j*47,516),5)
    line(f,(p,499),(p,537),MINT,5)
    poly(f,[(530,565),(520,581),(540,581)],WHITE)
    add(530,633,'吸収板の動き' if ja else 'Shutter motion',MINT,36)

_SHOTS={'door':doors,'light':light,'split':split,'thermal':thermal}
def draw(ui,shot,u,ja):
    """Draw an animated diagram into the reserved right-hand area of ui."""
    f=empty()
    labels=[]
    _SHOTS[shot](f,sat(u),ja,lambda *args:labels.append(args))
    dst=ui._image
    dst.paste(Image.fromarray(f),(X,Y))
    for a in labels:label(dst,*a)
