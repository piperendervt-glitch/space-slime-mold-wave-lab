"""Body 106 extended film. Presentation geometry only — no changes to the flight model.

Physical (X,Y,Z) correspond to (-model Z, model X, -model Y). 1 unit = 25.6 mm.
A warm/cool tint identifies the two mirror banks, and strand brightness is a
visual cue, not radiometry. The rear pressure marker is displaced 55x for legibility.
"""
from pathlib import Path
from math import sin, cos, pi, radians
import sys
import numpy as np
from OpenGL import GL as gl
from OpenGL.GL.shaders import compileProgram, compileShader

HERE = Path(__file__).resolve().parent
for folder in (HERE.parents[2]/'scales097'/'film', HERE.parent):
    if str(folder) not in sys.path:
        sys.path.append(str(folder))
from organism import Organism, _Shape
from sail106 import _vs, _fs, _sail, _ball, D, R, WEB, BALL_SEPARATION, WEB_SEPARATION
from render import norm, sat, smooth

FS = _fs.replace('uniform float timeSec, lit;', 'uniform float timeSec, lit, pressure;')
FS = FS[:FS.index('} else if(part==10)')] + """
    } else if(part==10){
        // Changing highlights on the rear grid suggest the weave, without
        // moving the geometry or adding any shutters to this model.
        vec2 p=localP.xy;
        float side=sat(.5+pressure*p.x*.54);
        vec3 ice=vec3(.17,.69,.79);
        vec3 gold=vec3(1.,.56,.13);
        base=mix(ice,gold,side);
        float sheen=pow(.5+.5*cos(4.4*p.x-3.6*p.y+.82*timeSec),20.);
        float pick=pow(.5+.5*cos(3.6*p.x+2.1*p.y-.52*timeSec),40.);
        emit=(mix(vec3(.07,.37,.55),vec3(.75,.29,.06),side)*(.37+.56*side)
              +vec3(.30,.66,.78)*sheen+vec3(.85,.57,.22)*pick)*lit;
        rim=.049;
        rough=.057;
    """ + FS[FS.index('} else if(part==11)'):]
FS = FS.replace('vec3 sheen=env*f*facet;', """
    if(part==1){
        vec3 dye=bank<0.?vec3(1.,.47,.055):vec3(.07,.48,.98);
        float ripple=dot(R,normalize(vec3(.81,.44,.22)))+.29*localP.y;
        float strip=bump(ripple-.34*sin(.42*timeSec+.12),.082);
        env+=dye*(.16+.49*strip);
        emit+=dye*.045*lit;
    }
    vec3 sheen=env*f*facet;""")

def _web():
    # Eight divisions per side, as in the earlier Body 106 illustration.
    # The weave, couplings, fibre diameter and finish are illustrative.
    for outer in (False, True):
        line=_Shape()
        n=24 if outer else 16
        for k in (-1,1):
            gap=.0037 if outer else .00155
            pts=[]
            for i in range(n+1):
                phi=i*(6 if outer else 4)*pi/n
                pts.append((.25*(i/n-.5),k*gap*sin(phi),k*gap*cos(phi)))
            line.tube(pts,.0029 if outer else .00175,10 if k==1 or not outer else 5,7)
        sites=[]
        for j in ((-4,4) if outer else range(-3,4)):
            for i in range(8):
                x,y=(i-3.5)*.25,j*.25
                sites.extend([(x,y,0,0),(y,x,pi/2,0)])
        yield line.upload(sites)
    for degree in (0,1,2):
        sites=[(i*.25,j*.25,0,0) for j in range(-4,5) for i in range(-4,5)
               if (abs(i)==4)+(abs(j)==4)==degree]
        node=_Shape()
        r=(.0066,.0098,.016)[degree]
        node.spindle(0,r,.78*r,4,2,10)
        node.spindle(0,1.06*r,.26*r,12,2,10)
        for sign in (-1,1):
            node.spindle(sign*.76*r,.76*r,.19*r,0,2,10)
            node.spindle(sign*.96*r,.41*r,.09*r,7,2,10)
        yield node.upload(sites)

