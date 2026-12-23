"""Phase 106 model for the offscreen film. One unit is 25.6 mm.
Physical X,Y,Z map to -model Z, model X, -model Y. The front sphere is sunward.
The microstructure, wire gauges, finish and visible heat are illustrative.
No dynamics or illumination calculations for the trials depend on these meshes.
"""
from math import sin, cos, pi
import numpy as np
from OpenGL import GL as gl
from OpenGL.GL.shaders import compileProgram, compileShader
from organism import _Shape, _shapes, _VS, _FS, Organism

D = 15.24238537429802 / 25.6
R = 4.2097257524015745 / 25.6
WEB = 24.0 / 25.6
BALL_SEPARATION = .47
WEB_SEPARATION = .94

# Each assembly moves rigidly. Only the straight supports lengthen in the
# exploded illustration. Scales continue to pivot about their actual hinges.
_vs = _VS.replace('uniform mat4 mvp, model;', '''uniform mat4 mvp, model;
uniform vec2 stretch;''').replace('localP=R*p + vec3(site.xy,0.);','''
    vec3 shape = p;
    if(articulated>.5) shape.xy *= vec2(3.58/3.5328,5.10/5.0176);
    localP = R*shape + vec3(site.xy,0.);
    localP.z = localP.z * stretch.y + stretch.x;
''')
_fs = _FS.replace('} else if(part==8) {','''
    } else if(part==9){ // polished mass, fine lathe grooves and an equator seam
        vec3 n0=normalize(normW);
        float z=abs(n0.z);
        float a=atan(n0.y,n0.x);
        float aa=clamp(fwidth(n0.z),.0001,.12);
        float seam=stripe(z-.037,.016,aa);
        float trim=stripe(z-.292,.006,aa);
        float groove=sin(860.*n0.z+sin(4.*a)*.19)*exp(-sq(aa*148.));
        float tick=stripe(z-.088,.018,aa)*smoothstep(.77,.98,cos(40.*a));
        base=mix(vec3(.63,.76,.85),vec3(.17,.22,.30),stripe(z,.047,aa));
        base=mix(base,vec3(.92,.57,.19),trim);
        base*=1.-.75*seam-.58*tick;
        base+=groove*.04;
        rim=.048;
        rough=.037+.029*z+.027*seam;
    } else if(part==10){ // amber strands on the rear collector
        base=vec3(.94,.48,.10);
        rough=.055;
        vec2 loc=abs(localP.xy);
        float q=sin(5.*(loc.x+loc.y)+.56*sin(loc.y*4.)-timeSec*1.65);
        float w=.34+.55*pow(sat(q),12.);
        emit=vec3(1.,.34,.044)*w*lit;
        rim=.05;
    } else if(part==11){ // outer glass supports
        base=vec3(.315,.58,.65);
        rim=.14;
        rough=.07;
        emit=vec3(.091,.46,.52)*lit*(.21+.74*pow(sat(cos(7.*localP.z-2.1*timeSec)),7.));
    } else if(part==12){
        base=vec3(.90,.49,.11);
        rim=.04;
        emit=vec3(1.,.45,.11)*lit*.55;
        rough=.047;
    } else if(part==8) {''').replace('vec3 sheen=env*f*facet;', '''
    if(part==9){
        // A low broad softbox, two strip lights and a dark cutoff emphasize
        // the spherical silhouette without hiding the equatorial band.
        float y=dot(R,normalize(vec3(.09,1.,.16)));
        float x=dot(R,normalize(vec3(.24,-.11,1.)));
        float z=dot(R,normalize(vec3(-1.,.19,.13)));
        env=mix(vec3(.024,.054,.11),vec3(.51,.68,.86),smoothstep(.08,.92,y));
        env+=vec3(.94,1.05,1.24)*bump(y-.37,.067)*smoothstep(.1,.87,-z);
        env+=vec3(1.6,1.62,1.74)*bump(y-.47,.022)*smoothstep(-.21,.85,-z);
        env+=vec3(.37,.52,.74)*bump(y+.66,.24);
        env+=vec3(.12,.21,.32)*bump(y+.36,.019);
        env+=vec3(1.1,.64,.22)*bump(x-.86,.066);
        env+=vec3(.62,.91,1.20)*bump(x+.87,.064);
        env+=vec3(1.15,1.22,1.40)*bump(z-.57,.062)*smoothstep(-.03,.46,y);
        env+=vec3(.44,.64,.92)*bump(z-.72,.018)*smoothstep(-.03,.45,y);
        env+=vec3(.36,.51,.74)*fl;
        rim=.012;
    }
    vec3 sheen=env*f*facet;''')

def _sites(batch, sites):
    """Reuse the 097 glass and mirror geometry with a new instance layout."""
    a = np.asarray(sites, dtype=np.float32)
    assert a.shape == (len(a), 4) and len(a) <= batch.n
    gl.glBindBuffer(gl.GL_ARRAY_BUFFER, int(batch.buffers[2]))
    gl.glBufferSubData(gl.GL_ARRAY_BUFFER, 0, a.nbytes, a)
    gl.glBindBuffer(gl.GL_ARRAY_BUFFER, 0)
    batch.n = len(a)
    return batch

