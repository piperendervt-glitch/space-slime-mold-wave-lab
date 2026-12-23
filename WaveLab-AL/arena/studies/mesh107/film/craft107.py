"""Project LUNA 60, Phase 107. Render the central sail and the collector web.

Uses the same geometry convention as the 106 cinema asset, one unit = 25.6 mm,
physical X,Y,Z = -model Z, model X, -model Y. The web is downstream of the
central sail. Gauges, facets, thermal colours and the enlarged modules are
schematic. Projected CP leader position magnifies the input by 30 exactly.
"""
from pathlib import Path
import sys
from math import sin,cos,pi,radians
import numpy as np
from OpenGL import GL as gl
from OpenGL.GL.shaders import compileShader,compileProgram
base=Path(__file__).resolve().parents[2]
for path in (base/'scales097'/'film',base/'body106'/'film'):
    if str(path) not in sys.path: sys.path.append(str(path))
from organism import _Shape,Organism
from sail106 import _vs,_fs,_sail,_ball,WEB,BALL_SEPARATION,WEB_SEPARATION
from render import norm,smooth,sat
D=15.240124930693625/25.6
EDGE=24.8/25.6

# Keep articulated foil geometry from 106, with live travel for the four shutters.
VS=_vs.replace('uniform vec2 stretch;', '''uniform vec2 stretch;
uniform vec2 thermal;''').replace('localP = R*shape', '''
    if(tag>16.5 && tag<18.5){
        float slider=clamp(thermal.x*site.w,-1.,1.);
        if(tag>17.5)shape.x+=slider*.016;
        else shape.x=-.016+(shape.x+.016)*(1.+slider);
    }
    localP = R*shape''')

FS=_fs.replace('uniform vec3 eye, sun;', '''uniform vec3 eye, sun;
uniform vec2 thermal;''').replace('} else if(part==9){','''
    } else if(part==13 || part==14){ // glass core and fibre winding
        float a=part==13?1.:.52;
        float e=sin(localP.x*2.35+localP.y*1.85-timeSec*.32);
        float h=sat(.5+.5*e);
        base=mix(vec3(.085,.39,.54),vec3(.19,.65,.70),h);
        rough=.123;
        rim=.085;
        emit=(vec3(.026,.128,.155)+vec3(.075,.14,.15)*h)*a*lit;
    } else if(part==15){ // retaining rings at the collector intersections
        base=vec3(.49,.79,.83);
        rim=.082;
        emit=vec3(.056,.195,.212)*lit;
        rough=.12;
    } else if(part==16 || part==19 || part==20 || part==18){
        float signPixel=part==20?-1.:1.;
        float q=clamp((part==16?thermal.x*2.4:signPixel*thermal.y)*bank,-1.,1.);
        vec3 tone=mix(vec3(.044,.73,.64),q>0.?vec3(1.,.191,.012):vec3(.019,.33,1.),abs(q));
        base=tone*.18;
        float marked=abs(bank);
        emit=tone*(.35+.64*marked)*(.82+.18*lit);
        rough=.125;
        rim=.03;
    } else if(part==17){
        base=vec3(.014,.023,.036);
        rough=.41;
        facet=.27+.08*cos(worldP.y*1500.);
    } else if(part==21){
        base=vec3(.13,.33,.39);
        rim=.03;
        rough=.12;
    } else if(part==9){''').replace('vec3 sheen=env*f*facet;', '''
    if(part==13 || part==14 || part==15)env=env*.56+vec3(.075,.18,.23);
    if(part==17)env*=.2;
    vec3 sheen=env*f*facet;''').replace('    rgb+=emit;', '''
    // False colour is local to the sensor and its retaining bezel. The web
    // does not transfer energy to adjacent edges in this configuration.
    if(part==16 || part==18 || part==19 || part==20)rgb*=.038;
    if(part==21 || part==8 || part==4)rgb*=.56;
    if(part==17)rgb*=.17;
    rgb+=emit;''')

