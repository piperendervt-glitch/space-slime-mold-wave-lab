"""Conceptual geometry for the feedback film. Angles and gaps enlarged for readability."""
from math import pi,sin,cos
import numpy as np
from PIL import Image
from timing import (X,Y,C,B,G,T,D,EDGE,STEEL,RIM,DARK,INK,clamp,ease,fade,
                    point,add,at,blank,line,path,dot,arrow,dash,label,
                    ripple,arc,mesh,moon,mark,rect)

def _target(f,p,c):
    dot(f,p,40,c,2);dot(f,p,27,c,2);dot(f,p,13,c,2)
    for j in range(4):line(f,at(p,.5*pi*j,33),at(p,.5*pi*j,54),c,3)

def fork(f,u,ja,lab):
    """Repeat one action log in a pair of otherwise similar situations."""
    lab(532,48,'同じ手順を再生' if ja else 'Repeating the same commands',T,38)
    t=ease(.02,.94,u)
    for j,(y,ink) in enumerate([(205,C),(423,G)]):
        name=(('変化なし','条件が変化') if ja else ('No change','New conditions'))[j]
        lab(152,y,name,ink,34)
        def pt(s,diverge=False):
            # The two lanes coincide with their own guide until the hidden kick.
            return 310+643*s, y-50*sin(2*pi*s)*sin(pi*s)+(139*(max(0,s-.48)/.52)**1.28 if diverge else 0)
        for i in range(36):line(f,pt(i/36),pt((i+.54)/36),EDGE,3)
        _target(f,pt(1),fade(C,.57))
        path(f,[pt(v,j) for v in np.linspace(0,t,80)],ink,5)
        if j:
            v=pt(.48)
            dash(f,add(v,0,-84),add(v,0,64),D,14,2)
            if t>.37:
                arrow(f,add(v,0,-77),add(v,0,-17),G,6)
                ripple(f,v,G,9,(u*5)%1)
                lab(v[0],v[1]-108,'外乱' if ja else 'Disturbance',G,28)
        mesh(f,pt(t,j),65,-.07,ink)
    lab(530,640,'点線は元の飛行経路  /  模式図' if ja else 'Dashed line shows the original path   /   Illustration',D,28)

def offset(f,u,ja,lab):
    """Two distinct initial conditions. Increasing orbital phase travels to the right at bottom."""
    p=(532,319);r=248
    moon(f,p,161)
    dot(f,p,r,RIM,9);dot(f,p,r,STEEL,2)
    for j in range(48):
        a=j*pi/24
        line(f,at(p,a,r-12),at(p,a,r-6),STEEL,2)
    arrow(f,at(p,-pi/2+.12,r),at(p,-pi/2-.12,r),D,5,21)
    lab(532,28,'進行方向' if ja else 'Direction of travel',D,27)
    lab(532,633,'目標' if ja else 'Target',C,35)
    for j,sign in enumerate([1,-1]):
        s=ease(.07+.38*j,.34+.38*j,u)
        angle=pi/2-sign*.98
        q=at(p,angle,r)
        arc(f,p,r,pi/2,pi/2-sign*.98*s,G if j==0 else B,5)
        if s:
            xp=at(p,pi/2-sign*.98*s,r)
            if s<.97:dot(f,xp,6,T)
        col=G if j==0 else B
        if s>.94:mesh(f,q,63,-.08,col)
        x=908 if j==0 else 156
        lab(x,350,('先行' if ja else 'Ahead') if not j else ('後方' if ja else 'Behind'),col,34)
        lab(x,412,('+2 km' if not j else '−2 km'),col,40)
        line(f,(x,453),(x,485),col,2)
        line(f,(x,485),add(q,sign*35,15),col,2)
    ripple(f,at(p,pi/2,r),C,18,(u*4)%1)
    lab(590,307,'月' if ja else 'Moon',T,32)
    rect(f,416,346,648,390,fade(INK,.82))
    lab(532,369,'間隔を拡大' if ja else 'Gaps enlarged',D,26)

def vectors(f,u,ja,lab):
    """Identical speed and different directions, viewed in a local inertial frame."""
    lab(533,55,'同じ速さ、違う向き' if ja else 'Same speed, different directions',T,39)
    at0=(512,340)
    delta=317*(2*ease(.01,.94,u)-1)
    for i,c in enumerate([C,G]):
        sign=-1 if i==0 else 1
        def pt(x):return add(at0,x,.46*x*sign)
        dash(f,pt(-412),pt(418),STEEL,35,2)
        path(f,[pt(-317),pt(delta)],fade(c,.75),4)
        arrow(f,pt(delta),pt(delta+111),c,7,24)
    for j,c in enumerate([C,G]):
        sign=-1 if j==0 else 1
        p=add(at0,delta,sign*.46*delta)
        ripple(f,p,c,13,(4*u)%1)
        line(f,(315+270*j,121),(365+270*j,121),c,6)
        lab(438+270*j,121,('帆' if ja else 'Sail') if j else ('目標' if ja else 'Target'),c,30)
    dot(f,at0,31+8*sin(7*u),fade(T,.56),2)
    if abs(delta)<36:dot(f,at0,6,T)
    if delta>82:
        a,b=add(at0,delta,-.46*delta+23),add(at0,delta,.46*delta-23)
        dash(f,a,b,D,11,3)
    lab(530,608,'矢印は速度の向きと大きさ' if ja else 'Arrows show the direction and magnitude of velocity',D,29)