def _sail():
    foils, inside, frame, nodes, outer = _shapes()
    sites = [((i-3.5)*.25, (j-3.5)*.25, 0., -1. if (i+j)%2==0 else 1.)
             for i in range(8) for j in range(8) if i not in (3,4) or j not in (3,4)]
    assert len(sites)==60 and sum(p[3] for p in sites)==0
    yield _sites(foils,sites)
    links=[]
    for j in range(-3,4):
        for i in range(8):
            if j==0 and i in (3,4):continue
            x,y=(i-3.5)*.25,.25*j
            links.extend([(x,y,0,0),(y,x,pi/2,0)])
    yield _sites(inside,links)
    yield frame
    yield _sites(nodes,[(i*.25,j*.25,0,0) for i in range(-3,4) for j in range(-3,4) if i or j])
    yield outer
    s=_Shape()
    for a in [-1,1]:
        for b in [-1,1]:
            s.tube([(0,0,0),(.25*a,.25*b,0)],.0056,0,10)
            s.spindle(0,.015,.014,4,2,12,(a,b,0))
            s.spindle(.008,.016,.003,7,2,12,(a,b,0))
    s.spindle(0,.059,.024,4,2,24)
    s.spindle(0,.061,.004,5,2,24)
    for sign in [-1,1]:
        s.spindle(.024*sign,.040,.011,0,2,24)
        s.spindle(.035*sign,.026,.005,4,2,24)
        s.spindle(.040*sign,.022,.004,7,2,20)
    yield s.upload([(0,0,0,0)])

def _ball(sign):
    s=_Shape()
    last=None
    for j in range(49):
        b=(j/48-.5)*pi
        ns=[(cos(i*pi/40)*cos(b),sin(i*pi/40)*cos(b),sin(b)) for i in range(80)]
        pts=[(x*R,y*R,z*R) for x,y,z in ns]
        ring=s.ring(pts,ns,9)
        if last is not None:s.connect(last,ring,80)
        last=ring
    for dz,r,h,material in [(-.004,.048,.013,4),(.004,.049,.003,5),(.019,.035,.015,0),
                              (.035,.032,.007,4),(.045,.022,.007,7)]:
        s.spindle(-sign*(R+dz),r,h,material,2,32)
    return s.upload([(0,0,0,0)])

def _rods():
    s=_Shape()
    s.tube([(0,0,-D+.13),(0,0,D-.13)],.0105,0,16)
    for a in [-1,1]:
        for b in [-1,1]:
            s.tube([(a,b,0),(a,b,-WEB)],.0048,11,10)
    return s.upload([(0,0,0,0)])

def _net():
    s=_Shape()
    for j in range(-4,5):
        v=j*.25
        rim=abs(j)==4
        for axis in [0,1]:
            def point(u,z=0):
                return (v,u,z) if axis else (u,v,z)
            s.tube([point(-1),point(1)],.0052 if rim else .0024,10,10)
            if rim:
                for q in [-1,1]:
                    s.tube([point(-1,.004*q),point(1,.004*q)],.0020,5,8)
        for i in range(-4,5):
            pos=(i*.25,v,0)
            border=rim or abs(i)==4
            if rim and abs(i)==4:
                s.spindle(0,.016,.016,4,2,12,pos)
                s.spindle(0,.017,.005,12,2,12,pos)
            else:
                s.spindle(0,.008 if border else .0055,.005,12,2,8,pos)
    return s.upload([(0,0,0,0)])

class Sail106(Organism):
    """Use Render.mesh with bank angles in degrees. Set expand between 0 and 1."""
    def __init__(self):
        self.program=compileProgram(compileShader(_vs,gl.GL_VERTEX_SHADER),compileShader(_fs,gl.GL_FRAGMENT_SHADER))
        self.u={k:gl.glGetUniformLocation(self.program,k) for k in
                ('mvp','model','eye','sun','timeSec','angles','heat','lit','stretch')}
        self.expand=0.
        self.plate=list(_sail())
        self.balls={s:_ball(s) for s in (-1,1)}
        self.net=_net()
        self.supports=_rods()
        # Organism.draw prepares the common lighting and camera before calling each part.
        class Assembly:
            def draw(_):
                e=max(0.,min(1.,float(self.expand)))
                loc=self.u['stretch']
                gl.glUniform2f(loc,0.,1.)
                for batch in self.plate:batch.draw()
                gl.glUniform2f(loc,0.,1.+e*WEB_SEPARATION/WEB)
                self.supports.draw()
                for sign,ball in self.balls.items():
                    gl.glUniform2f(loc,sign*(D+e*BALL_SEPARATION),1.)
                    ball.draw()
                gl.glUniform2f(loc,-WEB-e*WEB_SEPARATION,1.)
                self.net.draw()
        self.parts=[Assembly()]