def box(s,center,size,mat,cut=.002):
    """A double-sided beveled part with eight chamfered corners."""
    x,y,z=center
    a,b,c=(q/2 for q in size)
    k=min(cut,a*.42,b*.42)
    outline=[(-a+k,-b),(a-k,-b),(a,-b+k),(a,b-k),(a-k,b),(-a+k,b),(-a,b-k),(-a,-b+k)]
    previous=None
    for dz,shrink,up in [(-1,.88,-1),(-.64,1,-.35),(.64,1,.35),(1,.88,1)]:
        pts=[(x+dx*shrink,y+dy*shrink,z+c*dz) for dx,dy in outline]
        normals=[norm((dx/a,dy/b,up)) for dx,dy in outline]
        i=s.ring(pts,normals,mat)
        if previous is not None:s.connect(previous,i,8)
        previous=i
        if abs(dz)==1:
            k0=s.ring(pts,[(0,0,up)]*8,mat)
            for j in range(1,7):s.i.extend((k0,k0+j,k0+j+1))

def _collector():
    w=_Shape()
    # Crossing strands alternate above/below their neighbours.
    for j in range(-8,9):
        for axis in [0,1]:
            def point(lateral,h,z=0.):
                return (h,lateral,z) if axis else (lateral,h,z)
            rim=abs(j)==8
            y=j*.125
            if rim:
                w.tube([point(-1,y),point(1,y)],.0063,21,10)
                for sign in [-1,1]:
                    w.tube([point(-1,y,.0051*sign),point(1,y,.0051*sign)],.0019,15,8)
                    w.tube([point(-1,y+.005*sign),point(1,y+.005*sign)],.0016,5,8)
            else:
                depth=.00165*(-1)**(j+axis)
                h=.00225 if j%2==0 else .00142
                w.tube([point(q/48,y,depth*cos(q*pi/6)) for q in range(-48,49)],h,13 if j%2==0 else 14,7)
    for i in range(-8,9):
        for j in range(-8,9):
            fixed=(i%2==0 and j%2==0)
            rim=max(abs(i),abs(j))==8
            pos=(i*.125,j*.125,0.)
            if rim and min(abs(i),abs(j))==8:
                for k,rad,h,m in [(0,.024,.017,4),(.002,.025,.004,5),(.017,.018,.007,15),(.024,.009,.002,7)]:
                    w.spindle(k,rad,h,m,2,10,pos)
            elif rim:
                w.spindle(0,.0088,.0075,4,2,8,pos)
                w.spindle(.007,.005,.002,5 if fixed else 15,2,8,pos)
            elif fixed:
                w.spindle(0,.0055,.0037,21,2,8,pos)
                w.spindle(.0039,.0037,.001,15,2,8,pos)
    return w.upload([(0,0,0,0)])

def _pod():
    s=_Shape()
    # Schematic magnification at full collector scale; each pod has an
    # illuminated pair behind its mask and a separate shutter to its side.
    box(s,(.006,0,0),(.072,.186,.015),4,.014)
    box(s,(.005,0,.007),(.062,.176,.009),21,.014)
    box(s,(0,0,-.008),(.068,.174,.006),21,.014)
    for i in [-1,1]:
        # Steel and copper surrounds, clips and thermal indicator rail
        box(s,(.034*i,0,.002),(.007,.17,.019),0)
        box(s,(.034*i,.000,.014),(.006,.121,.006),16)
        box(s,(.034*i,.000,-.010),(.006,.121,.006),16)
        for j in [-1,1]:
            box(s,(.034*i,.070*j,.005),(.012,.016,.020),5)
            s.spindle(.016,.005,.003,0,2,10,(.034*i,.070*j,0))
            s.spindle(.019,.0028,.0014,4,2,8,(.034*i,.070*j,0))
        box(s,(0,.085*i,.003),(.067,.012,.017),0)
        box(s,(0,.085*i,.013),(.036,.006,.005),16)
        box(s,(0,.085*i,-.010),(.038,.005,.005),16)
        box(s,(0,.100*i,-.003),(.034,.017,.009),4)
        box(s,(.006,.108*i,.001),(.021,.005,.009),5)
        for j in [-1,1]:
            s.tube([(.007+j*.010,.102*i,0),(.022+j*.009,.121*i,.002),(.03125,.143*i,0)],.0025,0,7)
    # Prism and split receiver
    for i in [-1,1]:
        box(s,(i*.032,.000,.018),(.009,.131,.004),16)
        box(s,(i*.012,-.038,.014),(.020,.049,.004),19 if i==1 else 20)
        box(s,(i*.023,-.038,.026),(.006,.056,.024),0)
        box(s,(0,-.038+i*.025,.026),(.043,.006,.022),4)
        box(s,(i*.017,-.038,.039),(.017,.054,.004),5)
        box(s,(0,-.038+i*.020,.039),(.029,.012,.004),5)
        box(s,(i*.021,.038,.018),(.008,.06,.012),0)
        box(s,(0,.038+i*.029,.018),(.048,.004,.012),5)
    box(s,(0,.038,.013),(.035,.05,.004),8)
    box(s,(-.008,.038,.017),(.016,.05,.004),17)
    box(s,(0,.038,.020),(.004,.055,.005),18)
    for i in [-1,1]:
        s.tube([(.014*i,-.011,.015),(.014*i,0,.024),(.010*i,.011,.017)],.0027,5,8)
        box(s,(0,.035*i,-.012),(.044,.051,.005),4)
        box(s,(0,.035*i,-.015),(.027,.029,.003),16)
    for side in (-1,1):
        box(s,(0.,side*.10,.007),(.043,.010,.009),16)
        for row in (-1,1):
            s.tube([(.007+row*.010,.102*side,.002),(.020+row*.010,.127*side,.006),(.03125,.167*side,.006)],.0034,16,6)
    return s.upload([(EDGE,0,0,1),(-EDGE,0,pi,-1),(0,-EDGE,-pi/2,0),(0,EDGE,pi/2,0)])