def _supports():
    stem=_Shape()
    stem.tube([(0,0,-D+.13),(0,0,D-.13)],.0105,0,14)
    for sign in (-1,1):
        for dz,mat in ((.071,4),(.086,5),(.337,0),(.351,5)):
            stem.spindle(sign*dz,.014,.006,mat,2,14)
    strut=_Shape()
    strut.tube([(0,0,-WEB),(0,0,0)],.0048,11,10)
    for z in (-.019,-.040,-WEB+.019,-WEB+.040):
        strut.spindle(z,.009,.006,5 if abs(z)<.03 or abs(z)>.91 else 0,2,10)
    return stem.upload([(0,0,0,0)]),strut.upload([(x,y,0,0) for x in (-1,1) for y in (-1,1)])

class Vehicle(Organism):
    """A sixty-foil plate, two masses on the light axis, a single rear net."""
    def __init__(self):
        self.program=compileProgram(compileShader(_vs,gl.GL_VERTEX_SHADER),compileShader(FS,gl.GL_FRAGMENT_SHADER))
        self.u={k:gl.glGetUniformLocation(self.program,k) for k in
                ('mvp','model','eye','sun','timeSec','angles','heat','lit','stretch','pressure')}
        self.expand=0.
        self.cp=0.
        self.part='full'
        self.plate=list(_sail())
        self.balls={s:_ball(s) for s in (-1,1)}
        self.net=list(_web())
        self.stem,self.struts=_supports()
        class Assembly:
            def draw(_):
                loc=self.u['stretch']
                gl.glUniform1f(self.u['pressure'],min(1.,max(-1.,self.cp/.28)))
                d=D+self.expand*BALL_SEPARATION
                web=WEB+self.expand*WEB_SEPARATION
                gl.glUniform2f(loc,0.,1.)
                if self.part!='net':
                    for batch in self.plate:
                        batch.draw()
                if self.part=='full':
                    gl.glUniform2f(loc,0.,web/WEB)
                    self.struts.draw()
                    gl.glUniform2f(loc,0.,(d-.13)/(D-.13))
                    self.stem.draw()
                    for sign,ball in self.balls.items():
                        gl.glUniform2f(loc,sign*d,1.)
                        ball.draw()
                    gl.glUniform2f(loc,-web,1.)
                if self.part!='plate':
                    for batch in self.net:
                        batch.draw()
        self.parts=[Assembly()]

def _camera(shot,u):
    f=.32*u+.68*smooth(u)
    if shot=='hero':
        a=-1.22+.71*f
        return (sin(a),.25+.24*f,cos(a)),.16-.40*f,.88+.11*f
    if shot=='body':
        a=.57+.64*f
        return (sin(a),.40-.15*f,cos(a)),-.18+.35*f,.96
    if shot=='explode':
        a=1.02+.31*f
        return (sin(a),.35-.19*f,cos(a)),.16-.10*f,.97
    if shot=='ballast':
        a=1.14+.64*f
        return (sin(a),.19+.23*f,cos(a)),.17-.49*f,.94+.035*f
    if shot=='roll':
        return (.43+.24*f,.24,.92),-.08,.98
    if shot=='scales':
        a=.34-.60*f
        return (sin(a),.77-.36*f,cos(a)),-.13+.23*f,.995
    if shot=='mesh':
        a=-.62+.85*f
        return (sin(a),.59-.26*f,cos(a)),.24-.36*f,.96
    if shot=='center':
        return (0.,.16,1.),0.,.96
    if shot=='attitude':
        return (.12,-1.,.30),0.,1.
    raise ValueError('Unknown Body 106 shot '+str(shot))