def range_diagram(f,u,ja,lab):
    """Local rotating coordinate axes. The Euclidean gap is the hypotenuse."""
    o=(235,490)
    q=add(o,519+32*sin(2*pi*u),0)
    s=add(q,0,-301-27*sin(2*pi*u))
    moon(f,(235,596),53)
    lab(111,596,'月' if ja else 'Moon',D,26)
    # The origin is the reference. Positive radial is up in this schematic.
    dash(f,(o[0],99),(o[0],541),STEEL,24,2)
    dash(f,(o[0],o[1]),(962,o[1]),STEEL,32,2)
    arrow(f,(o[0],155),(o[0],86),D,3,15)
    arrow(f,(886,o[1]),(975,o[1]),D,3,15)
    for k,(a,b,col) in enumerate([(o,q,B),(q,s,G),(o,s,C)]):
        progress=ease(.02+.265*k,.26+.265*k,u)
        dash(f,a,b,fade(col,.55),27,2)
        if progress>.002:
            pointnow=point(a,b,progress)
            line(f,a,pointnow,col,6 if k<2 else 8)
            dot(f,pointnow,6,T)
        if k==0:lab(531,552,'進行方向' if ja else 'Along track',B,33)
        if k==1:lab(909,332,'半径方向' if ja else 'Radial',G,33)
        if k==2 and progress>.09:lab(475,224,'直線距離' if ja else 'Full distance',C,36)
    path(f,[add(q,-29,0),add(q,-29,-29),add(q,0,-29)],D,3)
    ripple(f,o,C,16,(u*4)%1)
    mesh(f,s,69,-.08,G)
    lab(159,429,'目標' if ja else 'Target',C,30)
    lab(s[0],s[1]-77,'帆' if ja else 'Sail',G,31)

def resolution(f,u,ja,lab):
    """The shadow edge is found inside a step using a local quadratic.
    This curve shows the principle. Its curvature and crossing phase are illustrative.
    """
    x0,x1=197,919
    y0=323
    def curve(s):
        v=s-.44
        return x0+(x1-x0)*s,y0-327*v+26*v*v
    cross=curve(.44)
    p,q=curve(0),curve(1)
    rect(f,43,y0,1020,512,fade(DARK,.73))
    for i in range(26):line(f,(52+i*37,509),(148+i*33,326),fade(STEEL,.27),1)
    line(f,(44,y0),(1020,y0),EDGE,3)
    lab(118,264,'日照' if ja else 'Sunlight',G,29)
    lab(115,379,'月影' if ja else 'Shadow',B,29)
    lab(796,362,'影の境界' if ja else 'Shadow edge',D,28)
    for x in (x0,x1):
        dash(f,(x,80),(x,518),EDGE,27,2)
        line(f,(x,68),(x,100),T,3)
    arrow(f,(x0+4,84),(x1-4,84),D,3,16)
    arrow(f,(x0+100,84),(x0+4,84),D,3,16)
    lab(555,38,'約 2 秒の計算間隔' if ja else 'About 2 seconds per step',T,31)
    z=ease(.08,.84,u)
    pts=np.array([curve(v) for v in np.linspace(0,1,99)])
    path(f,pts,STEEL,3)
    path(f,[curve(v) for v in np.linspace(0,z,99)],T,4)
    for pos,col in [(p,B),(q,G)]:mark(f,pos,14,col)
    dot(f,curve(z),8,T)
    if z>=.44:
        dash(f,cross,(cross[0],544),C,16,3)
        ripple(f,cross,C,17,(u*5)%1)
        lab(cross[0],567,'推定した出影時刻' if ja else 'Estimated exit time',C,33)
    lab(531,643,'時刻を求める仕組みの模式図' if ja else 'Illustration of the numerical estimate',D,27)

_MAP={'fork':fork,'offset':offset,'vectors':vectors,'range':range_diagram,'resolution':resolution}
def draw(ui,key,u,ja):
    layer=blank()
    labels=[]
    _MAP[key](layer,clamp(u),ja,lambda *args:labels.append(args))
    canvas=ui._image
    canvas.paste(Image.fromarray(layer),(X,Y))
    for args in labels:label(canvas,*args)