def _supports():
    fibres,shaft=_Shape(),_Shape()
    shaft.tube([(0,0,-D+.13),(0,0,D-.13)],.0105,0,12)
    for a in [-1,1]:
        for b in [-1,1]:
            fibres.tube([(a,b,0),(a,b,-WEB)],.0041,11,8)
            for v in [-.019,-.045,-WEB+.018,-WEB+.043]:
                fibres.spindle(v,.009,.007,5 if abs(v)<.03 or abs(v)>.91 else 0,2,8,(a,b,0))
    return fibres.upload([(0,0,0,0)]),shaft.upload([(0,0,0,0)])

class Craft107(Organism):
    def __init__(self):
        self.program=compileProgram(compileShader(VS,gl.GL_VERTEX_SHADER),compileShader(FS,gl.GL_FRAGMENT_SHADER))
        self.u={k:gl.glGetUniformLocation(self.program,k) for k in ('mvp','model','eye','sun','timeSec','angles','heat','lit','stretch','thermal')}
        self.expand=0.
        self.only_net=False
        self.delta=0.
        self.travel=0.
        self.plate=list(_sail())
        self.balls={sign:_ball(sign) for sign in [-1,1]}
        self.net,self.pods=_collector(),_pod()
        self.fibre,self.shaft=_supports()
        class Assembly:
            def draw(_):
                loc=self.u['stretch']
                gl.glUniform2f(self.u['thermal'],self.travel/.16,max(-1.,min(1.,self.delta/17.42)))
                if not self.only_net:
                    e=self.expand
                    gl.glUniform2f(loc,0.,1.)
                    for batch in self.plate:batch.draw()
                    gl.glUniform2f(loc,0.,1.+e*WEB_SEPARATION/WEB)
                    self.fibre.draw()
                    gl.glUniform2f(loc,0.,(D+e*BALL_SEPARATION-.13)/(D-.13))
                    self.shaft.draw()
                    for sign,ball in self.balls.items():
                        gl.glUniform2f(loc,sign*(D+e*BALL_SEPARATION),1.)
                        ball.draw()
                gl.glUniform2f(loc,0. if self.only_net else -WEB-self.expand*WEB_SEPARATION,1.)
                self.net.draw()
                self.pods.draw()
        self.parts=[Assembly()]