def _project(r,t,u,shot,data,target,window,gain):
    org=r.org
    org.part='net' if shot in ('mesh','center') else 'plate' if shot=='scales' else 'full'
    org.expand=smooth((u-.05)/.64) if shot=='explode' else 0.
    org.cp=float(data.get('cp',0.) or 0.)
    web=-WEB-org.expand*WEB_SEPARATION if org.part=='full' else 0.
    d=D+org.expand*BALL_SEPARATION
    eye,bank,fill=_camera(shot,u)
    z=norm(eye)
    x=norm(np.cross((0.,1.,0.),z))
    if shot=='attitude':
        # The projection of the incident ray points horizontally to the right.
        x=norm(np.array([0.,0.,-1.])+z*z[2])
    y=np.cross(z,x)
    view=np.array([cos(bank)*x+sin(bank)*y,-sin(bank)*x+cos(bank)*y,z])
    model=np.eye(4)
    if shot=='attitude':
        a=-radians(gain*float(data.get('tilt',0.) or 0.))
        model[:3,:3]=[[cos(a),0,sin(a)],[0,1,0],[-sin(a),0,cos(a)]]
    if shot=='roll':
        # About physical X, which is local minus Z.
        a=-radians(float(data.get('roll',90.*u-20.)))
        model[:3,:3]=[[cos(a),-sin(a),0],[sin(a),cos(a),0],[0,0,1]]
    basis=view@model[:3,:3]
    # A long lens preserves left/right symmetry and keeps both panel edges
    # in frame at arbitrary amplified tilts, including a full revolution.
    focal=32. if shot=='attitude' else 7.8
    if shot=='attitude':
        # Keep the rotation centre and magnification still for comparisons.
        scale=window[1]/3.18
        cx,cy=target
    else:
        bounds=[(i,j,p) for i in (-1.018,1.018) for j in (-1.018,1.018)
                for p in ((0.,web) if org.part=='full' else (0.,))]
        if org.part=='full':
            bounds.extend((i,j,k) for i in (-R,R) for j in (-R,R) for k in (-d-R,d+R))
        q=np.array(bounds)@basis.T
        uv=q[:,:2]/(1.-q[:,2:3]/focal)
        scale=fill*min(np.asarray(window)/np.ptp(uv,axis=0))
        cx,cy=np.asarray(target)-np.array([1.,-1.])*scale*.5*(uv.min(axis=0)+uv.max(axis=0))
    mvp=np.eye(4)
    mvp[0,:3]=basis[0]*scale/960
    mvp[1,:3]=basis[1]*scale/540
    mvp[2,:3]=-basis[2]*.25
    mvp[3,:3]=-basis[2]/focal
    mvp[0]+=mvp[3]*(cx/960-1)
    mvp[1]+=mvp[3]*(1-cy/540)
    heat=tuple(sat((temp-205.)/132.) for temp in data.get('temps',(318.,257.)))
    light=1. if data.get('lit',True) else .21
    org.draw(mvp,model,focal*z,(0.,0.,1.),t,*data.get('angles',(42.,21.)),*heat,light)
    def pixel(x,y,z):
        p=mvp@np.array([x,y,z,1.])
        return float(960*(1.+p[0]/p[3])),float(540*(1.-p[1]/p[3]))
    return dict(body=pixel(0,0,0),mesh=pixel(0,0,web),front=pixel(0,0,d),rear=pixel(0,0,-d),
                foilA=pixel(-.375,.625,0),foilB=pixel(.375,.625,0),
                cp=pixel(55.*org.cp/25.6,0,web),
                Yp=pixel(1,0,web),Ym=pixel(-1,0,web),Zp=pixel(0,-1,web),Zm=pixel(0,1,web))

def draw(r,t,u,shot,data):
    """Draw after Render.start(). Return label anchors on the 1920 by 1080 image."""
    target,window=((1342.5,542.5),(965.,815.)) if shot=='hero' else ((1275.,570.),(1050.,710.))
    return _project(r,t,sat(u),shot,data,target,window,24.)

def draw_pair(r,t,u,live,locked,gain):
    """Same camera, light and tilt gain. Return live (left), locked (right) anchors."""
    return tuple(_project(r,t,sat(u),'attitude',state,(x,555.),(620.,500.),gain)
                 for x,state in ((515.,live),(1405.,locked)))