def _pose(shot,u,tilt):
    phase=smooth(u)
    if shot=='hero':
        a=-1.15+.68*phase
        eye=(sin(a),.31+.20*phase,cos(a))
        return eye,.16-.43*phase,.88+.11*phase
    if shot=='body':
        a=.66+.57*phase
        eye=(sin(a),.31+.13*phase,cos(a))
        return eye,-.21+.38*phase,.98
    if shot=='explode':
        a=1.03+.31*phase
        return (sin(a),.30-.12*phase,cos(a)),.09+.06*phase,.96
    if shot=='mesh':
        a=-.69+.91*phase
        return (sin(a),.59-.25*phase,cos(a)),.24-.40*phase,.96
    if shot=='centroid':
        return (.025*sin(phase*pi),.24-.15*phase,1.),.0,.965
    if shot=='attitude':
        return (.18,-1.,.22),0.,.85
    raise ValueError('Unsupported craft shot '+str(shot))

def draw(r,t,u,shot,data):
    """Render after r.start(). Returns overlay anchor pixels on a 1920×1080 frame."""
    org=r.org
    net=shot in ('mesh','centroid')
    e=smooth((u-.05)/.60) if shot=='explode' else 0.
    org.only_net=net; org.expand=e
    org.travel=float(data.get('travel',0.) or 0.)
    org.delta=float(data.get('tP',250)-data.get('tM',250))
    tilt=float(data.get('tilt',0.))
    eye,roll,frac=_pose(shot,u,tilt)
    z=norm(eye)
    x=norm(np.cross((0.,1.,0.),z))
    if shot=='attitude':
        x=norm(np.array([0.,0.,-1.])+z*z[2])
    y=np.cross(z,x)
    camera=np.array([cos(roll)*x+sin(roll)*y,-sin(roll)*x+cos(roll)*y,z])
    a=-radians(15*tilt) if shot=='attitude' else 0.
    model=np.eye(4)
    model[:3,:3]=[[cos(a),0,sin(a)],[0,1,0],[-sin(a),0,cos(a)]]
    R=camera@model[:3,:3]
    rear=0. if net else -WEB-e*WEB_SEPARATION
    d=D+e*BALL_SEPARATION
    # Fit from the projected corners and the two masses.  In the locked-off
    # attitude shot, framing stays fixed while only the craft rotates.
    bound=np.array([(a,b,p) for a in (-1.02,1.02) for b in (-1.02,1.02) for p in ((0.,) if net else (0.,rear))])
    if not net:
        bound=np.vstack((bound,[(a,b,c) for a in (-.17,.17) for b in (-.17,.17) for c in (-d-.17,d+.17)]))
    Q=bound@(camera if shot=='attitude' else R).T
    xy=Q[:,:2]/(1.-Q[:,2:3]/6.8)
    wh=np.ptp(xy,axis=0)
    hero=shot=='hero'
    size=np.array([1040.,820.] if hero else [1050.,722.])
    scale=frac*min(size/wh)
    center=np.array([1325.,565.] if hero else [1270.,565.])
    cx,cy=center-np.array([1.,-1.])*scale*.5*(xy.max(axis=0)+xy.min(axis=0))
    mvp=np.eye(4)
    mvp[0,:3]=R[0]*scale/960
    mvp[1,:3]=R[1]*scale/540
    mvp[2,:3]=-R[2]*.27
    mvp[3,:3]=-R[2]/6.8
    mvp[0]+=mvp[3]*(cx/960-1)
    mvp[1]+=mvp[3]*(1-cy/540)
    # World coordinates are fixed for the attitude shot. Light direction is
    # otherwise tied to the specified signed incidence in the local frame.
    ang=radians(float(data.get('angle',0.) or 0.)) if shot!='attitude' else 0.
    light=.23+.77*float(bool(data.get('lit',True)))
    angles=data.get('angles',(33.,17.))
    org.draw(mvp,model,6.8*z,(-sin(ang),0.,cos(ang)),t,*angles,.62,.36,light)
    def screen(x,y,z):
        q=mvp@np.array([x,y,z,1.])
        return (float(960*(1.+q[0]/q[3])),float(540*(1.-q[1]/q[3])))
    p=float(data.get('center',0.) or 0.)*30/25.6
    return dict(Yp=screen(EDGE,0,rear),Ym=screen(-EDGE,0,rear),Zp=screen(0,-EDGE,rear),Zm=screen(0,EDGE,rear),
                mesh=screen(0,0,rear),cp=screen(p,0,rear),body=screen(0,0,0),ballast=screen(0,0,d),
                rear=screen(0,0,-d),front=screen(0,0,d),foil=screen(.375,.375,0))
